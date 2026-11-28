/**
 * Single source of truth for the upstream script names this bundle wraps.
 *
 * `manifest.json` records the same list at the pinned commit and
 * `scripts/verify.mjs` fails when they diverge, so an upstream rename or a new
 * script can never leave a command pointing at a missing file.
 */
export const SCRIPTS = [
  'drawio_extract.py',
  'excalidraw_extract.py',
  'export_pdf.py',
  'export_png.py',
  'export_svg.py',
  'mermaid_extract.py',
  'plantuml_extract.py',
  'self_check.py',
  'verify_geometry.py',
]

/** Upstream import extractors keyed by input extension. */
export const IMPORTERS = {
  '.mmd': 'mermaid_extract.py',
  '.mermaid': 'mermaid_extract.py',
  '.md': 'mermaid_extract.py',
  '.markdown': 'mermaid_extract.py',
  '.drawio': 'drawio_extract.py',
  '.excalidraw': 'excalidraw_extract.py',
  '.puml': 'plantuml_extract.py',
  '.plantuml': 'plantuml_extract.py',
}

/** Scripts that need Playwright; everything else is standard library only. */
export const PLAYWRIGHT_SCRIPTS = new Set(['export_png.py', 'export_pdf.py'])
