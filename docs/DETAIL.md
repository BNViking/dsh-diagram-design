# Diagram Design

English · [Русский ниже](#русский)

## What this bundle does

It installs the upstream **diagram-design** agent skill into DeepSeek Harness and keeps it
working: the skill produces editorial diagrams as one self-contained HTML file with inline SVG.

The skill is not packaged here. It is downloaded from `cathrynlavery/diagram-design` at the commit
recorded in `manifest.json`, verified against SHA-256, and unpacked under
`<DSH_HOME>/diagram-design/skills/diagram-design/`.

## Provisioning happens by itself

Installing the bundle is the only step. On activation the plugin checks its state and, when the
skill is missing or the pinned commit changed, runs:

1. download the archive (or reuse `cache/`), verify SHA-256;
2. unpack only `skills/diagram-design`, checking the expected file count;
3. create a Python virtual environment and install `playwright==1.60.0`;
4. install a Chromium build only when no matching build is already cached;
5. write a `python3` shim and put it in front of `PATH` for spawned shells;
6. verify itself: `self_check.py`, `mermaid_extract.py`, `export_svg.py` and, when a browser is
   present, `export_png.py`.

A missing skill root does not need a restart: the skill provider watches the target directory, so
the skill enters the catalogue as soon as the files exist.

## Inline preview

A fenced block tagged `diagram` whose body contains an `<svg>` renders straight in the chat feed:
no file to open. While the fence is still streaming the plain code block stays; a body containing
`<script>`, an event handler, `javascript:` or an external image stays a code block instead of
becoming markup.

## Markdown and Obsidian

Obsidian renders neither an `<svg>` inside a code block nor an `.html` file, so a diagram reaches a
note as an image or as inline SVG: `/diagram-md <file.html> [--obsidian|--inline]`. By default the
`.svg` and a `.md` with `![](….svg)` appear beside the diagram; `--obsidian` writes a
`![[….svg]]` embed for a vault, `--inline` puts the SVG into the note itself.
`--out <dir>` sends the image there (the note stays beside its source) and computes a relative
link — handy when a vault keeps images in `assets/`.

## Commands

`/diagram-setup`, `/diagram-doctor`, `/diagram-check`, `/diagram-verify`, `/diagram-export`,
`/diagram-import`, `/diagram-profile`.

`/diagram-check`, `/diagram-verify` and `/diagram-export` accept several files, a directory or
`--all`; `/diagram-list` lists the project's diagrams.

## Configuration

| Key | Default | Meaning |
|---|---|---|
| `autoProvision` | `true` | provision on activation |
| `browser` | `auto` | `auto` downloads Chromium when missing; `skip` never does |

An unknown value does not change behaviour silently: a warning is logged and the default is used.

## What can be unavailable, and how you find out

| Situation | Effect | Where it shows |
|---|---|---|
| no Python with pip | export, import and check commands unavailable | model context line, `/diagram-doctor`, `/diagram-setup` |
| no Chromium and `browser: skip` | PNG and PDF unavailable | `/diagram-doctor` |
| network blocked on first run | skill not installed; generation unavailable | error recorded in `state.json` and `logs/provision.log` |
| reprovisioning failed recently | automatic retry waits an hour | `/diagram-setup` retries immediately |

## Limits

- Layout quality depends on the model; the same prompt can differ twice.
- The output is a rendered artefact, not an editable source.
- For diagrams that live in git and change every sprint, upstream recommends Mermaid instead.

## Attribution

`diagram-design` — MIT, © Cathryn Lavery (LittleMight). This bundle is unofficial and not
affiliated with or endorsed by the upstream author.

---

## Русский

[English выше](#dsh-diagram-design)

## Что делает этот бандл

Ставит в DeepSeek Harness апстримный агентский скилл **diagram-design** и поддерживает его в
рабочем состоянии: скилл рисует редакционные диаграммы одним самодостаточным HTML-файлом с
инлайновым SVG.

Скилл здесь не упакован. Он скачивается из `cathrynlavery/diagram-design` по коммиту из
`manifest.json`, сверяется по SHA-256 и распаковывается в
`<DSH_HOME>/diagram-design/skills/diagram-design/`.

## Провижининг запускается сам

Установка бандла — единственный шаг. При активации плагин смотрит своё состояние и, если скилла
нет или закреплённый коммит изменился, выполняет:

1. скачивает архив (или берёт из `cache/`), проверяет SHA-256;
2. распаковывает только `skills/diagram-design`, сверяя ожидаемое число файлов;
3. создаёт Python-окружение и ставит `playwright==1.60.0`;
4. ставит сборку Chromium, только если подходящей нет в кэше;
5. пишет шим `python3` и выставляет его в начало `PATH` для порождённых shell'ов;
6. проверяет себя: `self_check.py`, `mermaid_extract.py`, `export_svg.py` и, при наличии
   браузера, `export_png.py`.

Отсутствующий каталог скилла не требует перезапуска: провайдер следит за целевым путём, поэтому
навык попадает в каталог сразу после появления файлов.

## Инлайн-предпросмотр

Блок кода с языком `diagram`, внутри которого лежит `<svg>`, рисуется прямо в ленте чата:
открывать файл не нужно. Пока блок печатается, виден обычный код; тело с `<script>`,
обработчиком события, `javascript:` или внешней картинкой остаётся кодом — оно не превращается
в разметку.

## Markdown и Obsidian

Obsidian не рисует `<svg>` в блоке кода и не показывает `.html`-файл, поэтому диаграмма попадает
в заметку как картинка или как SVG в тексте: `/diagram-md <file.html> [--obsidian|--inline]`.
По умолчанию рядом с диаграммой появляются `.svg` и `.md` со ссылкой `![](….svg)`; `--obsidian`
пишет эмбед `![[….svg]]` для vault, `--inline` кладёт SVG прямо в заметку.
`--out <папка>` направляет туда картинку (заметка остаётся рядом с исходником) и считает
относительную ссылку — удобно, когда vault держит картинки в `assets/`.

## Команды

`/diagram-setup`, `/diagram-doctor`, `/diagram-check`, `/diagram-verify`, `/diagram-export`,
`/diagram-import`, `/diagram-profile`.

`/diagram-check`, `/diagram-verify` и `/diagram-export` принимают несколько файлов, каталог или
`--all`; `/diagram-list` показывает диаграммы проекта.

## Настройки

| Ключ | По умолчанию | Значение |
|---|---|---|
| `autoProvision` | `true` | провижининг при активации |
| `browser` | `auto` | `auto` — докачать Chromium, если нужно; `skip` — не качать никогда |

Неизвестное значение не меняет поведение молча: пишется предупреждение в лог и берётся значение
по умолчанию.

## Что может быть недоступно и как это узнать

| Ситуация | Следствие | Где видно |
|---|---|---|
| нет Python с рабочим pip | экспорт, импорт и проверки недоступны | строка в контексте модели, `/diagram-doctor`, `/diagram-setup` |
| нет Chromium и `browser: skip` | PNG и PDF недоступны | `/diagram-doctor` |
| сеть заблокирована при первой установке | скилла нет, генерация недоступна | ошибка в `state.json` и `logs/provision.log` |
| недавняя неудача провижининга | автоповтор ждёт час | `/diagram-setup` пробует немедленно |

## Ограничения

- Качество раскладки зависит от модели; один и тот же промпт дважды ложится по-разному.
- Результат — отрисованный артефакт, а не редактируемый исходник.
- Для диаграмм, которые живут в git и меняются каждый спринт, апстрим советует Mermaid.

## Атрибуция

`diagram-design` — MIT, © Cathryn Lavery (LittleMight). Этот бандл неофициальный, не связан с
автором апстрима и не одобрен им.
