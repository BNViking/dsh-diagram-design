import { existsSync } from 'node:fs'
import path from 'node:path'
import { binDir } from './lib/paths.mjs'
import { registerCommands } from './lib/commands.mjs'
import { loadManifest, provision, readState, shouldRetryNow, skillPresent, statusLine } from './lib/provision.mjs'

export const inject = ['commands']

/**
 * Make `python3` resolve for every shell this process spawns.
 *
 * The upstream skill documents its scripts as `python3 …`, and on Windows that
 * name is a Microsoft Store stub that exits 9009. Prepending our own directory
 * shadows the stub for child processes without touching the user's PATH, the
 * registry, or a single byte of upstream.
 */
function prependShimToPath() {
  const dir = binDir()
  if (!existsSync(dir)) return
  const current = process.env.PATH ?? ''
  const parts = current.split(path.delimiter)
  if (parts.some(part => part && path.resolve(part) === path.resolve(dir))) return
  process.env.PATH = `${dir}${path.delimiter}${current}`
}

export function apply(ctx, config = {}) {
  const log = line => {
    try {
      ctx.logger?.info?.(`diagram-design: ${line}`)
    } catch {
      // Logging must never break activation.
    }
  }

  // The patch carries two switches. A typo there is a typo, not a new mode, so
  // it is reported and falls back — silently changing behaviour would be worse.
  // (A formal Config schema would need schemastery, which would make this bundle
  // depend on a package; it currently depends on nothing.)
  const autoProvision = typeof config.autoProvision === 'boolean' ? config.autoProvision : true
  if (config.autoProvision !== undefined && typeof config.autoProvision !== 'boolean') {
    log(`autoProvision must be true or false, got ${JSON.stringify(config.autoProvision)}; using true`)
  }
  const BROWSER_MODES = ['auto', 'skip']
  const browserMode = BROWSER_MODES.includes(config.browser) ? config.browser : 'auto'
  if (config.browser !== undefined && !BROWSER_MODES.includes(config.browser)) {
    log(`browser must be "auto" or "skip", got ${JSON.stringify(config.browser)}; using "auto"`)
  }
  const allowBrowser = browserMode !== 'skip'

  prependShimToPath()
  registerCommands(ctx, config)

  let status = { line: '' }
  // The prompt service may not be up yet when this plugin activates on a cold
  // start; reading it once through ctx.get() then silently skipped the hint.
  // ctx.inject runs this as soon as the service exists, and re-runs on restart.
  ctx.inject(['systemPrompt'], (inner) => {
    // One line of guidance is cheap and makes the inline layer reachable: the
    // model only pastes an SVG into a fence if it knows the fence is rendered.
    const HINT = 'diagram-design: чтобы показать диаграмму прямо в чате, вставь её <svg> в блок ```diagram; для Markdown и Obsidian есть /diagram-md.'
    inner.effect(() => inner.systemPrompt.context({
      name: 'diagram-design-provisioning',
      order: 900,
      text: () => (status.line ? `${status.line}\n${HINT}` : HINT),
    }))
  })

  const refresh = async () => {
    status = { line: statusLine(await readState()) }
  }
  void refresh()

  if (!autoProvision) {
    log('auto provisioning disabled by config')
    return
  }

  void (async () => {
    try {
      const manifest = await loadManifest()
      const state = await readState()
      const firstInstall = !skillPresent()
      if (!firstInstall && state?.commit === manifest.upstream.commit) {
        log(`up to date at ${manifest.upstream.commit.slice(0, 7)}`)
        return
      }
      if (!shouldRetryNow(state)) {
        log('a recent provisioning attempt failed; waiting before the next automatic retry')
        await refresh()
        return
      }
      log(firstInstall ? 'first install: provisioning in the background' : 'pin drift: re-provisioning')
      const result = await provision({ reason: 'activation', allowBrowser, log })
      for (const warning of result.warnings) log(`warning: ${warning}`)
      for (const error of result.errors) log(`error: ${error}`)
      prependShimToPath()
      await refresh()
      log(result.ok ? 'provisioning finished' : 'provisioning finished with errors')
    } catch (error) {
      log(`provisioning crashed: ${String(error?.message ?? error)}`)
      await refresh()
    }
  })()
}
