# Журнал изменений

Версии по [semantic versioning](https://semver.org/): `MAJOR` — ломает установку (раскладка
скилла, пути `layout`, контракт провижининга), `MINOR` — новое поведение, `PATCH` — исправление
без изменения контракта.

Релиз — это: поднять версию в `package.json`, добавить заголовок `## [x.y.z]` здесь, закоммитить,
поставить аннотированный тег `v<x.y.z>`. `scripts/verify.mjs` сверяет `package.json` с этим
файлом, поэтому отметить версию, которой нет в журнале, нельзя.

## [Unreleased]

## [1.6.2] — 2027-01-01

### Убрано

- Разделы README, написанные под каталог dsh-plugin.org: «Plugin directory» / «Каталог плагинов»,
  разрешение на размещение на трёх языках и категория каталога. В каталог не подаёмся. История
  остаётся в записях 1.4.4 и 1.5.0; больше ничего про каталог в репозитории нет.
- Устаревшая строка «Current version — v1.0.0» / «Текущая версия — v1.0.0» — версию показывает
  бейдж релиза.

## [1.6.1] — 2027-01-01

### Исправлено

- **Prompt-подсказка плагина пропадала после холодного старта DSH.** Плагин брал
  `ctx.get('systemPrompt')` один раз в `apply`; если сервис ещё не был готов, регистрация молча
  пропускалась, и модель не знала про блок ```` ```diagram ````. Теперь регистрация идёт через
  `ctx.inject(['systemPrompt'], …)`: Cordis запускает её, когда сервис появляется, и перезапускает
  при перезагрузке сервиса. Замечено на DSH 0.3.0-rc.5 — после обновления и перезапуска приложения
  подсказка отсутствовала.

### Совместимость с DSH 0.3.0-rc.5

- `engines.dsh` (`>=0.2.2-rc.5 <0.4.0-0`) уже покрывает rc.5 — правка диапазона не потребовалась.
- Релизы rc.4/rc.5 меняли только Bash/pwsh-инструменты; новых upgrade-гайдов нет.
- Живая проверка: слот `conversation.chat.markdown.fence` активен, наш слой
  `dsh-diagram-design/diagram-fence` (`key: diagram`, `order: 5`) — `active: true`; обе строки
  плагина `fiberPhase: active`; скилл виден в каталоге.
- В сьют добавлены три проверки Host-половины: регистрация 9 команд, ожидание `systemPrompt`
  через `inject` и появление подсказки после поднятия сервиса.

## [1.6.0] — 2026-12-17

### Совместимость с DSH 0.3.0-rc.3

- `engines.dsh` расширен: `>=0.2.2-rc.5 <0.3.0-0` → `>=0.2.2-rc.5 <0.4.0-0`. После обновления DSH до
  0.3.0-rc.3 плагин отклонялся как несовместимый по объявленному диапазону, хотя ломки поверхностей,
  которые он использует, не было.
- `dsh.client.inject` указывает на `@deepseek-ai/dsh-client-ui-chat`: слот
  `conversation.chat.markdown.fence` теперь объявлен в этом пакете (раньше — в
  `dsh-client-ui-conversation`). Контракт слота не изменился: `lang`, `code`, `streaming`, `meta`,
  `children`, `entryKey` — нижний регистр языка.

### Проверено

- Guides 0.2.2-rc.5 → 0.3.0-rc.2: React 19 (клиент строит элементы только `createElement`),
  «bundle rows load their bundle's package», динамические клиентские пакеты, `usePresentation` для
  `conversation.chat.node` — плагина не касаются.
- По установленным пакетам 0.3.0-rc.3: `ctx.commands.register` (форма регистрации и handler не
  изменились), `systemPrompt.context`, конфиг `dsh-skill-filesystem` (`providerName`,
  `includeDefaultRoots`, `watch`, `customSkillDirs`), `ctx.slots.inject/register` — на месте.

## [1.5.0] — 2026-12-13

### Изменено

- **Пин апстрима поднят:** `795eec47` (2026-11-26) → `d6783b4a` (2026-12-13), 130 коммитов,
  манифест апстрима 2.6.246. Скилл вырос с 326 до **342 файлов**: добавились типы
  `packet-structure` и `procedure-chart`, пресеты `blueprint`, `graphite`, `mono-print`, шаблон
  `template-explore.html`, скрипты `mcp_server.py`, `report_issue.py`,
  `verify_problem_investigation.py` и новый пример расследования.
- Хеш тарбола и число файлов в `manifest.json`, `NOTICE` и README обновлены; проверка `sha256`
  проходит, `self_check`, `verify_geometry`, экспорт SVG/PNG — без замечаний.

### Исправлено

- **Провижининг мог навсегда пропустить установку после сбоя.** Если извлечение падало (например,
  не совпал хеш тарбола), состояние всё равно записывало новый коммит, и следующий прогон отвечал
  «already at …», оставляя на диске старый скилл под именем нового. Теперь пропуск делается только
  когда на диске ровно столько файлов, сколько объявлено в манифесте; при расхождении установка
  повторяется, а в предупреждениях видно, чего не хватает.

### Примечание

- Для свежего коммита codeload отдаёт архив, который затем кэширует уже с другими gzip-метаданными,
  поэтому хеш фиксируется после повторного скачивания: первый и второй ответы могут отличаться.

## [1.4.4] — 2026-12-04

### Добавлено

- **Явное разрешение на размещение в каталоге dsh-plugin.org.** В README появился абзац, где проект
  разрешает [DSH Plugin](https://dsh-plugin.org/) включить репозиторий в каталог и показывать данные
  о плагине. Формулировка дана на трёх языках (английский, китайский, русский) — так же, как её
  указывают плагины, уже принятые в каталог. Причина: без этого абзаца автоматический отбор
  репозиторий пропускает, хотя все опубликованные требования на /submit выполнены.

## [1.4.3] — 2026-12-02

### Исправлено

- **GitHub не распознавал лицензию** (`NOASSERTION` в API и `--` вместо MIT в карточке
  репозитория). Причина — примечание после `---` в конце `LICENSE`: оно ломало распознавание
  стандартного текста. Примечание переехало в `NOTICE`, `LICENSE` стал каноническим MIT.

## [1.4.2] — 2026-11-29

### Исправлено

- **Порядок в команде установки.** `--profile web` теперь идёт первым как имя по умолчанию, а
  `desktop` — как пример конкретной сборки. Раньше было наоборот, и читалось, будто `web` —
  особый случай.

## [1.4.1] — 2026-11-29

Только документация, кода это не касается.

### Изменено

- **Английский стал основным языком репозитория**, русский — вторым блоком. README и `docs/DETAIL.md`
  теперь начинаются с английского: каталог плагинов двуязычный (EN/中文), и листинг читается с
  первого экрана.
- Описание репозитория на GitHub переписано по-английски, домашней страницей указана страница
  пакета в npm.

### Добавлено

- Раздел «Network and files» / «Сеть и файлы»: что плагин скачивает (скилл с GitHub, `playwright` с
  PyPI, Chromium с CDN Playwright, версия с npm) и куда пишет (только `<DSH_HOME>/diagram-design/` и
  `~/.diagram-design/profiles/`). Каталог требует явно объявлять внешние сервисы — теперь объявлены.
- Категория каталога — **Tools & Capabilities** (`tools`), подкатегория «Files & system».

## [1.4.0] — 2026-11-28

### Добавлено

- **Пакет публикуется в npm, поэтому обновления видны в менеджере плагинов.** Приложение проверяет
  версии только у пакетов с `update === 'registry'`, а git-спека в этот набор не попадает: теги не
  упорядочены, «новее» для менеджера не существует. Теперь установка реестровая, и кнопка
  «обновить» на странице плагинов показывает новую версию.
- `/diagram-doctor` печатает версию пакета и последнюю в реестре — на случай, когда страница
  плагинов не открыта: `package: 1.4.0 — последняя в реестре`.

### Изменилось

- Рекомендуемая спека — `dsh-diagram-design@^1.4.0` вместо `github:…#v1.3.1`. Провижининг скилла,
  команды и профили бренда не меняются; репроизводимость чуть слабее диапазона, зато обновление
  идёт штатным путём.
