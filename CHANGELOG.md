# Журнал изменений

Версии по [semantic versioning](https://semver.org/): `MAJOR` — ломает установку (раскладка
скилла, пути `layout`, контракт провижининга), `MINOR` — новое поведение, `PATCH` — исправление
без изменения контракта.

Релиз — это: поднять версию в `package.json`, добавить заголовок `## [x.y.z]` здесь, закоммитить,
поставить аннотированный тег `v<x.y.z>`. `scripts/verify.mjs` сверяет `package.json` с этим
файлом, поэтому отметить версию, которой нет в журнале, нельзя.

## [Unreleased]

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
