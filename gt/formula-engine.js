// ============================================================
// formula-engine.js - ДВИЖОК ВЫЧИСЛЕНИЙ
// Вычисляет AST, подставляя значения из данных
// ============================================================

class FormulaEngine {
    constructor(data) {
        this.data = data;
        this.parser = new FormulaParser();
        this.cache = {};
        this.dependencies = {};
    }

    evaluate(formula, sheetName = 'sheet1') {
        if (!this.parser.isFormula(formula)) {
            return formula;
        }
        const ast = this.parser.parse(formula);
        if (ast.type === 'error') {
            return '#ERROR: ' + ast.message;
        }
        return this.evaluateAST(ast, sheetName);
    }

    evaluateAST(ast, sheetName) {
        switch (ast.type) {
            case 'literal': return ast.value;
            case 'number': return ast.value;
            case 'string': return ast.value;
            case 'cellRef': return this.getCellValue(sheetName, ast.col, ast.row);
            case 'sheetRef': return this.getCellValue(ast.sheet, this.parser.parseCellRef(ast.cell).col, this.parser.parseCellRef(ast.cell).row);
            case 'range': return this.getRangeValues(sheetName, ast.from, ast.to);
            case 'sheetRange': return this.getRangeValues(ast.sheet, ast.from, ast.to);
            case 'binary': return this.evaluateBinary(ast, sheetName);
            case 'function': return this.evaluateFunction(ast, sheetName);
            default: return '#ERROR: Неизвестный тип AST';
        }
    }

    getCellValue(sheetName, colLetter, row) {
        const sheetData = this.data[sheetName];
        if (!sheetData) return '#REF!';
        const rows = sheetData.rows || [];
        const rowIndex = row - 1;
        if (rowIndex < 0 || rowIndex >= rows.length) return '#REF!';
        const colIndex = this.parser.colLetterToIndex(colLetter);
        if (colIndex < 0 || colIndex >= rows[rowIndex].length) return '#REF!';
        const value = rows[rowIndex][colIndex];
        if (this.parser.isFormula(value)) {
            return this.evaluate(value, sheetName);
        }
        return value !== undefined && value !== null ? value : '';
    }

    getRangeValues(sheetName, from, to) {
        const fromRef = this.parser.parseCellRef(from);
        const toRef = this.parser.parseCellRef(to);
        if (!fromRef || !toRef) return '#REF!';
        const sheetData = this.data[sheetName];
        if (!sheetData) return '#REF!';
        const rows = sheetData.rows || [];
        const minRow = Math.min(fromRef.row, toRef.row);
        const maxRow = Math.max(fromRef.row, toRef.row);
        const minCol = Math.min(this.parser.colLetterToIndex(fromRef.col), this.parser.colLetterToIndex(toRef.col));
        const maxCol = Math.max(this.parser.colLetterToIndex(fromRef.col), this.parser.colLetterToIndex(toRef.col));
        const values = [];
        for (let r = minRow - 1; r < maxRow; r++) {
            const rowValues = [];
            for (let c = minCol; c <= maxCol; c++) {
                if (r < rows.length && c < rows[r].length) {
                    const value = rows[r][c];
                    if (this.parser.isFormula(value)) {
                        rowValues.push(this.evaluate(value, sheetName));
                    } else {
                        rowValues.push(value !== undefined && value !== null ? value : '');
                    }
                } else {
                    rowValues.push('');
                }
            }
            values.push(rowValues);
        }
        return values;
    }

    evaluateBinary(ast, sheetName) {
        const left = this.evaluateAST(ast.left, sheetName);
        const right = this.evaluateAST(ast.right, sheetName);
        if (Array.isArray(left) || Array.isArray(right)) {
            return this.evaluateBinaryArray(left, right, ast.operator);
        }
        switch (ast.operator) {
            case '+': return this.safeAdd(left, right);
            case '-': return this.safeSubtract(left, right);
            case '*': return this.safeMultiply(left, right);
            case '/': return this.safeDivide(left, right);
            case '^': return Math.pow(left, right);
            default: return '#ERROR: Неизвестный оператор';
        }
    }

