// ============================================================
// selection.js - ЛОГИКА ВЫДЕЛЕНИЯ ЯЧЕЕК
// ============================================================

class TableSelection {
    constructor(core) {
        this.core = core;
        this.selectedCell = null;
        this.selectionRange = null;
        // Дополнительные диапазоны (Ctrl+клик); selectionRange — активный
        this.extraRanges = [];
        this.isDragging = false;
        this.dragStartCell = null;
        this.isShiftPressed = false;
        this.isMouseDown = false;
    }

    // ============================================================
    // МУЛЬТИВЫДЕЛЕНИЕ (Ctrl) И ГЕОМЕТРИЯ ДИАПАЗОНОВ
    // ============================================================
    normalizeRange(range) {
        if (!range) return null;
        return {
            minRow: Math.min(range.startRow, range.endRow),
            maxRow: Math.max(range.startRow, range.endRow),
            minCol: Math.min(range.startCol, range.endCol),
            maxCol: Math.max(range.startCol, range.endCol)
        };
    }

    // Все выделенные диапазоны в нормализованном виде (1-based)
    getRanges() {
        const ranges = [];
        const all = [this.selectionRange].concat(this.extraRanges || []);
        all.forEach(range => {
            const normalized = this.normalizeRange(range);
            if (normalized) ranges.push(normalized);
        });
        return ranges;
    }

    countSelectedCells() {
        return this.getRanges().reduce((sum, rect) => {
            return sum + (rect.maxRow - rect.minRow + 1) * (rect.maxCol - rect.minCol + 1);
        }, 0);
    }

    isSameRange(range, rect) {
        const normalized = this.normalizeRange(range);
        if (!normalized) return false;
        return normalized.minRow === rect.minRow &&
               normalized.maxRow === rect.maxRow &&
               normalized.minCol === rect.minCol &&
               normalized.maxCol === rect.maxCol;
    }

    // 0 — активный диапазон, 1+ — extraRanges
    findRangeIndex(rect) {
        const all = [this.selectionRange].concat(this.extraRanges || []);
        for (let i = 0; i < all.length; i++) {
            if (this.isSameRange(all[i], rect)) return i;
        }
        return -1;
    }

    removeRangeAt(index) {
        if (index === 0) {
            if (this.extraRanges && this.extraRanges.length > 0) {
                this.selectionRange = this.extraRanges.shift();
            } else {
                this.selectionRange = null;
            }
        } else if (this.extraRanges) {
            this.extraRanges.splice(index - 1, 1);
        }
    }

    // Добавляет диапазон как активный; прежний активный уходит в extraRanges
    addRange(range) {
        if (this.selectionRange) {
            if (!this.extraRanges) this.extraRanges = [];
            this.extraRanges.push(this.selectionRange);
        }
        this.selectionRange = range;
        this.selectedCell = { row: range.startRow, col: range.startCol };
    }

    // Строка формул: адрес и значение/формула активной ячейки
    updateFormulaBar() {
        if (!this.selectedCell) return;

        const { row, col } = this.selectedCell;
        const columnLetter = this.core.getColumnLetter(col - 1);
        document.getElementById('cellReference').textContent = `${columnLetter}${row}`;

        const currentData = this.core.data[this.core.currentSheet];
        const rowIndex = row - 1;
        let value = '';
        let formula = '';

        if (rowIndex >= 0 && rowIndex < currentData.rows.length) {
            value = currentData.rows[rowIndex]?.[col - 1] || '';
        }
        if (this.core.formulas && this.core.formulas[this.core.currentSheet]) {
            const formulaRows = this.core.formulas[this.core.currentSheet].rows;
            if (rowIndex >= 0 && rowIndex < formulaRows.length) {
                formula = formulaRows[rowIndex]?.[col - 1] || '';
            }
        }
        document.getElementById('formulaInput').value = formula || value;
    }

    // Если активная ячейка вне активного диапазона — ставим её в начало диапазона
    ensureSelectedCell() {
        if (!this.selectedCell || !this.selectionRange) return;
        const rect = this.normalizeRange(this.selectionRange);
        if (!rect) return;
        const { row, col } = this.selectedCell;
        if (row < rect.minRow || row > rect.maxRow || col < rect.minCol || col > rect.maxCol) {
            this.selectedCell = {
                row: this.selectionRange.startRow,
                col: this.selectionRange.startCol
            };
        }
    }

