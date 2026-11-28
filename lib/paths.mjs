import { homedir } from 'node:os'
import { join } from 'node:path'
import path from 'node:path'
import { readFileSync } from 'node:fs'

/** The version of the installed package, read from the file beside this module. */
export function packageVersion() {
  try {
    const file = new URL('../package.json', import.meta.url)
    return JSON.parse(readFileSync(file, 'utf8')).version ?? '?'
  } catch {
    return '?'
  }
}

/** Windows-friendly home resolution, mirroring how DSH composes `~/.dsh`. */
export function homeDir(env = process.env) {
  const pick = value => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
  return pick(env.USERPROFILE)
    ?? (env.HOMEDRIVE && env.HOMEPATH ? `${env.HOMEDRIVE}${env.HOMEPATH}` : undefined)
    ?? pick(env.HOME)
    ?? homedir()
}

/** `$DSH_HOME` when set and non-blank, otherwise `~/.dsh`. */
export function dshHome(env = process.env) {
  return pick(env) ?? join(homeDir(env), '.dsh')
}

function pick(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export const isWindows = process.platform === 'win32'

export function rootDir() {
  return join(dshHome(), 'diagram-design')
}

export const skillsDir = () => join(rootDir(), 'skills')
export const skillDir = () => join(skillsDir(), 'diagram-design')
export const skillFile = () => join(skillDir(), 'SKILL.md')
export const scriptsDir = () => join(skillDir(), 'scripts')
export const venvDir = () => join(rootDir(), 'venv')
export const binDir = () => join(rootDir(), 'bin')
export const cacheDir = () => join(rootDir(), 'cache')
export const logsDir = () => join(rootDir(), 'logs')
export const statePath = () => join(rootDir(), 'state.json')
export const lockPath = () => join(rootDir(), 'provision.lock')

export function venvPython(dir = venvDir()) {
  return isWindows ? join(dir, 'Scripts', 'python.exe') : join(dir, 'bin', 'python')
}

export function venvPip(dir = venvDir()) {
  return join(dir, isWindows ? 'Scripts' : 'bin', isWindows ? 'pip.exe' : 'pip')
}

/** Where Playwright keeps browser builds, honouring its own override. */
export function playwrightBrowsersDir(env = process.env) {
  const override = pick(env.PLAYWRIGHT_BROWSERS_PATH)
  if (override) return override
  if (isWindows) {
    const local = pick(env.LOCALAPPDATA) ?? join(homeDir(env), 'AppData', 'Local')
    return join(local, 'ms-playwright')
  }
  if (process.platform === 'darwin') return join(homeDir(env), 'Library', 'Caches', 'ms-playwright')
  return join(homeDir(env), '.cache', 'ms-playwright')
}

/** Profiles live outside our root on purpose: user data survives --uninstall. */
export function profilesDir(env = process.env) {
  return join(homeDir(env), '.diagram-design', 'profiles')
}

/** Resolve a user-supplied path against the agent's working directory. */
export function resolveUserPath(input) {
  const raw = input.trim().replace(/^['"]|['"]$/g, '')
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw)
}