    evaluateBinaryArray(left, right, operator) {
        if (Array.isArray(left) && Array.isArray(right)) {
            const result = [];
            const rows = Math.min(left.length, right.length);
            for (let r = 0; r < rows; r++) {
                const rowResult = [];
                const cols = Math.min(left[r].length, right[r].length);
                for (let c = 0; c < cols; c++) {
                    const l = left[r][c] !== undefined ? left[r][c] : 0;
                    const rv = right[r][c] !== undefined ? right[r][c] : 0;
                    switch (operator) {
                        case '+': rowResult.push(this.safeAdd(l, rv)); break;
                        case '-': rowResult.push(this.safeSubtract(l, rv)); break;
                        case '*': rowResult.push(this.safeMultiply(l, rv)); break;
                        case '/': rowResult.push(this.safeDivide(l, rv)); break;
                    }
                }
                result.push(rowResult);
            }
            return result;
        }
        const array = Array.isArray(left) ? left : right;
        const scalar = Array.isArray(left) ? right : left;
        const isLeft = Array.isArray(left);
        return array.map(row => {
            if (Array.isArray(row)) {
                return row.map(val => {
                    const l = isLeft ? val : scalar;
                    const rv = isLeft ? scalar : val;
                    switch (operator) {
                        case '+': return this.safeAdd(l, rv);
                        case '-': return isLeft ? this.safeSubtract(l, rv) : this.safeSubtract(rv, l);
                        case '*': return this.safeMultiply(l, rv);
                        case '/': return isLeft ? this.safeDivide(l, rv) : this.safeDivide(rv, l);
                    }
                });
            }
            return row;
        });
    }

    // ============================================================
    // ЧИСЛОВОЕ ПРИВЕДЕНИЕ (как в Google Таблицах)
    // Google отдаёт текстовые ячейки строками ("110", "1 234,56"),
    // поэтому перед арифметикой их нужно приводить к числу
    // ============================================================
    toNumber(value) {
        if (typeof value === 'number') {
            return isFinite(value) ? value : NaN;
        }
        if (typeof value === 'boolean') {
            return value ? 1 : 0;
        }
        if (value === null || value === undefined) {
            return 0;
        }
        const text = String(value).trim();
        if (text === '') {
            return 0;
        }
        let normalized = text.replace(/\s/g, '').replace(/\u00A0/g, '');
        // Русская локаль: "1 234,56" -> "1234.56"
        if (normalized.indexOf(',') !== -1 && normalized.indexOf('.') === -1) {
            normalized = normalized.replace(',', '.');
        }
        if (/^[-+]?\d+(\.\d+)?%$/.test(normalized)) {
            return parseFloat(normalized) / 100;
        }
        if (/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) {
            return parseFloat(normalized);
        }
        return NaN;
    }

    toNumberOrZero(value) {
        const num = this.toNumber(value);
        if (!isNaN(num)) return num;
        const parsed = parseFloat(value);
        return isNaN(parsed) ? 0 : parsed;
    }

    toText(value) {
        return value === null || value === undefined ? '' : String(value);
    }

    // Убирает артефакты плавающей точки: 0.1 + 0.2 -> 0.3
    roundFloat(value) {
        if (typeof value !== 'number' || !isFinite(value)) return value;
        if (Math.abs(value) >= 1e15) return value;
        return parseFloat(value.toPrecision(15));
    }

    safeAdd(a, b) {
        const numA = this.toNumber(a);
        const numB = this.toNumber(b);
        // Оба значения числовые (в т.ч. текстовые числа "110") — складываем
        if (!isNaN(numA) && !isNaN(numB)) {
            return this.roundFloat(numA + numB);
        }
        // Хотя бы одно не число — прежнее поведение: конкатенация
        return this.toText(a) + this.toText(b);
    }

    safeSubtract(a, b) {
        return this.roundFloat(this.toNumberOrZero(a) - this.toNumberOrZero(b));
    }