- Заглушка `0.0.0-stage`, которую npm создаёт при первой (staged) публикации, помечена как
  deprecated, чтобы её нельзя было установить по имени.

## [1.3.1] — 2026-11-28

### Исправлено

- **Путь с пробелом ломал команды.** `/diagram-md` и `/diagram-export` (а также `/diagram-check`,
  `/diagram-verify`, `/diagram-profile`) делили ввод по пробелам, поэтому `--out "C:\…\Obsidian
  Vault\assets"` разваливался на части. Разбор стал учитывать двойные кавычки.
- **`--out` клал заметку в папку картинок.** Семантика уточнена по смыслу: `--out` — это место
  для **картинки**, заметка остаётся рядом с исходником, а ссылка между ними считается
  относительной (`![](../assets/flow.svg)`). Для vault это то, что нужно: изображения в `assets/`,
  заметки там, где вы их пишете. Режим `--obsidian` по-прежнему пишет `![[name.svg]]`, которому
  путь не важен.

## [1.3.0] — 2026-11-28

### Добавлено

- **`/diagram-md --out <папка>`** — оба результата (`.svg` и `.md`) пишутся сразу в указанный
  каталог, а не рядом с исходником. Это убирает ручное копирование, когда заметки живут в vault с
  картинками в `assets/`. Поддерживаются обе формы флага: `--out dir` и `--out=dir`.
