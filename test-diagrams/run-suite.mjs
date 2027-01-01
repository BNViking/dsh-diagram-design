#!/usr/bin/env node
/**
 * End-to-end test suite for the diagram-design skill as installed by this bundle.
 *
 * It exercises the real upstream scripts, not reimplementations:
 *   self_check.py · verify_geometry.py · export_svg/png/pdf.py · *_extract.py
 *
 * Deliberately includes negative fixtures: a checker that never fails proves
 * nothing, so the suite demands failures where failures are correct.
 *
 * Usage: node test-diagrams/run-suite.mjs [--no-render] [--json]
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

import { run } from '../lib/python.mjs'
import { scriptsDir, skillDir, venvPython } from '../lib/paths.mjs'
import { registerCommands } from '../lib/commands.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const ASSETS = join(skillDir(), 'assets')
const RENDER = join(here, 'render')
const exportDir = join(here, 'export')
const FIXTURES = join(here, 'fixtures')
const argv = process.argv.slice(2)
const noRender = argv.includes('--no-render')
const reuseRender = argv.includes('--reuse-render')
const asJson = argv.includes('--json')

const py = venvPython()
const results = []
const notes = []

const record = (group, id, pass, detail = '') => {
  results.push({ group, id, pass, detail })
  const mark = pass ? 'ok  ' : 'FAIL'
  console.log(`${mark} ${group} · ${id}${detail ? ` — ${detail}` : ''}`)
}

const tail = (text, limit = 400) => {
  const lines = String(text ?? '').trim().split(/\r?\n/).filter(Boolean)
  const text2 = lines.slice(-3).join(' | ')
  return text2.length > limit ? `${text2.slice(-limit)}…` : text2
}

async function callScript(script, args, timeoutMs = 180_000) {
  return run(py, [join(scriptsDir(), script), ...args], { timeoutMs })
}

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------
const html = (await readdir(ASSETS)).filter(name => name.endsWith('.html')).sort()
const examples = html.filter(name => name.startsWith('example-'))
const nonExamples = html.filter(name => !name.startsWith('example-'))
const VARIANT = /-(dark|full|terminal|consultant|oauth|oauth-dark|oauth-full|animated)$/
const baseOf = name => basename(name, '.html').replace(/^example-/, '').replace(VARIANT, '')
const families = [...new Set(examples.map(baseOf))].sort()

// ---------------------------------------------------------------------------
// 1. Accessible-SVG contract on every shipped diagram
// ---------------------------------------------------------------------------
const BATCH = 20
// Two shipped pages are not diagrams: the icon gallery is decorative (every SVG
// is aria-hidden) and index.html is a catalogue. self_check is right to reject
// them, so the expectation there is "must fail".
const NOT_A_DIAGRAM = new Set(['icons.html', 'index.html'])
for (let index = 0; index < html.length; index += BATCH) {
  const batch = html.slice(index, index + BATCH)
  const result = await callScript('self_check.py', batch.map(name => join(ASSETS, name)), 300_000)
  for (const name of batch) {
    const ok = result.stdout.includes(`OK ${join(ASSETS, name)}`) || result.stdout.includes(`OK ${name}`)
    if (NOT_A_DIAGRAM.has(name)) {
      record('self_check', name, !ok, 'не диаграмма — отклонён, как и должен')
    } else {
      record('self_check', name, ok, ok ? '' : tail(result.stderr || result.stdout))
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Geometry gate over every shipped asset (one upstream invocation)
// ---------------------------------------------------------------------------
const geometry = await callScript('verify_geometry.py', ['--all'], 300_000)
const geometrySummary = (geometry.stdout.match(/Summary:.*/i) ?? ['(no summary)'])[0].trim()
const geometryClean = /0 finding/i.test(geometrySummary)
record('verify_geometry', '--all', geometryClean, geometrySummary)
if (!geometryClean) notes.push(`verify_geometry --all: ${geometrySummary}`)

