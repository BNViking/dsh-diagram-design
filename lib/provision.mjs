import { existsSync } from 'node:fs'
import { appendFile, mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { download, readCached, readSubtree, replaceDirectory, sha256, writeFiles } from './fetch.mjs'
import {
  binDir,
  cacheDir,
  lockPath,
  logsDir,
  rootDir,
  skillDir,
  skillFile,
  scriptsDir,
  statePath,
  venvDir,
  venvPython,
  isWindows,
} from './paths.mjs'
import {
  chromiumStatus,
  createVenv,
  detectPython,
  hasPlaywright,
  installChromium,
  installPackages,
  pythonCommand,
  playwrightVersion,
  run,
} from './python.mjs'

const LOCK_STALE_MS = 30 * 60 * 1000
const RETRY_AFTER_MS = 60 * 60 * 1000
const EXAMPLE = 'assets/example-architecture.html'
const MANIFEST_URL = new URL('../manifest.json', import.meta.url)

export async function loadManifest() {
  return JSON.parse(await readFile(MANIFEST_URL, 'utf8'))
}

export function skillPresent() {
  return existsSync(skillFile())
}

export async function readState() {
  try {
    return JSON.parse(await readFile(statePath(), 'utf8'))
  } catch {
    return undefined
  }
}

const tarballUrl = (manifest, sha) => `https://codeload.github.com/${manifest.upstream.repo}/tar.gz/${sha}`
const archiveRoot = (manifest, sha) => `${basename(manifest.upstream.repo)}-${sha}`
const stamp = () => new Date().toISOString()

export async function countFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  let total = 0
  for (const entry of entries) {
    if (entry.isDirectory()) total += await countFiles(join(dir, entry.name))
    else if (entry.isFile()) total += 1
  }
  return total
}

/**
 * Bring this machine to a working state: skill files, Playwright venv, browser
 * build, PATH shim, verified state.
 *
 * Idempotent by contract — a satisfied run reports "nothing to do". Every skip
 * says why, because "it installed" and "it works" are different claims.
 */
