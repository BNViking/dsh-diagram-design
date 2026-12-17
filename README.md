# dsh-diagram-design

[![ci](https://github.com/BNViking/dsh-diagram-design/actions/workflows/ci.yml/badge.svg)](https://github.com/BNViking/dsh-diagram-design/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/BNViking/dsh-diagram-design)](https://github.com/BNViking/dsh-diagram-design/releases)
![platform](https://img.shields.io/badge/windows%20%7C%20linux-passing-brightgreen)

English · [Русский ниже](#русский)

## What it gives you

Editorial diagrams: 52 types in three variants. The output is one self-contained `.html` with
inline SVG — no build step, no external images.

- **Types** — architecture, flowchart, sequence, state machine, ER, timeline, swimlane, Sankey,
  Wardley, Gantt, UML class, dependency graph and the rest of the upstream catalogue.
- **Import** — `.drawio` (including `.drawio.png` with embedded XML), Mermaid, `.excalidraw`,
  PlantUML. Parsed as text: no browser, no network.
- **Export** — SVG from the standard library; PNG and PDF through Playwright.
- **Brand** — profiles in `~/.diagram-design/profiles/<slug>.md`, selected per project with a
  `.diagram-design` marker.

### Inline preview

A fenced block tagged `diagram` whose body contains an `<svg>` renders straight in the chat
feed — no file to open:

````text
```diagram Login flow
<svg viewBox="0 0 200 80">…</svg>
```
````

While the fence is still streaming the plain code block stays; a body containing `<script>`, an
event handler, `javascript:` or an external image stays a code block instead of becoming markup.
Every other language renders as before.

### Markdown and Obsidian

Obsidian renders neither an `<svg>` inside a code block nor an `.html` file. A diagram therefore
reaches a note as an image or as inline SVG:

```text
/diagram-md docs/flow.html              # writes flow.svg and flow.md with ![](flow.svg)
/diagram-md docs/flow.html --obsidian   # writes ![[flow.svg]] — an embed inside the vault
/diagram-md docs/flow.html --inline     # SVG inside the .md, a self-contained note
/diagram-md docs/flow.html --obsidian --out assets   # both files straight into a vault folder
```

The linked form suits a vault: the SVG stays a separate file, Obsidian caches it, and the note stays
readable. `--inline` is for one portable file. Use the `-dark` diagram variant for a dark theme —
the colours live in the SVG, so the Obsidian theme cannot change them.

`--out <dir>` sends the **image** there while the note stays beside its source, and the link is
computed relative — in vault mode that is `![](../assets/flow.svg)`. Quote paths that contain
spaces. If two images would collide under one name in that folder, the command refuses and names
both sources.

## Installation

The package lives in npm, so it installs and upgrades the regular way.

Through the UI — **Plugins → Add plugin** with:

```
dsh-diagram-design
```

Or one terminal command (`web` is the default profile name; substitute your own if it differs):

```bash
dsh plugin --profile web add dsh-diagram-design
# this desktop build names the profile desktop:
# dsh plugin --profile desktop add dsh-diagram-design
```

Upgrading is the **update** button on the Plugins page: because the package is in the registry, a new
version shows up there right after publication.

Nothing else. On activation the plugin verifies and unpacks the skill, creates a Python virtual
environment, installs Playwright and downloads Chromium once if needed. The skill enters the
catalogue as soon as the files land — no restart required for that.

Progress: `/diagram-doctor`. Force a run: `/diagram-setup`.

## Where things go

Everything lives outside the package, so upgrades never touch it:

| Path | Content |
|---|---|
| `<DSH_HOME>/diagram-design/skills/diagram-design/` | the fetched skill (342 files) |
| `<DSH_HOME>/diagram-design/venv/` | Python virtual environment with Playwright |
| `<DSH_HOME>/diagram-design/bin/python3.cmd` | `python3` shim for spawned shells |
| `<DSH_HOME>/diagram-design/state.json` | what is installed, and the last error |
| `<DSH_HOME>/diagram-design/logs/provision.log` | step-by-step log |
| `~/.diagram-design/profiles/` | your brand profiles (never removed) |

`<DSH_HOME>` defaults to `%USERPROFILE%\.dsh` on Windows unless `DSH_HOME` is set.

## Commands

| Command | Purpose |
|---|---|
| `/diagram-setup` | provision or repair now |
| `/diagram-doctor` | pin, python, Playwright, Chromium, checks, last error |
| `/diagram-check <file.html>` | upstream `self_check.py` |
| `/diagram-verify <file.html>` | upstream `verify_geometry.py` (4px grid) |
| `/diagram-export <file.html> [--png\|--pdf] [--scale=N]` | SVG by default |
| `/diagram-md <file.html…> [--obsidian\|--inline]` | Markdown for a note: SVG sidecar plus a link |
| `/diagram-import <file>` | draw.io / Mermaid / Excalidraw / PlantUML → IR |
| `/diagram-list [dir]` | list the project's diagrams: path, size, date, title |
| `/diagram-profile [list\|use <slug>]` | brand profiles |

`/diagram-check`, `/diagram-verify` and `/diagram-export` accept several files, a directory or
`--all`, so they work on a project rather than one file at a time.

Drawing a diagram is plain language — "make me a flowchart of the login flow" — because that is
the skill's job, not a command's.

## CLI

```bash
node scripts/setup.mjs --dry-run     # plan, writes nothing
node scripts/setup.mjs               # provision now
node scripts/setup.mjs --pin <sha>   # try a different upstream commit
node scripts/setup.mjs --offline     # cache only
node scripts/setup.mjs --uninstall   # remove skills/, venv/, bin/, cache/
node scripts/setup.mjs --print-path  # shim directory and how to add it to PATH by hand
node scripts/setup.mjs --check-upstream  # how far the pin lags behind upstream
```

The CLI is optional. It exists for diagnosis and offline installs.

## Requirements and limits

- **Node** 22+ (provided by DSH).
- **Python 3.10+** with a working `pip`, or `uv`. Diagram *generation* needs neither — only
  export, import and self-check do. Without Python those commands say so instead of failing
  silently.
- **PNG/PDF** need Playwright and a Chromium build. The version is pinned (`1.60.0`); when a
  matching build is already cached, nothing is downloaded.
- An offline machine cannot complete first-time provisioning: the skill archive is fetched once.
- The output is a rendered artefact, not an editable source. For diagrams that live in git and
  change every sprint, upstream itself recommends Mermaid.

## Versions

Semantic versioning: `MAJOR` breaks an installed setup, `MINOR` adds behaviour, `PATCH` fixes.
`CHANGELOG.md` is the record, and `scripts/verify.mjs` ties it to `package.json`, so a release
cannot be tagged with an unrecorded version. Current version — **v1.0.0**.

## Unofficial

Not affiliated with or endorsed by LittleMight. `diagram-design` is MIT licensed, © Cathryn
Lavery; official builds come only from its own repository. See `NOTICE`.

## Plugin directory

The repository carries the `dsh-plugin` topic and ships to npm — the two signals
[dsh-plugin.org](https://dsh-plugin.org/) uses to index plugins. Compatibility: DSH `0.2.2-rc.5`
through `0.3.x`, Windows and Linux. License: MIT.

Directory category: **Tools & Capabilities** (`tools`), subcategory "Files & system".

### Listing permission

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

Проект разрешает [DSH Plugin](https://dsh-plugin.org/) включить этот репозиторий в каталог и показывать информацию о плагине на этом сайте.

## Network and files

Everything the plugin touches outside the machine, with no hidden calls:

| Destination | Purpose | When |
|---|---|---|
| `codeload.github.com` | fetch the `diagram-design` skill at a pinned commit | first install, and when the pin changes |
| `pypi.org` | install `playwright` into its own environment | first install |
| Playwright CDN | download Chromium | once, if the browser is absent |
| `registry.npmjs.org` | version shown by `/diagram-doctor` | when the command runs |

It writes only to `<DSH_HOME>/diagram-design/` (skill, venv, logs) and `~/.diagram-design/profiles/`
(your brand profiles). No servers, no credentials, no telemetry or analytics. No secrets are needed:
GitHub and PyPI access is anonymous.

---

## Русский

Неофициальный установщик агентского скилла **diagram-design** для DeepSeek Harness.
Ставит апстрим, не форкая его: скилл скачивается по зафиксированному коммиту, а репозиторий
владеет только обвязкой — бандлом, само-провижинингом, командами и починкой Windows-окружения.

| Светлая схема | Тёмная схема |
|---|---|
| ![светлая](assets/preview-light.png) | ![тёмная](assets/preview-dark.png) |

Обе диаграммы сгенерированы этим бандлом в бренд-профиле `viking`; `self_check` и
`verify_geometry` на них — `OK` и 0 замечаний. Одна команда на переключение профиля:

## Что это даёт

Диаграммы в редакционном стиле: 52 типа, каждый в трёх вариантах (minimal light, minimal dark,
full editorial). На выходе — один самодостаточный `.html` с инлайновым SVG: без сборки, без
внешних картинок, без JS для просмотра.

- **Типы** — архитектура, flowchart, sequence, state machine, ER, timeline, swimlane, Sankey,
  Wardley, Gantt, UML class, dependency graph и остальной каталог апстрима.
- **Импорт** — `.drawio` (включая `.drawio.png` со встроенным XML), Mermaid (`.mmd`,
  `.mermaid`, фенсы), `.excalidraw`, PlantUML. Разбор текстовый: ни браузера, ни сети.
- **Экспорт** — SVG из стандартной библиотеки; PNG и PDF через Playwright.
- **Бренд** — профили в `~/.diagram-design/profiles/<slug>.md`, выбираются маркером
  `.diagram-design` в проекте.

### Инлайн-предпросмотр

Блок кода с языком `diagram`, внутри которого лежит `<svg>`, отрисовывается прямо в ленте
чата — открывать файл не нужно:

````text
```diagram Схема входа
<svg viewBox="0 0 200 80">…</svg>
```
````

Пока блок ещё печатается, показывается обычный код; если внутри найдётся `<script>`, обработчик
события, `javascript:` или внешняя картинка — блок остаётся кодом, а не становится разметкой.
Любой другой язык лента рендерит как раньше.

### Markdown и Obsidian

Obsidian не рисует ни `<svg>` внутри блока кода, ни `.html`-файл. Поэтому диаграмма попадает в
заметку как картинка или как SVG прямо в тексте:

```text
/diagram-md docs/flow.html              # + flow.svg и flow.md с ![](flow.svg)
/diagram-md docs/flow.html --obsidian   # + ![[flow.svg]] — эмбед внутри vault
/diagram-md docs/flow.html --inline     # SVG внутри .md, заметка самодостаточна
/diagram-md docs/flow.html --obsidian --out assets   # оба файла сразу в папку vault
```

Ссылочный вариант удобнее для vault: SVG остаётся отдельным файлом, Obsidian его кэширует, а
заметка остаётся читаемой. `--inline` годится, когда нужен один переносимый файл. Для тёмной темы
берите `-dark`-вариант диаграммы — цвета в SVG свои, тема Obsidian на них не влияет.

`--out <папка>` отправляет **картинку** туда (заметка остаётся рядом с исходником), и ссылка
считается относительной — для vault-режима это `![](../assets/flow.svg)`. Пути с пробелами
берутся в кавычки. Если в папку попали бы два файла с одинаковым именем, команда откажется и
назовёт оба источника.

## Установка

Пакет лежит в npm, поэтому ставится и обновляется штатным путём.

Через интерфейс — **Плагины → Add plugin**, спека:

```
dsh-diagram-design
```

Одной командой в терминале (`web` — имя профиля по умолчанию; если у вас оно другое, подставьте
своё):

```bash
dsh plugin --profile web add dsh-diagram-design
# в этой десктопной сборке профиль называется desktop:
# dsh plugin --profile desktop add dsh-diagram-design
```

Обновление — кнопка «обновить» на странице плагинов: пакет реестровый, новая версия появляется там
сразу после публикации.

Больше ничего делать не нужно. При активации плагин сам в фоне проверяет и распаковывает скилл,
создаёт Python-окружение, ставит Playwright и при необходимости один раз докачивает Chromium.
Скилл появляется в каталоге навыков сразу после распаковки — перезапуск для этого не нужен.

Прогресс — `/diagram-doctor`, принудительный прогон — `/diagram-setup`.

## Куда что ставится

Всё живёт вне пакета, поэтому обновление бандла ничего не затирает:

| Путь | Что там |
|---|---|
| `<DSH_HOME>/diagram-design/skills/diagram-design/` | скачанный скилл (342 файла) |
| `<DSH_HOME>/diagram-design/venv/` | Python-окружение с Playwright |
| `<DSH_HOME>/diagram-design/bin/python3.cmd` | шим `python3` для порождённых shell'ов |
| `<DSH_HOME>/diagram-design/state.json` | что установлено и последняя ошибка |
| `<DSH_HOME>/diagram-design/logs/provision.log` | журнал прогонов |
| `~/.diagram-design/profiles/` | ваши бренд-профили (не удаляются) |

`<DSH_HOME>` — это `%USERPROFILE%\.dsh` на Windows, если переменная `DSH_HOME` не задана.

## Команды

| Команда | Назначение |
|---|---|
| `/diagram-setup` | установить или починить сейчас |
| `/diagram-doctor` | пин, python, Playwright, Chromium, проверки, последняя ошибка |
| `/diagram-check <file.html>` | апстримный `self_check.py` |
| `/diagram-verify <file.html>` | апстримный `verify_geometry.py` (сетка 4px) |
| `/diagram-export <file.html> [--png\|--pdf] [--scale=N]` | по умолчанию SVG |
| `/diagram-md <file.html…> [--obsidian\|--inline]` | Markdown для заметки: сайдкар SVG + ссылка |
| `/diagram-import <file>` | draw.io / Mermaid / Excalidraw / PlantUML → IR |
| `/diagram-list [dir]` | найти диаграммы проекта: путь, размер, дата, заголовок |
| `/diagram-profile [list\|use <slug>]` | бренд-профили |

`/diagram-check`, `/diagram-verify` и `/diagram-export` принимают несколько файлов, каталог или
`--all` — то есть работают по проекту, а не по одному файлу.

Рисование диаграммы — обычный язык («сделай flowchart входа в систему»), потому что это работа
скилла, а не команды.

## CLI

```bash
node scripts/setup.mjs --dry-run     # план, ничего не пишет
node scripts/setup.mjs               # установить сейчас
node scripts/setup.mjs --pin <sha>   # попробовать другой коммит апстрима
node scripts/setup.mjs --offline     # только из кэша
node scripts/setup.mjs --uninstall   # убрать skills/, venv/, bin/, cache/
node scripts/setup.mjs --print-path  # каталог шима и как прописать PATH вручную
node scripts/setup.mjs --check-upstream  # насколько пин отстал от апстрима
```

CLI не обязателен: он для диагностики и офлайн-установок.

## Требования и пределы

- **Node** 22+ (идёт вместе с DSH).
- **Python 3.10+** с рабочим `pip` или `uv`. Для **генерации** диаграмм Python не нужен — только
  для экспорта, импорта и проверок. Без Python эти команды говорят об этом, а не молчат.
- **PNG/PDF** требуют Playwright и сборку Chromium. Версия `playwright` запинена (`1.60.0`);
  если в кэше браузеров уже есть нужная сборка, скачивания не будет.
- Офлайн-машина не сможет выполнить первую установку: нужен один раз скачать архив со скиллом.
- Результат — отрисованный артефакт, а не редактируемый исходник: диффать в ревью нечего. Для
  диаграмм, которые живут в git и меняются каждый спринт, сам апстрим советует Mermaid.

## Версии

Версионирование по semver: `MAJOR` ломает установку, `MINOR` добавляет поведение, `PATCH`
исправляет. Журнал — `CHANGELOG.md`, и `scripts/verify.mjs` сверяет его с `package.json`, так что
версию без записи отметить нельзя. Текущая версия — **v1.0.0**.

## Неофициально

Проект не связан с LittleMight и не одобрен ими. `diagram-design` распространяется по MIT,
© Cathryn Lavery; официальные сборки выходят только из его репозитория. Подробности — `NOTICE`.

## Каталог плагинов

Репозиторий помечен топиком `dsh-plugin` и публикуется в npm — по этим двум признакам каталог
[dsh-plugin.org](https://dsh-plugin.org/) индексирует плагины. Совместимость: DSH `0.2.2-rc.5` — `0.3.x`, Windows и Linux. Лицензия MIT.

Категория каталога: **Tools & Capabilities** (`tools`), подкатегория «Files & system».

### Разрешение на размещение

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

Проект разрешает [DSH Plugin](https://dsh-plugin.org/) включить этот репозиторий в каталог и показывать информацию о плагине на этом сайте.

## Сеть и файлы

Что плагин делает снаружи — полностью, без скрытых обращений:

| Куда | Зачем | Когда |
|---|---|---|
| `codeload.github.com` | скачать скилл `diagram-design` по закреплённому коммиту | при первой установке и при смене пина |
| `pypi.org` | поставить `playwright` в своё окружение | при первой установке |
| CDN Playwright | докачать Chromium | один раз, если браузера нет |
| `registry.npmjs.org` | версия в `/diagram-doctor` | по вызову команды |

Пишет только в `<DSH_HOME>/diagram-design/` (скилл, venv, журналы) и в `~/.diagram-design/profiles/`
(ваши бренд-профили). Серверов не поднимает, учётных данных не собирает, телеметрии и аналитики
нет. Секреты не нужны — доступ к GitHub и PyPI анонимный.
