#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { readFile, rm, stat } from 'node:fs/promises'
import { binDir, cacheDir, profilesDir, rootDir, skillDir, skillsDir, statePath, venvDir } from '../lib/paths.mjs'
import { provision, readState } from '../lib/provision.mjs'

const argv = process.argv.slice(2)
const has = flag => argv.includes(flag)
const valueOf = flag => {
  const index = argv.indexOf(flag)
  return index === -1 ? undefined : argv[index + 1]
}

function usage() {
  console.log(`dsh-diagram-design — provision the diagram-design skill for DeepSeek Harness

Usage: node scripts/setup.mjs [options]

  --dry-run        print the plan and exit without writing anything
  --offline        use only cache/<tarball>; fail instead of downloading
  --pin <sha>      provision a different upstream commit (records the hash as untrusted)
  --no-browser     skip the Chromium download (PNG/PDF stay unavailable)
  --uninstall      remove skills/, venv/, bin/, cache/, state.json (keeps ~/.diagram-design)
  --print-path     show the shim directory and how to put it on PATH by hand
  --check-upstream show how far the pinned commit is behind upstream HEAD (needs network)
  --json           machine-readable report
  --help           this text

Normally you do not run this: the plugin provisions itself on activation.
This CLI exists for diagnosis, offline installs and forced re-provisioning.`)
}

async function uninstall() {
  const targets = [skillDir(), skillsDir(), venvDir(), binDir(), cacheDir(), statePath()]
  const removed = []
  for (const target of targets) {
    if (!existsSync(target)) continue
    await rm(target, { recursive: true, force: true })
    removed.push(target)
  }
  console.log('removed:')
  for (const target of removed) console.log(`  ${target}`)
  if (!removed.length) console.log('  (nothing to remove)')
  const profiles = profilesDir()
  if (existsSync(profiles)) {
    console.log(`kept user data: ${profiles}`)
  }
  console.log(`root remains: ${rootDir()}`)
}

/** The shim is prepended to the plugin's process PATH; a human shell needs the line. */
function printPath() {
  const dir = binDir()
  const entries = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')
  const present = entries.some(entry => entry && entry.toLowerCase() === dir.toLowerCase())
  console.log(`shim directory: ${dir}`)
  console.log(`на PATH текущего процесса: ${present ? 'да' : 'нет'}`)
  if (!present) {
    console.log('\nТолько для своей сессии PowerShell:')
    console.log(`  $env:PATH = "${dir};$env:PATH"`)
    console.log('\nПостоянно (переменная пользователя, без прав администратора):')
    console.log(`  [Environment]::SetEnvironmentVariable('PATH', "${dir};" + [Environment]::GetEnvironmentVariable('PATH','User'), 'User')`)
    console.log('\nПлагину это не нужно: он выставляет PATH сам, только для своих процессов.')
  }
}