// ---------------------------------------------------------------------------
// 3. Render every shipped diagram (this is what proves "all types render")
// ---------------------------------------------------------------------------
if (!noRender) {
  if (!reuseRender) await rm(RENDER, { recursive: true, force: true })
  await mkdir(RENDER, { recursive: true })

  const pool = async (items, limit, worker) => {
    let cursor = 0
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const item = items[cursor]
        cursor += 1
        await worker(item)
      }
    })
    await Promise.all(runners)
  }

  await pool(examples, 3, async name => {
    const slug = basename(name, '.html')
    const out = join(RENDER, `${slug}.png`)
    if (reuseRender && existsSync(out)) {
      const cached = await stat(out)
      if (cached.size > 1000) {
        record('render', name, true, `${Math.round(cached.size / 1024)} KB (из прошлого прогона)`)
        return
      }
    }
    const result = await callScript('export_png.py', [join(ASSETS, name), out, '1'], 240_000)
    const info = await stat(out).catch(() => undefined)
    const ok = result.code === 0 && info !== undefined && info.size > 1000
    record('render', name, ok, ok ? `${Math.round(info.size / 1024)} KB` : tail(result.stderr || result.stdout))
  })
}

// ---------------------------------------------------------------------------
// 3b. Variant and mode handling that the sweep above does not single out
// ---------------------------------------------------------------------------
const offlineCheck = await callScript('self_check.py', [join(ASSETS, 'example-flowchart.html'), '--offline'], 120_000)
record('modes', 'self_check --offline rejects a Google Fonts dependency', offlineCheck.code !== 0,
  offlineCheck.code !== 0 ? 'отклонён, как и должен' : 'ПРОПУСТИЛ сетевой шрифт')

const fullPagePdf = join(exportDir, 'full-page.pdf')
const fullPage = await callScript('export_pdf.py', [join(ASSETS, 'example-architecture-full.html'), fullPagePdf, '--full-page'], 300_000)
const fullPageInfo = await stat(fullPagePdf).catch(() => undefined)
record('modes', 'pdf --full-page keeps the editorial wrapper', fullPage.code === 0 && fullPageInfo !== undefined,
  fullPageInfo ? `${Math.round(fullPageInfo.size / 1024)} KB` : tail(fullPage.stderr))

const darkSvg = join(exportDir, 'sequence-dark.svg')
const darkPng = join(exportDir, 'sequence-dark.png')
const darkSvgRun = await callScript('export_svg.py', [join(ASSETS, 'example-sequence-dark.html'), darkSvg], 240_000)
const darkPngRun = await callScript('export_png.py', [join(ASSETS, 'example-sequence-dark.html'), darkPng, '1'], 240_000)
const darkSvgInfo = await stat(darkSvg).catch(() => undefined)
const darkPngInfo = await stat(darkPng).catch(() => undefined)
record('modes', 'dark variant exports to SVG and PNG',
  darkSvgRun.code === 0 && darkPngRun.code === 0 && darkSvgInfo !== undefined && darkPngInfo !== undefined,
  `${Math.round((darkSvgInfo?.size ?? 0) / 1024)} KB svg, ${Math.round((darkPngInfo?.size ?? 0) / 1024)} KB png`)

// ---------------------------------------------------------------------------
// 3c. Type coverage: every documented type must have a shipped example
// ---------------------------------------------------------------------------
const REFERENCES = join(skillDir(), 'references')
const typeRefs = (await readdir(REFERENCES))
  .filter(name => /^type-.*\.md$/.test(name))
  .map(name => name.replace(/^type-/, '').replace(/\.md$/, ''))
const exampleSlugs = new Set(examples.map(baseOf))
const covered = typeRefs.filter(type => exampleSlugs.has(type) || examples.some(name => name.startsWith(`example-${type}`)))
const uncovered = typeRefs.filter(type => !covered.includes(type))
record('coverage', 'documented types have a shipped example', uncovered.length === 0,
  `${covered.length}/${typeRefs.length}${uncovered.length ? ` · нет примера: ${uncovered.join(', ')}` : ''}`)