- Защита от совпадения имён: если в одну папку пришли бы два файла с одинаковым стемом, команда
  отказывается и называет оба источника, вместо того чтобы молча перезаписать один другим.

## [1.2.2] — 2026-11-28

### Исправлено

- **Инлайн-диаграмма в заметке Obsidian не отрисовывалась.** Внутри SVG оставались пустые строки, а пустая строка в Markdown закрывает HTML-блок: Obsidian переставал считать разметку разметкой и вываливал остаток файла текстом. `--inline` теперь вычищает пустые строки и висячие пробелы внутри элемента — 48 строк без единого разрыва.
- **Диаграмма вылезала за поля заметки.** Для эмбеда через `<img>` нужна пиксельная ширина, но в тексте тот же `width="1000"` честно растягивал элемент на 1000 px. Теперь инлайн получает `width="100%"` без высоты и масштабируется по ширине заметки, сохраняя пропорции через `viewBox`. Сайдкар для `<img>` по-прежнему получает свои размеры.

## [1.2.1] — 2026-11-28

### Исправлено

- **Эмбед диаграммы в Obsidian выглядел мелким.** Апстримный SVG несёт только `viewBox`, а внутри
  `<img>` — то, чем Obsidian и GitHub рисуют вставленный файл — браузер без `width`/`height`
  берёт дефолт 300×150. `/diagram-md` теперь проставляет сайдкару собственные размеры из
  `viewBox`, поэтому диаграмма в заметке занимает ширину по контейнеру и сохраняет пропорции.

## [1.2.0] — 2026-11-28

### Добавлено

- **`/diagram-md` — диаграмма в Markdown для Obsidian.** Obsidian не рисует ни `<svg>` внутри
  блока кода, ни `.html`-файл, поэтому команда выгружает сайдкар `.svg` и пишет рядом `.md`:
  ссылку `![](….svg)` по умолчанию, эмбед `![[….svg]]` с `--obsidian`, SVG прямо в заметке с
  `--inline`. Работает по одному файлу, по нескольким, по каталогу и по `--all`.
- Подсказка модели упоминает `/diagram-md` рядом с инлайн-блоком.

## [1.1.1] — 2026-11-28


### Исправлено

- **Инлайн-предпросмотр не срабатывал: блок оставался кодом.** Хост вызывает слой как
  `renderSlot(slot, fence, { entryKey, children })`, а упавший слой по контракту рисует свой
  `children` — то есть исходный код. Слой падал на первом рендере из-за `React.useMemo`: таблица
  модулей на стороне плагина не обязана отдавать хуки. Компонент переписан без хуков — ему нужен
  только `createElement`.
- Заодно снята зависимость от флага `streaming`: блок считается готовым, когда в теле появился
  закрывающий `</svg>`, поэтому частично пришедший блок показывает код, а доехавший — диаграмму,
  независимо от того, обновился ли флаг.
