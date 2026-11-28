import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'

/** sha256 of a buffer, lowercase hex. */
export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * Download a URL into `dest`, retrying a bounded number of times.
 * Never loops forever: three attempts with exponential backoff, then throws.
 */
export async function download(url, dest, { attempts = 3, log = () => {} } = {}) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      log(`download ${url} (attempt ${attempt}/${attempts})`)
      const response = await fetch(url, {
        redirect: 'follow',
        headers: { 'user-agent': 'dsh-diagram-design/1.0' },
        signal: AbortSignal.timeout(180_000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, bytes)
      return bytes
    } catch (error) {
      lastError = error
      if (attempt === attempts) break
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** (attempt - 1)))
    }
  }
  throw new Error(`download failed after ${attempts} attempts: ${lastError?.message ?? lastError}`)
}

/** Read a cached tarball, or return undefined. */
export async function readCached(file) {
  try {
    const info = await stat(file)
    if (!info.isFile() || info.size === 0) return undefined
    return await readFile(file)
  } catch {
    return undefined
  }
}

function cstring(buffer, start, length) {
  const slice = buffer.subarray(start, start + length)
  const end = slice.indexOf(0)
  return (end === -1 ? slice : slice.subarray(0, end)).toString('utf8')
}

function octal(buffer, start, length) {
  const text = cstring(buffer, start, length).trim()
  if (!text) return 0
  const value = Number.parseInt(text, 8)
  return Number.isFinite(value) ? value : 0
}

function paxPath(data) {
  const text = data.toString('utf8')
  let cursor = 0
  let found
  while (cursor < text.length) {
    const space = text.indexOf(' ', cursor)
    if (space === -1) break
    const length = Number.parseInt(text.slice(cursor, space), 10)
    if (!Number.isFinite(length) || length <= 0) break
    const record = text.slice(space + 1, cursor + length).replace(/\n$/, '')
    const eq = record.indexOf('=')
    if (eq > 0 && record.slice(0, eq) === 'path') found = record.slice(eq + 1)
    cursor += length
  }
  return found
}

/**
 * Parse a `.tar` buffer into its regular-file entries.
 *
 * Covers what `git archive` emits: ustar headers with a `prefix` field, PAX
 * extended headers (`x`) and GNU long names (`L`). Directories, links and
 * metadata entries are skipped, so callers only see file content.
 */
export function parseTar(buffer) {
  const entries = []
  let offset = 0
  let pendingPath
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512)
    if (header.every(byte => byte === 0)) break
    const size = octal(header, 124, 12)
    const type = String.fromCharCode(header[156] || 48)
    const dataStart = offset + 512
    const data = buffer.subarray(dataStart, Math.min(dataStart + size, buffer.length))
    offset = dataStart + Math.ceil(size / 512) * 512

    if (type === 'x' || type === 'X') {
      pendingPath = paxPath(data) ?? pendingPath
      continue
    }
    if (type === 'L') {
      pendingPath = cstring(data, 0, data.length)
      continue
    }

    let name = pendingPath
    if (name === undefined) {
      name = cstring(header, 0, 100)
      const prefix = cstring(header, 345, 155)
      if (prefix) name = `${prefix}/${name}`
    }
    pendingPath = undefined

    if (type !== '0' && type !== '\u0000') continue
    if (!name) continue
    entries.push({ name, data })
  }
  return entries
}

/**
 * Turn a gzipped tarball into the files under one directory prefix.
 * Rejects absolute and parent-traversing names; a traversal in a public
 * tarball must fail loudly instead of writing outside the target root.
 */
export function readSubtree(gzipped, prefix) {
  const files = []
  const wanted = `${prefix}/`
  for (const entry of parseTar(gunzipSync(gzipped))) {
    if (!entry.name.startsWith(wanted)) continue
    const rel = entry.name.slice(wanted.length)
    if (!rel) continue
    if (rel.startsWith('/') || rel.split('/').includes('..')) {
      throw new Error(`refusing suspicious archive path: ${entry.name}`)
    }
    files.push({ rel, data: entry.data })
  }
  return files
}

/** Write extracted files into a fresh directory, then return the file count. */
export async function writeFiles(files, destination) {
  await rm(destination, { recursive: true, force: true })
  for (const file of files) {
    const target = join(destination, ...file.rel.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, file.data)
  }
  return files.length
}

/** Atomic-ish replace: stage next to the destination, then rename over it. */
export async function replaceDirectory(staged, destination) {
  const backup = `${destination}.old-${Date.now()}`
  let moved = false
  try {
    await rename(destination, backup)
    moved = true
  } catch {
    // Nothing to replace on a first install.
  }
  await mkdir(dirname(destination), { recursive: true })
  await rename(staged, destination)
  if (moved) await rm(backup, { recursive: true, force: true })
}