    // Ctrl+клик по ячейке: добавить/убрать ячейку из выделения
    toggleCellSelection(row, col) {
        const rect = { minRow: row, maxRow: row, minCol: col, maxCol: col };
        const index = this.findRangeIndex(rect);

        if (index >= 0) {
            this.removeRangeAt(index);
        } else {
            this.addRange({ startRow: row, startCol: col, endRow: row, endCol: col });
            this.selectedCell = { row, col };
        }

        if (!this.selectionRange) {
            this.clearSelection();
            return;
        }
        this.ensureSelectedCell();
        this.updateSelectionVisual();
    }

    // Ctrl+клик по заголовку строки
    toggleRow(row) {
        const currentData = this.core.data[this.core.currentSheet];
        const maxCol = currentData.rows.length > 0 ? currentData.rows[0].length : 0;
        if (maxCol === 0) return;

        const rect = { minRow: row, maxRow: row, minCol: 1, maxCol: maxCol };
        const index = this.findRangeIndex(rect);

        if (index >= 0) {
            this.removeRangeAt(index);
        } else {
            this.addRange({ startRow: row, startCol: 1, endRow: row, endCol: maxCol });
            this.selectedCell = { row, col: 1 };
        }

        if (!this.selectionRange) {
            this.clearSelection();
            return;
        }
        this.ensureSelectedCell();
        this.updateSelectionVisual();
    }

    // Ctrl+клик по заголовку колонки
    toggleColumn(col) {
        const currentData = this.core.data[this.core.currentSheet];
        const maxRow = currentData.rows.length;
        if (maxRow === 0) return;

        const rect = { minRow: 1, maxRow: maxRow, minCol: col, maxCol: col };
        const index = this.findRangeIndex(rect);

        if (index >= 0) {
            this.removeRangeAt(index);
        } else {
            this.addRange({ startRow: 1, startCol: col, endRow: maxRow, endCol: col });
            this.selectedCell = { row: 1, col: col };
        }

        if (!this.selectionRange) {
            this.clearSelection();
            return;
        }
        this.ensureSelectedCell();
        this.updateSelectionVisual();
    }

    // Shift+клик по заголовку колонки: диапазон колонок на всю высоту
    extendColumnTo(col) {
        const currentData = this.core.data[this.core.currentSheet];
        const maxRow = currentData.rows.length;
        if (maxRow === 0) return;

        const anchorCol = this.selectionRange ? this.selectionRange.startCol : col;
        this.selectionRange = {
            startRow: 1,
            startCol: anchorCol,
            endRow: maxRow,
            endCol: col
        };
        this.selectedCell = { row: 1, col: col };
        this.updateSelectionVisual();
    }

    // Shift+клик по заголовку строки: диапазон строк на всю ширину
    extendRowTo(row) {
        const currentData = this.core.data[this.core.currentSheet];
        const maxCol = currentData.rows.length > 0 ? currentData.rows[0].length : 0;
        if (maxCol === 0) return;

        const anchorRow = this.selectionRange ? this.selectionRange.startRow : row;
        this.selectionRange = {
            startRow: anchorRow,
            startCol: 1,
            endRow: row,
            endCol: maxCol
        };
        this.selectedCell = { row: row, col: 1 };
        this.updateSelectionVisual();
    }

    // ============================================================
    // ОЧИСТКА ВЫДЕЛЕНИЯ
    // ============================================================
    clearSelection() {
        document.querySelectorAll('.cell-selected, .range-selected')
            .forEach(el => el.classList.remove('cell-selected', 'range-selected'));
        document.querySelectorAll('.row-header.partial, .row-header.full, .col-header.partial, .col-header.full, .corner-header.selected')
            .forEach(el => el.classList.remove('partial', 'full', 'selected'));
        this.selectionRange = null;
        this.extraRanges = [];
        this.selectedCell = null;
        document.getElementById('cellInfo').textContent = 'Выбрано: —';
        document.getElementById('cellReference').textContent = 'A1';
        document.getElementById('formulaInput').value = '';
        if (window.tableUI && typeof window.tableUI.refreshFormatControls === 'function') {
            window.tableUI.refreshFormatControls();
        }
        this.updateToolbarVisibility();
    }

