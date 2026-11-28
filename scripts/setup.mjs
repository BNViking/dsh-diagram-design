#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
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
  --yes            non-interactive (provisioning never prompts anyway)
  --reuse          accept existing venv, Playwright and Chromium
  --offline        use only cache/<tarball>; fail instead of downloading
  --pin <sha>      provision a different upstream commit (records the hash as untrusted)
  --no-browser     skip the Chromium download (PNG/PDF stay unavailable)
  --uninstall      remove skills/, venv/, bin/, cache/, state.json (keeps ~/.diagram-design)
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

const code = await main().catch(error => {
  console.error(`failed: ${error?.stack ?? error}`)
  return 1
})
process.exit(code)
