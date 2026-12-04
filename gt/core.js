// ============================================================
// core.js - ЯДРО ПРИЛОЖЕНИЯ
// Данные, API, рендеринг, управление размерами, формулы
// ============================================================

// ---- НАСТРОЙКИ ЗАГРУЗКИ (мобильная сеть) ----
// Apps Script отвечает редиректом на script.googleusercontent.com; на мобильной
// сети этот прыжок иногда отваливается — поэтому несколько попыток с паузой.
const GT_LOAD_ATTEMPTS = 4;                     // всего попыток
const GT_LOAD_TIMEOUT_MS = 45000;               // таймаут одной попытки, мс
const GT_LOAD_RETRY_DELAYS = [800, 2000, 4000]; // паузы перед повторами, мс
const GT_CACHE_KEY = 'gt_cache_v1';             // последние удачные данные

class TableCore {
    constructor() {
        this.apiUrl = localStorage.getItem('gt_api_url') || GT_DEFAULT_API_URL;
        this.data = { 
            sheet1: { rows: [] },
            sheet2: { rows: [] },
            sheet3: { rows: [] },
            sheet4: { rows: [] }
        };
        this.formulas = {
            sheet1: { rows: [] },
            sheet2: { rows: [] },
            sheet3: { rows: [] },
            sheet4: { rows: [] }
        };
        this.currentSheet = 'sheet1';

        // ---- СОСТОЯНИЕ ЗАГРУЗКИ (повторы, кэш, защита от параллельных запросов) ----
        this.loadPromise = null;      // текущая загрузка: повторные нажатия не плодят запросы
        this.loadAttempt = 0;         // номер текущей попытки
        this.lastLoadOk = null;       // null — ещё не грузили, true/false — результат
        this.lastLoadInfo = null;     // {ms, attempts, bytes, at|error}
        this.lastPayloadBytes = 0;    // размер последнего ответа, КБ
        this.cachedAt = 0;            // когда сохранён кэш данных
        
        this.columnWidths = JSON.parse(localStorage.getItem('gt_column_widths') || '{}');
        this.rowHeights = JSON.parse(localStorage.getItem('gt_row_heights') || '{}');

        // ---- ФОРМАТЫ ЯЧЕЕК ----
        // Локальные (пользовательские) форматы: { sheet1: { "3_7": {type,decimals,thousands} } }
        try {
            this.cellFormats = JSON.parse(localStorage.getItem('gt_cell_formats') || '{}');
        } catch (e) {
            this.cellFormats = {};
        }
        if (!this.cellFormats || typeof this.cellFormats !== 'object') {
            this.cellFormats = {};
        }
        // Форматы из Google (getNumberFormats), только для просмотра/отображения
        this.remoteFormats = { sheet1: {}, sheet2: {}, sheet3: {}, sheet4: {} };
        // Кэш разбора строк формата Google
        this.formatParseCache = {};

        // ---- ЦВЕТА ЯЧЕЕК ----
        // Локальные цвета (оптимистичное отображение до синхронизации): { sheet1: { "3_7": {background,fontColor} } }
        this.cellColors = {};
        // Цвета из Google (backgrounds/fontColors), источник истины при синхронизации
        this.remoteColors = { sheet1: {}, sheet2: {}, sheet3: {}, sheet4: {} };
        
        // ---- ДВИЖОК ФОРМУЛ ----
        if (typeof FormulaParser !== 'undefined') {
            this.formulaParser = new FormulaParser();
            this.engine = new FormulaEngine(this.data);
            this.sync = new FormulaSync(this.apiUrl, this.engine);
        } else {
            this.formulaParser = null;
            this.engine = null;
            this.sync = null;
        }
    }

    // ============================================================
    // ЗАГРУЗКА ДАННЫХ (С ПАРСИНГОМ ЗНАЧЕНИЙ И ФОРМУЛ)
    // Мобильная сеть: Apps Script отвечает редиректом на
    // script.googleusercontent.com, и этот «прыжок» на телефоне часто
    // отваливается по таймауту. Поэтому: таймаут на попытку, повторы
    // с паузой, прогресс в секундах и кэш последних удачных данных.
    // ============================================================
    async loadData() {
        if (!this.apiUrl) {
            alert('❌ Сначала настройте API URL в разделе "Настройки"');
            return false;
        }

        // Одна загрузка за раз: повторные нажатия «Синхр.» не плодят запросы к Google
        if (this.loadPromise) return this.loadPromise;

        this.loadPromise = this.performLoad().finally(() => {
            this.loadPromise = null;
        });
        return this.loadPromise;
    }

    // Одна загрузка: попытки, прогресс, кэш, отчёт об ошибке
    async performLoad() {
        const loading = document.getElementById('loadingIndicator');
        const errorBox = document.getElementById('loadErrorBox');
        const startedAt = Date.now();

        if (errorBox) errorBox.hidden = true;
        if (loading) loading.style.display = 'flex';
        this.loadAttempt = 0;

        // Тикающий прогресс: «Загрузка… 12 с» — иначе на телефоне кажется, что зависло
        const ticker = setInterval(() => {
            if (this.loadAttempt <= 1) this.showLoadProgress(loading, this.loadAttempt, startedAt);
        }, 500);

        try {
            const result = await this.requestPayload(loading, startedAt);

            this.applyPayload(result);
            this.afterLoad();
            this.cacheLastPayload(result);

            const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
            this.lastLoadOk = true;
            this.lastLoadInfo = {
                ms: Date.now() - startedAt,
                attempts: this.loadAttempt,
                bytes: this.lastPayloadBytes,
                at: Date.now()
            };

            if (loading) loading.style.display = 'none';
            this.showToast(`✅ Данные загружены: ${this.countRows()} строк за ${seconds} с`);
            return true;

        } catch (error) {
            this.lastLoadOk = false;
            this.lastLoadInfo = {
                ms: Date.now() - startedAt,
                attempts: this.loadAttempt,
                error: String(error && error.message ? error.message : error)
            };

            const details = `${Math.round((Date.now() - startedAt) / 1000)} с · `
                + `попыток: ${this.loadAttempt} из ${GT_LOAD_ATTEMPTS}`
                + (this.lastPayloadBytes ? ` · ответ: ${this.lastPayloadBytes} КБ` : '')
                + ` · ${String(this.apiUrl).substring(0, 64)}…`;

            console.error('❌ Ошибка загрузки:', error);
            this.showLoadError(loading, this.humanizeError(error), details);
            return false;

        } finally {
            clearInterval(ticker);
        }
    }