    // ============================================================
    // ВЫДЕЛЕНИЕ ЯЧЕЙКИ (С ОТОБРАЖЕНИЕМ ФОРМУЛЫ)
    // ============================================================
    selectCell(row, col) {
        document.querySelectorAll('.cell-selected, .range-selected')
            .forEach(el => el.classList.remove('cell-selected', 'range-selected'));
        document.querySelectorAll('.row-header.partial, .row-header.full, .col-header.partial, .col-header.full, .corner-header.selected')
            .forEach(el => el.classList.remove('partial', 'full', 'selected'));

        this.selectedCell = { row, col };
        this.selectionRange = { startRow: row, startCol: col, endRow: row, endCol: col };
        this.extraRanges = [];

        const cell = document.querySelector(`td[data-row="${row}"][data-col="${col}"]`);
        if (cell) {
            cell.classList.add('cell-selected');
            
            const columnLetter = this.core.getColumnLetter(col - 1);
            document.getElementById('cellReference').textContent = `${columnLetter}${row}`;
            
            const currentData = this.core.data[this.core.currentSheet];
            const rowIndex = row - 1;
            let value = '';
            let formula = '';
            
            // Берём значение
            if (rowIndex >= 0 && rowIndex < currentData.rows.length) {
                value = currentData.rows[rowIndex]?.[col - 1] || '';
            }
            
            // Берём формулу (если есть)
            if (this.core.formulas && this.core.formulas[this.core.currentSheet]) {
                const formulaRows = this.core.formulas[this.core.currentSheet].rows;
                if (rowIndex >= 0 && rowIndex < formulaRows.length) {
                    formula = formulaRows[rowIndex]?.[col - 1] || '';
                }
            }
            
            // В строку формул показываем формулу (если есть) или значение
            document.getElementById('formulaInput').value = formula || value;
            
            document.getElementById('cellInfo').textContent = `Выбрано: ${columnLetter}${row}`;
        }

        if (window.tableUI && typeof window.tableUI.refreshFormatControls === 'function') {
            window.tableUI.refreshFormatControls();
        }
        
        this.updateHeaderSelection();
        this.updateToolbarVisibility();
    }

    // ============================================================
    // РАСШИРЕНИЕ ВЫДЕЛЕНИЯ (Shift)
    // ============================================================
    expandSelection(row, col) {
        if (!this.selectionRange) {
            this.selectionRange = { startRow: row, startCol: col, endRow: row, endCol: col };
        }

        const currentData = this.core.data[this.core.currentSheet];
        const maxRows = currentData.rows.length;
        const maxCols = currentData.rows.length > 0 ? currentData.rows[0].length : 0;

        const range = this.selectionRange;
        const minRow = Math.min(range.startRow, range.endRow);
        const maxRow = Math.max(range.startRow, range.endRow);
        const minCol = Math.min(range.startCol, range.endCol);
        const maxCol = Math.max(range.startCol, range.endCol);

        const isFullHeight = (minRow === 1 && maxRow === maxRows);
        const isFullWidth = (minCol === 1 && maxCol === maxCols);

        if (isFullHeight && !isFullWidth) {
            // Выделяли колонки — тянем по колонкам, строки остаются полными
            range.endRow = maxRows;
            range.endCol = col;
            this.selectedCell = { row: 1, col: col };
        } else if (isFullWidth && !isFullHeight) {
            // Выделяли строки — тянем по строкам, колонки остаются полными
            range.endRow = row;
            range.endCol = maxCols;
            this.selectedCell = { row: row, col: 1 };
        } else {
            range.endRow = row;
            range.endCol = col;
            this.selectedCell = { row, col };
        }

        this.updateSelectionVisual();
    }

