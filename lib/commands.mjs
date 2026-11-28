import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, sep } from 'node:path'
import { IMPORTERS } from './scripts.mjs'
import { packageVersion, profilesDir, resolveUserPath, scriptsDir, skillFile, skillDir, isWindows, rootDir } from './paths.mjs'
import { detectPython, pythonCommand, run } from './python.mjs'
import { provision, readState } from './provision.mjs'

const MAX_TEXT = 4000

let cached = null

let latestCache
/** Latest published version, asked at most once per process. Absent offline. */
async function latestOnRegistry() {
  if (latestCache !== undefined) return latestCache
  latestCache = null
  try {
    const response = await fetch('https://registry.npmjs.org/dsh-diagram-design/latest', {
      signal: AbortSignal.timeout(3000),
    })
    if (response.ok) latestCache = (await response.json()).version ?? null
  } catch {
    latestCache = null
  }
  return latestCache
}

/** Interpreter for upstream scripts: venv first, then the detected base Python. */
async function interpreter() {
  const state = await readState()
  if (state?.python?.venv && existsSync(state.python.venv)) return { command: state.python.venv, args: [] }
  if (cached) return cached
  const detected = await detectPython()
  cached = pythonCommand(detected)
  return cached
}

function clip(text, limit = MAX_TEXT) {
  const trimmed = String(text ?? '').trim()
  return trimmed.length > limit ? `${trimmed.slice(-limit)}\n… (обрезано)` : trimmed
}

/**
 * Whitespace split that honours double quotes, so a path like
 * "C:\Users\me\Obsidian Vault\assets" survives as one argument.
 */