    // Запрос с повторами: одна неудача ещё не приговор (мобильная сеть, блокировки)
    async requestPayload(loading, startedAt) {
        let lastError = null;

        for (let attempt = 1; attempt <= GT_LOAD_ATTEMPTS; attempt++) {
            this.loadAttempt = attempt;

            if (attempt > 1) {
                const delay = GT_LOAD_RETRY_DELAYS[Math.min(attempt - 2, GT_LOAD_RETRY_DELAYS.length - 1)];
                this.showLoadProgress(loading, attempt, startedAt, lastError);
                await this.sleep(delay);
            } else {
                this.showLoadProgress(loading, attempt, startedAt);
            }

            try {
                const text = await this.requestText(this.buildRequestUrl(attempt), GT_LOAD_TIMEOUT_MS);
                return this.parsePayloadText(text);
            } catch (error) {
                lastError = error;
                console.warn(`⚠️ Попытка ${attempt}/${GT_LOAD_ATTEMPTS}: ${error.message}`);
            }
        }

        throw lastError || new Error('Не удалось загрузить данные');
    }

    // Адрес запроса: первая попытка — ровно как раньше (контракт с Apps Script),
    // чётные повторы — с меткой времени, чтобы браузер не отдал закэшированный редирект
    buildRequestUrl(attempt) {
        const url = String(this.apiUrl || '').trim();
        if (attempt % 2 === 1) return url;
        const separator = url.indexOf('?') === -1 ? '?' : '&';
        return url + separator + '_gt=' + Date.now();
    }

