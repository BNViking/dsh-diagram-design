# Changelog

Notable changes to this bundle. Versions follow [semantic versioning](https://semver.org/):
`MAJOR` for a change that breaks an installed setup (skill layout, layout paths, provisioning
contract), `MINOR` for new behaviour, `PATCH` for fixes that keep the contract.

A release is: bump `package.json` here, add the `## [x.y.z]` heading, commit, tag `v<x.y.z>`.
`scripts/verify.mjs` fails when `package.json` and this file disagree, so a release cannot be
tagged with an unrecorded version.

## [Unreleased]

## [1.0.0] — 2026-11-28

First release.

### Added

- Bundle with two profile rows: the command plugin and an isolated filesystem skill provider
  rooted at `<DSH_HOME>/diagram-design/skills`.
- Self-provisioning on activation — the only install step. Pinned download with SHA-256
  verification, atomic unpack, Python virtual environment, `playwright==1.60.0`, Chromium
  reuse-or-download, and a `python3` shim placed in front of `PATH` for spawned shells.
- Provisioning verifies itself before reporting success: `self_check.py`,
  `mermaid_extract.py`, `export_svg.py`, and `export_png.py` when a browser is available.
- Commands: `/diagram-setup`, `/diagram-doctor`, `/diagram-check`, `/diagram-verify`,
  `/diagram-export`, `/diagram-import`, `/diagram-profile`.
- Status line in the model context when provisioning is running, has not run, or has failed,
  so a missing capability is visible instead of silent.
- CLI `scripts/setup.mjs` with `--dry-run`, `--pin`, `--offline`, `--no-browser`,
  `--uninstall`, `--json`, for diagnosis and offline installs.
- `scripts/verify.mjs` CI gates: manifest, `files[]` coverage, patch dialect, script inventory,
  syntax, repository shape, and version consistency with this file.
- End-to-end test suite (`test-diagrams/run-suite.mjs`): accessible-SVG contract and geometry
  gate over all 245 shipped assets, a render of all 238 examples, the export matrix, all four
  import extractors, the seven command handlers, and negative fixtures that must fail.
- Brand profile support documented end to end: a project marker plus a full style guide in
  `~/.diagram-design/profiles/`.

### Fixed

- `/diagram-export` no longer forwards an unknown flag to the upstream exporter; flags are
  parsed against a whitelist and mismatches are rejected with a reason.
- A failed provisioning run no longer leaves a stale "all checks OK" in `state.json`.
- An in-progress provisioning run reports itself as running instead of "not run yet".
- `--uninstall` also removes the empty `skills/` parent it left behind.

### Known limits

- PNG and PDF need Playwright and a Chromium build; everything else is standard library only.
- Without Python the skill still generates diagrams, but export, import and self-check are
  unavailable and say so.
- Outside the declared `engines.dsh` range the status is "not claimed", not "verified".
- The output is a rendered artefact, not an editable source.