/** How far the pin lags behind upstream — the maintenance question that starts every bump. */
async function checkUpstream() {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const { repo, commit, date } = manifest.upstream
  console.log(`upstream : ${repo}`)
  console.log(`pinned   : ${commit.slice(0, 10)} (${date})`)

  const response = await fetch(`https://api.github.com/repos/${repo}/compare/${commit}...HEAD`, {
    headers: { 'User-Agent': 'dsh-diagram-design', Accept: 'application/vnd.github+json' },
  }).catch(error => ({ ok: false, status: error?.message }))

  if (!response.ok) {
    console.log(`\nне удалось сравнить: HTTP ${response.status ?? '?'}`)
    console.log('Проверь сеть или загляни в https://github.com/' + repo + '/commits')
    return 1
  }

  const data = await response.json()
  console.log(`\nстатус   : ${data.status} · впереди на ${data.ahead_by} коммит(ов)`)
  if (!data.ahead_by) {
    console.log('Пин актуален — обновлять нечего.')
    return 0
  }

  console.log('\nкоммиты (свежие первыми):')
  for (const item of [...(data.commits ?? [])].reverse().slice(0, 10)) {
    console.log(`  ${item.sha.slice(0, 8)}  ${item.commit.author.date.slice(0, 10)}  ${item.commit.message.split('\n')[0]}`)
  }

  const files = data.files ?? []
  const relevant = files.filter(entry => entry.filename.startsWith(manifest.upstream.skillPath))
  console.log(`\nфайлов изменено: ${files.length}, из них внутри ${manifest.upstream.skillPath}: ${relevant.length}`)
  for (const entry of relevant.slice(0, 12)) console.log(`  ${entry.status.padEnd(8)} ${entry.filename}`)
  if (relevant.length > 12) console.log(`  … ещё ${relevant.length - 12}`)

  console.log('\nПорядок обновления: поправь manifest.json (commit, date, tarball, tarballSha256, expectedFiles),')
  console.log('затем проверь пилотно: node scripts/setup.mjs --pin <sha>, и только потом поднимай версию бандла.')
  return 0
}

function printReport(report) {
  if (report.dryRun) {
    console.log(`plan for ${report.plan.sha}${report.plan.trusted ? '' : ' (pin override, hash not in manifest)'}`)
    for (const [key, value] of Object.entries(report.plan)) {
      if (key === 'trusted' || key === 'sha' || key === 'rejected') continue
      console.log(`  ${key.padEnd(11)} ${Array.isArray(value) ? value.join(' | ') : value}`)
    }
    if (report.plan.rejected?.length) {
      console.log('  rejected candidates:')
      for (const line of report.plan.rejected) console.log(`    ${line}`)
    }
    console.log('\ndry run: nothing was written')
    return
  }

  if (report.skipped) {
    console.log(`skipped: ${report.steps[0]?.detail ?? 'another run is active'}`)
    return
  }

  console.log('steps:')
  for (const step of report.steps) {
    console.log(`  ${step.name.padEnd(16)} ${step.status}${step.detail ? `  ${step.detail}` : ''}`)
  }
  for (const warning of report.warnings) console.log(`\n⚠ ${warning}`)
  if (report.errors.length) {
    console.log('\nerrors:')
    for (const error of report.errors) console.log(`  ${error}`)
  }
  const state = report.state
  if (state) {
    console.log('\nstate:')
    console.log(`  upstream   ${state.commit}${state.trustedSha === false ? ' (pin override)' : ''}`)
    console.log(`  files      ${state.files}`)
    console.log(`  python     ${state.python?.source ?? 'missing'}`)
    console.log(`  playwright ${state.playwright?.version ?? 'missing'}`)
    console.log(`  chromium   ${state.playwright?.chromium ?? 'missing'}`)
    console.log(`  shim       ${state.shim?.path ?? 'n/a'}`)
  }
  console.log(report.ok ? '\nOK' : '\nFAILED — see errors above')
}

async function main() {
  if (has('--help') || has('-h')) {
    usage()
    return 0
  }

  if (has('--uninstall')) {
    await uninstall()
    return 0
  }

  if (has('--print-path')) {
    printPath()
    return 0
  }

  if (has('--check-upstream')) {
    return await checkUpstream()
  }

  const report = await provision({
    dryRun: has('--dry-run'),
    offline: has('--offline'),
    allowBrowser: !has('--no-browser'),
    pin: valueOf('--pin'),
    reason: 'cli',
    log: has('--json') ? () => {} : line => console.log(`  · ${line}`),
  })

  if (has('--json')) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    printReport(report)
  }
  return report.ok || report.dryRun ? 0 : 1
}

// exitCode, not process.exit(): a pending fetch/undici handle is still closing and
// exiting underneath it trips a libuv assertion on Windows.
process.exitCode = await main().catch(error => {
  console.error(`failed: ${error?.stack ?? error}`)
  return 1
})