// ---------------------------------------------------------------------------
// 4. Export matrix: SVG, PNG at two scales, PDF, offline fonts
// ---------------------------------------------------------------------------
const sample = join(ASSETS, 'example-architecture.html')
await mkdir(exportDir, { recursive: true })

/** PNG width straight from the IHDR chunk, so `--scale` is verified, not assumed. */
async function pngWidth(file) {
  const bytes = await readFile(file)
  if (bytes.length < 24 || bytes.toString('latin1', 1, 4) !== 'PNG') return undefined
  return bytes.readUInt32BE(16)
}

const exportCases = [
  { label: 'svg', script: 'export_svg.py', out: 'architecture.svg', args: [] },
  { label: 'svg --system-fonts', script: 'export_svg.py', out: 'architecture-system.svg', args: ['--system-fonts'], offline: true },
  { label: 'png scale 1', script: 'export_png.py', out: 'architecture-1x.png', args: ['1'], width: 1000 },
  { label: 'png scale 2', script: 'export_png.py', out: 'architecture-2x.png', args: ['2'], width: 2000 },
  { label: 'pdf viewBox', script: 'export_pdf.py', out: 'architecture.pdf', args: [] },
  { label: 'pdf a4', script: 'export_pdf.py', out: 'architecture-a4.pdf', args: ['--page-size', 'a4'] },
]

for (const testCase of exportCases) {
  const target = join(exportDir, testCase.out)
  const result = await callScript(testCase.script, [sample, target, ...testCase.args], 300_000)
  const info = await stat(target).catch(() => undefined)
  let ok = result.code === 0 && info !== undefined && info.size > 200
  const details = []
  if (ok) details.push(`${Math.round(info.size / 1024)} KB`)
  if (ok && testCase.offline) {
    const body = await readFile(target, 'utf8')
    const offline = !body.includes('fonts.googleapis.com')
    if (!offline) ok = false
    details.push(offline ? 'без сетевых шрифтов' : 'всё ещё тянет Google Fonts')
  }
  if (ok && testCase.width !== undefined) {
    const actual = await pngWidth(target)
    if (actual !== testCase.width) ok = false
    details.push(`${actual}px шириной (ожидалось ${testCase.width})`)
  }
  if (!ok && !details.length) details.push(tail(result.stderr || result.stdout))
  record('export', testCase.label, ok, details.join(', '))
}

// ---------------------------------------------------------------------------
// 5. Import extractors on real fixtures
// ---------------------------------------------------------------------------
const imports = [
  ['mermaid', 'simple.mmd', 'mermaid_extract.py'],
  ['drawio', 'simple.drawio', 'drawio_extract.py'],
  ['excalidraw', 'simple.excalidraw', 'excalidraw_extract.py'],
  ['plantuml', 'simple.puml', 'plantuml_extract.py'],
]

/** Every extractor has its own JSON shape; count the arrays wherever they sit. */
function countIr(value, totals = { nodes: 0, edges: 0 }) {
  if (Array.isArray(value)) {
    for (const item of value) countIr(item, totals)
    return totals
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (Array.isArray(item)) {
        if (key === 'nodes') totals.nodes += item.length
        else if (key === 'edges' || key === 'connections' || key === 'links') totals.edges += item.length
        else countIr(item, totals)
      } else {
        countIr(item, totals)
      }
    }
  }
  return totals
}

for (const [label, fixture, script] of imports) {
  const result = await callScript(script, [join(FIXTURES, fixture), '--json'], 120_000)
  let parsed
  try {
    parsed = JSON.parse(result.stdout)
  } catch {
    parsed = undefined
  }
  const totals = parsed === undefined ? undefined : countIr(parsed)
  const ok = result.code === 0 && totals !== undefined && totals.nodes > 0
  record('import', `${label} (${fixture})`, ok,
    totals ? `nodes=${totals.nodes} edges=${totals.edges}` : tail(result.stderr || result.stdout, 200))
}

