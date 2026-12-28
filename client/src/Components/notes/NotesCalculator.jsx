import { useEffect, useState } from 'react';
import { useCafe } from '../../context/useCafe';
import { safeReadJson } from '../../context/cafeConstants';
import { evaluateMathExpression, factorial, formatCalcNumber } from './notesMathParser';

export default function NotesCalculator({ onInsertResult }) {
    const { showToast } = useCafe();
    const [calcDisplay, setCalcDisplay] = useState('0');
    const [calcMemory, setCalcMemory] = useState(0);
    const [calcLastAnswer, setCalcLastAnswer] = useState(0);
    const [calcAngleMode, setCalcAngleMode] = useState(
        () => localStorage.getItem('calcAngleMode') || 'deg'
    );
    const [calcHistory, setCalcHistory] = useState(() => safeReadJson('calcHistory', []));
    const [calcHistoryOpen, setCalcHistoryOpen] = useState(false);

    useEffect(() => {
        localStorage.setItem('calcHistory', JSON.stringify(calcHistory));
    }, [calcHistory]);

    useEffect(() => {
        localStorage.setItem('calcAngleMode', calcAngleMode);
    }, [calcAngleMode]);

    const calcInput = (token) => {
        if (token === 'back') {
            setCalcDisplay((prev) => {
                if (prev === 'Error' || prev.length <= 1) return '0';
                if (prev.endsWith('ANS')) return prev.slice(0, -3) || '0';
                return prev.slice(0, -1);
            });
            return;
        }
        const isOp = ['+', '-', '*', '/', '%', '^'].includes(token);
        setCalcDisplay((prev) => {
            if (prev === 'Error') return isOp ? `0${token}` : token;
            if (prev === '0') return token === '.' ? '0.' : isOp ? `0${token}` : token;
            if (isOp && ['+', '-', '*', '/', '%', '^'].includes(prev.slice(-1))) {
                return prev.slice(0, -1) + token;
            }
            return prev + token;
        });
    };

    const insertConstant = (c) => {
        const sym = c === 'pi' ? 'π' : 'e';
        setCalcDisplay((prev) => {
            if (prev === '0' || prev === 'Error') return sym;
            return /[0-9)πeS]$/.test(prev) ? `${prev}*${sym}` : `${prev}${sym}`;
        });
    };

    const insertAns = () => {
        setCalcDisplay((prev) => {
            if (prev === '0' || prev === 'Error') return 'ANS';
            return /[0-9)πeS]$/.test(prev) ? `${prev}*ANS` : `${prev}ANS`;
        });
    };

    const calculateResult = () => {
        try {
            const val = evaluateMathExpression(calcDisplay, calcLastAnswer);
            const formatted = formatCalcNumber(val);
            if (formatted === 'Error') {
                setCalcDisplay('Error');
                return;
            }
            setCalcHistory((prev) => [{ expr: calcDisplay, result: formatted }, ...prev].slice(0, 25));
            setCalcLastAnswer(Number(formatted));
            setCalcDisplay(formatted);
        } catch {
            setCalcDisplay('Error');
        }
    };

    const applyFunction = (fn) => {
        try {
            const val = evaluateMathExpression(calcDisplay, calcLastAnswer);
            const toRad = (d) => (d * Math.PI) / 180;
            const toDeg = (r) => (r * 180) / Math.PI;
            let result = NaN;
            if (fn === 'sin') result = Math.sin(calcAngleMode === 'deg' ? toRad(val) : val);
            else if (fn === 'cos') result = Math.cos(calcAngleMode === 'deg' ? toRad(val) : val);
            else if (fn === 'tan') {
                result =
                    calcAngleMode === 'deg' && Math.abs((((val % 180) + 180) % 180) - 90) < 1e-9
                        ? NaN
                        : Math.tan(calcAngleMode === 'deg' ? toRad(val) : val);
            } else if (fn === 'asin') result = calcAngleMode === 'deg' ? toDeg(Math.asin(val)) : Math.asin(val);
            else if (fn === 'acos') result = calcAngleMode === 'deg' ? toDeg(Math.acos(val)) : Math.acos(val);
            else if (fn === 'atan') result = calcAngleMode === 'deg' ? toDeg(Math.atan(val)) : Math.atan(val);
            else if (fn === 'log') result = val > 0 ? Math.log10(val) : NaN;
            else if (fn === 'ln') result = val > 0 ? Math.log(val) : NaN;
            else if (fn === 'sqrt') result = val >= 0 ? Math.sqrt(val) : NaN;
            else if (fn === 'square') result = val * val;
            else if (fn === 'cube') result = val * val * val;
            else if (fn === 'factorial') result = factorial(val);

            const formatted = formatCalcNumber(result);
            if (formatted === 'Error') {
                setCalcDisplay('Error');
                return;
            }
            setCalcHistory((prev) => [{ expr: `${fn}(${calcDisplay})`, result: formatted }, ...prev].slice(0, 25));
            setCalcLastAnswer(Number(formatted));
            setCalcDisplay(formatted);
        } catch {
            setCalcDisplay('Error');
        }
    };

    const handleInsertToNotes = () => {
        if (!onInsertResult) return;
        const latest = calcHistory[0];
        const text =
            latest && latest.result === calcDisplay
                ? `Calc: ${latest.expr} = ${latest.result}`
                : `Calc: ${calcDisplay}`;
        onInsertResult(text);
        showToast('Inserted to Notepad', text, 'success');
    };

    return (
        <div className="notes-card notes-calc-card">
            <div className="workbench-card-head">
                <h2>
                    <i className="fas fa-calculator" /> Scientific Calculator
                </h2>
                {onInsertResult && (
                    <button
                        type="button"
                        className="toolbar-btn"
                        onClick={handleInsertToNotes}
                        title="Insert current value into active Notepad page"
                    >
                        <i className="fas fa-file-import" /> Insert to Notes
                    </button>
                )}
            </div>

            <div className="scientific-calculator">
                <div className="calc-display">
                    <input type="text" readOnly value={calcDisplay} aria-label="Calculator display" />
                </div>
                <div className="calc-ans-display">
                    <div>
                        ANS: <span>{formatCalcNumber(calcLastAnswer)}</span>
                    </div>
                    <div className="calc-angle-toggle">
                        <button
                            className={`calc-angle-btn${calcAngleMode === 'deg' ? ' active' : ''}`}
                            type="button"
                            onClick={() => setCalcAngleMode('deg')}
                        >
                            DEG
                        </button>
                        <button
                            className={`calc-angle-btn${calcAngleMode === 'rad' ? ' active' : ''}`}
                            type="button"
                            onClick={() => setCalcAngleMode('rad')}
                        >
                            RAD
                        </button>
                    </div>
                </div>

                <div className="calc-layout">
                    <button className="calc-btn memory" type="button" onClick={() => { setCalcMemory(0); showToast('Memory cleared', 'MC = 0', 'info'); }}>MC</button>
                    <button className="calc-btn memory" type="button" onClick={() => setCalcDisplay(formatCalcNumber(calcMemory))}>MR</button>
                    <button className="calc-btn memory" type="button" onClick={() => { try { const v = evaluateMathExpression(calcDisplay, calcLastAnswer); setCalcMemory(v); showToast('Memory stored', `MS = ${formatCalcNumber(v)}`, 'info'); } catch { showToast('Invalid value', '', 'warning'); } }}>MS</button>
                    <button className="calc-btn memory" type="button" onClick={() => { try { const next = calcMemory + evaluateMathExpression(calcDisplay, calcLastAnswer); setCalcMemory(next); showToast('Memory updated', `M+ → ${formatCalcNumber(next)}`, 'info'); } catch { showToast('Invalid value', '', 'warning'); } }}>M+</button>
                    <button className="calc-btn memory" type="button" onClick={() => { try { const next = calcMemory - evaluateMathExpression(calcDisplay, calcLastAnswer); setCalcMemory(next); showToast('Memory updated', `M- → ${formatCalcNumber(next)}`, 'info'); } catch { showToast('Invalid value', '', 'warning'); } }}>M-</button>

                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('sin')}>sin</button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('cos')}>cos</button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('tan')}>tan</button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('log')}>log</button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('ln')}>ln</button>

                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('asin')}>sin<sup>-1</sup></button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('acos')}>cos<sup>-1</sup></button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('atan')}>tan<sup>-1</sup></button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('sqrt')}>&radic;x</button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('factorial')}>n!</button>

                    <button className="calc-btn sci" type="button" onClick={() => insertConstant('pi')}>&pi;</button>
                    <button className="calc-btn sci" type="button" onClick={() => insertConstant('e')}>e</button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('square')}>x<sup>2</sup></button>
                    <button className="calc-btn sci" type="button" onClick={() => applyFunction('cube')}>x<sup>3</sup></button>
                    <button className="calc-btn sci" type="button" onClick={insertAns}>ANS</button>

                    <button className="calc-btn clear" type="button" onClick={() => setCalcDisplay('0')}>AC</button>
                    <button className="calc-btn sci" type="button" onClick={() => calcInput('back')}>&#9003;</button>
                    <button className="calc-btn sci" type="button" onClick={() => setCalcDisplay((p) => (p === '0' || p === 'Error' ? p : p.startsWith('-') ? p.slice(1) : `-${p}`))}>+/-</button>
                    <button className="calc-btn sci" type="button" onClick={() => calcInput('(')}>(</button>
                    <button className="calc-btn sci" type="button" onClick={() => calcInput(')')}>)</button>

                    <button className="calc-btn num" type="button" onClick={() => calcInput('7')}>7</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('8')}>8</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('9')}>9</button>
                    <button className="calc-btn op" type="button" onClick={() => calcInput('/')}>&divide;</button>
                    <button className="calc-btn op" type="button" onClick={() => calcInput('%')}>%</button>

                    <button className="calc-btn num" type="button" onClick={() => calcInput('4')}>4</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('5')}>5</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('6')}>6</button>
                    <button className="calc-btn op" type="button" onClick={() => calcInput('*')}>&times;</button>
                    <button className="calc-btn op" type="button" onClick={() => calcInput('^')}>x<sup>y</sup></button>

                    <button className="calc-btn num" type="button" onClick={() => calcInput('1')}>1</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('2')}>2</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('3')}>3</button>
                    <button className="calc-btn op" type="button" onClick={() => calcInput('-')}>&minus;</button>
                    <button className="calc-btn equals" type="button" onClick={calculateResult}>=</button>

                    <button className="calc-btn num zero" type="button" onClick={() => calcInput('0')}>0</button>
                    <button className="calc-btn num" type="button" onClick={() => calcInput('.')}>.</button>
                    <button className="calc-btn op" type="button" onClick={() => calcInput('+')}>+</button>
                </div>

                <div className="calc-history-container">
                    <div className="calc-history-header">
                        <span onClick={() => setCalcHistoryOpen((p) => !p)}>
                            <i className="fas fa-history" /> History{' '}
                            <i
                                className={`fas ${calcHistoryOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`}
                                style={{ fontSize: '0.6rem' }}
                            />
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setCalcHistory([]);
                                setCalcHistoryOpen(false);
                            }}
                        >
                            Clear
                        </button>
                    </div>
                    <div className="calc-history-bar" onClick={() => setCalcHistoryOpen((p) => !p)}>
                        {calcHistory.length === 0 ? (
                            <span className="history-placeholder">No calculations yet</span>
                        ) : (
                            calcHistory.slice(0, 3).map((item, idx) => (
                                <span
                                    key={idx}
                                    className="calc-history-item"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setCalcDisplay(item.result);
                                    }}
                                >
                                    {item.expr} = <span className="history-result">{item.result}</span>
                                </span>
                            ))
                        )}
                    </div>
                    <div className={`calc-history-dropdown${calcHistoryOpen ? ' show' : ''}`}>
                        {calcHistory.length === 0 ? (
                            <div className="dropdown-empty">No calculations yet</div>
                        ) : (
                            calcHistory.map((item, idx) => (
                                <div
                                    key={idx}
                                    className="dropdown-item"
                                    onClick={() => {
                                        setCalcDisplay(item.result);
                                        setCalcHistoryOpen(false);
                                    }}
                                >
                                    <span>{item.expr}</span>
                                    <span className="dropdown-result">= {item.result}</span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