    safeMultiply(a, b) {
        return this.roundFloat(this.toNumberOrZero(a) * this.toNumberOrZero(b));
    }

    safeDivide(a, b) {
        const bNum = this.toNumberOrZero(b);
        if (bNum === 0) return '#DIV/0!';
        return this.roundFloat(this.toNumberOrZero(a) / bNum);
    }

    evaluateFunction(ast, sheetName) {
        const args = ast.args.map(arg => this.evaluateAST(arg, sheetName));
        const funcName = ast.name;
        const flatArgs = this.flattenArgs(args);
        switch (funcName) {
            case 'SUM': return flatArgs.reduce((sum, val) => sum + (parseFloat(val) || 0), 0);
            case 'AVERAGE': {
                const numbers = flatArgs.filter(v => !isNaN(parseFloat(v)));
                return numbers.length > 0 ? numbers.reduce((sum, v) => sum + v, 0) / numbers.length : 0;
            }
            case 'COUNT': return flatArgs.filter(v => v !== '' && v !== null && v !== undefined).length;
            case 'MAX': {
                const maxNumbers = flatArgs.filter(v => !isNaN(parseFloat(v)));
                return maxNumbers.length > 0 ? Math.max(...maxNumbers) : 0;
            }
            case 'MIN': {
                const minNumbers = flatArgs.filter(v => !isNaN(parseFloat(v)));
                return minNumbers.length > 0 ? Math.min(...minNumbers) : 0;
            }
            case 'IF': {
                const condition = args[0];
                const trueVal = args[1];
                const falseVal = args[2];
                const condResult = (typeof condition === 'boolean') ? condition : (parseFloat(condition) > 0);
                return condResult ? trueVal : falseVal;
            }
            case 'CONCATENATE': return flatArgs.join('');
            case 'ROUND': {
                const num = parseFloat(args[0]) || 0;
                const digits = parseInt(args[1]) || 0;
                const factor = Math.pow(10, digits);
                return Math.round(num * factor) / factor;
            }
            case 'ABS': return Math.abs(parseFloat(args[0]) || 0);
            case 'POWER': return Math.pow(parseFloat(args[0]) || 0, parseFloat(args[1]) || 0);
            case 'SQRT': {
                const sqrtVal = parseFloat(args[0]) || 0;
                return sqrtVal >= 0 ? Math.sqrt(sqrtVal) : '#ERROR: Отрицательное число';
            }
            default: return '#ERROR: Неизвестная функция ' + funcName;
        }
    }

    flattenArgs(args) {
        const result = [];
        for (const arg of args) {
            if (Array.isArray(arg)) {
                for (const item of arg) {
                    if (Array.isArray(item)) {
                        result.push(...item);
                    } else {
                        result.push(item);
                    }
                }
            } else {
                result.push(arg);
            }
        }
        return result;
    }

    setData(data) {
        this.data = data;
        this.cache = {};
        this.dependencies = {};
    }

    updateCell(sheetName, row, col, value) {
        if (!this.data[sheetName]) {
            this.data[sheetName] = { rows: [] };
        }
        const rows = this.data[sheetName].rows;
        const rowIndex = row - 1;
        const colIndex = this.parser.colLetterToIndex(col);
        if (rowIndex >= rows.length) {
            for (let i = rows.length; i <= rowIndex; i++) {
                rows.push([]);
            }
        }
        if (colIndex >= rows[rowIndex].length) {
            for (let i = rows[rowIndex].length; i <= colIndex; i++) {
                rows[rowIndex].push('');
            }
        }
        rows[rowIndex][colIndex] = value;
        this.cache = {};
    }

    getAllFormulas() {
        const formulas = {};
        for (const sheetName in this.data) {
            formulas[sheetName] = [];
            const rows = this.data[sheetName].rows || [];
            for (let r = 0; r < rows.length; r++) {
                formulas[sheetName][r] = [];
                for (let c = 0; c < rows[r].length; c++) {
                    const value = rows[r][c];
                    formulas[sheetName][r][c] = this.parser.isFormula(value) ? value : '';
                }
            }
        }
        return formulas;
    }
}