export async function provision(options = {}) {
  const {
    dryRun = false,
    offline = false,
    allowBrowser = true,
    pin,
    reason = 'manual',
    log = () => {},
  } = options

  const manifest = await loadManifest()
  const sha = pin?.trim() || manifest.upstream.commit
  const trusted = sha === manifest.upstream.commit
  const revision = manifest.dependencies.chromiumRevision
  const steps = []
  const warnings = []
  const errors = []

  const step = async (name, action) => {
    try {
      const result = await action()
      const entry = { name, status: result?.status ?? 'ok', detail: result?.detail }
      steps.push(entry)
      log(`${name}: ${entry.status}${entry.detail ? ` — ${entry.detail}` : ''}`)
      return { ...result, failed: false }
    } catch (error) {
      const message = String(error?.message ?? error)
      steps.push({ name, status: 'failed', detail: message })
      errors.push(`${name}: ${message}`)
      log(`${name}: failed — ${message}`)
      return { failed: true, status: 'failed', error }
    }
  }

  const skip = (name, detail) => {
    steps.push({ name, status: 'skipped', detail })
    log(`${name}: skipped — ${detail}`)
  }

  const state = (await readState()) ?? {}

  if (dryRun) {
    const detected = await detectPython()
    const browser = await chromiumStatus(revision)
    const venv = existsSync(venvPython())
    return {
      ok: detected.kind !== 'missing',
      dryRun: true,
      plan: {
        sha,
        trusted,
        python: detected.kind === 'missing' ? 'missing' : detected.label,
        rejected: detected.rejected ?? [],
        skill: skillPresent() ? `present (${await countFiles(skillDir())} files)` : 'missing',
        tarball: `cache:${basename(tarballUrl(manifest, sha))}`,
        venv: venv ? 'present' : 'missing',
        playwright: venv ? ((await hasPlaywright()) ? 'present' : 'missing') : 'missing',
        chromium: browser.complete ? `chromium-${revision}` : 'missing',
        shim: isWindows ? `${join(binDir(), 'python3.cmd')} (written by a real run)` : 'not needed',
      },
      steps,
      warnings,
      errors,
      state,
    }
  }

  await mkdir(rootDir(), { recursive: true })
  const lock = await acquireLock()
  if (!lock.acquired) {
    return {
      ok: false,
      skipped: true,
      steps: [{ name: 'lock', status: 'skipped', detail: 'another provisioning run is active' }],
      warnings,
      errors: ['provisioning is already running in another process'],
      state,
    }
  }

  try {
    const python = await step('python', async () => {
      const detected = await detectPython()
      if (detected.kind === 'missing') {
        throw new Error(
          'no Python with a working pip was found. Diagram generation still works; '
          + 'export/import/self-check commands need Python 3.10+ (or uv).',
        )
      }
      return { status: 'ok', detail: detected.label, detected }
    })
    const detected = python.detected
    if (python.failed || !detected) {
      return await conclude({
        state, steps, errors, warnings, sha, trusted, revision, reason, log,
      })
    }

      const skill = await step('skill', async () => {
        // A recorded commit is not proof of an installed commit: a failed extraction
        // still persists the pin, so trusting state alone would skip forever and
        // leave the previous skill on disk under the new commit's name.
        const expectedCount = manifest.upstream.expectedFiles
        const installed = existsSync(skillFile()) ? await countFiles(skillDir()) : 0
        const current = state.commit === sha && installed === expectedCount
          && (await countFiles(scriptsDir())) >= 9
        if (current) return { status: 'skipped', detail: `already at ${sha.slice(0, 7)}, ${installed} files` }
        if (state.commit === sha) {
          warnings.push(
            `state records ${sha.slice(0, 7)} but ${installed} files are on disk (expected ${expectedCount}); re-installing`,
          )
        }

      await mkdir(cacheDir(), { recursive: true })
      const cacheFile = join(cacheDir(), `${basename(manifest.upstream.repo)}-${sha}.tar.gz`)
      let bytes = await readCached(cacheFile)
      if (bytes) log(`cache hit ${cacheFile}`)
      else if (offline) throw new Error(`offline: no cached tarball at ${cacheFile}`)
      else bytes = await download(tarballUrl(manifest, sha), cacheFile, { log })

      const actual = sha256(bytes)
      const expected = trusted ? manifest.upstream.tarballSha256 : undefined
      if (expected && actual !== expected) {
        throw new Error(
          `sha256 mismatch for ${sha}: expected ${expected}, got ${actual}. Nothing was extracted. `
          + 'Roll the pin back, or update manifest.upstream.tarballSha256 deliberately.',
        )
      }
      if (!trusted) warnings.push(`pin override ${sha}: tarball hash ${actual} is not recorded in manifest.json`)

      const files = readSubtree(bytes, `${archiveRoot(manifest, sha)}/${manifest.upstream.skillPath}`)
      if (files.length !== manifest.upstream.expectedFiles) {
        throw new Error(
          `expected ${manifest.upstream.expectedFiles} files under ${manifest.upstream.skillPath}, got ${files.length}. `
          + 'Upstream layout changed; nothing was replaced.',
        )
      }
      const staging = `${skillDir()}.staging-${Date.now()}`
      await writeFiles(files, staging)
      await replaceDirectory(staging, skillDir())
      return { status: 'ok', detail: `${files.length} files, sha256 verified` }
    })

    if (skill.failed) {
      skip('venv', 'skill files are not installed')
      skip('chromium', 'skill files are not installed')
      skip('checks', 'skill files are not installed')
      return await conclude({ state, steps, errors, warnings, sha, trusted, revision, reason, log })
    }

    const venv = await step('venv', async () => {
      if (existsSync(venvPython()) && (await hasPlaywright())) {
        return { status: 'skipped', detail: `playwright ${(await playwrightVersion()) ?? '?'} present` }
      }
      if (!existsSync(venvPython())) {
        const created = await createVenv(detected)
        if (!created.ok) throw new Error(`venv creation failed: ${created.detail}`)
      }
      const installed = await installPackages(detected, [`playwright==${manifest.dependencies.playwright}`])
      if (!installed.ok) throw new Error(`pip install playwright failed: ${installed.detail}`)
      return { status: 'ok', detail: `playwright ${(await playwrightVersion()) ?? manifest.dependencies.playwright} installed` }
    })

    let browser = await chromiumStatus(revision)
    if (venv.failed) {
      skip('chromium', 'no usable venv')
    } else {
      await step('chromium', async () => {
        if (browser.complete) return { status: 'skipped', detail: `chromium-${revision} already cached` }
        if (!allowBrowser) {
          return { status: 'skipped', detail: 'disabled by config (browser: skip) — PNG and PDF unavailable' }
        }
        const result = await installChromium()
        if (!result.ok) throw new Error(`browser download failed: ${result.detail}`)
        browser = await chromiumStatus(revision)
        return { status: 'ok', detail: `chromium-${revision} downloaded` }
      })
    }

    const shim = await step('shim', async () => {
      if (!isWindows) return { status: 'skipped', detail: 'python3 is available on this platform' }
      const target = pythonCommand(detected)
      if (!target) return { status: 'skipped', detail: 'no interpreter to shim' }
      await mkdir(binDir(), { recursive: true })
      const file = join(binDir(), 'python3.cmd')
      const args = target.args.map(value => ` ${value}`).join('')
      await writeFile(file, `@echo off\r\n"${target.command}"${args} %*\r\n`, 'utf8')
      return { status: 'ok', detail: file }
    })

    const checks = {}
    const interpreter = pythonCommand(detected)
    if (skill.status === 'skipped' && venv.status === 'skipped' && state.checks?.selfCheck === 'OK') {
      // Nothing changed and this commit already passed verification: re-running
      // the Python checks would only burn seconds on every activation.
      skip('checks', 'already verified for this commit')
      return await conclude({
        state, steps, errors, warnings, sha, trusted, revision, reason, log, detected, browser, checks: state.checks, shim,
      })
    }
    await step('check:self_check', async () => {
      const result = await run(
        interpreter.command,
        [...interpreter.args, join(scriptsDir(), 'self_check.py'), join(skillDir(), EXAMPLE)],
        { timeoutMs: 180_000 },
      )
      if (result.code !== 0 || !/\bOK\b/.test(result.stdout)) {
        throw new Error(`self_check exited ${result.code}: ${lastLine(result.stderr || result.stdout)}`)
      }
      checks.selfCheck = 'OK'
      return { status: 'ok', detail: 'OK' }
    })

    await step('check:mermaid', async () => {
      await mkdir(cacheDir(), { recursive: true })
      const fixture = join(cacheDir(), 'fixture.mmd')
      await writeFile(fixture, 'flowchart TD\n  A[Start] --> B{Ready?}\n  B -->|yes| C[Ship]\n', 'utf8')
      const result = await run(
        interpreter.command,
        [...interpreter.args, join(scriptsDir(), 'mermaid_extract.py'), fixture, '--json'],
        { timeoutMs: 180_000 },
      )
      if (result.code !== 0) throw new Error(`mermaid_extract exited ${result.code}: ${lastLine(result.stderr)}`)
      JSON.parse(result.stdout)
      checks.mermaid = 'OK'
      return { status: 'ok', detail: 'IR produced' }
    })

    await step('check:svg', async () => {
      const out = join(cacheDir(), 'smoke.svg')
      const result = await run(
        interpreter.command,
        [...interpreter.args, join(scriptsDir(), 'export_svg.py'), join(skillDir(), EXAMPLE), out],
        { timeoutMs: 240_000 },
      )
      if (result.code !== 0) throw new Error(`export_svg exited ${result.code}: ${lastLine(result.stderr)}`)
      const info = await stat(out).catch(() => undefined)
      if (!info || info.size < 500) throw new Error('export_svg produced no usable SVG')
      checks.svg = `OK (${info.size} bytes)`
      return { status: 'ok', detail: `${info.size} bytes` }
    })

    if (browser.complete && !venv.failed) {
      await step('check:png', async () => {
        const out = join(cacheDir(), 'smoke.png')
        const result = await run(
          interpreter.command,
          [...interpreter.args, join(scriptsDir(), 'export_png.py'), join(skillDir(), EXAMPLE), out, '1'],
          { timeoutMs: 300_000 },
        )
        if (result.code !== 0) throw new Error(`export_png exited ${result.code}: ${lastLine(result.stderr)}`)
        const info = await stat(out).catch(() => undefined)
        if (!info || info.size < 1000) throw new Error('export_png produced no usable PNG')
        checks.png = `OK (${info.size} bytes)`
        return { status: 'ok', detail: `${info.size} bytes` }
      })
    } else {
      checks.png = 'skipped: no browser build'
      skip('check:png', checks.png)
    }

    return await conclude({
      state, steps, errors, warnings, sha, trusted, revision, reason, log, detected, browser, checks, shim,
    })
  } finally {
    await releaseLock()
  }
}

