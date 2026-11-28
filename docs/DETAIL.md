# Plugin detail — Diagram Design

## What this bundle does

It installs the upstream **diagram-design** agent skill into DeepSeek Harness and
keeps it working: the skill produces editorial diagrams as one self-contained
HTML file with inline SVG.

The skill is not packaged here. It is downloaded from
`cathrynlavery/diagram-design` at the commit recorded in `manifest.json`,
verified against a SHA-256 hash, and unpacked under
`<DSH_HOME>/diagram-design/skills/diagram-design/`.

## Provisioning happens by itself

Installing the bundle is the only step. On activation the plugin checks its
state and, when the skill is missing or the pinned commit changed, runs:

1. download the tarball (or reuse `cache/`), verify SHA-256;
2. unpack only `skills/diagram-design`, checking the expected file count;
3. create a Python virtual environment and install `playwright==1.60.0`;
4. install a Chromium build only when no matching build is already cached;
5. write a `python3` shim and put it in front of `PATH` for spawned shells;
6. verify itself: `self_check.py`, `mermaid_extract.py`, `export_svg.py` and,
   when a browser is present, `export_png.py`.

A missing skill root does not need a restart: the skill provider watches the
target directory, so the skill enters the catalogue as soon as the files exist.

## Commands

`/diagram-setup`, `/diagram-doctor`, `/diagram-check`, `/diagram-verify`,
`/diagram-export`, `/diagram-import`, `/diagram-profile`.

## Configuration

| Key | Default | Meaning |
|---|---|---|
| `autoProvision` | `true` | provision on activation |
| `browser` | `auto` | `auto` downloads Chromium when missing; `skip` never does |

## What can be unavailable, and how you find out

| Situation | Effect | Where it shows |
|---|---|---|
| no Python with pip | export/import/check commands unavailable | model context line, `/diagram-doctor`, `/diagram-setup` |
| no Chromium and `browser: skip` | PNG and PDF unavailable | `/diagram-doctor` |
| network blocked on first run | skill not installed; generation unavailable | error recorded in `state.json` and `logs/provision.log` |
| reprovisioning failed recently | automatic retry waits an hour | `/diagram-setup` retries immediately |

## Limits

- Diagram *content* quality depends on the model; the same prompt can lay out
  differently twice.
- The output is a rendered artefact, not an editable source.
- For diagrams that live in git and change every sprint, upstream recommends
  Mermaid instead.

## Attribution

`diagram-design` — MIT, © Cathryn Lavery (LittleMight). This bundle is
unofficial and not affiliated with or endorsed by the upstream author.
