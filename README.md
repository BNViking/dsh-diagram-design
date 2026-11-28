# Diagram Design

Editorial diagrams for DeepSeek Harness: 52 diagram types rendered as a single
self-contained HTML file with inline SVG — no build step, no JavaScript required
to view, no external images.

This bundle is an installer, not a copy. The skill itself lives upstream in
[cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design)
and is fetched at a pinned commit; nothing from that repository is stored here.

## What you get

- **Diagram types** — architecture, flowchart, sequence, state machine, ER,
  timeline, swimlane, Sankey, Wardley, Gantt, class, dependency graph and the
  rest of the upstream catalogue, in minimal light, minimal dark and
  full-editorial variants.
- **Import** — `.drawio` (including `.drawio.png` with embedded XML), Mermaid
  (`.mmd`, `.mermaid`, fenced blocks), `.excalidraw`, PlantUML. Parsed as text:
  no browser, no network.
- **Export** — SVG from the standard library; PNG and PDF through Playwright.
- **Brand profiles** — `~/.diagram-design/profiles/<slug>.md`, selected per
  project with a `.diagram-design` marker.

## Installation

Add the bundle in **Plugins → Add plugin** with the repository spec:

```
github:BNViking/dsh-diagram-design#v1.0.0
```

That is the whole procedure. On first activation the plugin provisions itself in
the background: it verifies and unpacks the skill, creates a Python virtual
environment, installs Playwright, and downloads a Chromium build only when none
matching is already cached. The skill appears in the skill catalogue as soon as
the files land — no restart needed for that step.

Watch progress in `/diagram-doctor`, or force a run with `/diagram-setup`.

Where things go (outside the package, so upgrades never touch them):

| Path | Content |
|---|---|
| `<DSH_HOME>/diagram-design/skills/diagram-design/` | the fetched skill |
| `<DSH_HOME>/diagram-design/venv/` | Python venv with Playwright |
| `<DSH_HOME>/diagram-design/bin/python3.cmd` | `python3` shim for spawned shells |
| `<DSH_HOME>/diagram-design/state.json` | what was installed, and any last error |
| `<DSH_HOME>/diagram-design/logs/provision.log` | step-by-step log |
| `~/.diagram-design/profiles/` | your brand profiles (never removed) |

`<DSH_HOME>` is `%USERPROFILE%\.dsh` on Windows unless you set `DSH_HOME`.

## Commands

| Command | Purpose |
|---|---|
| `/diagram-setup` | provision or repair now |
| `/diagram-doctor` | pin, python, Playwright, Chromium, checks, last error |
| `/diagram-check <file.html>` | upstream `self_check.py` |
| `/diagram-verify <file.html>` | upstream `verify_geometry.py` |
| `/diagram-export <file.html> [--png\|--pdf] [--scale=N]` | SVG by default |
| `/diagram-import <file>` | draw.io / Mermaid / Excalidraw / PlantUML → IR |
| `/diagram-profile [list\|use <slug>]` | brand profiles |

Drawing a diagram is plain language — "make me a flowchart of the login flow" —
because that is the skill's job, not a command's.

## CLI

```bash
node scripts/setup.mjs --dry-run     # plan, writes nothing
node scripts/setup.mjs               # provision now
node scripts/setup.mjs --pin <sha>   # try a different upstream commit
node scripts/setup.mjs --offline     # cache only
node scripts/setup.mjs --uninstall   # remove skills/, venv/, bin/, cache/
```

The CLI is optional. It exists for diagnosis and offline installs.

## Requirements and limits

- **Node** 22+ (provided by DSH).
- **Python 3.10+** with a working `pip`, or `uv`. Diagram *generation* needs
  neither — only the export, import and check scripts do. Without Python those
  commands say so instead of failing silently.
- **PNG/PDF** need Playwright and a Chromium build. The bundle pins
  `playwright==1.60.0` and reuses `chromium-1223` if the browser cache already
  has it; otherwise it downloads it once.
- An offline machine cannot complete first-time provisioning. The skill reports
  the failure through `/diagram-doctor` and in the model's context.
- The output is a rendered artefact, not an editable source: there is nothing
  meaningful to diff in review. For diagrams that must live in git and change
  every sprint, upstream itself recommends Mermaid.

## Unofficial

Not affiliated with or endorsed by LittleMight. `diagram-design` is MIT
licensed, © Cathryn Lavery; official builds come only from its own repository.
See `NOTICE`.
