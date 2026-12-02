// ============================================================
// clipboard.js - КОПИРОВАНИЕ, ВСТАВКА, ОЧИСТКА, ЗАМЕНА
// ============================================================

class TableClipboard {
    constructor(core, selection) {
        this.core = core;
        this.selection = selection;
        this.clipboardData = null;
    }

    // Все выделенные области (Ctrl) в нормализованном виде
    getSelectedRanges() {
        if (this.selection && typeof this.selection.getRanges === 'function') {
            return this.selection.getRanges();
        }
        const range = this.selection ? this.selection.selectionRange : null;
        if (!range) return [];
        return [{
            minRow: Math.min(range.startRow, range.endRow),
            maxRow: Math.max(range.startRow, range.endRow),
            minCol: Math.min(range.startCol, range.endCol),
            maxCol: Math.max(range.startCol, range.endCol)
        }];
    }

    // ============================================================
    // ЗАПИСЬ ЯЧЕЙКИ ЛОКАЛЬНО (ЗНАЧЕНИЕ + ФОРМУЛА)
    // Держит core.formulas в согласии с core.data
    // ============================================================
    writeCellLocal(rowIndex, colIndex, value) {
        const sheetName = this.core.currentSheet;
        const currentData = this.core.data[sheetName];

        while (currentData.rows.length <= rowIndex) {
            currentData.rows.push([]);
        }
        if (currentData.rows[rowIndex].length < colIndex + 1) {
            currentData.rows[rowIndex].length = colIndex + 1;
        }
        currentData.rows[rowIndex][colIndex] = value;

        if (!this.core.formulas || !this.core.formulas[sheetName]) return;
        const formulaRows = this.core.formulas[sheetName].rows;
        while (formulaRows.length <= rowIndex) {
            formulaRows.push([]);
        }
        if (formulaRows[rowIndex].length < colIndex + 1) {
            formulaRows[rowIndex].length = colIndex + 1;
        }
        formulaRows[rowIndex][colIndex] = this.isFormulaValue(value) ? value : '';
    }

    // ============================================================
    // ОПРЕДЕЛЕНИЕ ФОРМУЛЫ В ЗНАЧЕНИИ
    // ============================================================
    isFormulaValue(value) {
        if (this.core.formulaParser && typeof this.core.formulaParser.isFormula === 'function') {
            return this.core.formulaParser.isFormula(value);
        }
        return typeof value === 'string' && value.startsWith('=');
    }

    // ============================================================
    // ВЫБОР ДЕЙСТВИЯ ДЛЯ POST (значение или формула)
    // ============================================================
    buildUpdatePayload(row, col, value) {
        const sheetNumber = this.core.currentSheet.replace('sheet', '');
        if (this.isFormulaValue(value)) {
            return { action: 'setFormula', sheet: sheetNumber, row: row, col: col, formula: value };
        }
        return { action: 'updateCell', sheet: sheetNumber, row: row, col: col, value: value };
    }