- Тест клиентской части теперь падает при обращении к любому свойству React, кроме
  `createElement`: регрессия ловится в сьюте, а не в интерфейсе.

## [1.1.0] — 2026-11-28


### Добавлено

- **Инлайн-предпросмотр.** Markdown-блок с языком `diagram` теперь рисуется в ленте чата, а не
  показывается кодом: клиентский слой на слоте `conversation.chat.markdown.fence`. Пока блок
  печатается, виден обычный код; тело с `<script>`, обработчиком события, `javascript:` или
  внешней картинкой остаётся кодом вместо разметки.
- `/diagram-list` — найти диаграммы проекта: путь, размер, дата, заголовок.
- `/diagram-check`, `/diagram-verify` и `/diagram-export` работают по нескольким файлам, каталогу
  или `--all`, а не только по одному файлу.
- `setup.mjs --check-upstream` — показать, насколько пин отстал от HEAD апстрима, и что изменилось
  внутри `skills/diagram-design`.
- `setup.mjs --print-path` — каталог шима и готовые строки для `PATH`, если скрипты запускают руками.
- Строка подсказки в контексте модели: как показать диаграмму инлайн через блок `diagram`.

### Исправлено

- CLI завершался аварийно (`libuv async.c assertion`) сразу после сетевого запроса: `process.exit`
  убивал процесс под закрывающимся `fetch`. Теперь выставляется `exitCode`.
- `--all` больше не подхватывает намеренно сломанные фикстуры тестов — они не диаграммы проекта.
- `provision.log` больше не растёт без предела: при превышении 256 КБ остаются последние 128 КБ.

### Изменилось в документации

- README и страница плагина: раздел про инлайн-предпросмотр, новые команды и флаги, превью в
  палитре бренда (светлая и тёмная схемы).

## [1.0.0] — 2026-11-28


Первый релиз.

### Добавлено

- Бандл из двух строк профиля: плагин команд и изолированный filesystem-провайдер скиллов с
  корнем `<DSH_HOME>/diagram-design/skills`.
- Само-провижининг при активации — единственный шаг установки. Скачивание по пину с проверкой
  SHA-256, атомарная распаковка, Python-окружение, `playwright==1.60.0`, переиспользование или
  загрузка Chromium, шим `python3` в начало `PATH` для порождённых shell'ов.
- Провижининг проверяет себя до отчёта об успехе: `self_check.py`, `mermaid_extract.py`,
  `export_svg.py` и `export_png.py` при наличии браузера.
- Команды: `/diagram-setup`, `/diagram-doctor`, `/diagram-check`, `/diagram-verify`,
  `/diagram-export`, `/diagram-import`, `/diagram-profile`.
- Строка статуса в контексте модели, когда провижининг идёт, ещё не запускался или упал:
  отсутствующая возможность видна, а не молчит.
- CLI `scripts/setup.mjs` с `--dry-run`, `--pin`, `--offline`, `--no-browser`, `--uninstall`,
  `--json` — для диагностики и офлайн-установок.
- CI-гейты `scripts/verify.mjs`: манифест, полнота `files[]`, диалект патча, инвентарь скриптов,
  синтаксис, форма репозитория, согласованность версии с этим файлом.
- Сквозной тест-прогон `test-diagrams/run-suite.mjs`: контракт доступного SVG и геометрия по всем
  245 файлам, рендер всех 238 примеров, матрица экспорта, все четыре экстрактора импорта, семь
  обработчиков команд и негативные фикстуры, которые обязаны падать.
- Документация бренд-профилей от и до: маркер проекта плюс полный style guide в
  `~/.diagram-design/profiles/`.

### Исправлено

- `/diagram-export` больше не пробрасывает неизвестный флаг в апстримный экспортёр: флаги
  разбираются по белому списку, несовместимые отклоняются с причиной.
- Неудачный прогон провижининга больше не оставляет в `state.json` старое «все проверки OK».
- Идущий провижининг сообщает о себе как о running, а не «not run yet».
- `--uninstall` убирает и пустой родительский каталог `skills/`, который оставлял раньше.
- Значения конфига из патча валидируются, а не приводятся к умолчанию молча.

