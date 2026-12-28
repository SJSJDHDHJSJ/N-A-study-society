export function formatCalcNumber(num) {
    if (!Number.isFinite(num)) return 'Error';
    const cleaned = Math.abs(num) < 1e-12 ? 0 : Number(num.toPrecision(12));
    return String(cleaned);
}

export function evaluateMathExpression(rawExpr, ansValue = 0) {
    const normalized = String(rawExpr)
        .replace(/\s+/g, '')
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/−/g, '-')
        .replace(/ANS/g, `(${ansValue})`)
        .replace(/π/g, `(${Math.PI})`)
        .replace(/(?<![0-9.])e(?![0-9+-])/g, `(${Math.E})`);

    if (!normalized) return 0;

    const tokens = [];
    let i = 0;
    while (i < normalized.length) {
        const ch = normalized[i];
        if (/[0-9.]/.test(ch)) {
            let numStr = '';
            while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
                numStr += normalized[i];
                i += 1;
            }
            if (i < normalized.length && (normalized[i] === 'e' || normalized[i] === 'E')) {
                numStr += normalized[i];
                i += 1;
                if (i < normalized.length && (normalized[i] === '+' || normalized[i] === '-')) {
                    numStr += normalized[i];
                    i += 1;
                }
                while (i < normalized.length && /[0-9]/.test(normalized[i])) {
                    numStr += normalized[i];
                    i += 1;
                }
            }
            const parsed = Number(numStr);
            if (!Number.isFinite(parsed)) throw new Error('Invalid number');
            tokens.push({ type: 'num', value: parsed });
        } else if ('+-*/%^()'.includes(ch)) {
            tokens.push({ type: 'op', value: ch });
            i += 1;
        } else {
            throw new Error(`Unexpected token: ${ch}`);
        }
    }

    const expanded = [];
    for (let idx = 0; idx < tokens.length; idx += 1) {
        const curr = tokens[idx];
        const prev = expanded[expanded.length - 1];
        if (
            prev &&
            ((prev.type === 'num' && curr.value === '(') ||
                (prev.value === ')' && (curr.type === 'num' || curr.value === '(')))
        ) {
            expanded.push({ type: 'op', value: '*' });
        }
        expanded.push(curr);
    }

    let pos = 0;
    const peek = () => expanded[pos];
    const consume = () => {
        const tok = expanded[pos];
        pos += 1;
        return tok;
    };

    function parseAddSub() {
        let left = parseMulDiv();
        while (peek() && (peek().value === '+' || peek().value === '-')) {
            const op = consume().value;
            const right = parseMulDiv();
            left = op === '+' ? left + right : left - right;
        }
        return left;
    }

    function parseMulDiv() {
        let left = parseUnary();
        while (peek() && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
            const op = consume().value;
            if (op === '%' && (!peek() || peek().value === ')' || '+-*/'.includes(peek().value))) {
                left /= 100;
            } else {
                const right = parseUnary();
                if (op === '*') left *= right;
                else if (op === '/') {
                    if (right === 0) throw new Error('Division by zero');
                    left /= right;
                } else {
                    if (right === 0) throw new Error('Modulo by zero');
                    left %= right;
                }
            }
        }
        return left;
    }

    function parseUnary() {
        if (peek() && peek().value === '+') {
            consume();
            return parseUnary();
        }
        if (peek() && peek().value === '-') {
            consume();
            return -parseUnary();
        }
        return parsePower();
    }

    function parsePower() {
        let base = parsePrimary();
        if (peek() && peek().value === '^') {
            consume();
            base = Math.pow(base, parseUnary());
        }
        return base;
    }

    function parsePrimary() {
        const tok = peek();
        if (!tok) throw new Error('Unexpected end of expression');
        if (tok.type === 'num') {
            consume();
            return tok.value;
        }
        if (tok.value === '(') {
            consume();
            const val = parseAddSub();
            if (!peek() || peek().value !== ')') throw new Error('Missing closing parenthesis');
            consume();
            return val;
        }
        throw new Error('Unexpected token');
    }

    const result = parseAddSub();
    if (pos !== expanded.length || !Number.isFinite(result)) throw new Error('Invalid expression');
    return result;
}

export function factorial(n) {
    if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
    let res = 1;
    for (let k = 2; k <= n; k += 1) res *= k;
    return res;
}