    // fetch + чтение тела под ОДНИМ таймаутом (иначе тело может «висеть» минутами)
    async requestText(url, timeoutMs) {
        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

        try {
            const options = {
                method: 'GET',
                cache: 'no-store',
                redirect: 'follow',
                credentials: 'omit'
            };
            if (controller) options.signal = controller.signal;

            const response = await fetch(url, options);
            if (!response.ok) {
                const httpError = new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
                httpError.status = response.status;
                throw httpError;
            }

            const text = await response.text();
            this.lastPayloadBytes = Math.round(text.length / 1024);

            if (!text || !text.trim()) throw new Error('Google вернул пустой ответ');
            if (text.trim().charAt(0) === '<') {
                throw new Error('Google вернул HTML-страницу вместо данных');
            }
            return text;

        } catch (error) {
            if (error && error.name === 'AbortError') {
                const timeoutError = new Error(`Google не ответил за ${Math.round(timeoutMs / 1000)} с`);
                timeoutError.timeout = true;
                throw timeoutError;
            }
            throw error;

        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    // JSON-разбор ответа + отказ бэкенда (result.error)
    parsePayloadText(text) {
        let result;
        try {
            result = JSON.parse(text);
        } catch (e) {
            throw new Error(`Невалидный JSON: ${text.substring(0, 100)}...`);
        }
        if (result && result.error && result.success !== true) {
            throw new Error('Ответ Google: ' + result.error);
        }
        return result;
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Прогресс загрузки: секунды и номер попытки, чтобы не казалось, что «зависло»
    showLoadProgress(loading, attempt, startedAt, lastError) {
        if (!loading) return;
        const seconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
        const current = Math.min(Math.max(attempt || 1, 1), GT_LOAD_ATTEMPTS);
        let retry = '';
        if (current > 1 && lastError) {
            const reason = this.escapeHtml(this.humanizeError(lastError));
            retry = `<br><small style="color:#b26a00;">повтор ${current}/${GT_LOAD_ATTEMPTS}: ${reason}</small>`;
        }
        loading.style.display = 'flex';
        loading.innerHTML = `<i class="fas fa-spinner fa-spin"></i>
            <span>Загрузка данных… ${seconds} с (попытка ${current}/${GT_LOAD_ATTEMPTS})${retry}</span>`;
    }

    // Ошибка загрузки: панель с причиной и кнопкой «Повторить»
    showLoadError(loading, message, details) {
        if (loading) loading.style.display = 'none';

        const box = document.getElementById('loadErrorBox');
        const text = document.getElementById('loadErrorText');
        const detailsEl = document.getElementById('loadErrorDetails');
        if (box && text) {
            text.textContent = message;
            if (detailsEl) detailsEl.textContent = details || '';
            box.hidden = false;
            return;
        }

        // Резервный вариант, если разметки с панелью нет
        if (loading) {
            loading.innerHTML = `
                <i class="fas fa-exclamation-triangle" style="color: #f44336;"></i>
                <span>❌ Ошибка: ${this.escapeHtml(message)}</span>
                <br><small style="color:#666;font-size:12px;">${this.escapeHtml(details || '')}</small>
            `;
            loading.style.display = 'flex';
        }
    }

    // Понятная причина вместо «Failed to fetch»
    humanizeError(error) {
        if (!error) return 'неизвестная ошибка';
        const text = String(error.message || error);
        if (error.timeout) return text;
        if (/Failed to fetch|NetworkError|Load failed|Network request failed|ERR_/i.test(text)) {
            return 'нет связи с Google — сеть или блокировка';
        }
        if (/HTTP 404/.test(text)) return 'адрес деплоя не найден (404) — нажмите «Сбросить адрес»';
        if (/HTTP 40[13]/.test(text)) return 'нет доступа к деплою (в Apps Script: «Кто имеет доступ: все»)';
        if (/HTML-страницу/.test(text)) return 'Google вернул страницу входа вместо данных';
        if (/HTTP 5\d\d/.test(text)) return 'ошибка на стороне Google — повторите позже';
        if (/Невалидный JSON/.test(text)) return 'ответ Google не JSON — проверьте адрес деплоя';
        return text;
    }

    escapeHtml(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ============================================================
    // НАЛОЖЕНИЕ ФОРМУЛ НА ЗНАЧЕНИЯ
    // API отдаёт значения (посчитанные Google) и формулы раздельно;
    // для пересчёта на лету текст формулы должен лежать в data.rows
    // ============================================================
    mergeFormulasIntoData(sheetName) {
        const dataSheet = this.data[sheetName];
        const formulaSheet = this.formulas[sheetName];
        if (!dataSheet || !formulaSheet) return;

        const dataRows = dataSheet.rows || [];
        const formulaRows = formulaSheet.rows || [];

        for (let r = 0; r < formulaRows.length && r < dataRows.length; r++) {
            const formulaRow = formulaRows[r] || [];
            const dataRow = dataRows[r];
            if (!dataRow) continue;

            for (let c = 0; c < formulaRow.length; c++) {
                const formula = formulaRow[c];
                if (!formula) continue;
                if (!this.formulaParser) continue;
                if (!this.formulaParser.isFormula(formula)) continue;
                // Формулы, которые движок не умеет считать, не накладываем:
                // остаётся значение, посчитанное Google (без #ERROR на экране)
                if (this.hasParseError(this.formulaParser.parse(formula))) continue;
                dataRow[c] = formula;
            }
        }
    }

    // ============================================================
    // ПРОВЕРКА AST НА ОШИБКИ ПАРСИНГА
    // ============================================================
    hasParseError(node) {
        if (!node || typeof node !== 'object') return false;
        if (node.type === 'error') return true;
        if (Array.isArray(node.args)) {
            for (const arg of node.args) {
                if (this.hasParseError(arg)) return true;
            }
        }
        if (node.left && this.hasParseError(node.left)) return true;
        if (node.right && this.hasParseError(node.right)) return true;
        return false;
    }

    // Разбор ответа API в this.data/this.formulas (все исторические форматы)
    applyPayload(result) {
        console.log('📊 Структура ответа:', Object.keys(result));

        const sheetKeys = ["1", "2", "3", "4"];
        let loaded = false;

        for (const key of sheetKeys) {
            const data = result[key];
            if (!data) continue;

            const sheetName = 'sheet' + key;
            this.remoteFormats[sheetName] = {};
            this.remoteColors[sheetName] = {};

            // ---- ВАРИАНТ 1: { values: [...], formulas: [...] } ----
            if (data.values && Array.isArray(data.values)) {
                this.data[sheetName] = { rows: data.values };

                // Сохраняем формулы
                this.formulas[sheetName] = { rows: [] };
                if (data.formulas && Array.isArray(data.formulas)) {
                    for (let r = 0; r < data.formulas.length; r++) {
                        this.formulas[sheetName].rows[r] = [];
                        for (let c = 0; c < data.formulas[r].length; c++) {
                            this.formulas[sheetName].rows[r][c] = data.formulas[r][c] || '';
                        }
                    }
                }
                // Форматы из Google (если Apps Script возвращает formats/numberFormats)
                this.remoteFormats[sheetName] = this.parseFormatsPayload(data.formats || data.numberFormats);
                // Цвета из Google
                this.remoteColors[sheetName] = this.parseColorsPayload(data.backgrounds, data.fontColors);
                loaded = true;
                console.log(`✅ Лист ${key} загружен: ${data.values.length} строк, ${data.formulas ? data.formulas.length : 0} формул`);
                continue;
            }

            // ---- ВАРИАНТ 2: просто массив (старый формат) ----
            if (Array.isArray(data)) {
                this.data[sheetName] = { rows: data };
                this.formulas[sheetName] = { rows: [] };
                loaded = true;
                console.log(`✅ Лист ${key} загружен (только значения): ${data.length} строк`);
                continue;
            }
        }

        // ---- ВАРИАНТ 3: пакет склада {stock, logs, balance, diff} ----
        // Текущий Apps Script (вместе с WRB API) отдаёт именно такой пакет:
        // stock → лист 1, logs → лист 2, balance → лист 3, diff → лист 4.
        if (!loaded) {
            const packageMap = { '1': 'stock', '2': 'logs', '3': 'balance', '4': 'diff' };
            for (const key of ['1', '2', '3', '4']) {
                const packed = result[packageMap[key]];
                if (!packed) continue;
                const rows = Array.isArray(packed) ? packed : (packed.values || null);
                if (!rows) continue;
                const sheetName = 'sheet' + key;
                this.data[sheetName] = { rows: rows };
                this.formulas[sheetName] = { rows: [] };
                this.remoteFormats[sheetName] = {};
                this.remoteColors[sheetName] = {};
                loaded = true;
                console.log(`✅ Лист ${key} загружен из пакета (${packageMap[key]}): ${rows.length} строк`);
            }
        }

        if (!loaded) {
            // Проверяем старый формат sheet1, sheet2, ...
            for (const key of ['sheet1', 'sheet2', 'sheet3', 'sheet4']) {
                const data = result[key];
                if (data && Array.isArray(data)) {
                    this.data[key] = { rows: data };
                    this.formulas[key] = { rows: [] };
                    this.remoteFormats[key] = {};
                    loaded = true;
                    console.log(`✅ ${key} загружен (старый формат): ${data.length} строк`);
                }
            }
        }

        if (!loaded) {
            throw new Error('Не удалось распарсить данные. Получены ключи: ' + Object.keys(result).join(', '));
        }
        return true;
    }

    // Постобработка после применения данных: формулы, отрисовка, статистика
    afterLoad() {
        // Возвращаем текст формул в данные, чтобы значения считались на лету
        this.cellColors = {};
        ['sheet1', 'sheet2', 'sheet3', 'sheet4'].forEach(key => this.mergeFormulasIntoData(key));

        if (this.engine) {
            this.engine.setData(this.data);
        }
        if (this.sync) {
            this.sync.clearStatuses();
        }

        this.renderTable();
        this.updateStats();
        this.updateOverview();

        if (this.data[this.currentSheet].rows.length > 0) {
            if (window.tableSelection && typeof window.tableSelection.selectCell === 'function') {
                window.tableSelection.selectCell(1, 1);
            }
        }
    }

    // Сколько всего строк во всех листах (для тоста и отчёта)
    countRows() {
        let total = 0;
        ['sheet1', 'sheet2', 'sheet3', 'sheet4'].forEach(key => {
            total += (this.data[key] && this.data[key].rows ? this.data[key].rows.length : 0);
        });
        return total;
    }

    // ============================================================
    // КЭШ ПОСЛЕДНИХ УДАЧНЫХ ДАННЫХ
    // На телефоне приложение открывается сразу с данными, даже если
    // Google сейчас недоступен; свежие данные догружаются следом.
    // ============================================================
    cacheLastPayload(result) {
        this.cachedAt = Date.now();
        try {
            localStorage.setItem(GT_CACHE_KEY, JSON.stringify({ ts: this.cachedAt, payload: result }));
        } catch (e) {
            console.warn('⚠️ Кэш данных не сохранён:', e.message);
        }
    }

    restoreCachedData() {
        let cached = null;
        try {
            cached = JSON.parse(localStorage.getItem(GT_CACHE_KEY) || 'null');
        } catch (e) {
            cached = null;
        }
        if (!cached || !cached.payload) return false;

        try {
            this.applyPayload(cached.payload);
        } catch (e) {
            console.warn('⚠️ Кэш данных не подошёл:', e.message);
            return false;
        }

        this.afterLoad();
        this.cachedAt = cached.ts || 0;

        const lastSync = document.getElementById('lastSync');
        if (lastSync && this.cachedAt) {
            lastSync.textContent = `Данные из кэша от ${new Date(this.cachedAt).toLocaleString()}`;
        }
        return true;
    }

    // Нужна ли автозагрузка (после возврата сети/активации вкладки)
    needsReload() {
        return this.lastLoadOk === false && !this.loadPromise;
    }

    // ============================================================
    // СИНХРОНИЗАЦИЯ
    // ============================================================
    async syncData() {
        const btn = document.getElementById('syncBtn');
        const icon = btn ? btn.querySelector('i') : null;
        const status = btn ? btn.querySelector('.sync-status') : null;

        if (btn) btn.disabled = true;
        if (icon) icon.classList.add('fa-spin');
        if (status) status.textContent = 'Синхр...';

        const ok = await this.loadData();

        if (icon) icon.classList.remove('fa-spin');
        if (status) status.textContent = 'Синхр.';
        if (btn) {
            btn.disabled = false;
            btn.style.background = ok ? 'rgba(76, 175, 80, 0.4)' : 'rgba(244, 67, 54, 0.5)';
            setTimeout(() => { btn.style.background = ''; }, ok ? 1000 : 2500);
        }
        return ok;
    }

    // ============================================================
    // ПЕРЕКЛЮЧЕНИЕ ЛИСТА
    // ============================================================
    switchSheet(sheetName) {
        this.currentSheet = sheetName;
        if (window.tableSelection) {
            window.tableSelection.clearSelection();
        }
        this.renderTable();
        this.updateStats();
        const currentData = this.data[this.currentSheet];
        if (currentData.rows.length > 0 && window.tableSelection) {
            window.tableSelection.selectCell(1, 1);
        }
        const sheetLabels = { sheet1: 'Лист 1', sheet2: 'Лист 2', sheet3: 'Лист 3', sheet4: 'Лист 4' };
        document.getElementById('sheetNameDisplay').textContent = sheetLabels[sheetName] || sheetName;
    }

    // ============================================================
    // ОТРИСОВКА ТАБЛИЦЫ
    // ============================================================
    renderTable() {
        const thead = document.getElementById('tableHead');
        const tbody = document.getElementById('tableBody');

        const currentData = this.data[this.currentSheet] || { rows: [] };
        const rows = currentData.rows || [];

        let maxCols = 0;
        rows.forEach(row => {
            if (row && row.length > maxCols) maxCols = row.length;
        });

        const colWidths = this.calculateColumnWidths(rows, maxCols);
        this.saveColumnWidths(colWidths);

        let headerHtml = '<tr>';
        headerHtml += `<th class="row-header corner-header" data-action="selectAll" title="Выделить всё">`;
        headerHtml += `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;">`;
        headerHtml += `<i class="fas fa-caret-down" style="font-size:10px;color:#1b5e20;"></i>`;
        headerHtml += `</div></th>`;
        
        for (let i = 0; i < maxCols; i++) {
            const letter = this.getColumnLetter(i);
            const width = colWidths[i] || 120;
            headerHtml += `<th class="col-header" data-action="selectColumn" data-col-index="${i + 1}" data-letter="${letter}" 
                           style="min-width:${width}px; max-width:${width}px; cursor:pointer;">
                           ${letter}</th>`;
        }
        headerHtml += '</tr>';
        thead.innerHTML = headerHtml;

        if (rows.length > 0) {
            let bodyHtml = '';
            const sheetKey = `${this.currentSheet}`;
            rows.forEach((row, rowIndex) => {
                const actualRow = rowIndex + 1;
                
                let rowHeight = '';
                if (this.rowHeights[sheetKey] && this.rowHeights[sheetKey][actualRow]) {
                    rowHeight = `height: ${this.rowHeights[sheetKey][actualRow]}px;`;
                }
                
                bodyHtml += `<tr style="${rowHeight}">`;
                bodyHtml += `<td class="row-header" data-action="selectRow" data-row-index="${actualRow}" 
                              style="cursor:pointer;">${actualRow}</td>`;
                
                for (let colIndex = 0; colIndex < maxCols; colIndex++) {
                    const actualCol = colIndex + 1;
                    let value = row && row[colIndex] !== undefined && row[colIndex] !== null ? row[colIndex] : '';
                    const width = colWidths[colIndex] || 120;
                    
                    let displayValue = value;
                    if (this.formulaParser && this.formulaParser.isFormula(value)) {
                        try {
                            const result = this.engine.evaluate(value, this.currentSheet);
                            displayValue = result !== undefined && result !== null ? result : value;
                        } catch (e) {
                            displayValue = '#ERROR';
                        }
                    }

                    // ---- ФОРМАТ ЯЧЕЙКИ (просмотр формата Google / локальный) ----
                    const cellFormat = this.getCellFormat(actualRow, actualCol);
                    const formatType = cellFormat ? cellFormat.type : 'general';
                    const formattedValue = this.formatCellValue(displayValue, cellFormat);
                    const formatTitle = cellFormat ? ` title="Формат: ${this.getFormatLabel(cellFormat)}"` : '';

                    // ---- ЦВЕТА ЯЧЕЙКИ (заливка + цвет текста) ----
                    const cellColor = this.getCellColor(actualRow, actualCol);
                    const colorStyle = this.buildCellColorStyle(cellColor);

                    bodyHtml += `<td data-row="${actualRow}" data-col="${actualCol}" 
                                   data-format="${formatType}"
                                   class="data-cell"${formatTitle}
                                   style="min-width:${width}px; max-width:${width}px; 
                                          word-wrap: break-word; white-space: normal; 
                                          padding: 6px 8px; cursor: cell; user-select: none;
                                          position: relative;${colorStyle}">${formattedValue}</td>`;
                }
                bodyHtml += '</tr>';
            });
            tbody.innerHTML = bodyHtml;
        } else {
            bodyHtml = `<tr>
                <td class="row-header">1</td>
                <td colspan="${Math.max(maxCols, 1)}" style="text-align:center; padding:20px; color:#999;">
                    Нет данных для отображения
                </td>
            </tr>`;
            tbody.innerHTML = bodyHtml;
        }

        if (window.tableSelection && window.tableSelection.selectionRange) {
            window.tableSelection.updateSelectionVisual();
        }

        const sheetLabels = { sheet1: 'Лист 1', sheet2: 'Лист 2', sheet3: 'Лист 3', sheet4: 'Лист 4' };
        document.getElementById('sheetNameDisplay').textContent = sheetLabels[this.currentSheet] || this.currentSheet;
    }

    // ============================================================
    // РАСЧЁТ ШИРИНЫ КОЛОНОК
    // ============================================================
    calculateColumnWidths(rows, maxCols) {
        const colWidths = [];
        if (rows.length === 0 || maxCols === 0) {
            for (let i = 0; i < maxCols; i++) {
                colWidths.push(120);
            }
            return colWidths;
        }

        const dataRows = rows.slice(1);

        for (let colIndex = 0; colIndex < maxCols; colIndex++) {
            let maxLength = 0;
            dataRows.forEach(row => {
                if (row && row[colIndex] !== undefined && row[colIndex] !== null) {
                    const text = String(row[colIndex]);
                    const length = this.getStringWidth(text);
                    if (length > maxLength) maxLength = length;
                }
            });
            let width = Math.max(80, Math.min(maxLength * 8 + 20, 350));
            
            const sheetKey = `${this.currentSheet}`;
            if (this.columnWidths[sheetKey] && this.columnWidths[sheetKey][colIndex] !== undefined) {
                width = this.columnWidths[sheetKey][colIndex];
            }
            colWidths.push(width);
        }
        return colWidths;
    }

    saveColumnWidths(colWidths) {
        const sheetKey = `${this.currentSheet}`;
        if (!this.columnWidths[sheetKey]) {
            this.columnWidths[sheetKey] = {};
            colWidths.forEach((width, index) => {
                this.columnWidths[sheetKey][index] = width;
            });
        }
    }

    // ============================================================
    // ФОРМАТЫ ЯЧЕЕК
    // Просмотр формата из Google (getNumberFormats) и локальное
    // изменение формата с попыткой сохранить его в Google (setFormat)
    // ============================================================

    // Формат конкретной ячейки: локальный -> Google -> null (Авто)
    getCellFormat(row, col) {
        return this.getCellFormatInfo(row, col).format;
    }

    getCellFormatInfo(row, col) {
        const sheet = this.currentSheet;
        const key = row + '_' + col;
        const local = this.cellFormats[sheet] ? this.cellFormats[sheet][key] : null;
        const pattern = (this.remoteFormats[sheet] && this.remoteFormats[sheet][key]) || '';
        if (local) {
            return { format: local, local: local, pattern: pattern, source: 'local' };
        }
        if (pattern) {
            return { format: this.parseNumberFormat(pattern), local: null, pattern: pattern, source: 'google' };
        }
        return { format: null, local: null, pattern: '', source: 'default' };
    }

    // Человекочитаемое название формата
    getFormatLabel(format) {
        if (!format || !format.type || format.type === 'general') return 'Авто';
        const names = {
            number: 'Число',
            currency: 'Валюта',
            percent: 'Процент',
            date: 'Дата',
            time: 'Время',
            datetime: 'Дата и время',
            text: 'Текст'
        };
        let label = names[format.type] || 'Авто';
        const decimals = parseInt(format.decimals, 10) || 0;
        if ((format.type === 'number' || format.type === 'currency' || format.type === 'percent') && decimals > 0) {
            label += ', ' + decimals + ' зн.';
        }
        return label;
    }

    // Форматы из ответа GET: 2D-массив (getNumberFormats) или объект "A1"/"3_7" -> шаблон
    parseFormatsPayload(payload) {
        const map = {};
        if (!payload) return map;

        if (Array.isArray(payload)) {
            for (let r = 0; r < payload.length; r++) {
                const row = payload[r];
                if (!Array.isArray(row)) continue;
                for (let c = 0; c < row.length; c++) {
                    const pattern = row[c];
                    if (this.isCellFormatDefault(pattern)) continue;
                    map[(r + 1) + '_' + (c + 1)] = pattern;
                }
            }
            return map;
        }

        if (typeof payload === 'object') {
            Object.keys(payload).forEach(key => {
                const pattern = payload[key];
                if (this.isCellFormatDefault(pattern)) return;
                const normalized = this.parseFormatKey(key);
                if (normalized) map[normalized] = pattern;
            });
        }
        return map;
    }

    // Приводит ключ формата к виду "строка_колонка"
    parseFormatKey(key) {
        const text = String(key || '').trim();
        if (/^\d+_\d+$/.test(text)) return text;
        const match = /^([A-Za-z]+)(\d+)$/.exec(text);
        if (!match) return null;
        const colIndex = this.getColumnIndex(match[1].toUpperCase());
        if (colIndex < 0) return null;
        return match[2] + '_' + (colIndex + 1);
    }

    // Формат по умолчанию (Google отдаёт "0.############" для Авто)
    isCellFormatDefault(pattern) {
        if (!pattern || typeof pattern !== 'string') return true;
        const text = pattern.trim();
        return text === '' || text === 'General' || text === '0.############';
    }

    // Разбор шаблона Google ("#,##0.00", "0%", "DD.MM.YYYY", "@") в тип формата
    parseNumberFormat(pattern) {
        if (!pattern || typeof pattern !== 'string') {
            return { type: 'general', decimals: 0, thousands: false };
        }
        if (this.formatParseCache[pattern]) {
            return this.formatParseCache[pattern];
        }

        const section = pattern.split(';')[0] || '';
        const cleaned = section.replace(/"[^"]*"/g, '');
        let format;

        if (section.indexOf('@') !== -1) {
            format = { type: 'text', decimals: 0, thousands: false };
        } else if (section.indexOf('%') !== -1) {
            format = { type: 'percent', decimals: this.countFormatDecimals(section), thousands: false };
        } else if (/[dy]/i.test(cleaned) || /[hs]/i.test(cleaned)) {
            const hasDate = /[dy]/i.test(cleaned);
            const hasTime = /[hs]/i.test(cleaned);
            format = {
                type: hasDate && hasTime ? 'datetime' : (hasDate ? 'date' : 'time'),
                decimals: 0,
                thousands: false
            };
        } else {
            const isCurrency = /[₽$€£¥₸]|руб|usd|eur|byn|kzt|грн/i.test(section);
            const decimals = this.countFormatDecimals(section);
            const thousands = /#,##0/.test(section);
            format = {
                type: isCurrency ? 'currency' : 'number',
                decimals: decimals,
                thousands: thousands
            };
        }

        this.formatParseCache[pattern] = format;
        return format;
    }

    // Количество знаков после запятой в шаблоне
    countFormatDecimals(pattern) {
        const section = String(pattern || '').split(';')[0].replace(/"[^"]*"/g, '');
        const match = section.match(/\.([0#]+)/);
        return match ? match[1].length : 0;
    }

    // Обратное преобразование: формат сайта -> шаблон Google
    buildNumberFormat(format) {
        const type = format && format.type ? format.type : 'general';
        const decimals = Math.max(0, Math.min(10, parseInt(format && format.decimals, 10) || 0));
        const zeros = decimals > 0 ? '.' + '0'.repeat(decimals) : '';
        const integerPart = format && format.thousands ? '#,##0' : '0';
        switch (type) {
            case 'number': return integerPart + zeros;
            case 'currency': return integerPart + zeros + ' "₽"';
            case 'percent': return '0' + zeros + '%';
            case 'date': return 'DD.MM.YYYY';
            case 'time': return 'HH:MM';
            case 'datetime': return 'DD.MM.YYYY HH:MM';
            case 'text': return '@';
            default: return '0.############';
        }
    }

    // Форматирование значения для отображения в ячейке
    formatCellValue(value, format) {
        if (value === null || value === undefined) return '';
        if (!format || !format.type || format.type === 'general') return value;

        const text = String(value);
        if (text === '') return '';
        if (/^#(REF|VALUE|DIV\/0|NUM|NAME|N\/A|ERROR)/.test(text)) return text;
        if (format.type === 'text') return text;

        const decimals = Math.max(0, Math.min(10, parseInt(format.decimals, 10) || 0));

        if (format.type === 'date' || format.type === 'time' || format.type === 'datetime') {
            const date = this.parseCellDate(value);
            if (!date) return text;
            return this.formatDateValue(date, format.type);
        }

        const number = this.toNumberValue(value);
        if (number === null) {
            // Текст в числовом формате Google показывает без изменений
            return text;
        }

        const options = {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
            useGrouping: format.thousands ? true : false
        };

        switch (format.type) {
            case 'currency':
                return number.toLocaleString('ru-RU', options) + ' ₽';
            case 'percent': {
                const percentValue = parseFloat((number * 100).toFixed(Math.min(decimals + 2, 12)));
                return percentValue.toLocaleString('ru-RU', options) + '%';
            }
            case 'number':
            default:
                return number.toLocaleString('ru-RU', options);
        }
    }

    // Число из значения ячейки или null, если это не число
    toNumberValue(value) {
        if (typeof value === 'number') {
            return isFinite(value) ? value : null;
        }
        if (typeof value === 'boolean') {
            return value ? 1 : 0;
        }
        if (value === null || value === undefined) return null;
        const text = String(value).trim();
        if (text === '') return null;
        let normalized = text.replace(/\s/g, '').replace(/\u00A0/g, '');
        if (normalized.indexOf(',') !== -1 && normalized.indexOf('.') === -1) {
            normalized = normalized.replace(',', '.');
        }
        if (/^[-+]?\d+(\.\d+)?%$/.test(normalized)) {
            return parseFloat(normalized) / 100;
        }
        if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) {
            return null;
        }
        const number = parseFloat(normalized);
        return isNaN(number) ? null : number;
    }

    // Дата из значения ячейки (ISO-строка Google, ДД.ММ.ГГГГ или серийный номер)
    parseCellDate(value) {
        if (value instanceof Date) {
            return isNaN(value.getTime()) ? null : value;
        }
        if (typeof value === 'number' && isFinite(value)) {
            const serialDate = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000));
            return isNaN(serialDate.getTime()) ? null : serialDate;
        }
        const text = String(value === null || value === undefined ? '' : value).trim();
        if (!text) return null;

        let match = /^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
        if (match) {
            const date = new Date(
                Number(match[3]), Number(match[2]) - 1, Number(match[1]),
                Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0)
            );
            return isNaN(date.getTime()) ? null : date;
        }

        match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?/.exec(text);
        if (match) {
            const date = new Date(
                Number(match[1]), Number(match[2]) - 1, Number(match[3]),
                Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0)
            );
            return isNaN(date.getTime()) ? null : date;
        }

        const parsed = new Date(text);
        return isNaN(parsed.getTime()) ? null : parsed;
    }

    formatDateValue(date, type) {
        const pad = (num) => String(num).padStart(2, '0');
        const datePart = pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '.' + date.getFullYear();
        const timePart = pad(date.getHours()) + ':' + pad(date.getMinutes());
        if (type === 'date') return datePart;
        if (type === 'time') return timePart;
        return datePart + ' ' + timePart;
    }

    // Приводит диапазон(ы) к массиву прямоугольников
    toRectList(rects) {
        if (!rects) return [];
        if (Array.isArray(rects)) return rects.filter(Boolean);
        return [rects];
    }

    // Границы прямоугольника (1-based); принимает и {startRow...}, и {minRow...}
    getRectBounds(rect) {
        const startRow = rect.minRow !== undefined ? rect.minRow : rect.startRow;
        const endRow = rect.maxRow !== undefined ? rect.maxRow : rect.endRow;
        const startCol = rect.minCol !== undefined ? rect.minCol : rect.startCol;
        const endCol = rect.maxCol !== undefined ? rect.maxCol : rect.endCol;
        return {
            startRow: Math.min(startRow, endRow),
            endRow: Math.max(startRow, endRow),
            startCol: Math.min(startCol, endCol),
            endCol: Math.max(startCol, endCol)
        };
    }

    // Применение формата к диапазону(ам): локально + попытка сохранить в Google
    async setSelectionFormat(range, format) {
        const rects = this.toRectList(range);
        if (rects.length === 0) return 'local';

        const sheet = this.currentSheet;
        const type = format && format.type ? format.type : 'general';

        // "Авто": убираем локальный формат, показываем формат Google
        if (type === 'general') {
            this.clearSelectionFormat(rects);
            return 'general';
        }

        const cleanFormat = {
            type: type,
            decimals: Math.max(0, Math.min(10, parseInt(format && format.decimals, 10) || 0)),
            thousands: !!(format && format.thousands)
        };

        if (!this.cellFormats[sheet]) this.cellFormats[sheet] = {};
        rects.forEach(rect => {
            const bounds = this.getRectBounds(rect);
            for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                    this.cellFormats[sheet][r + '_' + c] = Object.assign({}, cleanFormat);
                }
            }
        });
        this.persistCellFormats();
        this.renderTable();

        // Сохраняем в Google (если Apps Script поддерживает action "setFormat")
        if (!this.apiUrl) return 'local';

        const numberFormat = this.buildNumberFormat(cleanFormat);
        let allSaved = true;

        for (const rect of rects) {
            const bounds = this.getRectBounds(rect);
            try {
                const response = await fetch(this.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify({
                        action: 'setFormat',
                        sheet: sheet.replace('sheet', ''),
                        row: bounds.startRow,
                        col: bounds.startCol,
                        endRow: bounds.endRow,
                        endCol: bounds.endCol,
                        numberFormat: numberFormat
                    })
                });
                const text = await response.text();
                let result = null;
                try { result = JSON.parse(text); } catch (e) { result = null; }
                if (!result || result.success !== true) {
                    throw new Error(result && result.error ? result.error : 'Apps Script не поддерживает setFormat');
                }
                if (!this.remoteFormats[sheet]) this.remoteFormats[sheet] = {};
                for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                    for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                        this.remoteFormats[sheet][r + '_' + c] = numberFormat;
                    }
                }
            } catch (error) {
                allSaved = false;
                console.warn('⚠️ Формат сохранён только локально:', error.message);
            }
        }

        return allSaved ? 'google' : 'local';
    }

    // Сброс локального формата диапазона(ов) (снова формат Google)
    clearSelectionFormat(range) {
        const rects = this.toRectList(range);
        if (rects.length === 0) return;

        const sheet = this.currentSheet;
        const formats = this.cellFormats[sheet];

        if (formats) {
            rects.forEach(rect => {
                const bounds = this.getRectBounds(rect);
                for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                    for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                        delete formats[r + '_' + c];
                    }
                }
            });
        }
        this.persistCellFormats();
        this.renderTable();
    }

    persistCellFormats() {
        localStorage.setItem('gt_cell_formats', JSON.stringify(this.cellFormats));
    }

    // ============================================================
    // ЦВЕТА ЯЧЕЕК (заливка + цвет текста)
    // GET отдаёт sparse-карты backgrounds/fontColors, POST setColor
    // ============================================================

    // Карта цветов из ответа GET: объект "3_7"/"A1" -> цвет ИЛИ 2D-массив
    parseColorsPayload(backgrounds, fontColors) {
        const map = {};

        const applyPayload = (payload, field, fallback) => {
            if (!payload) return;

            if (Array.isArray(payload)) {
                for (let r = 0; r < payload.length; r++) {
                    const row = payload[r];
                    if (!Array.isArray(row)) continue;
                    for (let c = 0; c < row.length; c++) {
                        const color = this.normalizeCellColor(row[c]);
                        if (!color || color === fallback) continue;
                        const key = (r + 1) + '_' + (c + 1);
                        if (!map[key]) map[key] = {};
                        map[key][field] = color;
                    }
                }
                return;
            }

            if (typeof payload === 'object') {
                Object.keys(payload).forEach(key => {
                    const color = this.normalizeCellColor(payload[key]);
                    if (!color || color === fallback) return;
                    const normalized = this.parseFormatKey(key);
                    if (!normalized) return;
                    if (!map[normalized]) map[normalized] = {};
                    map[normalized][field] = color;
                });
            }
        };

        applyPayload(backgrounds, 'background', '#ffffff');
        applyPayload(fontColors, 'fontColor', '#000000');
        return map;
    }

    // Нормализация цвета к виду "#rrggbb"
    normalizeCellColor(value) {
        if (!value || typeof value !== 'string') return '';
        const text = value.trim().toLowerCase();
        if (/^#[0-9a-f]{3}$/.test(text)) {
            return '#' + text.charAt(1) + text.charAt(1) +
                   text.charAt(2) + text.charAt(2) +
                   text.charAt(3) + text.charAt(3);
        }
        if (/^#[0-9a-f]{6}$/.test(text)) return text;
        if (/^#[0-9a-f]{8}$/.test(text)) return text.substring(0, 7);
        return '';
    }

    // Цвет ячейки: Google -> локальный (локальный приоритетнее до синхронизации)
    getCellColor(row, col) {
        return this.getCellColorInfo(row, col).color;
    }

    getCellColorInfo(row, col) {
        const sheet = this.currentSheet;
        const key = row + '_' + col;
        const remote = (this.remoteColors[sheet] && this.remoteColors[sheet][key]) || null;
        const local = (this.cellColors[sheet] && this.cellColors[sheet][key]) || null;
        const color = Object.assign({}, remote || {}, local || {});
        return {
            color: color,
            background: color.background || '',
            fontColor: color.fontColor || '',
            source: local ? 'local' : (remote ? 'google' : 'default')
        };
    }

    // Инлайн-стиль для ячейки по её цветам
    buildCellColorStyle(color) {
        const parts = [];
        if (color && color.background) parts.push('background-color:' + color.background);
        if (color && color.fontColor) parts.push('color:' + color.fontColor);
        return parts.length > 0 ? ' ' + parts.join('; ') + ';' : '';
    }

    // Применение цветов к диапазону(ам): локально + POST setColor
    async setSelectionColor(range, colors) {
        const rects = this.toRectList(range);
        if (rects.length === 0) return 'local';

        const sheet = this.currentSheet;
        const background = this.normalizeCellColor(colors && colors.background);
        const fontColor = this.normalizeCellColor(colors && colors.fontColor);

        if (!background && !fontColor) return 'local';

        if (!this.cellColors[sheet]) this.cellColors[sheet] = {};
        rects.forEach(rect => {
            const bounds = this.getRectBounds(rect);
            for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                    const key = r + '_' + c;
                    const current = this.cellColors[sheet][key] || {};
                    this.cellColors[sheet][key] = {
                        background: background || current.background,
                        fontColor: fontColor || current.fontColor
                    };
                }
            }
        });
        this.renderTable();

        if (!this.apiUrl) return 'local';

        let allSaved = true;

        for (const rect of rects) {
            const bounds = this.getRectBounds(rect);
            try {
                const response = await fetch(this.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify({
                        action: 'setColor',
                        sheet: sheet.replace('sheet', ''),
                        row: bounds.startRow,
                        col: bounds.startCol,
                        endRow: bounds.endRow,
                        endCol: bounds.endCol,
                        background: background || undefined,
                        fontColor: fontColor || undefined
                    })
                });
                const text = await response.text();
                let result = null;
                try { result = JSON.parse(text); } catch (e) { result = null; }
                if (!result || result.success !== true) {
                    throw new Error(result && result.error ? result.error : 'Apps Script не поддерживает setColor');
                }

                if (!this.remoteColors[sheet]) this.remoteColors[sheet] = {};
                for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                    for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                        const key = r + '_' + c;
                        const current = this.remoteColors[sheet][key] || {};
                        this.remoteColors[sheet][key] = {
                            background: background || current.background,
                            fontColor: fontColor || current.fontColor
                        };
                    }
                }
            } catch (error) {
                allSaved = false;
                console.warn('⚠️ Цвет сохранён только локально:', error.message);
            }
        }

        return allSaved ? 'google' : 'local';
    }

    // Сброс цветов диапазона(ов) (к цвету по умолчанию)
    async clearSelectionColor(range) {
        const rects = this.toRectList(range);
        if (rects.length === 0) return 'local';

        const sheet = this.currentSheet;
        const dropKey = (key) => {
            if (this.cellColors[sheet]) delete this.cellColors[sheet][key];
            if (this.remoteColors[sheet]) delete this.remoteColors[sheet][key];
        };

        rects.forEach(rect => {
            const bounds = this.getRectBounds(rect);
            for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                    dropKey(r + '_' + c);
                }
            }
        });
        this.renderTable();

        if (!this.apiUrl) return 'local';

        let allSaved = true;

        for (const rect of rects) {
            const bounds = this.getRectBounds(rect);
            try {
                const response = await fetch(this.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify({
                        action: 'setColor',
                        sheet: sheet.replace('sheet', ''),
                        row: bounds.startRow,
                        col: bounds.startCol,
                        endRow: bounds.endRow,
                        endCol: bounds.endCol,
                        background: 'none',
                        fontColor: 'none'
                    })
                });
                const text = await response.text();
                let result = null;
                try { result = JSON.parse(text); } catch (e) { result = null; }
                if (!result || result.success !== true) {
                    throw new Error(result && result.error ? result.error : 'Apps Script не поддерживает setColor');
                }

                if (!this.remoteColors[sheet]) this.remoteColors[sheet] = {};
                for (let r = bounds.startRow; r <= bounds.endRow; r++) {
                    for (let c = bounds.startCol; c <= bounds.endCol; c++) {
                        delete this.remoteColors[sheet][r + '_' + c];
                    }
                }
            } catch (error) {
                allSaved = false;
                console.warn('⚠️ Сброс цвета не сохранён в Google:', error.message);
            }
        }

        return allSaved ? 'google' : 'local';
    }

    // ============================================================
    // ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
    // ============================================================
    getColumnLetter(index) {
        let letter = '';
        while (index >= 0) {
            letter = String.fromCharCode(65 + (index % 26)) + letter;
            index = Math.floor(index / 26) - 1;
        }
        return letter;
    }

    getColumnIndex(letter) {
        if (!letter) return -1;
        const cleanLetter = letter.trim().toUpperCase();
        let index = 0;
        for (let i = 0; i < cleanLetter.length; i++) {
            index = index * 26 + (cleanLetter.charCodeAt(i) - 64);
        }
        return index - 1;
    }

    getStringWidth(text) {
        if (!text) return 0;
        const str = String(text);
        let width = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str[i];
            if (/[А-Яа-яWMWMЖШЩ]/.test(char)) {
                width += 1.2;
            } else {
                width += 0.9;
            }
        }
        return Math.ceil(width);
    }

    // ============================================================
    // УПРАВЛЕНИЕ РАЗМЕРАМИ
    // ============================================================
    setColumnWidth(colIndex, width) {
        const sheetKey = `${this.currentSheet}`;
        if (!this.columnWidths[sheetKey]) {
            this.columnWidths[sheetKey] = {};
        }
        this.columnWidths[sheetKey][colIndex] = Math.max(60, Math.min(500, width));
        localStorage.setItem('gt_column_widths', JSON.stringify(this.columnWidths));
        this.renderTable();
        this.showToast(`✅ Ширина колонки ${this.getColumnLetter(colIndex)} установлена: ${width}px`);
    }

    setRowHeight(rowIndex, height) {
        const sheetKey = `${this.currentSheet}`;
        if (!this.rowHeights[sheetKey]) {
            this.rowHeights[sheetKey] = {};
        }
        this.rowHeights[sheetKey][rowIndex] = Math.max(24, Math.min(200, height));
        localStorage.setItem('gt_row_heights', JSON.stringify(this.rowHeights));
        this.renderTable();
        this.showToast(`✅ Высота строки ${rowIndex} установлена: ${height}px`);
    }

    resetSizes() {
        const sheetKey = `${this.currentSheet}`;
        delete this.columnWidths[sheetKey];
        delete this.rowHeights[sheetKey];
        localStorage.setItem('gt_column_widths', JSON.stringify(this.columnWidths));
        localStorage.setItem('gt_row_heights', JSON.stringify(this.rowHeights));
        this.renderTable();
        this.showToast('✅ Размеры сброшены к настройкам по умолчанию');
    }

    // ============================================================
    // ОБНОВЛЕНИЕ СТАТИСТИКИ
    // ============================================================
    updateStats() {
        const currentData = this.data[this.currentSheet] || { rows: [] };
        const rowCount = currentData.rows.length;
        const colCount = currentData.rows.length > 0 ? currentData.rows[0].length : 0;
        document.getElementById('rowCount').textContent = `Строк: ${rowCount}`;
        document.getElementById('colCount').textContent = `Колонок: ${colCount}`;
        document.getElementById('lastSync').textContent = 
            `Последняя синхронизация: ${new Date().toLocaleString()}`;
    }

    updateOverview() {
        let totalRecords = 0;
        ['sheet1', 'sheet2', 'sheet3', 'sheet4'].forEach(key => {
            totalRecords += this.data[key].rows.length;
        });
        document.getElementById('totalRecords').textContent = totalRecords;
        document.getElementById('dataStatus').textContent = 
            totalRecords > 0 ? '✅ Данные загружены' : '⏳ Нет данных';
    }

    // ============================================================
    // СОХРАНЕНИЕ ЯЧЕЙКИ (С СОХРАНЕНИЕМ ФОРМУЛ)
    // ============================================================
    async saveCellValue(row, col, value) {
        if (!this.apiUrl) {
            alert('API URL не настроен');
            return false;
        }

        const sheetNumber = this.currentSheet.replace('sheet', '');
        const sheetName = this.currentSheet;

        try {
            const isFormula = this.formulaParser && typeof this.formulaParser.isFormula === 'function' 
                ? this.formulaParser.isFormula(value) 
                : (typeof value === 'string' && value.startsWith('='));

            // Обновляем локальные данные
            const currentData = this.data[sheetName];
            const rowIndex = row - 1;
            if (rowIndex >= 0 && rowIndex < currentData.rows.length) {
                if (currentData.rows[rowIndex].length < col) {
                    currentData.rows[rowIndex].length = col;
                }
                currentData.rows[rowIndex][col - 1] = value;
            }

            // Сохраняем формулу отдельно
            if (this.formulas && this.formulas[sheetName]) {
                const formulaRows = this.formulas[sheetName].rows;
                if (rowIndex >= 0 && rowIndex < formulaRows.length) {
                    if (formulaRows[rowIndex].length < col) {
                        formulaRows[rowIndex].length = col;
                    }
                    formulaRows[rowIndex][col - 1] = isFormula ? value : '';
                }
            }

            // Отправляем в Google
            if (isFormula) {
                const jsonData = {
                    action: 'setFormula',
                    sheet: sheetNumber,
                    row: row,
                    col: col,
                    formula: value
                };
                const response = await fetch(this.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(jsonData)
                });
                const text = await response.text();
                let result = null;
                try { result = JSON.parse(text); } catch (e) { result = null; }
                if (result && result.success === false) {
                    throw new Error(result.error || 'Неизвестная ошибка');
                }
            } else {
                const jsonData = {
                    action: 'updateCell',
                    sheet: sheetNumber,
                    row: row,
                    col: col,
                    value: value
                };
                const response = await fetch(this.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(jsonData)
                });
                const text = await response.text();
                const result = JSON.parse(text);
                if (!result.success) {
                    throw new Error(result.error || 'Неизвестная ошибка');
                }
            }

            this.renderTable();
            this.showToast('✅ Ячейка обновлена!');
            return true;

        } catch (error) {
            console.error('❌ Ошибка сохранения:', error);
            alert('❌ Ошибка при сохранении: ' + error.message);
            return false;
        }
    }

    // ============================================================
    // TOAST УВЕДОМЛЕНИЕ
    // ============================================================
    showToast(message) {
        const toast = document.createElement('div');
        toast.style.cssText = `
            position: fixed; bottom: 30px; left: 50%; transform: translateX(-50%);
            background: #323232; color: white; padding: 10px 22px;
            border-radius: 8px; font-size: 13px; z-index: 9999;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            animation: fadeIn 0.3s ease;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
        `;
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.5s';
            setTimeout(() => toast.remove(), 500);
        }, 2500);
    }
}