function splitArgs(rawInput) {
  const tokens = []
  let current = ''
  let quoted = false
  for (const char of String(rawInput ?? '').trim()) {
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (!quoted && /\s/.test(char)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (current) tokens.push(current)
  return tokens
}

function fail(text) {
  return { kind: 'error', text }
}

function done(text) {
  return { kind: 'success', text: clip(text) }
}

async function ensureReady() {
  if (!existsSync(skillFile())) {
    return { error: 'Скилл ещё не установлен. Запусти /diagram-setup (это займёт до пары минут).' }
  }
  const py = await interpreter()
  if (!py) {
    return { error: 'Python не найден. Генерация диаграмм работает, но скрипты скилла — нет. Поставь Python 3.10+ или uv.' }
  }
  return { python: py }
}

async function runScript(py, script, args, timeoutMs = 300_000) {
  const file = join(scriptsDir(), script)
  if (!existsSync(file)) return { code: -1, stdout: '', stderr: `нет файла ${file}` }
  return run(py.command, [...py.args, file, ...args], { timeoutMs })
}

function reportResult(name, result) {
  const output = clip(result.stdout)
  if (result.code === 0) return done(output || `${name}: OK`)
  return fail(`${name}: код ${result.code}\n${clip(result.stderr || result.stdout, 1500)}`)
}

const OUTPUT_EXT = { png: '.png', pdf: '.pdf', svg: '.svg' }

/**
 * An upstream SVG carries a viewBox and no width/height. Inside an <img> embed —
 * which is what Obsidian and GitHub render — that means the browser's 300×150
 * default, so the diagram arrives tiny. Give the root element its intrinsic size.
 */
export function withIntrinsicSize(svg) {
  const box = String(svg).match(/viewBox\s*=\s*"0 0 ([\d.]+) ([\d.]+)"/i)
  if (!box) return svg
  const root = String(svg).match(/<svg\b[^>]*>/i)
  if (!root) return svg
  if (/\bwidth\s*=/.test(root[0]) || /\bheight\s*=/.test(root[0])) return svg
  const sized = root[0].replace(/<svg\b/i, `<svg width="${box[1]}" height="${box[2]}"`)
  return svg.replace(root[0], sized)
}

/**
 * Inline SVG in a Markdown note has to survive the viewer's sanitizer. The shipped
 * export carries one `<style>` block whose only job is an `@import` of Google Fonts
 * — an external resource a note should not depend on, and the usual reason a strict
 * viewer drops the whole element. No element relies on `var()` from that block.
 */
export function stripForInline(svg) {
  const cleaned = String(svg)
    .replace(/<\?xml[\s\S]*?\?>\s*/i, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // A blank line ends an HTML block in Markdown, and the rest of the SVG then
    // parses as text — which is exactly how an inline diagram turns into a wall of
    // markup. No blank lines may survive inside the element.
    .split(/\r?\n/)
    .map(line => line.replace(/\s+$/, ''))
    .filter(line => line.trim())
    .join('\n')
    .trim()
  // An intrinsic width is right for an <img> embed and wrong for an element in the
  // text: the SVG would take its pixel width and overflow the note column. With a
  // viewBox present, width:100% scales it and keeps the ratio.
  if (!/viewBox\s*=/i.test(cleaned)) return cleaned
  const root = cleaned.match(/<svg\b[^>]*>/i)
  if (!root) return cleaned
  const fluid = root[0]
    .replace(/\swidth\s*=\s*"[^"]*"/i, ' width="100%"')
    .replace(/\sheight\s*=\s*"[^"]*"/i, '')
  return cleaned.replace(root[0], fluid)
}

function baseNameOf(file, ext) {
  return file.replace(/\.html?$/i, '') + ext
}

// Directories that never hold project diagrams: build output, dependencies, our
// own install, and the artefacts of a test run (including deliberately broken
// fixtures, which are supposed to fail and would only add noise here).
const SCAN_SKIP = new Set(['node_modules', '.git', 'dist', '.dsh', 'render', 'export', 'cache', 'venv', 'skills', 'fixtures'])

function relativeToCwd(file) {
  const base = process.cwd()
  return file.startsWith(base) ? file.slice(base.length).replace(/^[\\/]/, '') || '.' : file
}

/** A diagram is an HTML file that carries the accessible-SVG contract. */
async function collectDiagrams(startDir, limit = 200) {
  const found = []
  const queue = [startDir]
  while (queue.length && found.length < limit) {
    const dir = queue.shift()
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SCAN_SKIP.has(entry.name)) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        queue.push(full)
        continue
      }
      if (!/\.html?$/i.test(entry.name)) continue
      const text = await readFile(full, 'utf8').catch(() => '')
      if (!text.includes('role="img"') || !text.includes('aria-labelledby')) continue
      const title = (text.match(/<title[^>]*>([^<]{1,140})<\/title>/i) ?? [])[1] ?? ''
      const info = await stat(full).catch(() => undefined)
      found.push({ path: full, title: title.trim(), size: info?.size ?? 0, mtime: info?.mtime })
    }
  }
  return found.sort((left, right) => left.path.localeCompare(right.path))
}

/** `--all` scans the project; a directory path scans itself; anything else is a file list. */
async function resolveTargets(tokens) {
  if (tokens.includes('--all')) {
    return { files: (await collectDiagrams(process.cwd())).map(item => item.path), scanned: true }
  }
  const paths = tokens.filter(token => !token.startsWith('--')).map(token => resolveUserPath(token))
  if (paths.length === 1) {
    const info = await stat(paths[0]).catch(() => undefined)
    if (info?.isDirectory()) {
      return { files: (await collectDiagrams(paths[0])).map(item => item.path), scanned: true }
    }
  }
  return { files: paths, scanned: false }
}

/** Same script over many files: a per-file verdict, then one summary line. */
async function runMany(py, script, files, label) {
  const lines = []
  let ok = 0
  let failed = 0
  for (const file of files) {
    const result = await runScript(py, script, [file], 180_000)
    const name = relativeToCwd(file)
    if (result.code === 0) {
      ok += 1
      lines.push(`OK   ${name}`)
    } else {
      failed += 1
      const detail = (result.stdout || result.stderr || '').trim().split(/\r?\n/).filter(Boolean).slice(0, 4)
      lines.push(`FAIL ${name}`, ...detail.map(line => `     ${line}`))
    }
  }
  lines.push('', `${label}: ${ok} ok, ${failed} с замечаниями`)
  return failed ? { kind: 'error', text: clip(lines.join('\n')) } : done(lines.join('\n'))
}

