# Changelog

## 1.0.0 — 2026-11-28

First release.

- Bundle adds two rows: the command plugin and an isolated filesystem skill
  provider rooted at `<DSH_HOME>/diagram-design/skills`.
- Self-provisioning on activation: pinned download with SHA-256 verification,
  atomic unpack, Python virtual environment, `playwright==1.60.0`, Chromium
  reuse-or-download, `python3` shim placed in front of `PATH` for spawned shells.
- Provisioning verifies itself before reporting success: `self_check.py`,
  `mermaid_extract.py`, `export_svg.py`, and `export_png.py` when a browser is
  available.
- Commands: `/diagram-setup`, `/diagram-doctor`, `/diagram-check`,
  `/diagram-verify`, `/diagram-export`, `/diagram-import`, `/diagram-profile`.
- Status line in the model context when something is missing, so a failure is
  visible instead of silent.
- CLI `setup.mjs` with `--dry-run`, `--pin`, `--offline`, `--no-browser`,
  `--uninstall`, `--json`.
- Upstream pin: `cathrynlavery/diagram-design` @
  `795eec47fd376e5dda0b9e056a49520060cd2f13` (skill 2.6, 326 files,
  tarball sha256 `e7ca14a4…b58e`).