    // ============================================================
    // ОБНОВЛЕНИЕ ВИЗУАЛА ВЫДЕЛЕНИЯ
    // ============================================================
    updateSelectionVisual() {
        document.querySelectorAll('.cell-selected, .range-selected')
            .forEach(el => el.classList.remove('cell-selected', 'range-selected'));
        document.querySelectorAll('.row-header.partial, .row-header.full, .col-header.partial, .col-header.full, .corner-header.selected')
            .forEach(el => el.classList.remove('partial', 'full', 'selected'));

        const ranges = this.getRanges();
        if (ranges.length === 0) return;

        // ---- 1. СИНЕЕ ВЫДЕЛЕНИЕ ДЛЯ ВСЕХ ОБЛАСТЕЙ ----
        ranges.forEach(rect => {
            for (let r = rect.minRow; r <= rect.maxRow; r++) {
                for (let c = rect.minCol; c <= rect.maxCol; c++) {
                    const cell = document.querySelector(`td[data-row="${r}"][data-col="${c}"]`);
                    if (!cell) continue;
                    const isActive = this.selectedCell &&
                        r === this.selectedCell.row && c === this.selectedCell.col;
                    cell.classList.add(isActive ? 'cell-selected' : 'range-selected');
                }
            }
        });

        // ---- 2. ЗЕЛЕНОЕ ВЫДЕЛЕНИЕ ДЛЯ ЗАГОЛОВКОВ ----
        this.updateHeaderSelection();

        // ---- 3. ОБНОВЛЕНИЕ ИНФОРМАЦИИ ----
        this.updateFormulaBar();
        const count = this.countSelectedCells();

        if (ranges.length === 1) {
            const rect = ranges[0];
            document.getElementById('cellInfo').textContent =
                `Выбрано: ${this.core.getColumnLetter(rect.minCol - 1)}${rect.minRow}:` +
                `${this.core.getColumnLetter(rect.maxCol - 1)}${rect.maxRow} (${count} ячеек)`;
        } else {
            document.getElementById('cellInfo').textContent =
                `Выбрано: ${count} ячеек, диапазонов: ${ranges.length}`;
        }

        if (window.tableUI && typeof window.tableUI.refreshFormatControls === 'function') {
            window.tableUI.refreshFormatControls();
        }

        this.updateToolbarVisibility();
    }

    // ============================================================
    // ЗЕЛЕНОЕ ВЫДЕЛЕНИЕ ЗАГОЛОВКОВ
    // ============================================================
    updateHeaderSelection() {
        const ranges = this.getRanges();
        if (ranges.length === 0) return;

        const currentData = this.core.data[this.core.currentSheet];
        const maxCols = currentData.rows.length > 0 ? currentData.rows[0].length : 0;
        const maxRows = currentData.rows.length;

        document.querySelectorAll('.row-header.partial, .row-header.full, .col-header.partial, .col-header.full, .corner-header.selected')
            .forEach(el => el.classList.remove('partial', 'full', 'selected'));

        // ---- СТРОКИ ----
        document.querySelectorAll('.row-header').forEach(el => {
            if (el.classList.contains('corner-header')) return;
            const rowNum = parseInt(el.textContent);
            if (isNaN(rowNum)) return;

            let isFull = false;
            let isPartial = false;
            ranges.forEach(rect => {
                if (rowNum >= rect.minRow && rowNum <= rect.maxRow) {
                    if (rect.minCol === 1 && rect.maxCol === maxCols) {
                        isFull = true;
                    } else {
                        isPartial = true;
                    }
                }
            });

            if (isFull) {
                el.classList.add('full');
            } else if (isPartial) {
                el.classList.add('partial');
            }
        });

        // ---- КОЛОНКИ ----
        document.querySelectorAll('.col-header').forEach(el => {
            const letter = el.dataset.letter;
            if (!letter) return;
            const colIndex = this.core.getColumnIndex(letter) + 1;

            let isFull = false;
            let isPartial = false;
            ranges.forEach(rect => {
                if (colIndex >= rect.minCol && colIndex <= rect.maxCol) {
                    if (rect.minRow === 1 && rect.maxRow === maxRows) {
                        isFull = true;
                    } else {
                        isPartial = true;
                    }
                }
            });

            if (isFull) {
                el.classList.add('full');
            } else if (isPartial) {
                el.classList.add('partial');
            }
        });

        // ---- УГОЛОК ----
        const isFullSheet = ranges.some(rect =>
            rect.minRow === 1 && rect.maxRow === maxRows &&
            rect.minCol === 1 && rect.maxCol === maxCols
        );
        if (isFullSheet) {
            document.querySelector('.corner-header')?.classList.add('selected');
        }
    }