### Известные ограничения

- PNG и PDF требуют Playwright и сборку Chromium; всё остальное — только стандартная библиотека.
- Без Python скилл всё равно рисует диаграммы, но экспорт, импорт и самопроверка недоступны и
  говорят об этом.
- Вне диапазона `engines.dsh` статус «не заявлено», а не «проверено».
- Результат — отрисованный артефакт, а не редактируемый исходник.

## English summary

**1.6.2 (2027-01-01)** — removed the README sections written for the dsh-plugin.org catalogue: the
"Plugin directory" block, the three-language listing permission and the directory category. We are
not submitting there. Also dropped the stale "Current version — v1.0.0" line.

**1.6.1 (2027-01-01)** — the plugin's prompt hint vanished after a cold DSH start: it read
`ctx.get('systemPrompt')` once inside `apply`, so when the service was not up yet the registration was
silently skipped. It now goes through `ctx.inject(['systemPrompt'], …)`, which runs when the service
arrives and re-runs if it restarts. Verified on DSH 0.3.0-rc.5: `engines.dsh` already covered rc.5,
rc.4/rc.5 touched only the Bash/pwsh tools, and the live check shows the fence layer active: the
`diagram` key at order 5, both plugin rows `fiberPhase: active`, the skill in the catalogue. Three
host-half checks were added to the suite.

**1.6.0 (2026-12-17)** — DSH 0.3.0-rc.3 compatibility. `engines.dsh` now reads
`>=0.2.2-rc.5 <0.4.0-0` (the previous range ended at `<0.3.0-0`, so the plugin was refused as
incompatible after the upgrade even though none of its surfaces broke). `dsh.client.inject` points at
`@deepseek-ai/dsh-client-ui-chat`: the `conversation.chat.markdown.fence` slot now lives in that
package, and its contract (lang, code, streaming, meta, children, entryKey) is unchanged.

**1.5.0 (2026-12-13)** — the upstream pin moves from `795eec47` (2026-11-26) to `d6783b4a`
(2026-12-13), 130 commits and upstream manifest 2.6.246. The skill grows from 326 to 342 files:
new `packet-structure` and `procedure-chart` types, `blueprint`/`graphite`/`mono-print` presets, an
explore template, and the `mcp_server.py`, `report_issue.py`, `verify_problem_investigation.py`
scripts. Also fixes a provisioning trap: a failed extraction still recorded the new commit, so the
next run reported "already at …" and left the old skill on disk under the new name; the skip now
requires the declared file count to match what is actually installed.