function lastLine(text, limit = 300) {
  const lines = String(text ?? '').trim().split(/\r?\n/).filter(Boolean)
  const line = lines.at(-1) ?? ''
  return line.length > limit ? line.slice(-limit) : line
}

async function conclude({ state, steps, errors, warnings, sha, trusted, revision, reason, log, detected, browser, checks, shim }) {
  const venvExists = existsSync(venvPython())
  const nextState = {
    schema: 1,
    commit: sha,
    trustedSha: trusted,
    skillDir: skillDir(),
    files: existsSync(skillDir()) ? await countFiles(skillDir()) : 0,
    python: detected
      ? { source: detected.label, kind: detected.kind, venv: venvExists ? venvPython() : undefined }
      : state.python,
    playwright: {
      version: venvExists ? await playwrightVersion() : undefined,
      chromium: browser?.complete ? `chromium-${revision}` : 'missing',
      browsersDir: browser?.dir,
    },
    shim: shim?.status === 'ok' ? { path: shim.detail } : state.shim,
    // A failed run must not leave an old "all OK" behind: with errors present we
    // record only what this run actually verified.
    checks: errors.length ? (checks ?? {}) : { ...(state.checks ?? {}), ...(checks ?? {}) },
    lastError: errors.length ? { message: errors.join('; '), at: stamp(), reason } : null,
    updatedAt: stamp(),
  }
  await mkdir(logsDir(), { recursive: true })
  await writeFile(statePath(), `${JSON.stringify(nextState, null, 2)}\n`, 'utf8')
  const logFile = join(logsDir(), 'provision.log')
  await rotateLog(logFile)
  await appendFile(
    logFile,
    `\n=== ${stamp()} (${reason}) ${errors.length ? 'FAILED' : 'ok'}\n`
      + steps.map(item => `${item.name}\t${item.status}${item.detail ? `\t${item.detail}` : ''}`).join('\n')
      + (warnings.length ? `\nwarnings:\n${warnings.join('\n')}` : '')
      + '\n',
    'utf8',
  )
  log(`state written to ${statePath()}`)
  return { ok: errors.length === 0, steps, warnings, errors, state: nextState }
}