    // ============================================================
    // ВЫДЕЛЕНИЕ ВСЕГО ЛИСТА
    // ============================================================
    selectAll() {
        const currentData = this.core.data[this.core.currentSheet];
        const maxRow = currentData.rows.length;
        const maxCol = currentData.rows.length > 0 ? currentData.rows[0].length : 0;

        if (maxRow === 0 || maxCol === 0) return;

        this.selectionRange = {
            startRow: 1,
            startCol: 1,
            endRow: maxRow,
            endCol: maxCol
        };
        this.extraRanges = [];
        this.selectedCell = { row: 1, col: 1 };
        this.updateSelectionVisual();
    }

    // ============================================================
    // ВЫДЕЛЕНИЕ СТРОКИ
    // ============================================================
    selectRow(row) {
        const currentData = this.core.data[this.core.currentSheet];
        const maxCol = currentData.rows.length > 0 ? currentData.rows[0].length : 0;
        if (maxCol === 0) return;

        this.selectionRange = {
            startRow: row,
            startCol: 1,
            endRow: row,
            endCol: maxCol
        };
        this.extraRanges = [];
        this.selectedCell = { row, col: 1 };
        this.updateSelectionVisual();
    }

    // ============================================================
    // ВЫДЕЛЕНИЕ КОЛОНКИ
    // ============================================================
    selectColumn(col) {
        const currentData = this.core.data[this.core.currentSheet];
        const maxRow = currentData.rows.length;
        if (maxRow === 0) return;

        this.selectionRange = {
            startRow: 1,
            startCol: col,
            endRow: maxRow,
            endCol: col
        };
        this.extraRanges = [];
        this.selectedCell = { row: 1, col: col };
        this.updateSelectionVisual();
    }

    // ============================================================
    // DRAG-ВЫДЕЛЕНИЕ
    // ============================================================
    startDrag(row, col) {
        this.isDragging = true;
        this.dragStartCell = { row, col };
        this.selectCell(row, col);
    }

    continueDrag(row, col) {
        if (!this.isDragging || !this.dragStartCell) return;
        this.expandSelection(row, col);
    }

    endDrag() {
        this.isDragging = false;
        this.dragStartCell = null;
    }

    // ============================================================
    // НАВИГАЦИЯ СТРЕЛКАМИ
    // ============================================================
    handleArrowKeys(e) {
        if (!this.selectedCell) return;
        
        const { row, col } = this.selectedCell;
        const currentData = this.core.data[this.core.currentSheet];
        const maxRow = currentData.rows.length;
        const maxCol = currentData.rows.length > 0 ? currentData.rows[0].length : 0;

        let newRow = row;
        let newCol = col;

        switch(e.key) {
            case 'ArrowUp': newRow = Math.max(1, row - 1); break;
            case 'ArrowDown': newRow = Math.min(maxRow, row + 1); break;
            case 'ArrowLeft': newCol = Math.max(1, col - 1); break;
            case 'ArrowRight': newCol = Math.min(maxCol, col + 1); break;
            default: return;
        }

        e.preventDefault();

        if (this.isShiftPressed) {
            this.expandSelection(newRow, newCol);
        } else {
            this.selectCell(newRow, newCol);
        }
    }

    // ============================================================
    // ОБНОВЛЕНИЕ ПАНЕЛИ ИНСТРУМЕНТОВ
    // ============================================================
    updateToolbarVisibility() {
        const toolbar = document.getElementById('selectionToolbar');
        if (!toolbar) return;

        const ranges = this.getRanges();
        const hasSelection = ranges.length > 0;
        toolbar.classList.toggle('visible', hasSelection);

        if (hasSelection) {
            document.getElementById('selectionCount').textContent = this.countSelectedCells();
        }
    }
}
