// ============================================================
// ui.js - UI-СОБЫТИЯ И ГОРЯЧИЕ КЛАВИШИ
// Поддержка мобильных устройств
// ============================================================

class TableUI {
    constructor(core, selection, clipboard) {
        this.core = core;
        this.selection = selection;
        this.clipboard = clipboard;
        window.tableUI = this;
        this.bindEvents();
    }

    bindEvents() {
        // ============================================================
        // ГОРЯЧИЕ КЛАВИШИ
        // ============================================================
        window.addEventListener('keydown', (e) => {
            const isCtrlC = e.ctrlKey && (e.code === 'KeyC');
            const isCtrlV = e.ctrlKey && (e.code === 'KeyV');
            
            const activeElement = document.activeElement;
            const isInputFocused = activeElement && (
                activeElement.tagName === 'INPUT' || 
                activeElement.tagName === 'TEXTAREA' ||
                activeElement.tagName === 'SELECT'
            );
            
            if (isInputFocused) return;
            
            if (isCtrlC) {
                e.preventDefault();
                e.stopPropagation();
                this.clipboard.copySelection();
                return;
            }
            
            if (isCtrlV) {
                e.preventDefault();
                e.stopPropagation();
                this.clipboard.pasteSelection();
                return;
            }
            
            if ((e.key === 'Delete' || e.key === 'Backspace') && !document.querySelector('.modal.active')) {
                if (!isInputFocused) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (this.selection.selectionRange) {
                        this.clipboard.clearSelectedCells();
                    }
                }
                return;
            }

            if (e.key === 'Escape') {
                document.getElementById('editModal').classList.remove('active');
                this.selection.clearSelection();
                return;
            }

            if (e.key === 'Shift') {
                this.selection.isShiftPressed = true;
            }

            if (this.selection.selectedCell && !document.querySelector('.modal.active')) {
                this.selection.handleArrowKeys(e);
            }
        }, true);

        document.addEventListener('keyup', (e) => {
            if (e.key === 'Shift') {
                this.selection.isShiftPressed = false;
            }
        });

        // ============================================================
        // КНОПКИ СИНХРОНИЗАЦИИ
        // ============================================================
        document.getElementById('syncBtn').addEventListener('click', () => this.core.syncData());

        // Повторить загрузку после ошибки (кнопка в панели ошибки)
        const retryLoadBtn = document.getElementById('retryLoadBtn');
        if (retryLoadBtn) {
            retryLoadBtn.addEventListener('click', () => this.core.loadData());
        }