    // ============================================================
    // КОПИРОВАНИЕ
    // ============================================================
    copySelection() {
        if (!this.selection.selectionRange) {
            this.core.showToast('⚠️ Нет выделенных ячеек для копирования');
            console.log('❌ Нет выделенных ячеек');
            return;
        }

        const allRanges = this.getSelectedRanges();
        const isMulti = allRanges.length > 1;

        console.log('📋 Начинаем копирование...');
        console.log('📋 selectionRange:', this.selection.selectionRange);

        const { startRow, startCol, endRow, endCol } = this.selection.selectionRange;
        const minRow = Math.min(startRow, endRow);
        const maxRow = Math.max(startRow, endRow);
        const minCol = Math.min(startCol, endCol);
        const maxCol = Math.max(startCol, endCol);

        console.log(`📋 Диапазон: строки ${minRow}-${maxRow}, колонки ${minCol}-${maxCol}`);

        const currentData = this.core.data[this.core.currentSheet];
        const copiedData = [];
        let cellCount = 0;

        for (let r = minRow; r <= maxRow; r++) {
            const rowData = [];
            for (let c = minCol; c <= maxCol; c++) {
                const rowIndex = r - 1;
                let value = '';
                if (rowIndex >= 0 && rowIndex < currentData.rows.length) {
                    const cellValue = currentData.rows[rowIndex]?.[c - 1];
                    value = (cellValue !== undefined && cellValue !== null) ? String(cellValue) : '';
                }
                rowData.push(value);
                if (value !== '') cellCount++;
            }
            copiedData.push(rowData);
        }

        this.clipboardData = {
            data: copiedData,
            rows: copiedData.length,
            cols: copiedData[0]?.length || 0
        };

        const textRepresentation = copiedData.map(row => row.join('\t')).join('\n');
        
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textRepresentation)
                .then(() => {
                    console.log('✅ Скопировано в системный буфер обмена');
                })
                .catch(() => {
                    this.fallbackCopy(textRepresentation);
                });
        } else {
            this.fallbackCopy(textRepresentation);
        }

        const rows = copiedData.length;
        const cols = copiedData[0]?.length || 0;
        if (isMulti) {
            this.core.showToast(`⚠️ Мультивыделение: скопирован активный диапазон ${rows} × ${cols}`);
        } else {
            this.core.showToast(`✅ Скопировано: ${rows} × ${cols} ячеек (${cellCount} непустых)`);
        }
        console.log('📋 clipboardData:', this.clipboardData);
    }

    fallbackCopy(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        textarea.style.top = '-9999px';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        try {
            document.execCommand('copy');
            console.log('✅ Fallback: скопировано');
        } catch (err) {
            console.error('❌ Fallback ошибка:', err);
        }
        document.body.removeChild(textarea);
    }

    // ============================================================
    // ВСТАВКА
    // ============================================================
    async pasteSelection() {
        if (!this.clipboardData) {
            this.core.showToast('⚠️ Буфер обмена пуст. Сначала скопируйте ячейки (Ctrl+C)');
            return;
        }

        if (!this.selection.selectedCell) {
            this.core.showToast('⚠️ Выберите целевую ячейку для вставки');
            return;
        }

        console.log('📋 Вставка данных:', this.clipboardData);

        const targetRow = this.selection.selectedCell.row;
        const targetCol = this.selection.selectedCell.col;
        const { data, rows, cols } = this.clipboardData;

        const currentData = this.core.data[this.core.currentSheet];
        const updates = [];

        for (let r = 0; r < rows; r++) {
            const rowIndex = targetRow + r - 1;
            if (rowIndex >= currentData.rows.length) {
                currentData.rows.push([]);
            }
            for (let c = 0; c < cols; c++) {
                const colIndex = targetCol + c - 1;
                const value = data[r]?.[c] || '';
                this.writeCellLocal(rowIndex, colIndex, value);
                updates.push(this.buildUpdatePayload(targetRow + r, targetCol + c, value));
            }
        }

        try {
            for (const jsonData of updates) {
                await fetch(this.core.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(jsonData)
                });
            }
            this.core.renderTable();
            this.core.showToast(`✅ Вставлено: ${rows} × ${cols} ячеек`);
            console.log(`✅ Вставлено: ${rows} × ${cols} ячеек`);
        } catch (error) {
            console.error('❌ Ошибка вставки:', error);
            this.core.showToast('❌ Ошибка при вставке данных');
        }
    }

    // ============================================================
    // ОЧИСТКА
    // ============================================================
    async clearSelectedCells() {
        const ranges = this.getSelectedRanges();
        if (ranges.length === 0) {
            this.core.showToast('⚠️ Нет выделенных ячеек для очистки');
            return;
        }

        const currentData = this.core.data[this.core.currentSheet];
        const updates = [];

        ranges.forEach(range => {
            for (let r = range.minRow; r <= range.maxRow; r++) {
                const rowIndex = r - 1;
                if (rowIndex >= currentData.rows.length) continue;
                for (let c = range.minCol; c <= range.maxCol; c++) {
                    const colIndex = c - 1;
                    if (colIndex >= currentData.rows[rowIndex].length) continue;

                    this.writeCellLocal(rowIndex, colIndex, '');
                    updates.push(this.buildUpdatePayload(r, c, ''));
                }
            }
        });

        try {
            for (const jsonData of updates) {
                await fetch(this.core.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(jsonData)
                });
            }
            this.core.renderTable();
            this.core.showToast(`✅ Очищено: ${updates.length} ячеек`);
        } catch (error) {
            console.error('❌ Ошибка очистки:', error);
            this.core.showToast('❌ Ошибка при очистке ячеек');
        }
    }

    // ============================================================
    // ЗАМЕНА В ВЫДЕЛЕННЫХ ЯЧЕЙКАХ
    // ============================================================
    async replaceInSelection(findText, replaceText) {
        const ranges = this.getSelectedRanges();
        if (ranges.length === 0) {
            this.core.showToast('⚠️ Нет выделенных ячеек');
            return;
        }

        if (!findText || findText === '') {
            this.core.showToast('⚠️ Введите текст для поиска');
            return;
        }

        const currentData = this.core.data[this.core.currentSheet];
        const updates = [];
        let replacedCount = 0;

        ranges.forEach(range => {
            for (let r = range.minRow; r <= range.maxRow; r++) {
                const rowIndex = r - 1;
                if (rowIndex >= currentData.rows.length) continue;
                for (let c = range.minCol; c <= range.maxCol; c++) {
                    const colIndex = c - 1;
                    if (colIndex >= currentData.rows[rowIndex].length) continue;

                    const currentValue = String(currentData.rows[rowIndex][colIndex] || '');
                    if (currentValue.includes(findText)) {
                        const newValue = currentValue.replaceAll(findText, replaceText);
                        this.writeCellLocal(rowIndex, colIndex, newValue);
                        updates.push(this.buildUpdatePayload(r, c, newValue));
                        replacedCount++;
                    }
                }
            }
        });

        if (replacedCount === 0) {
            this.core.showToast('⚠️ Текст "' + findText + '" не найден в выделенных ячейках');
            return;
        }

        try {
            for (const jsonData of updates) {
                await fetch(this.core.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(jsonData)
                });
            }
            this.core.renderTable();
            this.core.showToast(`✅ Заменено в ${replacedCount} ячейках`);
        } catch (error) {
            console.error('❌ Ошибка замены:', error);
            this.core.showToast('❌ Ошибка при замене значений');
        }
    }

    // ============================================================
    // МАССОВОЕ ЗАПОЛНЕНИЕ
    // ============================================================
    async fillSelection(value) {
        const ranges = this.getSelectedRanges();
        if (ranges.length === 0) {
            this.core.showToast('⚠️ Нет выделенных ячеек');
            return;
        }

        if (value === undefined || value === null) {
            this.core.showToast('⚠️ Введите значение для заполнения');
            return;
        }

        const currentData = this.core.data[this.core.currentSheet];
        const updates = [];

        ranges.forEach(range => {
            for (let r = range.minRow; r <= range.maxRow; r++) {
                const rowIndex = r - 1;
                for (let c = range.minCol; c <= range.maxCol; c++) {
                    const colIndex = c - 1;
                    this.writeCellLocal(rowIndex, colIndex, value);
                    updates.push(this.buildUpdatePayload(r, c, value));
                }
            }
        });

        try {
            for (const jsonData of updates) {
                await fetch(this.core.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body: JSON.stringify(jsonData)
                });
            }
            this.core.renderTable();
            this.core.showToast(`✅ Заполнено ${updates.length} ячеек значением "${value}"`);
        } catch (error) {
            console.error('❌ Ошибка заполнения:', error);
            this.core.showToast('❌ Ошибка при заполнении ячеек');
        }
    }
}
