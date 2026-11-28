#!/usr/bin/env node
/**
 * CI gates. No network, no installs: everything here is a claim this repository
 * makes about itself, and a failing gate means the bundle would install into a
 * broken state.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCRIPTS } from '../lib/scripts.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..')
const failures = []
const passes = []

function check(name, condition, detail = '') {
  if (condition) passes.push(`${name}${detail ? ` — ${detail}` : ''}`)
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
}

function readJson(relative) {
  try {
    return JSON.parse(readFileSync(join(repo, relative), 'utf8'))
  } catch (error) {
    failures.push(`${relative}: not valid JSON (${error.message})`)
    return undefined
  }
}

// --- package.json ----------------------------------------------------------
const pkg = readJson('package.json')
if (pkg) {
  check('package: name', pkg.name === 'dsh-diagram-design', pkg.name)
  check('package: version', /^\d+\.\d+\.\d+$/.test(pkg.version ?? ''), pkg.version)
  check('package: type module', pkg.type === 'module')
  check('package: main exists', Boolean(pkg.main) && existsSync(join(repo, pkg.main)), pkg.main)
  check('package: bundle patch', pkg.dsh?.bundle?.patch === './cordis.patch.yml')
  check('package: engines.dsh', typeof pkg.engines?.dsh === 'string', pkg.engines?.dsh)
  check('package: no dependencies', !pkg.dependencies, 'a Host bundle must not ship runtime deps')
  check('package: no postinstall', !pkg.scripts?.postinstall, 'the plugin manager never runs build scripts')
  check('package: no build script', !pkg.scripts?.build)

  const exported = pkg.exports ?? {}
  check('package: exports locale', Boolean(exported['./locale/*.json']))
  check('package: exports icon', Boolean(exported['./icon']))

  const listed = (pkg.files ?? []).map(entry => entry.replace(/\/$/, ''))
  for (const required of ['index.js', 'cordis.patch.yml', 'manifest.json', 'lib', 'scripts', 'locale', 'docs', 'icon.svg']) {
    check(`files[] covers ${required}`, listed.includes(required))
  }
}

// --- manifest.json ---------------------------------------------------------
const manifest = readJson('manifest.json')
// --- CHANGELOG.md ---------------------------------------------------------
let changelog
try {
  changelog = readFileSync(join(repo, 'CHANGELOG.md'), 'utf8')
} catch {
  failures.push('changelog: CHANGELOG.md is missing')
}
if (changelog) {
  check('changelog: records the current version', changelog.includes(`## [${pkg?.version}]`), pkg?.version)
  check('changelog: has an Unreleased section', /^## \[Unreleased\]/m.test(changelog))
}

if (manifest) {
  const up = manifest.upstream ?? {}
  check('manifest: commit is a full sha', /^[0-9a-f]{40}$/.test(up.commit ?? ''), up.commit)
  check('manifest: sha256 is 64 hex', /^[0-9a-f]{64}$/.test(up.tarballSha256 ?? ''))
  check('manifest: tarball is https', String(up.tarball ?? '').startsWith('https://'))
  check('manifest: tarball url matches commit', String(up.tarball ?? '').endsWith(`/${up.commit ?? ''}`))
  check('manifest: expectedFiles is a number', Number.isInteger(up.expectedFiles) && up.expectedFiles > 0)
  check('manifest: playwright pinned', /^\d+\.\d+\.\d+$/.test(manifest.dependencies?.playwright ?? ''), manifest.dependencies?.playwright)
  check('manifest: chromium revision', /^\d+$/.test(String(manifest.dependencies?.chromiumRevision ?? '')))

  const declared = [...(up.scripts ?? [])].sort()
  const wrapped = [...SCRIPTS].sort()
  check(
    'manifest: script inventory matches lib/scripts.mjs',
    declared.length === wrapped.length && declared.every((name, index) => name === wrapped[index]),
    declared.join(' '),
  )
  for (const script of SCRIPTS) {
    check(`no duplicate wrapping of ${script}`, SCRIPTS.filter(name => name === script).length === 1)
  }
}

// --- cordis.patch.yml ------------------------------------------------------
const patch = readFileSync(join(repo, 'cordis.patch.yml'), 'utf8')
for (const id of ['dsh-diagram-design', 'diagram-design-skill-root']) {
  check(`patch: inserts ${id}`, patch.includes(`id: ${id}`))
}
check('patch: uses the skill filesystem provider', patch.includes('@deepseek-ai/dsh-skill-filesystem'))
check('patch: isolates the skill root', patch.includes('includeDefaultRoots: false'))

for (const line of patch.split(/\r?\n/)) {
  if (!line.includes('!!js')) continue
  const quoted = line.match(/!!js\s+"([^"]*)"/)
  check('patch: every !!js scalar is double-quoted', Boolean(quoted), line.trim().slice(0, 60))
  const expression = quoted?.[1] ?? ''
  check('patch: no backslashes inside !!js', !expression.includes('\\'), expression.slice(0, 60))
  check('patch: no require in !!js', !/\brequire\b/.test(expression))
  check('patch: no brace literals in !!js', !/[{}]/.test(expression))
  const identifiers = [...expression.replace(/'[^']*'/g, "''").matchAll(/[A-Za-z_$][\w$]*/g)].map(match => match[0])
  const allowed = new Set(['process', 'env', 'trim', 'getBuiltinModule', 'DSH_HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'HOME'])
  const unexpected = identifiers.filter(name => !allowed.has(name))
  check('patch: !!js uses only process.env', unexpected.length === 0, unexpected.join(' '))
}

// --- repository shape ------------------------------------------------------
check('repo: does not vendor the upstream skill', !existsSync(join(repo, 'skills', 'diagram-design')))
check('repo: no stray tarball', !existsSync(join(repo, 'cache')))

const iconPath = join(repo, 'icon.svg')
if (existsSync(iconPath)) {
  const size = statSync(iconPath).size
  check('icon: under 256 KiB', size < 256 * 1024, `${size} bytes`)
  check('icon: looks like svg', readFileSync(iconPath, 'utf8').trimStart().startsWith('<svg'))
} else {
  failures.push('icon: icon.svg is missing')
}

for (const locale of ['en', 'ru']) {
  const data = readJson(`locale/${locale}.json`)
  if (!data) continue
  check(`locale ${locale}: title`, typeof data.meta?.title === 'string' && data.meta.title.length > 0)
  check(`locale ${locale}: description`, typeof data.meta?.description === 'string' && data.meta.description.length > 20)
  const detail = data.meta?.detail
  if (detail) {
    const file = join(repo, detail)
    check(`locale ${locale}: detail document exists`, existsSync(file), detail)
    if (existsSync(file)) check(`locale ${locale}: detail under 1 MiB`, statSync(file).size < 1024 * 1024)
  }
}

// --- syntax ---------------------------------------------------------------
async function javascriptFiles(dir) {
  const found = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const target = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...await javascriptFiles(target))
    else if (/\.(mjs|cjs|js)$/.test(entry.name)) found.push(target)
  }
  return found
}

for (const file of await javascriptFiles(repo)) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  check(`syntax: ${file.slice(repo.length + 1)}`, result.status === 0, (result.stderr ?? '').trim().split('\n')[0])
}

// --- report ---------------------------------------------------------------
for (const line of passes) console.log(`PASS  ${line}`)
for (const line of failures) console.log(`FAIL  ${line}`)
console.log(`\n${passes.length} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)