const LOG_MAX_BYTES = 256 * 1024
const LOG_KEEP_BYTES = 128 * 1024

/** The log is appended on every run forever; keep the tail, drop the head. */
async function rotateLog(file) {
  const info = await stat(file).catch(() => undefined)
  if (!info || info.size <= LOG_MAX_BYTES) return
  const text = await readFile(file, 'utf8').catch(() => '')
  await writeFile(
    file,
    `… обрезано, оставлены последние ${Math.round(LOG_KEEP_BYTES / 1024)} КБ\n${text.slice(-LOG_KEEP_BYTES)}`,
    'utf8',
  )
}

async function acquireLock() {
  const file = lockPath()
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await writeFile(file, JSON.stringify({ pid: process.pid, at: stamp() }), { encoding: 'utf8', flag: 'wx' })
      return { acquired: true }
    } catch (error) {
      if (error?.code !== 'EEXIST') return { acquired: true }
      const info = await stat(file).catch(() => undefined)
      if (info && Date.now() - info.mtimeMs > LOCK_STALE_MS) {
        await unlink(file).catch(() => {})
        continue
      }
      return { acquired: false }
    }
  }
  return { acquired: false }
}

async function releaseLock() {
  await unlink(lockPath()).catch(() => {})
}

/** Activation gate: do not hammer the network after a failure. */
export function shouldRetryNow(state) {
  if (!state?.lastError) return true
  const at = Date.parse(state.lastError.at)
  return !Number.isFinite(at) || Date.now() - at > RETRY_AFTER_MS
}

/** One-line status for the prompt and `/diagram-doctor`; empty when healthy. */
export function statusLine(state) {
  if (existsSync(lockPath())) {
    return 'diagram-design: provisioning is running right now — the skill appears in the catalogue '
      + 'as soon as it finishes; progress is in /diagram-doctor.'
  }
  if (!state) return 'diagram-design: provisioning has not run yet in this installation (run /diagram-setup).'
  if (state.lastError) {
    return `diagram-design: provisioning FAILED at ${state.lastError.at} — ${state.lastError.message}. `
      + 'Diagram generation still works; run /diagram-setup to retry.'
  }
  if (!existsSync(skillFile())) return 'diagram-design: skill files are missing (run /diagram-setup).'
  const missing = []
  if (!state.playwright?.version) missing.push('playwright')
  if (state.playwright?.chromium === 'missing') missing.push('a Chromium build')
  if (!missing.length) return ''
  return `diagram-design: ${missing.join(' and ')} not installed — PNG/PDF export unavailable, `
    + 'everything else works. Run /diagram-setup to finish.'
}
