import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isWindows, playwrightBrowsersDir, venvDir, venvPython } from './paths.mjs'

const MAX_CAPTURE = 64 * 1024

/** Run a command and capture bounded output. Never throws on a non-zero exit. */
export function run(command, args, { timeoutMs = 600_000, env } = {}) {
  return new Promise(resolve => {
    let child
    try {
      child = spawn(command, args, {
        windowsHide: true,
        env: env ?? process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error?.message ?? error) })
      return
    }
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (code, extra = '') => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr: stderr + extra })
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // Already gone.
      }
      finish(-1, `\ntimed out after ${timeoutMs} ms`)
    }, timeoutMs)
    child.stdout?.on('data', chunk => {
      if (stdout.length < MAX_CAPTURE) stdout += chunk
    })
    child.stderr?.on('data', chunk => {
      if (stderr.length < MAX_CAPTURE) stderr += chunk
    })
    child.on('error', error => finish(-1, String(error?.message ?? error)))
    child.on('close', code => finish(code ?? -1))
  })
}

const PIP_PROBE = ['-m', 'pip', '--version']

/**
 * Find an interpreter that can actually install packages.
 *
 * Existence is not enough: the first `python` on PATH here is a venv without
 * pip, which looks fine and then fails at `pip install`. Every candidate is
 * proven by running `-m pip --version`.
 */
export async function detectPython() {
  const candidates = isWindows
    ? [
        ['py', ['-3.13']],
        ['py', ['-3.12']],
        ['py', ['-3.11']],
        ['py', ['-3']],
        ['python', []],
        ['python3', []],
      ]
    : [
        ['python3', []],
        ['python', []],
      ]

  const rejected = []
  for (const [command, prefix] of candidates) {
    const probe = await run(command, [...prefix, ...PIP_PROBE], { timeoutMs: 30_000 })
    if (probe.code === 0) {
      return {
        kind: 'venv-capable',
        command,
        args: prefix,
        label: [command, ...prefix].join(' '),
        pip: probe.stdout.trim(),
        rejected,
      }
    }
    rejected.push(`${[command, ...prefix].join(' ')}: ${firstLine(probe.stderr || probe.stdout)}`)
  }

  const uv = await detectUv()
  if (uv) return { kind: 'uv', ...uv, rejected }
  return { kind: 'missing', rejected }
}

async function detectUv() {
  const version = await run('uv', ['--version'], { timeoutMs: 20_000 })
  if (version.code !== 0) return undefined
  const find = await run('uv', ['python', 'find', '3.13'], { timeoutMs: 60_000 })
  const path = find.code === 0 ? find.stdout.trim().split(/\r?\n/).at(-1) : undefined
  return { label: `uv (${version.stdout.trim()}${path ? `, ${path}` : ', managed download'})` }
}

function firstLine(text) {
  const line = (text ?? '').trim().split(/\r?\n/).find(Boolean) ?? ''
  return line.length > 160 ? `${line.slice(0, 157)}…` : line
}

/** Create the bundle's venv, replacing a broken one. */
export async function createVenv(python, dir = venvDir()) {
  if (python.kind === 'uv') {
    const result = await run('uv', ['venv', '--python', '3.13', dir], { timeoutMs: 600_000 })
    return { ok: result.code === 0, detail: result.code === 0 ? 'uv venv' : firstLine(result.stderr) }
  }
  const result = await run(python.command, [...python.args, '-m', 'venv', dir], { timeoutMs: 600_000 })
  return { ok: result.code === 0, detail: result.code === 0 ? 'python -m venv' : firstLine(result.stderr) }
}

/** Install packages into the venv, with whichever pip front-end we have. */
export async function installPackages(python, spec, dir = venvDir()) {
  const target = venvPython(dir)
  if (python.kind === 'uv') {
    const result = await run(
      'uv',
      ['pip', 'install', '--python', target, ...spec],
      { timeoutMs: 900_000 },
    )
    return { ok: result.code === 0, detail: result.code === 0 ? '' : tail(result.stderr) }
  }
  const result = await run(
    target,
    ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', ...spec],
    { timeoutMs: 900_000 },
  )
  return { ok: result.code === 0, detail: result.code === 0 ? '' : tail(result.stderr) }
}

function tail(text, limit = 600) {
  const trimmed = (text ?? '').trim()
  return trimmed.length > limit ? trimmed.slice(-limit) : trimmed
}

/** Whether the venv already imports Playwright. */
export async function hasPlaywright(dir = venvDir()) {
  const result = await run(venvPython(dir), ['-c', 'import playwright'], { timeoutMs: 60_000 })
  return result.code === 0
}

/** Playwright version installed in the venv, if any. */
export async function playwrightVersion(dir = venvDir()) {
  const result = await run(
    venvPython(dir),
    ['-c', 'import importlib.metadata as m;print(m.version("playwright"))'],
    { timeoutMs: 60_000 },
  )
  return result.code === 0 ? result.stdout.trim() : undefined
}

/**
 * Which Chromium builds Playwright expects.
 *
 * Headless `chromium.launch()` uses the headless shell since Playwright 1.49,
 * so both builds matter for PNG/PDF export.
 */
export async function chromiumStatus(revision, browsersDir = playwrightBrowsersDir()) {
  const names = await readdir(browsersDir).catch(() => [])
  const has = prefix => names.some(name => name === `${prefix}-${revision}`)
  return {
    dir: browsersDir,
    chromium: has('chromium'),
    headlessShell: has('chromium_headless_shell'),
    get complete() {
      return has('chromium') && has('chromium_headless_shell')
    },
  }
}

/** Download the browser builds Playwright needs. Long, one-off, optional. */
export async function installChromium(dir = venvDir()) {
  const result = await run(venvPython(dir), ['-m', 'playwright', 'install', 'chromium'], {
    timeoutMs: 1_800_000,
  })
  return { ok: result.code === 0, detail: result.code === 0 ? '' : tail(result.stderr) }
}

/**
 * The command that actually runs a script: the venv interpreter when it exists,
 * otherwise the base interpreter found on this machine.
 */
export function pythonCommand(python, dir = venvDir()) {
  const venv = venvPython(dir)
  if (existsSync(venv)) return { command: venv, args: [] }
  if (python?.kind === 'venv-capable') return { command: python.command, args: [...python.args] }
  if (python?.kind === 'uv') return { command: 'uv', args: ['run', '--python', '3.13', 'python'] }
  return undefined
}

export { join }