// ---------------------------------------------------------------------------
// 6. Negative tests: these MUST fail
// ---------------------------------------------------------------------------
const broken = await callScript('self_check.py', [join(FIXTURES, 'broken-no-title.html')], 120_000)
record('negative', 'self_check rejects missing accessible contract', broken.code !== 0, `exit=${broken.code} ${tail(broken.stdout || broken.stderr, 160)}`)

const badGeometry = await callScript('verify_geometry.py', [join(FIXTURES, 'bad-geometry.html')], 120_000)
const badSummary = (badGeometry.stdout.match(/Summary:.*/i) ?? ['(no summary)'])[0].trim()
record('negative', 'verify_geometry flags off-grid + diagonal', !/0 finding/i.test(badSummary), badSummary)

const wrongImporter = await callScript('mermaid_extract.py', [join(FIXTURES, 'broken-no-title.html')], 120_000)
record('negative', 'mermaid extractor rejects HTML input', wrongImporter.code !== 0, `exit=${wrongImporter.code}`)

const missingFile = await callScript('export_png.py', [join(FIXTURES, 'does-not-exist.html'), join(exportDir, 'x.png'), '1'], 120_000)
record('negative', 'export fails loudly on a missing source', missingFile.code !== 0, `exit=${missingFile.code}`)

