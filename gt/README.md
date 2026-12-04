# GT Manager

Статическое SPA — таблица в стиле Google Sheets поверх веб-приложения Google Apps Script.
Vanilla JS (ES6-классы), без сборки, npm-зависимостей и тестов.

## Запуск

1. Открыть `index_gt.html` через локальный http-сервер (при `file://` `fetch` к Apps Script
   блокируется CORS), например: `python -m http.server 8000` → http://localhost:8000/index_gt.html
2. В разделе «Настройки» указать URL веб-приложения Apps Script — сохраняется в
   `localStorage.gt_api_url`.
3. «Обновить» / «Синхр.» — загрузка данных; стрелки/Shift/мышь — выделение; Ctrl+C / Ctrl+V,
   Delete, Esc — буфер и очистка.

## Структура

| Файл | Роль |
|---|---|
| `index_gt.html` | Разметка, все `id`, порядок подключения скриптов (контракт) |
| `config.js` | `APP_CONFIG`, `saveConfig/getConfig` (сейчас не используется) |
| `core.js` | `TableCore`: данные, API, рендер, размеры, сохранение ячейки, toast |
| `selection.js` | `TableSelection`: выделение ячейки/диапазона/строки/колонки, drag, стрелки |
| `clipboard.js` | `TableClipboard`: копировать, вставить, очистить, заменить, заполнить |
| `formula-parser.js` | `FormulaParser`: `=...` → AST, белый список функций, буквы↔индексы |
| `formula-engine.js` | `FormulaEngine`: вычисление AST, ссылки/диапазоны, 11 функций |
| `formula-sync.js` | `FormulaSync`: отправка формул в Google и сравнение результатов |
| `ui.js` | `TableUI`: все события, хоткеи, страницы, модалка, настройки |
| `script.js` | Точка входа: `new TableCore → TableSelection → TableClipboard → TableUI` |
| `style.css` | Вёрстка и адаптив; CSS-классы — контракт с JS |
| `gs/Code.gs` | Черновик серверного кода Apps Script (с фронтендом не синхронизирован) |

## Модель данных

- `core.data = { sheet1..sheet4: { rows: [[...]] } }`, `rows[0]` — первая строка листа (заголовки).
- `core.formulas = { sheet1..sheet4: { rows: [[...]] } }` — исходный текст формул; в `data`
  формулы тоже лежат текстом, значения считаются на лету движком.
- Индексация 1-based для `row`/`col`, `data-row`, `data-col`; 0-based внутри массивов.
- `localStorage`: `gt_api_url`, `gt_display_mode`, `gt_column_widths`, `gt_row_heights`.

## Контракт API

- `GET apiUrl` → JSON: `{ "1": { values, formulas }, ... }`, либо `{ "1": [...] }`,
  либо legacy `{ sheet1: [...], ... }`.
- `POST apiUrl` (Content-Type: `text/plain`, обход CORS Apps Script) →
  `{ action: 'updateCell' | 'setFormula', sheet: '1'..'4', row, col, value | formula }`.

## Что нельзя ломать

1. Порядок `<script>` в `index_gt.html`; экземпляры создаются только в `script.js`.
2. `FormulaEngine` держит ссылку на `core.data` — после перезагрузки нужен `engine.setData(data)`.
3. Формулы хранятся отдельно (`core.formulas`) и не заменяются значениями.
4. `id` из HTML используются через `getElementById` без проверок; CSS-классы и `data-*` — контракт.
5. `core.getColumnLetter/Index` и `parser.colLetterToIndex/indexToColLetter` должны совпадать.
6. `window.tableCore/tableSelection/tableClipboard` используются внутри `core`.

## Известные незавершённости

- `config.js`, `#menuToggle`, `#displayMode` («Карточки») не подключены к логике.
- `FormulaSync.syncFormula`, `FormulaEngine.updateCell/getAllFormulas` не вызываются из UI.
- `gs/Code.gs` не содержит `doGet/doPost`-роутера и `setFormula`, формат ответа отличается от
  разбираемого фронтендом — реальный backend, судя по коду, другой.
- `maxCols` в `selection.js` берётся из `rows[0].length`, а в `renderTable()` — максимум по строкам.

## Правила для AI-сессий

См. файл `.clinerules` в этой папке: лимит на 1–3 подгружаемых файла, обязательное объявление
правок, запрет заглушек/TODO и список инвариантов.

## Если синхронизация не идёт (телефон, мобильная сеть)

Apps Script отвечает не сразу, а редиректом `302 → script.googleusercontent.com`, и на мобильной сети
этот второй хост часто отваливается по таймауту. Поэтому загрузка в `core.js` сделана устойчивой:

- до 4 попыток, таймаут 45 с на попытку, паузы 0.8/2/4 с (повторы идут с `?…_gt=<ms>`, чтобы браузер
  не отдал закэшированный редирект);
- в индикаторе видно «Загрузка данных… N с (попытка K/4)» — страница не «висит» молча;
- последние удачные данные кэшируются (`localStorage.gt_cache_v1`) и показываются сразу при открытии,
  с подписью «Данные из кэша от …»;
- при ошибке появляется панель с причиной, временем, числом попыток и кнопкой «Повторить»; в настройках
  есть «Сбросить адрес» (вернуть текущий деплой, если в телефоне остался старый);
- после возврата сети или активации вкладки загрузка повторяется автоматически.

Если правка не «доехала» до телефона — проверьте `?v=<дата>` у `<script>`/`style.css` в `index_gt.html`
и обновите страницу с очисткой кэша.