export function registerCommands(ctx, config = {}) {
  const register = definition => ctx.effect(() => ctx.commands.register(definition))

  register({
    name: 'diagram-setup',
    description: 'Установить/починить скилл diagram-design: скачать по пину, venv, браузер, проверки',
    async handler() {
      const result = await provision({ reason: 'command', allowBrowser: config.browser !== 'skip', log: () => {} })
      const lines = result.steps.map(item => `${item.name}: ${item.status}${item.detail ? ` — ${item.detail}` : ''}`)
      if (result.warnings.length) lines.push('', ...result.warnings.map(text => `⚠ ${text}`))
      if (!result.ok) return fail(clip(lines.join('\n')))
      return done(`${lines.join('\n')}\n\nГотово. PNG/PDF зависят от Playwright — см. /diagram-doctor.`)
    },
  })

  register({
    name: 'diagram-doctor',
    description: 'Показать состояние diagram-design: пин, python, playwright, браузер, проверки',
    async handler() {
      const state = await readState()
      const lines = [`root: ${rootDir()}`, `skill: ${existsSync(skillFile()) ? 'на месте' : 'ОТСУТСТВУЕТ'}`]
      // Version visibility: the manager's own refresh is the primary channel, this
      // line answers "what am I running" when the Plugins page is not open.
      const version = packageVersion()
      const latest = await latestOnRegistry()
      lines.push(`package: ${version}${
        latest === null ? ' (реестр недоступен)'
          : latest === version ? ' — последняя в реестре'
            : ` — в реестре ${latest}, можно обновить в плагинах`
      }`)
      if (!state) {
        lines.push('state.json: нет — провижининг ещё не запускался')
        return done(lines.join('\n'))
      }
      lines.push(
        `upstream: ${state.commit ?? '?'}${state.trustedSha === false ? ' (pin override)' : ''}`,
        `files: ${state.files ?? '?'}`,
        `python: ${state.python?.source ?? 'не найден'}${state.python?.venv ? ` → venv` : ''}`,
        `playwright: ${state.playwright?.version ?? 'нет'}`,
        `chromium: ${state.playwright?.chromium ?? 'нет'}`,
        `shim: ${state.shim?.path ?? (isWindows ? 'нет' : 'не нужен')}`,
        `checks: ${Object.entries(state.checks ?? {}).map(([key, value]) => `${key}=${value}`).join(', ') || 'нет'}`,
        `updated: ${state.updatedAt ?? '?'}`,
      )
      if (state.lastError) lines.push('', `последняя ошибка: ${state.lastError.message}`)

      const resolve = await run(isWindows ? 'where' : 'which', ['python3'], { timeoutMs: 15_000 })
      if (resolve.code === 0) lines.push(`python3 → ${resolve.stdout.trim().split(/\r?\n/)[0]}`)
      return done(lines.join('\n'))
    },
  })

  register({
    name: 'diagram-list',
    description: 'Найти диаграммы в проекте: путь, размер, дата, заголовок',
    input: { hint: '[dir]' },
    async handler({ rawInput }) {
      const dir = rawInput.trim() ? resolveUserPath(rawInput.trim()) : process.cwd()
      const files = await collectDiagrams(dir)
      if (!files.length) {
        return done(`Диаграмм не нашёл: ${dir}\nИщу HTML с role="img" и aria-labelledby.`)
      }
      const lines = [`каталог: ${dir}`, `диаграмм: ${files.length}`, '']
      for (const item of files) {
        const when = item.mtime ? item.mtime.toISOString().slice(0, 16).replace('T', ' ') : '?'
        lines.push(`${String(Math.round(item.size / 1024)).padStart(5)} KB  ${when}  ${relativeToCwd(item.path)}`)
        if (item.title) lines.push(`             ${item.title}`)
      }
      return done(lines.join('\n'))
    },
  })

  register({
    name: 'diagram-check',
    description: 'Самопроверка диаграмм (upstream self_check.py): файл, файлы, каталог или --all',
    input: { hint: '<file.html…> | <dir> | --all' },
    async handler({ rawInput }) {
      const tokens = splitArgs(rawInput)
      if (!tokens.length) return fail('Укажи файл: /diagram-check diagram.html — или --all по проекту')
      const ready = await ensureReady()
      if (ready.error) return fail(ready.error)
      const { files, scanned } = await resolveTargets(tokens)
      if (!files.length) return fail(scanned ? 'Диаграмм в проекте не нашёл.' : `Файл не найден: ${tokens[0]}`)
      return runMany(ready.python, 'self_check.py', files, 'self_check')
    },
  })

  register({
    name: 'diagram-verify',
    description: 'Проверить геометрию (upstream verify_geometry.py): файл, файлы, каталог или --all',
    input: { hint: '<file.html…> | <dir> | --all' },
    async handler({ rawInput }) {
      const tokens = splitArgs(rawInput)
      if (!tokens.length) return fail('Укажи файл: /diagram-verify diagram.html — или --all по проекту')
      const ready = await ensureReady()
      if (ready.error) return fail(ready.error)
      const { files, scanned } = await resolveTargets(tokens)
      if (!files.length) return fail(scanned ? 'Диаграмм в проекте не нашёл.' : `Файл не найден: ${tokens[0]}`)
      return runMany(ready.python, 'verify_geometry.py', files, 'verify_geometry')
    },
  })

  register({
    name: 'diagram-export',
    description: 'Экспорт диаграмм: SVG (по умолчанию), --png, --pdf; файл, несколько, каталог или --all',
    input: { hint: '<file.html…> | <dir> | --all [--png|--pdf] [--scale=N] [--system-fonts]' },
    async handler({ rawInput }) {
      const tokens = splitArgs(rawInput)
      const positional = []
      let all = false

      // Whitelist, not pass-through: handing an unknown flag to the upstream
      // script only produces "unrecognized arguments" far from the user's typo.
      let format = 'svg'
      let scale
      let pageSize
      const scriptFlags = []
      const unknown = []
      for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index]
        if (token === '--all') all = true
        else if (token === '--png') format = 'png'
        else if (token === '--pdf') format = 'pdf'
        else if (token === '--svg') format = 'svg'
        else if (token === '--system-fonts') scriptFlags.push({ format: 'svg', flag: '--system-fonts' })
        else if (token === '--full-page') scriptFlags.push({ format: 'pdf', flag: '--full-page' })
        else if (token.startsWith('--scale=')) scale = token.slice('--scale='.length)
        else if (token === '--scale') scale = tokens[(index += 1)]
        else if (token.startsWith('--page-size=')) pageSize = token.slice('--page-size='.length)
        else if (token === '--page-size') pageSize = tokens[(index += 1)]
        else if (token.startsWith('--')) unknown.push(token)
        else positional.push(token)
      }
      if (unknown.length) {
        return fail(`Неизвестный флаг: ${unknown.join(' ')}. Поддерживаю: --all --svg --png --pdf --scale=N --system-fonts --page-size=a4|a3|letter --full-page`)
      }

      const mismatched = scriptFlags.filter(item => item.format !== format)
      if (mismatched.length) {
        return fail(`Флаг ${mismatched.map(item => item.flag).join(', ')} работает только с --${mismatched[0].format}`)
      }
      if (scale !== undefined && format !== 'png') return fail('--scale работает только с --png')
      if (pageSize !== undefined && format !== 'pdf') return fail('--page-size работает только с --pdf')
      if (!positional.length && !all) return fail('Укажи файл: /diagram-export diagram.html [--png] — или --all')

      const ready = await ensureReady()
      if (ready.error) return fail(ready.error)

      const state = await readState()
      if (format !== 'svg' && (!state?.playwright?.version || state.playwright?.chromium === 'missing')) {
        return fail('Для PNG/PDF нужен Playwright с браузером. Запусти /diagram-setup — он доставит недостающее.')
      }

      const { files, scanned } = await resolveTargets(all ? ['--all'] : positional)
      if (!files.length) return fail(scanned ? 'Диаграмм в проекте не нашёл.' : 'Файлы не найдены.')

      const flags = scriptFlags.map(item => item.flag)
      const extra = pageSize === undefined ? [] : ['--page-size', pageSize]
      const script = format === 'png' ? 'export_png.py' : format === 'pdf' ? 'export_pdf.py' : 'export_svg.py'

      const lines = []
      let ok = 0
      let failed = 0
      for (const source of files) {
        const output = baseNameOf(source, OUTPUT_EXT[format])
        const args = format === 'png'
          ? [source, output, scale ?? '2', ...flags]
          : [source, output, ...extra, ...flags]
        const result = await runScript(ready.python, script, args, format === 'svg' ? 240_000 : 300_000)
        if (result.code !== 0) {
          failed += 1
          const detail = (result.stderr || result.stdout || '').trim().split(/\r?\n/)[0]
          lines.push(`FAIL ${relativeToCwd(source)}${detail ? `: ${detail}` : ''}`)
          continue
        }
        ok += 1
        const info = await stat(output).catch(() => undefined)
        lines.push(`OK   ${relativeToCwd(output)}${info ? ` (${info.size} байт)` : ''}`)
      }
      lines.push('', `${script}: ${ok} ok, ${failed} с ошибками`)
      return failed ? { kind: 'error', text: clip(lines.join('\n')) } : done(lines.join('\n'))
    },
  })

  register({
    name: 'diagram-md',
    description: 'Сделать Markdown для диаграмм: сайдкар SVG + ссылка; --obsidian → ![[…]], --inline → SVG в тексте',
    input: { hint: '<file.html…> | <dir> | --all [--obsidian | --inline]' },
    async handler({ rawInput }) {
      const tokens = splitArgs(rawInput)
      const KNOWN = ['--all', '--obsidian', '--inline', '--out']
      const flags = new Set()
      const targets = []
      let outDir
      for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index]
        if (token.startsWith('--out=')) {
          outDir = token.slice('--out='.length)
          flags.add('--out')
        } else if (token === '--out') {
          outDir = tokens[(index += 1)]
          flags.add('--out')
        } else if (token.startsWith('--')) {
          flags.add(token)
        } else {
          targets.push(token)
        }
      }
      const unknown = [...flags].filter(flag => !KNOWN.includes(flag))
      if (unknown.length) return fail(`Неизвестный флаг: ${unknown.join(' ')}. Поддерживаю: ${KNOWN.join(' ')}`)
      if (!targets.length && !flags.has('--all')) {
        return fail('Укажи файл: /diagram-md diagram.html [--obsidian|--inline] [--out dir] — или --all')
      }
      if (flags.has('--out') && !outDir) return fail('--out требует папку: /diagram-md diagram.html --out assets')

      const ready = await ensureReady()
      if (ready.error) return fail(ready.error)
      const { files, scanned } = await resolveTargets(flags.has('--all') ? ['--all'] : targets)
      if (!files.length) return fail(scanned ? 'Диаграмм в проекте не нашёл.' : 'Файлы не найдены.')

      // --out is where the IMAGE goes (a vault keeps pictures in assets/); the note
      // stays beside its source, because a note is an authoring artefact, not build
      // output. The link between them is computed, never guessed.
      const destination = outDir === undefined ? undefined : resolveUserPath(outDir)
      if (destination) await mkdir(destination, { recursive: true })
      const plan = files.map(source => {
        const stem = source.split(/[\\/]/).pop().replace(/\.html?$/i, '')
        const svgPath = join(destination ?? dirname(source), `${stem}.svg`)
        const mdPath = join(dirname(source), `${stem}.md`)
        const link = relative(dirname(mdPath), svgPath).split(sep).join('/')
        return { source, stem, svgPath, mdPath, link }
      })
      const taken = new Map()
      const clashes = []
      for (const item of plan) {
        const key = item.svgPath.toLowerCase()
        if (taken.has(key)) clashes.push(`${taken.get(key)} и ${item.source}`)
        else taken.set(key, item.source)
      }
      if (clashes.length) {
        return fail(`В одну папку попали бы файлы с одинаковым именем: ${clashes.join('; ')}. Переименуйте их или разделите по папкам.`)
      }

      // Obsidian renders neither a fenced block nor an .html file as a picture, so a
      // diagram reaches a note as an image file or as inline SVG — nothing else works.
      const lines = []
      let ok = 0
      let failed = 0
      for (const { source, stem, svgPath, mdPath, link } of plan) {
        const exported = await runScript(ready.python, 'export_svg.py', [source, svgPath], 240_000)
        if (exported.code !== 0) {
          failed += 1
          const detail = (exported.stderr || exported.stdout || '').trim().split(/\r?\n/)[0]
          lines.push(`FAIL ${relativeToCwd(source)}${detail ? `: ${detail}` : ''}`)
          continue
        }
        const raw = await readFile(svgPath, 'utf8').catch(() => '')
        if (!raw.includes('<svg')) {
          failed += 1
          lines.push(`FAIL ${relativeToCwd(source)}: пустой SVG`)
          continue
        }
        // The sidecar is what a note embeds, so it carries a real intrinsic size.
        const svg = withIntrinsicSize(raw)
        if (svg !== raw) await writeFile(svgPath, svg, 'utf8')
        const title = (svg.match(/<title[^>]*>([^<]{1,140})<\/title>/i) ?? [])[1]?.trim() || stem
        const body = flags.has('--inline')
          ? `${title}\n\n${stripForInline(svg)}\n`
          : flags.has('--obsidian')
            ? `# ${title}\n\n![[${stem}.svg]]\n`
            : `# ${title}\n\n![${title}](${link})\n`
        await writeFile(mdPath, body, 'utf8')
        ok += 1
        lines.push(`OK   ${relativeToCwd(mdPath)}${flags.has('--inline') ? ' — SVG внутри' : ` + ${stem}.svg`}`)
      }
      lines.push('', `diagram-md: ${ok} ok, ${failed} с ошибками`)
      return failed ? { kind: 'error', text: clip(lines.join('\n')) } : done(lines.join('\n'))
    },
  })

  register({
    name: 'diagram-import',
    description: 'Разобрать draw.io / Mermaid / Excalidraw / PlantUML в IR для перерисовки',
    input: { hint: '<file.(mmd|drawio|excalidraw|puml)>' },
    async handler({ rawInput }) {
      const target = rawInput.trim()
      if (!target) return fail('Укажи файл: /diagram-import diagram.mmd')
      const source = resolveUserPath(target)
      const script = IMPORTERS[extname(source).toLowerCase()]
      if (!script) {
        return fail(`Не знаю такое расширение. Поддерживаю: ${Object.keys(IMPORTERS).join(' ')}`)
      }
      const ready = await ensureReady()
      if (ready.error) return fail(ready.error)
      const result = await runScript(ready.python, script, [source], 180_000)
      return reportResult(script, result)
    },
  })

  register({
    name: 'diagram-profile',
    description: 'Профили бренда: list — показать, use <slug> — выбрать для текущего проекта',
    input: { hint: '[list|use <slug>]' },
    async handler({ rawInput }) {
      const dir = profilesDir()
      const [action = 'list', arg] = splitArgs(rawInput)
      const files = await readdir(dir).catch(() => [])
      const slugs = files.filter(name => name.endsWith('.md')).map(name => name.slice(0, -3))

      if (action === 'list' || !action) {
        const marker = await readFile(join(process.cwd(), '.diagram-design'), 'utf8').catch(() => undefined)
        const lines = [`каталог: ${dir}`, slugs.length ? `профили: ${slugs.join(', ')}` : 'профилей нет']
        if (marker) lines.push(`маркер проекта: ${marker.trim().replace(/\s+/g, ' ')}`)
        return done(lines.join('\n'))
      }

      if (action === 'use') {
        if (!arg) return fail('Укажи slug: /diagram-profile use acme')
        if (!slugs.includes(arg)) {
          return fail(`Профиля «${arg}» нет. Доступны: ${slugs.join(', ') || '— (ни одного)'}`)
        }
        const marker = join(process.cwd(), '.diagram-design')
        await mkdir(process.cwd(), { recursive: true })
        await writeFile(marker, `profile: ${arg}\n`, 'utf8')
        return done(`Профиль «${arg}» выбран для ${process.cwd()}\nмаркер: ${marker}`)
      }

      return fail(`Неизвестное действие «${action}». Использую: list, use <slug>`)
    },
  })
}

export { skillDir }