// ---------------------------------------------------------------------------
// 7. Report
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 6b. Command handlers: registered definitions invoked with a stub context.
// This is the only way to exercise /diagram-* without a human typing them.
// ---------------------------------------------------------------------------
{
  const definitions = []
  const stub = {
    effect: callback => { callback(); return () => {} },
    commands: { register: definition => { definitions.push(definition); return () => {} } },
    get: () => undefined,
    logger: { info() {}, warn() {} },
  }
  registerCommands(stub, {})

  const invoke = async (name, rawInput = '') => {
    const definition = definitions.find(item => item.name === name)
    if (!definition) return undefined
    return definition.handler({
      commandId: 'test',
      agent: { id: 'stub' },
      rawInput,
      attachments: [],
      signal: new AbortController().signal,
    })
  }

  const EXPECTED = ['diagram-setup', 'diagram-doctor', 'diagram-list', 'diagram-check', 'diagram-verify',
    'diagram-export', 'diagram-md', 'diagram-import', 'diagram-profile']
  record('commands', 'registers every documented command', EXPECTED.every(name => definitions.some(item => item.name === name)),
    definitions.map(item => `/${item.name}`).join(' '))

  const doctor = await invoke('diagram-doctor')
  record('commands', '/diagram-doctor reports state', doctor?.kind === 'success' && /upstream:/.test(doctor.text ?? ''),
    tail(doctor?.text ?? '', 120))
  record('commands', '/diagram-doctor reports the package version',
    /package: \d+\.\d+\.\d+/.test(doctor?.text ?? ''),
    (doctor?.text ?? '').split('\n').find(line => line.startsWith('package:')) ?? 'нет строки')

  const check = await invoke('diagram-check', join(ASSETS, 'example-flowchart.html'))
  record('commands', '/diagram-check runs self_check', check?.kind === 'success' && /OK/.test(check.text ?? ''),
    tail(check?.text ?? '', 120))

  const verify = await invoke('diagram-verify', join(ASSETS, 'example-flowchart.html'))
  record('commands', '/diagram-verify runs verify_geometry', verify?.kind === 'success',
    tail(verify?.text ?? '', 120))

  const exportTarget = join(exportDir, 'via-command.svg')
  const exported = await invoke('diagram-export', `${join(ASSETS, 'example-flowchart.html')} --svg`)
  const exportedInfo = await stat(join(ASSETS, 'example-flowchart.svg')).catch(() => undefined)
  record('commands', '/diagram-export produces a file', exported?.kind === 'success' && exportedInfo !== undefined,
    exportedInfo ? `${Math.round(exportedInfo.size / 1024)} KB рядом с исходником` : tail(exported?.text ?? '', 120))
  if (exportedInfo) await rm(join(ASSETS, 'example-flowchart.svg'), { force: true })
  void exportTarget

  const imported = await invoke('diagram-import', join(FIXTURES, 'simple.mmd'))
  record('commands', '/diagram-import routes by extension', imported?.kind === 'success',
    tail(imported?.text ?? '', 120))

  const profile = await invoke('diagram-profile', 'list')
  record('commands', '/diagram-profile list answers', profile?.kind === 'success' && /каталог:/.test(profile.text ?? ''),
    tail(profile?.text ?? '', 120))

  const noArg = await invoke('diagram-check', '')
  record('commands', '/diagram-check without a file is an error', noArg?.kind === 'error', tail(noArg?.text ?? '', 120))

  const badExt = await invoke('diagram-import', join(FIXTURES, 'broken-no-title.html'))
  record('commands', '/diagram-import rejects an unknown extension', badExt?.kind === 'error', tail(badExt?.text ?? '', 120))

  const unknownExport = await invoke('diagram-export', join(FIXTURES, 'missing-target.html'))
  record('commands', '/diagram-export fails on a missing file', unknownExport?.kind === 'error',
    tail(unknownExport?.text ?? '', 120))

  // New in 1.1.0: work on a project, not a single file.
  const listed = await invoke('diagram-list', 'test-diagrams')
  record('commands', '/diagram-list finds diagrams in a directory',
    listed?.kind === 'success' && /диаграмм: [1-9]/.test(listed.text ?? ''), tail(listed?.text ?? '', 160))

  const verifyDir = await invoke('diagram-verify', 'test-diagrams')
  record('commands', '/diagram-verify accepts a directory',
    verifyDir?.kind === 'success' && /verify_geometry: \d+ ok/.test(verifyDir.text ?? ''), tail(verifyDir?.text ?? '', 160))

  const checkAll = await invoke('diagram-check', '--all')
  record('commands', '/diagram-check --all skips non-diagram HTML',
    checkAll?.kind === 'success' && !/broken-no-title/.test(checkAll.text ?? ''), tail(checkAll?.text ?? '', 160))

  const exportAll = await invoke('diagram-export', '--all --svg')
  const written = (await readdir(here)).filter(name => name.endsWith('.svg'))
  record('commands', '/diagram-export --all writes one file per diagram',
    exportAll?.kind === 'success' && written.length >= 3, `${written.length} файлов`)
  for (const name of written) await rm(join(here, name), { force: true })

  // Markdown for Obsidian: an embed by default, inline SVG on request.
  const viking = join(here, 'viking-flowchart.html')
  const mdPath = join(here, 'viking-flowchart.md')
  const svgPath = join(here, 'viking-flowchart.svg')

  const embed = await invoke('diagram-md', `${viking} --obsidian`)
  const embedText = await readFile(mdPath, 'utf8').catch(() => '')
  record('commands', '/diagram-md --obsidian writes an embed plus the svg',
    embed?.kind === 'success' && embedText.includes('![[viking-flowchart.svg]]'), tail(embedText, 80))

  // An <img> embed needs an intrinsic size, or the browser shows it at 300×150.
  const sidecar = await readFile(svgPath, 'utf8').catch(() => '')
  record('commands', '/diagram-md gives the svg its intrinsic size',
    /<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(sidecar), (sidecar.match(/<svg[^>]*>/) ?? [''])[0].slice(0, 90))

  const inline = await invoke('diagram-md', `${viking} --inline`)
  const inlineText = await readFile(mdPath, 'utf8').catch(() => '')
  record('commands', '/diagram-md --inline puts the svg into the note',
    inline?.kind === 'success' && inlineText.includes('<svg') && inlineText.includes('</svg>'),
    `${Math.round(inlineText.length / 1024)} KB заметки`)
  record('commands', '/diagram-md --inline drops the style block and the font import',
    !inlineText.includes('<style') && !inlineText.includes('googleapis'),
    inlineText.includes('googleapis') ? 'импорт остался' : 'внешних ссылок нет')
  // A blank line *between* the title and the element is fine and required; one
  // *inside* the element ends the Markdown HTML block and spills the rest as text.
  const element = inlineText.slice(inlineText.indexOf('<svg'), inlineText.lastIndexOf('</svg>'))
  const inlineRoot = element.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  record('commands', '/diagram-md --inline leaves no blank line inside the element',
    element.length > 0 && !/\n[ \t]*\n/.test(element),
    /\n[ \t]*\n/.test(element) ? 'пустая строка внутри' : `${element.split('\n').length} строк без разрывов`)
  record('commands', '/diagram-md --inline scales to the note width',
    /width="100%"/.test(inlineRoot) && !/height="/.test(inlineRoot),
    inlineRoot.slice(0, 80))

  const plain = await invoke('diagram-md', viking)
  const plainText = await readFile(mdPath, 'utf8').catch(() => '')
  record('commands', '/diagram-md defaults to a portable image link',
    plain?.kind === 'success' && plainText.includes('![', ) && plainText.includes('](viking-flowchart.svg)'),
    tail(plainText.split('\n')[2] ?? '', 80))

  await rm(mdPath, { force: true })
  await rm(svgPath, { force: true })

  // --out: the image goes to the folder, the note stays with its source, and the
  // link between them is relative (that is what a vault needs).
  const outDir = join(here, 'out-test')
  const toFolder = await invoke('diagram-md', `${viking} --obsidian --out ${outDir}`)
  const outMd = await readFile(mdPath, 'utf8').catch(() => '')
  const outSvg = await stat(join(outDir, 'viking-flowchart.svg')).catch(() => undefined)
  record('commands', '/diagram-md --out sends the image to the folder, not the note',
    toFolder?.kind === 'success' && outMd.includes('![[viking-flowchart.svg]]') && outSvg !== undefined
      && !existsSync(join(outDir, 'viking-flowchart.md')),
    outSvg ? 'заметка рядом с исходником, svg в папке' : 'svg не создан')
  await rm(mdPath, { force: true })
  await rm(outDir, { recursive: true, force: true })

  // A vault path contains spaces, so the argument parser must honour quotes.
  const spacedOut = join(here, 'out test dir')
  const spaced = await invoke('diagram-md', `${viking} --obsidian --out "${spacedOut}"`)
  const spacedMd = await readFile(mdPath, 'utf8').catch(() => '')
  const spacedSvg = await stat(join(spacedOut, 'viking-flowchart.svg')).catch(() => undefined)
  record('commands', '/diagram-md accepts a quoted path with a space',
    spaced?.kind === 'success' && spacedMd.includes('[[viking-flowchart.svg]]') && spacedSvg !== undefined,
    spaced?.kind === 'success' ? 'папка с пробелом отработала' : tail(spaced?.text ?? '', 90))
  await rm(mdPath, { force: true })
  await rm(spacedOut, { recursive: true, force: true })
}