        // Мобильная сеть: связь вернулась или вкладка снова активна — догружаем данные,
        // если прошлая загрузка не удалась (частая причина «пустой таблицы» на телефоне)
        window.addEventListener('online', () => {
            if (this.core.needsReload()) this.core.loadData();
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && this.core.needsReload()) this.core.loadData();
        });

        // ============================================================
        // НАВИГАЦИЯ (ДЕСКТОП)
        // ============================================================
        document.querySelectorAll('.main-nav li').forEach(item => {
            item.addEventListener('click', () => {
                document.querySelectorAll('.main-nav li').forEach(el => el.classList.remove('active'));
                item.classList.add('active');
                const page = item.dataset.page;
                this.switchPage(page);
            });
        });

        // ============================================================
        // НАВИГАЦИЯ (МОБИЛЬНАЯ - НИЖНЯЯ ПАНЕЛЬ)
        // ============================================================
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
                btn.classList.add('active');
                const page = btn.dataset.page;
                if (page) {
                    this.switchPage(page);
                }
            });
        });

        // ============================================================
        // КНОПКА ИНСТРУМЕНТОВ (МОБИЛЬНАЯ)
        // ============================================================
        const toolsBtn = document.getElementById('toolsBtn');
        const toolsMenu = document.getElementById('toolsMenu');
        
        if (toolsBtn && toolsMenu) {
            toolsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = toolsMenu.classList.contains('open');
                toolsMenu.classList.toggle('open', !isOpen);
            });

            document.addEventListener('click', (e) => {
                if (!toolsMenu.contains(e.target) && e.target !== toolsBtn) {
                    toolsMenu.classList.remove('open');
                }
            });
        }

        // ============================================================
        // МОБИЛЬНЫЕ КНОПКИ ИНСТРУМЕНТОВ
        // ============================================================
        document.getElementById('mobileCopyBtn')?.addEventListener('click', () => {
            this.clipboard.copySelection();
            document.getElementById('toolsMenu')?.classList.remove('open');
        });
        document.getElementById('mobilePasteBtn')?.addEventListener('click', () => {
            this.clipboard.pasteSelection();
            document.getElementById('toolsMenu')?.classList.remove('open');
        });
        document.getElementById('mobileClearBtn')?.addEventListener('click', () => {
            if (this.selection.selectionRange) {
                this.clipboard.clearSelectedCells();
            }
            document.getElementById('toolsMenu')?.classList.remove('open');
        });
        document.getElementById('mobileReplaceBtn')?.addEventListener('click', () => {
            const find = document.getElementById('toolbarReplaceFind').value;
            const replace = document.getElementById('toolbarReplaceWith').value;
            if (find) {
                this.clipboard.replaceInSelection(find, replace);
            } else {
                this.core.showToast('⚠️ Введите текст для поиска');
            }
            document.getElementById('toolsMenu')?.classList.remove('open');
        });
        document.getElementById('mobileFillBtn')?.addEventListener('click', () => {
            const value = document.getElementById('toolbarFillValue').value;
            if (value !== undefined && value !== null) {
                this.clipboard.fillSelection(value);
            } else {
                this.core.showToast('⚠️ Введите значение для заполнения');
            }
            document.getElementById('toolsMenu')?.classList.remove('open');
        });

        // ============================================================
        // ДЕСКТОПНАЯ ПАНЕЛЬ ИНСТРУМЕНТОВ
        // ============================================================
        document.getElementById('toolbarCopyBtn').addEventListener('click', () => this.clipboard.copySelection());
        document.getElementById('toolbarPasteBtn').addEventListener('click', () => this.clipboard.pasteSelection());
        document.getElementById('toolbarClearBtn').addEventListener('click', () => {
            if (this.selection.selectionRange) {
                this.clipboard.clearSelectedCells();
            }
        });
        document.getElementById('toolbarReplaceBtn').addEventListener('click', () => {
            const find = document.getElementById('toolbarReplaceFind').value;
            const replace = document.getElementById('toolbarReplaceWith').value;
            if (find) {
                this.clipboard.replaceInSelection(find, replace);
            } else {
                this.core.showToast('⚠️ Введите текст для поиска');
            }
        });
        document.getElementById('toolbarFillBtn').addEventListener('click', () => {
            const value = document.getElementById('toolbarFillValue').value;
            if (value !== undefined && value !== null) {
                this.clipboard.fillSelection(value);
            } else {
                this.core.showToast('⚠️ Введите значение для заполнения');
            }
        });

        // ============================================================
        // ФОРМУЛА-БАР
        // ============================================================
        const formulaInput = document.getElementById('formulaInput');
        formulaInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.applyFormula();
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                this.cancelFormula();
            }
        });

        document.getElementById('formulaConfirm').addEventListener('click', () => this.applyFormula());
        document.getElementById('formulaCancel').addEventListener('click', () => this.cancelFormula());

        // ============================================================
        // ФОРМАТ ЯЧЕЙКИ
        // ============================================================
        document.getElementById('cellFormatBtn').addEventListener('click', () => this.openFormatModal());
        document.getElementById('closeFormatModal').addEventListener('click', () => {
            document.getElementById('formatModal').classList.remove('active');
        });
        document.getElementById('cancelFormatBtn').addEventListener('click', () => {
            document.getElementById('formatModal').classList.remove('active');
        });
        document.getElementById('applyFormatBtn').addEventListener('click', () => this.applyCellFormat());
        document.getElementById('resetFormatBtn').addEventListener('click', () => this.resetCellFormat());

        ['formatTypeSelect', 'formatDecimalsInput', 'formatThousandsCheck'].forEach(id => {
            const control = document.getElementById(id);
            if (!control) return;
            control.addEventListener('change', () => this.updateFormatPreview());
            control.addEventListener('input', () => this.updateFormatPreview());
        });

        document.getElementById('formatModal').addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                document.getElementById('formatModal').classList.remove('active');
            }
        });

        // ============================================================
        // ЦВЕТА ЯЧЕЙКИ
        // ============================================================
        document.getElementById('cellColorBtn').addEventListener('click', () => this.openColorModal());
        document.getElementById('closeColorModal').addEventListener('click', () => {
            document.getElementById('colorModal').classList.remove('active');
        });
        document.getElementById('cancelColorBtn').addEventListener('click', () => {
            document.getElementById('colorModal').classList.remove('active');
        });
        document.getElementById('applyColorBtn').addEventListener('click', () => this.applyCellColor());
        document.getElementById('resetColorBtn').addEventListener('click', () => this.resetCellColor());

        ['colorBackgroundInput', 'colorFontInput'].forEach(id => {
            const control = document.getElementById(id);
            if (!control) return;
            control.addEventListener('input', () => this.updateColorPreview());
            control.addEventListener('change', () => this.updateColorPreview());
        });

        document.querySelectorAll('#backgroundPalette .color-swatch').forEach(swatch => {
            swatch.addEventListener('click', () => {
                document.getElementById('colorBackgroundInput').value = swatch.dataset.color || '#ffffff';
                this.updateColorPreview();
            });
        });

        document.getElementById('colorModal').addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                document.getElementById('colorModal').classList.remove('active');
            }
        });

        // ============================================================
        // ПЕРЕКЛЮЧАТЕЛЬ ЛИСТОВ
        // ============================================================
        document.querySelectorAll('.sheet-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.sheet-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.core.switchSheet(tab.dataset.sheet);
            });
        });

        // ============================================================
        // МОДАЛКА РЕДАКТИРОВАНИЯ
        // ============================================================
        document.querySelector('.close-modal').addEventListener('click', () => {
            document.getElementById('editModal').classList.remove('active');
        });
        document.getElementById('cancelCellBtn').addEventListener('click', () => {
            document.getElementById('editModal').classList.remove('active');
        });
        document.getElementById('saveCellBtn').addEventListener('click', () => {
            this.saveCellValue();
        });

        // ============================================================
        // НАСТРОЙКИ
        // ============================================================
        document.getElementById('saveSettingsBtn').addEventListener('click', () => {
            const input = document.getElementById('apiUrl');
            const url = this.normalizeApiUrl(input.value);
            if (!url) {
                alert('❌ Введите корректный URL');
                return;
            }

            // Адрес веб-приложения Apps Script заканчивается на /exec (или /dev)
            const looksLikeWebApp = /\/exec(\?|$)|\/dev(\?|$)/i.test(url);
            if (!looksLikeWebApp &&
                !confirm('Адрес не похож на веб-приложение Apps Script (обычно заканчивается на /exec).\nСохранить всё равно?')) {
                return;
            }

            input.value = url;
            this.core.apiUrl = url;
            localStorage.setItem('gt_api_url', url);
            this.core.showToast('✅ Адрес сохранён, загружаю данные…');
            this.core.loadData();
        });

        // «Сбросить адрес» — вернуть текущий деплой, если в телефоне остался старый
        const resetApiBtn = document.getElementById('resetApiUrlBtn');
        if (resetApiBtn) {
            resetApiBtn.addEventListener('click', () => {
                this.core.apiUrl = GT_DEFAULT_API_URL;
                localStorage.setItem('gt_api_url', GT_DEFAULT_API_URL);
                document.getElementById('apiUrl').value = GT_DEFAULT_API_URL;
                this.core.showToast('✅ Адрес сброшен на текущий деплой');
                this.core.loadData();
            });
        }

        if (this.core.apiUrl) {
            document.getElementById('apiUrl').value = this.core.apiUrl;
        }

        // ============================================================
        // УПРАВЛЕНИЕ РАЗМЕРАМИ
        // ============================================================
        document.getElementById('resetSizesBtn').addEventListener('click', () => {
            this.core.resetSizes();
        });

        document.getElementById('applyColWidthBtn').addEventListener('click', () => {
            const width = parseInt(document.getElementById('colWidthInput').value);
            if (this.selection.selectedCell && !isNaN(width)) {
                this.core.setColumnWidth(this.selection.selectedCell.col - 1, width);
            } else {
                alert('Сначала выделите ячейку в нужной колонке');
            }
        });

        document.getElementById('applyRowHeightBtn').addEventListener('click', () => {
            const height = parseInt(document.getElementById('rowHeightInput').value);
            if (this.selection.selectedCell && !isNaN(height)) {
                this.core.setRowHeight(this.selection.selectedCell.row, height);
            } else {
                alert('Сначала выделите ячейку в нужной строке');
            }
        });

        // ============================================================
        // КЛИКИ ПО ЗАГОЛОВКАМ (С ЗАЩИТОЙ ОТ ОШИБОК)
        // ============================================================
        document.getElementById('dataTable').addEventListener('click', (e) => {
            // Защита: проверяем, что e.target — это DOM-элемент
            if (!e.target || typeof e.target.closest !== 'function') return;
            
            const target = e.target.closest('th, td');
            if (!target) return;

            if (target.classList.contains('corner-header')) {
                this.selection.selectAll();
                return;
            }

            if (target.classList.contains('col-header')) {
                const colIndex = parseInt(target.dataset.colIndex);
                if (!isNaN(colIndex)) {
                    if (e.ctrlKey || e.metaKey) {
                        this.selection.toggleColumn(colIndex);
                    } else if (e.shiftKey) {
                        this.selection.extendColumnTo(colIndex);
                    } else {
                        this.selection.selectColumn(colIndex);
                    }
                }
                return;
            }

            if (target.classList.contains('row-header') && !target.classList.contains('corner-header')) {
                const rowIndex = parseInt(target.dataset.rowIndex);
                if (!isNaN(rowIndex)) {
                    if (e.ctrlKey || e.metaKey) {
                        this.selection.toggleRow(rowIndex);
                    } else if (e.shiftKey) {
                        this.selection.extendRowTo(rowIndex);
                    } else {
                        this.selection.selectRow(rowIndex);
                    }
                }
                return;
            }
        });

        // ============================================================
        // ОБРАБОТЧИКИ МЫШИ ДЛЯ DRAG-ВЫДЕЛЕНИЯ
        // ============================================================
        const table = document.getElementById('dataTable');
        table.addEventListener('mousedown', (e) => {
            const cell = e.target.closest('.data-cell');
            if (!cell) return;
            if (e.button !== 0) return;
            
            e.preventDefault();
            
            const row = parseInt(cell.dataset.row);
            const col = parseInt(cell.dataset.col);
            
            if (e.ctrlKey || e.metaKey) {
                this.selection.isMouseDown = false;
                this.selection.toggleCellSelection(row, col);
                return;
            }

            this.selection.isMouseDown = true;

            if (e.shiftKey && this.selection.selectedCell) {
                this.selection.expandSelection(row, col);
            } else {
                this.selection.startDrag(row, col);
            }
        });

        table.addEventListener('mousemove', (e) => {
            if (!this.selection.isMouseDown || !this.selection.isDragging) return;
            
            const cell = e.target.closest('.data-cell');
            if (!cell) return;
            
            e.preventDefault();
            
            const row = parseInt(cell.dataset.row);
            const col = parseInt(cell.dataset.col);
            this.selection.continueDrag(row, col);
        });

        document.addEventListener('mouseup', () => {
            if (this.selection.isMouseDown) {
                this.selection.isMouseDown = false;
                if (this.selection.isDragging) {
                    this.selection.endDrag();
                }
            }
        });

        // ============================================================
        // ОТКЛЮЧЕНИЕ СТАНДАРТНОГО ВЫДЕЛЕНИЯ ТЕКСТА
        // ============================================================
        document.addEventListener('selectstart', (e) => {
            if (e.target.closest('#dataTable')) {
                e.preventDefault();
            }
        });

        this.selection.updateToolbarVisibility();
        this.refreshFormatControls();
    }

    // ============================================================
    // ПЕРЕКЛЮЧЕНИЕ СТРАНИЦ
    // ============================================================
    // Приведение адреса API к рабочему виду (пробелы, забытый https:// и /exec)
    normalizeApiUrl(value) {
        let url = String(value || '').replace(/\s+/g, '');
        if (!url) return '';
        if (/^script\.google\.com\//i.test(url)) url = 'https://' + url;
        if (/^https?:\/\/script\.google\.com\/macros\/s\/[^/?#]+$/i.test(url)) url += '/exec';
        return url;
    }

    switchPage(page) {
        document.querySelectorAll('.main-nav li').forEach(el => el.classList.remove('active'));
        document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
        
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        document.getElementById(`page-${page}`).classList.add('active');
        
        const desktopBtn = document.querySelector(`.main-nav li[data-page="${page}"]`);
        const mobileBtn = document.querySelector(`.nav-btn[data-page="${page}"]`);
        if (desktopBtn) desktopBtn.classList.add('active');
        if (mobileBtn) mobileBtn.classList.add('active');
    }

    // ============================================================
    // ФОРМУЛА-БАР
    // ============================================================
    applyFormula() {
        if (!this.selection.selectedCell) return;

        const value = document.getElementById('formulaInput').value.trim();
        const { row, col } = this.selection.selectedCell;

        this.editCell(row, col, value);
    }

    cancelFormula() {
        if (this.selection.selectedCell) {
            const { row, col } = this.selection.selectedCell;
            const currentData = this.core.data[this.core.currentSheet];
            const rowIndex = row - 1;
            let value = '';
            if (rowIndex >= 0 && rowIndex < currentData.rows.length) {
                value = currentData.rows[rowIndex]?.[col - 1] || '';
            }
            document.getElementById('formulaInput').value = value;
        }
    }

    // ============================================================
    // РЕДАКТИРОВАНИЕ ЯЧЕЙКИ
    // ============================================================
    editCell(row, col, value) {
        document.getElementById('cellInput').value = value || '';
        document.getElementById('editModal').classList.add('active');
        setTimeout(() => document.getElementById('cellInput').focus(), 100);
        this._editingCell = { row, col };
    }

    async saveCellValue() {
        const value = document.getElementById('cellInput').value.trim();
        const { row, col } = this._editingCell || {};

        if (!row || !col) {
            alert('❌ Ошибка: не выбрана ячейка для редактирования');
            return;
        }

        const success = await this.core.saveCellValue(row, col, value);
        if (success) {
            document.getElementById('editModal').classList.remove('active');
            document.getElementById('formulaInput').value = value;
            this.core.showToast('✅ Ячейка обновлена!');
        }
    }

    // ============================================================
    // ФОРМАТ ЯЧЕЙКИ (просмотр формата Google и изменение)
    // ============================================================
    getSelectionRect() {
        const range = this.selection.selectionRange;
        if (!range) return null;
        return {
            startRow: Math.min(range.startRow, range.endRow),
            endRow: Math.max(range.startRow, range.endRow),
            startCol: Math.min(range.startCol, range.endCol),
            endCol: Math.max(range.startCol, range.endCol)
        };
    }

    // Все выделенные области (Ctrl+клик); для одиночного выделения — один элемент
    getSelectionRects() {
        if (this.selection && typeof this.selection.getRanges === 'function') {
            return this.selection.getRanges();
        }
        const rect = this.getSelectionRect();
        return rect ? [rect] : [];
    }

    // Подпись областей для модалок: "A1:B2" или "A1:B2 + ещё 2"
    getSelectionLabel(rects) {
        if (!rects || rects.length === 0) return '—';
        const rect = rects[0];
        const startRow = rect.minRow !== undefined ? rect.minRow : rect.startRow;
        const endRow = rect.maxRow !== undefined ? rect.maxRow : rect.endRow;
        const startCol = rect.minCol !== undefined ? rect.minCol : rect.startCol;
        const endCol = rect.maxCol !== undefined ? rect.maxCol : rect.endCol;
        const label = `${this.core.getColumnLetter(Math.min(startCol, endCol) - 1)}${Math.min(startRow, endRow)}:` +
            `${this.core.getColumnLetter(Math.max(startCol, endCol) - 1)}${Math.max(startRow, endRow)}`;
        return rects.length > 1 ? `${label} + ещё ${rects.length - 1}` : label;
    }

    // Обновляет подпись формата в строке формул
    refreshFormatControls() {
        const label = document.getElementById('cellFormatLabel');
        if (!label) return;

        const cell = this.selection.selectedCell;
        if (!cell) {
            label.textContent = 'Авто';
            label.title = 'Формат ячейки';
            return;
        }

        const info = this.core.getCellFormatInfo(cell.row, cell.col);
        const text = this.core.getFormatLabel(info.format);
        label.textContent = text;
        label.title = 'Формат: ' + text +
            (info.pattern ? ' (Google: ' + info.pattern + ')' : '') +
            '. Нажмите #, чтобы изменить.';
    }

    openFormatModal() {
        const cell = this.selection.selectedCell;
        if (!cell) {
            this.core.showToast('⚠️ Сначала выделите ячейку');
            return;
        }

        const rects = this.getSelectionRects();
        const info = this.core.getCellFormatInfo(cell.row, cell.col);
        const format = info.format || { type: 'general', decimals: 0, thousands: false };

        document.getElementById('formatTypeSelect').value = format.type || 'general';
        document.getElementById('formatDecimalsInput').value = format.decimals || 0;
        document.getElementById('formatThousandsCheck').checked = !!format.thousands;
        document.getElementById('formatPatternInfo').textContent = info.pattern
            ? info.pattern
            : 'по умолчанию (Авто)';
        document.getElementById('formatRangeInfo').textContent = this.getSelectionLabel(rects);

        this.updateFormatPreview();
        document.getElementById('formatModal').classList.add('active');
        setTimeout(() => {
            document.getElementById('formatTypeSelect').focus();
        }, 100);
    }

    // Предпросмотр результата форматирования
    updateFormatPreview() {
        const type = document.getElementById('formatTypeSelect').value;
        const decimals = Math.max(0, Math.min(10, parseInt(document.getElementById('formatDecimalsInput').value, 10) || 0));
        const thousands = document.getElementById('formatThousandsCheck').checked;
        const format = { type: type, decimals: decimals, thousands: thousands };

        let sample = 1234.5678;
        if (type === 'date' || type === 'time' || type === 'datetime') {
            sample = new Date();
        }

        const cell = this.selection.selectedCell;
        if (cell) {
            const row = this.core.data[this.core.currentSheet].rows[cell.row - 1];
            let raw = row ? row[cell.col - 1] : '';
            if (raw === undefined || raw === null) raw = '';
            if (raw !== '' && this.core.formulaParser && this.core.formulaParser.isFormula(raw)) {
                raw = this.core.engine.evaluate(raw, this.core.currentSheet);
            }
            if (raw !== '' && raw !== undefined && raw !== null) {
                if (type === 'date' || type === 'time' || type === 'datetime') {
                    const date = this.core.parseCellDate(raw);
                    if (date) sample = date;
                } else {
                    const number = this.core.toNumberValue(raw);
                    if (number !== null) sample = number;
                }
            }
        }

        const previewValue = this.core.formatCellValue(sample, format);
        document.getElementById('formatPreview').textContent =
            previewValue === '' || previewValue === null || previewValue === undefined
                ? '—'
                : String(previewValue);
    }

    async applyCellFormat() {
        const rects = this.getSelectionRects();
        if (rects.length === 0) {
            this.core.showToast('⚠️ Сначала выделите ячейки');
            return;
        }

        const format = {
            type: document.getElementById('formatTypeSelect').value,
            decimals: Math.max(0, Math.min(10, parseInt(document.getElementById('formatDecimalsInput').value, 10) || 0)),
            thousands: document.getElementById('formatThousandsCheck').checked
        };

        document.getElementById('formatModal').classList.remove('active');
        const result = await this.core.setSelectionFormat(rects, format);

        if (result === 'google') {
            this.core.showToast('✅ Формат применён и сохранён в Google');
        } else if (result === 'general') {
            this.core.showToast('✅ Формат сброшен: значения как в Google');
        } else {
            this.core.showToast('✅ Формат применён (локально)');
        }
        this.refreshFormatControls();
    }

    resetCellFormat() {
        const rects = this.getSelectionRects();
        if (rects.length === 0) {
            this.core.showToast('⚠️ Сначала выделите ячейки');
            return;
        }

        this.core.clearSelectionFormat(rects);
        document.getElementById('formatModal').classList.remove('active');
        this.refreshFormatControls();
        this.core.showToast('✅ Формат сброшен: как в Google');
    }

    // ============================================================
    // ЦВЕТА ЯЧЕЙКИ (заливка + цвет текста)
    // ============================================================
    openColorModal() {
        const cell = this.selection.selectedCell;
        if (!cell) {
            this.core.showToast('⚠️ Сначала выделите ячейку');
            return;
        }

        const rects = this.getSelectionRects();
        const info = this.core.getCellColorInfo(cell.row, cell.col);

        document.getElementById('colorBackgroundInput').value = info.background || '#ffffff';
        document.getElementById('colorFontInput').value = info.fontColor || '#000000';
        document.getElementById('colorCurrentInfo').textContent =
            (info.background ? 'заливка ' + info.background : 'заливка по умолчанию') + ', ' +
            (info.fontColor ? 'текст ' + info.fontColor : 'текст по умолчанию');
        document.getElementById('colorRangeInfo').textContent = this.getSelectionLabel(rects);

        this.updateColorPreview();
        document.getElementById('colorModal').classList.add('active');
        setTimeout(() => {
            document.getElementById('colorBackgroundInput').focus();
        }, 100);
    }

    // Предпросмотр выбранных цветов
    updateColorPreview() {
        const background = document.getElementById('colorBackgroundInput').value || '#ffffff';
        const fontColor = document.getElementById('colorFontInput').value || '#000000';
        const preview = document.getElementById('colorPreview');
        preview.style.background = background;
        preview.style.color = fontColor;

        document.querySelectorAll('#backgroundPalette .color-swatch').forEach(swatch => {
            const swatchColor = (swatch.dataset.color || '').toLowerCase();
            swatch.classList.toggle('selected', swatchColor === background.toLowerCase());
        });
    }

    async applyCellColor() {
        const rects = this.getSelectionRects();
        if (rects.length === 0) {
            this.core.showToast('⚠️ Сначала выделите ячейки');
            return;
        }

        const colors = {
            background: document.getElementById('colorBackgroundInput').value,
            fontColor: document.getElementById('colorFontInput').value
        };

        document.getElementById('colorModal').classList.remove('active');
        const result = await this.core.setSelectionColor(rects, colors);
        this.core.showToast(result === 'google'
            ? '✅ Цвет применён и сохранён в Google'
            : '✅ Цвет применён (локально)');
    }

    async resetCellColor() {
        const rects = this.getSelectionRects();
        if (rects.length === 0) {
            this.core.showToast('⚠️ Сначала выделите ячейки');
            return;
        }

        document.getElementById('colorModal').classList.remove('active');
        const result = await this.core.clearSelectionColor(rects);
        this.core.showToast(result === 'google'
            ? '✅ Цвета сброшены и в Google'
            : '✅ Цвета сброшены (локально)');
    }

}