**1.4.4 (2026-12-04)** — the README now carries an explicit listing permission: the project
authorizes [DSH Plugin](https://dsh-plugin.org/) to include this repository and display its plugin
information, in English, Chinese and Russian. Without that statement the automated selection skips
the repository even though every requirement published on /submit is met.

**1.4.3 (2026-12-02)** — GitHub reported the licence as `NOASSERTION`: the note appended after a
`---` separator at the end of `LICENSE` broke recognition of the standard text. The note moved to
`NOTICE` and `LICENSE` is now canonical MIT.

**1.4.2 (2026-11-29)** — the install command now leads with `--profile web`, the default profile
name, and shows `desktop` as one build's name for it. Previously it read as if `web` were the
special case.

**1.4.1 (2026-11-29)** — documentation only, no code change. English is now the primary language of
the repository: `README.md` and `docs/DETAIL.md` open in English with the Russian block below, and
the GitHub description is English, pointing at the npm page. A "Network and files" section states
what the plugin downloads and what it writes on disk, and the directory category is declared
(Tools & Capabilities → "Files & system").

**1.4.0 (2026-11-28)** — the package now lives in npm, which is what makes updates visible in
Plugins: the app checks versions only for packages with `update === 'registry'`, and a git spec
never qualifies because tags have no ordering. The recommended spec becomes
`dsh-diagram-design@^1.4.0`; provisioning, commands and brand profiles are unchanged.
`/diagram-doctor` gained a `package:` line showing the installed version against the latest in the
registry. The `0.0.0-stage` placeholder npm creates for a staged first publish is deprecated so it
cannot be installed by name.

**1.3.1 (2026-11-28)** — a path with a space broke every command that parses arguments:
`--out "C:\…\Obsidian Vault\assets"` fell apart into pieces, so the parser now honours double
quotes. And `--out` is the place for the **image**: the note stays beside its source and the link
between them is computed relative (`![](../assets/flow.svg)`), which is what a vault wants —
pictures in `assets/`, notes where you write them. `--obsidian` still emits `![[name.svg]]`, for
which the folder does not matter.

**1.3.0 (2026-11-28)** — `/diagram-md --out <dir>` writes both the `.svg` and the `.md` into one
folder instead of beside the source, so a diagram lands straight in a vault's `assets/`. Both flag
forms are accepted. A batch that would put two files with the same stem into that folder is refused
with both sources named, rather than silently overwriting one.

**1.2.2 (2026-11-28)** — two reasons an inline diagram misbehaved in a note. Blank lines inside the
SVG ended the Markdown HTML block, so Obsidian spilled the rest of the file as text; `--inline` now
strips them. And the intrinsic pixel width is right for an `<img>` embed but made an inline element
1000 px wide, overflowing the note column; inline output now carries `width="100%"` with no height
and scales through its `viewBox`.

**1.2.1 (2026-11-28)** — a diagram embedded in Obsidian arrived tiny: the upstream SVG carries
only a `viewBox`, and inside the `<img>` that Obsidian and GitHub use a browser falls back to
300×150. `/diagram-md` now writes the intrinsic `width`/`height` from the `viewBox`, so the diagram
fills the note width and keeps its proportions.

**1.2.0 (2026-11-28)** — `/diagram-md`: a diagram now reaches a Markdown note, which matters
because Obsidian renders neither an `<svg>` inside a code block nor an `.html` file. The command
exports the `.svg` sidecar and writes a `.md` beside it — an `![](….svg)` link by default, an
`![[….svg]]` vault embed with `--obsidian`, or the SVG inline with `--inline` — for one file, many,
a directory, or `--all`.
**1.1.1 (2026-11-28)** — the fence layer crashed on first render and a crashed layer is replaced
by its own `children`, i.e. the code block the user kept seeing: the plugin-side React table does
not guarantee hooks. The component now uses `createElement` only and treats a fence as complete
when its closing `</svg>` arrived. The client test fails on any React property besides
`createElement`.
**1.1.0 (2026-11-28)** — inline preview: a `diagram` fence containing an `<svg>` now renders in
the chat feed through a client-side layer on `conversation.chat.markdown.fence`, with streaming
falling back to the code block and unsafe bodies (script, event handler, `javascript:`, external
image) staying code. Adds `/diagram-list`, batch mode for check/verify/export (several files, a
directory, or `--all`), `setup.mjs --check-upstream` and `--print-path`, and one line of model
guidance about the fence. Fixes a `libuv` assertion when the CLI exited right after a network
request, stops `--all` from scanning deliberately broken test fixtures, and bounds
`provision.log` at 256 KB.

**1.0.0 (2026-11-28)** — first release. A two-row bundle (command plugin plus an isolated
filesystem skill provider rooted at `<DSH_HOME>/diagram-design/skills`) that provisions itself on
activation: pinned download with SHA-256 verification, atomic unpack, Python venv with
`playwright==1.60.0`, Chromium reuse-or-download, and a `python3` shim for spawned shells.
Provisioning verifies itself with `self_check.py`, `mermaid_extract.py`, `export_svg.py` and
`export_png.py` before claiming success, and reports its state into the model context when
something is missing. Seven `/diagram-*` commands, a CLI for diagnosis and offline installs, CI
gates, and an end-to-end suite (245 files through the accessible-SVG contract, all 238 examples
rendered, export matrix, four import extractors, command handlers, negative fixtures). Fixed:
`/diagram-export` no longer forwards unknown flags upstream, a failed run no longer leaves a stale
"all checks OK", an in-progress run no longer claims it has not started, `--uninstall` removes the
empty `skills/` parent, and patch config values are validated instead of silently coerced.