// ---------------------------------------------------------------------------
// 6c. Client half: the fence layer, loaded exactly as the page loads it.
// The module is not an ES module — it registers into window.__ModuleLoader__ —
// so it runs in a vm context with a stub loader and a stub React.
// ---------------------------------------------------------------------------
{
  const source = await readFile(join(here, '..', 'client.js'), 'utf8')
  // Strict on purpose: the plugin-side React table is not guaranteed to expose
  // hooks, and a layer that throws is silently replaced by its own code block.
  // Reaching for anything but createElement fails here instead of in the page.
  const fakeReact = new Proxy({
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  }, {
    get(target, property) {
      if (property in target) return target[property]
      throw new Error(`the client half must not use React.${String(property)}`)
    },
  })
  let factory
  const sandbox = { window: { __ModuleLoader__: { load: registration => { factory = registration.factory } } } }
  runInNewContext(source, sandbox)

  record('client', 'registers a loader factory', typeof factory === 'function')
  const app = factory(name => {
    if (name === 'react') return fakeReact
    throw new Error(`unexpected require(${name})`)
  })
  const registered = []
  const fakeCtx = {
    slots: {
      inject: (slotName, callback) => callback(),
      register: (options, component) => {
        registered.push({ options, component })
        return () => {}
      },
    },
  }
  app.inject.forEach(name => { if (name !== 'slots') throw new Error(`unexpected inject ${name}`) })
  app.apply(fakeCtx)

  const entry = registered[0]
  record('client', 'occupies the fence slot for the diagram key',
    entry?.options?.name === 'conversation.chat.markdown.fence' && entry?.options?.key === 'diagram',
    `${entry?.options?.name} · key=${entry?.options?.key} · order=${entry?.options?.order}`)

  const render = props => entry.component({ streaming: false, children: 'CODE', ...props })
  const safe = render({ code: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>' })
  record('client', 'a safe svg becomes a figure', safe?.type === 'figure', safe?.type ?? 'нет')
  record('client', 'the code block is replaced, not nested twice',
    safe?.type === 'figure' && safe.children.every(child => child?.type !== 'CODE'))

  const partial = render({ streaming: true, code: '<svg viewBox="0 0 10 10"><rect' })
  record('client', 'a partly streamed fence keeps the code block', partial === 'CODE')
  const closedMidStream = render({ streaming: true, code: '<svg viewBox="0 0 10 10"></svg>' })
  record('client', 'a closed svg renders even mid-stream', closedMidStream?.type === 'figure')

  const scripted = render({ code: '<svg><script>alert(1)</script></svg>' })
  record('client', 'a script body falls back to code', scripted === 'CODE')
  const handlery = render({ code: '<svg><rect onload="x()"/></svg>' })
  record('client', 'an event handler falls back to code', handlery === 'CODE')
  const remote = render({ code: '<svg><image href="https://example.com/a.png"/></svg>' })
  record('client', 'an external image falls back to code', remote === 'CODE')
  const fragment = render({ code: '<svg><use xlink:href="#local"/></svg>' })
  record('client', 'a local reference still renders', fragment?.type === 'figure')
}

// ---------------------------------------------------------------------------
// 6d. Host half: the prompt hint must go through ctx.inject, not a one-time
// ctx.get at apply time — on a cold start the service may not exist yet.
// ---------------------------------------------------------------------------
{
  const { apply } = await import(pathToFileURL(join(here, '..', 'index.js')).href)
  const injected = []
  const registeredCommands = []
  const fakeCtx = {
    commands: { register: definition => { registeredCommands.push(definition.name); return () => {} } },
    effect: callback => {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    inject: (deps, callback) => { injected.push({ deps, callback }) },
    get: name => { throw new Error(`apply read optional service ${name} at load time`) },
    logger: { info() {}, warn() {} },
  }
  apply(fakeCtx, { autoProvision: false })

  record('host', 'apply registers every command', registeredCommands.length === 9,
    `${registeredCommands.length} команд, включая /diagram-doctor: ${registeredCommands.includes('diagram-doctor')}`)
  const promptInjection = injected.find(item => item.deps?.includes('systemPrompt'))
  record('host', 'the prompt hint waits for systemPrompt instead of reading it once', Boolean(promptInjection))

  let context = null
  promptInjection?.callback({
    systemPrompt: { context: value => { context = value } },
    effect: callback => callback(),
  })
  const text = typeof context?.text === 'function' ? context.text() : ''
  record('host', 'when systemPrompt is up the diagram hint is registered',
    context?.name === 'diagram-design-provisioning' && text.includes('```diagram'), context?.name ?? 'контекст не зарегистрирован')
}

const groups = [...new Set(results.map(item => item.group))]
const summary = groups.map(group => {
  const items = results.filter(item => item.group === group)
  return { group, total: items.length, passed: items.filter(item => item.pass).length }
})
const failures = results.filter(item => !item.pass)

if (asJson) {
  console.log(JSON.stringify({ summary, failures, families: families.length }, null, 2))
  process.exit(failures.length ? 1 : 0)
}

const lines = []
lines.push('# Прогон диаграмм: результаты', '')
lines.push(`Дата: ${new Date().toISOString()}`, '')
lines.push(`- файлов в \`assets/\`: **${html.length}**`)
lines.push(`- примеров (не шаблонов): **${examples.length}**, файловых семейств: **${families.length}**`)
lines.push(`- типов в документации: **${typeRefs.length}**, из них с примером: **${covered.length}**`)
lines.push(`- проверено результатов: **${results.length}**, провалов: **${failures.length}**`, '')
lines.push('## Сводка', '', '| Блок | Проверок | Прошло |', '|---|---|---|')
for (const row of summary) lines.push(`| ${row.group} | ${row.total} | ${row.passed} |`)
lines.push('')
if (failures.length) {
  lines.push('## Провалы', '')
  for (const item of failures) lines.push(`- **${item.group} / ${item.id}** — ${item.detail}`)
  lines.push('')
} else {
  lines.push('Провалов нет.', '')
}
if (notes.length) {
  lines.push('## Замечания', '')
  for (const note of notes) lines.push(`- ${note}`)
  lines.push('')
}
lines.push('## Покрытие по типам', '')
lines.push(families.map(name => `\`${name}\``).join(' · '), '')
await writeFile(join(here, 'report.md'), `${lines.join('\n')}\n`, 'utf8')

// Gallery: every rendered example with its render status
if (!noRender) {
  const cells = examples.map(name => {
    const slug = basename(name, '.html')
    const result = results.find(item => item.group === 'render' && item.id === name)
    const kind = baseOf(name)
    const variant = name.includes('-dark') ? 'dark' : name.includes('-full') ? 'full' : name.includes('-terminal') ? 'terminal' : name.includes('-animated') ? 'animated' : 'light'
    return `<figure class="${result?.pass ? 'ok' : 'bad'}">
      <img src="render/${slug}.png" alt="${slug}" loading="lazy">
      <figcaption><b>${kind}</b><span>${variant}</span></figcaption>
    </figure>`
  })
  const gallery = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>Все диаграммы скилла</title>
<style>
  body { margin: 0; padding: 32px; background: #f5f5f5; color: #2d3142;
         font-family: 'Geist', system-ui, sans-serif; }
  h1 { font-family: 'Instrument Serif', Georgia, serif; font-weight: 400; font-size: 32px; margin: 0 0 4px; }
  p.meta { font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: .16em;
           text-transform: uppercase; color: #4f5d75; margin: 0 0 28px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px; }
  figure { margin: 0; background: #fff; border: 1px solid rgba(45,49,66,.12); border-radius: 8px;
           padding: 10px; overflow: hidden; }
  figure.bad { border-color: #bf4520; }
  img { width: 100%; display: block; border-radius: 4px; }
  figcaption { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px;
               font-size: 11px; }
  figcaption b { font-weight: 600; }
  figcaption span { font-family: 'Geist Mono', monospace; color: #4f5d75; text-transform: uppercase;
                    letter-spacing: .1em; font-size: 9px; }
</style></head><body>
<h1>Все диаграммы скилла</h1>
<p class="meta">${examples.length} файлов · ${typeRefs.length} типов · ${families.length} файловых семейств · прогон ${new Date().toISOString().slice(0, 10)}</p>
<div class="grid">
${cells.join('\n')}
</div></body></html>`
  await writeFile(join(here, 'gallery.html'), gallery, 'utf8')
}

console.log(`\n${results.length} checks, ${failures.length} failed`)
console.log(`report: ${relative(process.cwd(), join(here, 'report.md'))}`)
process.exit(failures.length ? 1 : 0)
