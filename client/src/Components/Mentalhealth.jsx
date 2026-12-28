import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CafeIcon from './CafeIcons';
import WellnessJournals from './health/WellnessJournals';
import { useCafe } from '../context/useCafe';
import { apiRequest } from '../config/api';
import { getLocalDateKey } from '../context/cafeConstants';
import './Mentalhealth.css';

function getAgeRange(age) {
    const n = Number(age || 0);
    if (!n) return 'age not set';
    if (n <= 17) return 'teen student';
    if (n <= 25) return 'young adult student';
    if (n <= 40) return 'adult learner';
    return 'experienced learner';
}

export default function Mentalhealth() {
    const navigate = useNavigate();
    const { profile, user, updateProfile, showToast } = useCafe();
    const isAutumnTheme = true;
    const [autumnEvalTab, setAutumnEvalTab] = useState('eval'); // 'eval' | 'history' | 'tips'

    // Mind support setup form
    const [mentalHealth, setMentalHealth] = useState(() => profile.mentalHealth || '');
    const [stressLevel, setStressLevel] = useState(() => profile.stressLevel || '');
    const [anxietyLevel, setAnxietyLevel] = useState(() => profile.anxietyLevel || '');
    const [relaxation, setRelaxation] = useState(() => profile.relaxation || '');
    const [mentalHealthResources, setMentalHealthResources] = useState(
        () => profile.mentalHealthResources || ''
    );
    const [additionalNotes, setAdditionalNotes] = useState(() => profile.additionalNotes || '');

    // Today's check-in form
    const [todayMood, setTodayMood] = useState('');
    const [todayFocus, setTodayFocus] = useState('');
    const [todayOverwhelm, setTodayOverwhelm] = useState('');
    const [todaySupport, setTodaySupport] = useState('');
    const [todayBrainDump, setTodayBrainDump] = useState('');

    // Auto-shown Gemini AI mood evaluation state (automatically triggered on check-in save!)
    const [evalLoading, setEvalLoading] = useState(false);
    const [evalError, setEvalError] = useState('');
    const [latestEval, setLatestEval] = useState(() => profile.latestMentalEval || null);

    // Start Mind Support Setup collapsed by default so both columns open balanced
    const [mindSetupOpen, setMindSetupOpen] = useState(false);

    // Interactive 4-6 breathing timer (5 rounds = 50s) with 60 FPS sinusoidal breath curve
    const [breathingActive, setBreathingActive] = useState(false);
    const [breathingTick, setBreathingTick] = useState(0);
    const breathCircleRef = useRef(null);
    const breathAuraRef = useRef(null);
    const breathInnerRef = useRef(null);

    const breathR = 72;
    const breathC = 2 * Math.PI * breathR;
    const breathArc = breathC * 0.78;
    const idleBreathFill = breathArc * 0.68;

    useEffect(() => {
        const circleEl = breathCircleRef.current;
        const auraEl = breathAuraRef.current;
        const innerEl = breathInnerRef.current;

        if (!breathingActive) {
            if (circleEl) {
                circleEl.style.removeProperty('stroke-dasharray');
                circleEl.style.removeProperty('stroke-opacity');
            }
            if (auraEl) {
                auraEl.setAttribute('r', '44');
                auraEl.style.removeProperty('opacity');
            }
            if (innerEl) {
                innerEl.style.removeProperty('transform');
            }
            return undefined;
        }

        const TOTAL_MS = 50000;
        const CYCLE_MS = 10000;
        const INHALE_MS = 4000;
        const EXHALE_MS = 6000;
        const startTime = performance.now();
        let lastSec = -1;
        let rafId = 0;

        const step = (now) => {
            const elapsed = now - startTime;
            if (elapsed >= TOTAL_MS) {
                setBreathingActive(false);
                setBreathingTick(0);
                showToast('Calm reset complete', 'Finished 5 rounds of 4-6 breathing.', 'success');
                return;
            }

            const cycleMs = elapsed % CYCLE_MS;
            const p =
                cycleMs < INHALE_MS
                    ? 0.5 - 0.5 * Math.cos(Math.PI * (cycleMs / INHALE_MS))
                    : 0.5 + 0.5 * Math.cos(Math.PI * ((cycleMs - INHALE_MS) / EXHALE_MS));

            if (circleEl) {
                const filled = breathArc * p;
                circleEl.style.strokeDasharray = `${filled.toFixed(2)} ${breathC.toFixed(2)}`;
                circleEl.style.strokeOpacity = p > 0.008 ? '1' : (p / 0.008).toFixed(3);
            }
            if (auraEl) {
                auraEl.setAttribute('r', (30 + 30 * p).toFixed(2));
                auraEl.style.opacity = (0.04 + 0.19 * p).toFixed(4);
            }
            if (innerEl) {
                innerEl.style.transform = `scale(${(0.96 + 0.06 * p).toFixed(4)})`;
            }

            const sec = Math.min(49, Math.floor(elapsed / 1000));
            if (sec !== lastSec) {
                lastSec = sec;
                setBreathingTick(sec);
            }

            rafId = window.requestAnimationFrame(step);
        };

        step(startTime);
        return () => window.cancelAnimationFrame(rafId);
    }, [breathingActive, breathArc, breathC, showToast]);

    const breathingState = useMemo(() => {
        const cyclePos = breathingTick % 10;
        const round = Math.floor(breathingTick / 10) + 1;
        const isInhale = cyclePos < 4;
        const countdown = isInhale ? 4 - cyclePos : 10 - cyclePos;
        return {
            round,
            isInhale,
            label: isInhale ? 'Breathe in slowly' : 'Breathe out gently',
            countdown,
        };
    }, [breathingTick]);

    const displayName =
        profile.firstName || profile.displayName || profile.username || user?.displayName || 'there';

    const showGentleMode =
        ['high', 'very-high'].includes(profile.stressLevel) ||
        ['often', 'very-often'].includes(profile.anxietyLevel);

    const checkIns = useMemo(
        () => (Array.isArray(profile.mentalCheckIns) ? [...profile.mentalCheckIns].reverse() : []),
        [profile.mentalCheckIns]
    );

    const handleSaveMindSetup = () => {
        updateProfile({
            mentalHealth,
            stressLevel,
            anxietyLevel,
            relaxation,
            mentalHealthResources,
            additionalNotes: additionalNotes.trim(),
        });
        showToast('Saved', 'Your mind setup was updated.', 'success');
    };

    const runAutoEvaluation = async (payload, updatedHistory) => {
        setEvalLoading(true);
        setEvalError('');
        const res = await apiRequest('/ai/mental-evaluation', {
            method: 'POST',
            body: {
                mood: payload.mood,
                focus: payload.focus,
                overwhelm: payload.overwhelm,
                support: payload.support,
                brainDump: payload.brainDump,
                recentCheckIns: updatedHistory.slice(-5).reverse(),
            },
        });
        setEvalLoading(false);
        if (!res.ok || !res.data?.evaluation) {
            setEvalError(res.error || 'Could not generate automatic mood evaluation.');
            return;
        }
        const evaluation = {
            ...res.data.evaluation,
            mood: payload.mood,
            focus: payload.focus,
            overwhelm: payload.overwhelm,
        };
        setLatestEval(evaluation);
        updateProfile({ latestMentalEval: evaluation });
    };

    const handleSaveCheckIn = async () => {
        if (
            !todayMood &&
            !todayFocus &&
            !todayOverwhelm &&
            !todaySupport.trim() &&
            !todayBrainDump.trim()
        ) {
            showToast('Add a detail', 'Choose at least one check-in field or write a thought first.', 'warning');
            return;
        }
        const entry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            date: getLocalDateKey(new Date()),
            mood: todayMood,
            focus: todayFocus,
            overwhelm: todayOverwhelm,
            support: todaySupport.trim(),
            brainDump: todayBrainDump.trim(),
            savedAt: new Date().toISOString(),
        };
        const existing = Array.isArray(profile.mentalCheckIns) ? profile.mentalCheckIns : [];
        const nextHistory = [...existing, entry];
        updateProfile({ mentalCheckIns: nextHistory });
        setTodayMood('');
        setTodayFocus('');
        setTodayOverwhelm('');
        setTodaySupport('');
        setTodayBrainDump('');
        showToast('Check-in saved', 'Generating your personalized mood evaluation...', 'success');

        // Auto-run and auto-show Gemini mood evaluation immediately after logging!
        setAutumnEvalTab('eval');
        await runAutoEvaluation(entry, nextHistory);
    };

    const handleLaunchTinyStep = (stepText) => {
        if (!stepText) return;
        localStorage.setItem('cafeFocusSubject', stepText.slice(0, 60));
        showToast('Loaded into Focus Timer', stepText, 'info');
        navigate('/');
    };

    const handleDeleteCheckIn = (id) => {
        const existing = Array.isArray(profile.mentalCheckIns) ? profile.mentalCheckIns : [];
        updateProfile({ mentalCheckIns: existing.filter((item) => item.id !== id) });
        showToast('Removed', 'Check-in entry deleted.', 'info');
    };

    const handleToggleBreathing = () => {
        if (breathingActive) {
            setBreathingActive(false);
            setBreathingTick(0);
        } else {
            setBreathingTick(0);
            setBreathingActive(true);
        }
    };

    return (
        <main className={`mental-health-page${isAutumnTheme ? ' autumn-mental-bento' : ''}`}>
                {isAutumnTheme ? (
                    <div className="autumn-bento-root">
                        {/* Caramel Mental Wellness Ribbon */}
                        <div className="autumn-tab-ribbon" role="toolbar" aria-label="Mental wellness status">
                            <div className="autumn-ribbon-group">
                                <span className="autumn-ribbon-stat">
                                    {showGentleMode ? (
                                        <>
                                            <CafeIcon name="leaf" /> Gentle Mode Active
                                        </>
                                    ) : (
                                        <>
                                            <CafeIcon name="sparkles" /> Steady Study Pace
                                        </>
                                    )}
                                </span>
                                <span className="autumn-ribbon-stat">
                                    <CafeIcon name="notebook" /> {checkIns.length} check-in{checkIns.length === 1 ? '' : 's'}
                                </span>
                                <span className="autumn-ribbon-stat">
                                    <CafeIcon name="wind" /> 4-6 Reset: {breathingActive ? `Round ${breathingState.round}/5` : 'Ready'}
                                </span>
                            </div>
                            <div className="autumn-ribbon-group">
                                <button
                                    type="button"
                                    className={`autumn-ribbon-pill${mindSetupOpen ? ' active' : ''}`}
                                    onClick={() => setMindSetupOpen((prev) => !prev)}
                                >
                                    <i className="fas fa-sliders" /> {mindSetupOpen ? 'Close Setup' : 'Mind Setup'}
                                </button>
                            </div>
                        </div>

                        {/* Optional Collapsible Mind Support Setup */}
                        {mindSetupOpen && (
                            <section className="autumn-card autumn-leaf-corner-br">
                                <div className="autumn-card-head">
                                    <h2 className="autumn-card-title">
                                        <i className="fas fa-sliders autumn-cal-icon" />
                                        <span>Mind Support Setup</span>
                                    </h2>
                                    <button type="button" className="autumn-text-action" onClick={() => setMindSetupOpen(false)}>
                                        Done
                                    </button>
                                </div>
                                <div className="mental-form-grid">
                                    <label className="mental-field">
                                        Wellbeing
                                        <select value={mentalHealth} onChange={(e) => setMentalHealth(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="excellent">Excellent</option>
                                            <option value="good">Good</option>
                                            <option value="fair">Fair</option>
                                            <option value="struggling">Struggling</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        Study stress
                                        <select value={stressLevel} onChange={(e) => setStressLevel(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="low">Low</option>
                                            <option value="moderate">Moderate</option>
                                            <option value="high">High</option>
                                            <option value="very-high">Very high</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        Overwhelmed
                                        <select value={anxietyLevel} onChange={(e) => setAnxietyLevel(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="never">Never</option>
                                            <option value="rarely">Rarely</option>
                                            <option value="sometimes">Sometimes</option>
                                            <option value="often">Often</option>
                                            <option value="very-often">Very often</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        Preferred reset
                                        <select value={relaxation} onChange={(e) => setRelaxation(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="breathing">Breathing</option>
                                            <option value="meditation">Meditation</option>
                                            <option value="yoga">Yoga/stretching</option>
                                            <option value="journaling">Journaling</option>
                                            <option value="none">None yet</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        Resources
                                        <select value={mentalHealthResources} onChange={(e) => setMentalHealthResources(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="yes">Show resources</option>
                                            <option value="maybe">Maybe later</option>
                                            <option value="no">Not right now</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        What helps when studying feels heavy?
                                        <input value={additionalNotes} onChange={(e) => setAdditionalNotes(e.target.value)} placeholder="Optional" />
                                    </label>
                                </div>
                                <div style={{ marginTop: '0.7rem' }}>
                                    <button className="mental-btn primary" type="button" onClick={handleSaveMindSetup}>
                                        <i className="fas fa-save" /> Save mind setup
                                    </button>
                                </div>
                            </section>
                        )}

                        {/* BENTO 3-CARD ROW: 4-6 Breathing Ring | Daily Check-In | Tabbed AI Evaluation & History */}
                        <section className="autumn-mental-row-1">
                            {/* 1. Signature Watercolor 4-6 Guided Breathing Ring */}
                            <div className="autumn-card autumn-watercolor-focal autumn-breathing-ring-card">
                                <div className="autumn-card-head">
                                    <h2 className="autumn-card-title">
                                        <span className="autumn-cal-icon" aria-hidden="true">
                                            <CafeIcon name="wind" />
                                        </span>
                                        <span>4-6 Breathing</span>
                                    </h2>
                                    <span className="autumn-ribbon-stat">
                                        {breathingActive ? `Round ${breathingState.round}/5` : '50s reset'}
                                    </span>
                                </div>

                                <div className="autumn-pomo-center">
                                    <div className="autumn-ring-wrap" style={{ width: '206px', height: '206px' }}>
                                        <svg className="autumn-ring-svg" viewBox="0 0 184 184" aria-hidden="true">
                                            <defs>
                                                <linearGradient id="autumnBreathGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                                    <stop offset="0%" stopColor="var(--sl-accent-light, #ef892e)" />
                                                    <stop offset="100%" stopColor="var(--sl-accent-deep, #b53f0a)" />
                                                </linearGradient>
                                            </defs>
                                            <circle
                                                cx="92"
                                                cy="92"
                                                r={breathR}
                                                fill="var(--sl-ring-fill, rgba(255, 249, 241, 0.58))"
                                                stroke="var(--sl-ring-track, rgba(220, 170, 130, 0.54))"
                                                strokeWidth="8.5"
                                                strokeLinecap="round"
                                                strokeDasharray={`${breathArc.toFixed(2)} ${breathC.toFixed(2)}`}
                                                transform="rotate(129.5 92 92)"
                                            />
                                            <circle
                                                ref={breathAuraRef}
                                                cx="92"
                                                cy="92"
                                                r="44"
                                                fill="url(#autumnBreathGrad)"
                                                opacity="0"
                                                style={{
                                                    transition: breathingActive ? 'none' : 'opacity 0.45s ease',
                                                }}
                                            />
                                            <circle
                                                ref={breathCircleRef}
                                                cx="92"
                                                cy="92"
                                                r={breathR}
                                                fill="none"
                                                stroke="url(#autumnBreathGrad)"
                                                strokeWidth="9"
                                                strokeLinecap="round"
                                                strokeDasharray={`${idleBreathFill.toFixed(2)} ${breathC.toFixed(2)}`}
                                                strokeOpacity={1}
                                                transform="rotate(129.5 92 92)"
                                                style={{
                                                    transition: breathingActive
                                                        ? 'none'
                                                        : 'stroke-dasharray 0.5s ease, stroke-opacity 0.35s ease',
                                                }}
                                            />
                                        </svg>

                                        <div
                                            ref={breathInnerRef}
                                            className="autumn-ring-inner"
                                            style={{
                                                paddingBottom: '1.3rem',
                                                transition: breathingActive ? 'none' : 'transform 0.45s ease',
                                            }}
                                        >
                                            <div className="autumn-ring-time" style={{ fontSize: '1.95rem' }}>
                                                {breathingActive ? `${breathingState.countdown}s` : '4 · 6'}
                                            </div>
                                            <div className="autumn-ring-label">
                                                {breathingActive
                                                    ? breathingState.isInhale
                                                        ? 'Breathe In'
                                                        : 'Breathe Out'
                                                    : 'Calm Reset'}
                                            </div>
                                        </div>

                                        <div className="autumn-ring-controls">
                                            <button
                                                type="button"
                                                className="autumn-circle-play"
                                                onClick={handleToggleBreathing}
                                                aria-label={breathingActive ? 'Stop breathing reset' : 'Start 4-6 breathing'}
                                            >
                                                <i className={`fas ${breathingActive ? 'fa-stop' : 'fa-play'}`} />
                                            </button>
                                        </div>
                                    </div>
                                    <p className="autumn-mood-quote" style={{ textAlign: 'center', marginTop: '0.2rem' }}>
                                        {breathingActive
                                            ? breathingState.isInhale
                                                ? 'Inhale gently through your nose for 4 seconds.'
                                                : 'Exhale slowly through your mouth for 6 seconds.'
                                            : 'Inhale 4s, exhale 6s — lowers study tension in 1 minute.'}
                                    </p>
                                </div>
                            </div>

                            {/* 2. Daily Check-In Card */}
                            <div className="autumn-card autumn-leaf-corner-br">
                                <div className="autumn-card-head">
                                    <h2 className="autumn-card-title">
                                        <i className="fas fa-heart autumn-cal-icon" />
                                        <span>Daily Check-In</span>
                                    </h2>
                                </div>

                                <div className="mental-form-grid" style={{ gap: '0.55rem' }}>
                                    <label className="mental-field">
                                        Mood
                                        <select value={todayMood} onChange={(e) => setTodayMood(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="steady">Steady</option>
                                            <option value="good">Good</option>
                                            <option value="low">Low</option>
                                            <option value="anxious">Anxious</option>
                                            <option value="overloaded">Overloaded</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        Focus
                                        <select value={todayFocus} onChange={(e) => setTodayFocus(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="low">Low</option>
                                            <option value="medium">Medium</option>
                                            <option value="high">High</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        Overwhelm
                                        <select value={todayOverwhelm} onChange={(e) => setTodayOverwhelm(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="low">Low</option>
                                            <option value="moderate">Moderate</option>
                                            <option value="high">High</option>
                                        </select>
                                    </label>
                                    <label className="mental-field">
                                        One small support
                                        <input
                                            type="text"
                                            value={todaySupport}
                                            onChange={(e) => setTodaySupport(e.target.value)}
                                            placeholder="e.g., quiet music"
                                        />
                                    </label>
                                    <label className="mental-field full-width">
                                        Brain dump (AI untangles automatically)
                                        <textarea
                                            value={todayBrainDump}
                                            onChange={(e) => setTodayBrainDump(e.target.value)}
                                            placeholder="What's weighing on your mind right now?"
                                            rows={3}
                                        />
                                    </label>
                                </div>

                                <div className="mental-actions" style={{ marginTop: '0.75rem' }}>
                                    <button
                                        className="mental-btn primary"
                                        type="button"
                                        disabled={evalLoading}
                                        onClick={handleSaveCheckIn}
                                    >
                                        <i className={`fas ${evalLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                                        {evalLoading ? 'Evaluating...' : 'Save & Evaluate'}
                                    </button>
                                </div>
                            </div>

                            {/* 3. Tabbed AI Evaluation | Recent Check-Ins | Calm Tips */}
                            <div className="autumn-card autumn-leaf-dual">
                                <div className="autumn-pill-tabs">
                                    <button
                                        type="button"
                                        className={autumnEvalTab === 'eval' ? 'active' : ''}
                                        onClick={() => setAutumnEvalTab('eval')}
                                    >
                                        AI Evaluation
                                    </button>
                                    <button
                                        type="button"
                                        className={autumnEvalTab === 'history' ? 'active' : ''}
                                        onClick={() => setAutumnEvalTab('history')}
                                    >
                                        History ({checkIns.length})
                                    </button>
                                    <button
                                        type="button"
                                        className={autumnEvalTab === 'tips' ? 'active' : ''}
                                        onClick={() => setAutumnEvalTab('tips')}
                                    >
                                        Calm Tips
                                    </button>
                                </div>

                                {autumnEvalTab === 'eval' && (
                                    <div className="autumn-tab-body">
                                        {evalLoading ? (
                                            <p className="mental-eval-loading">
                                                <i className="fas fa-spinner fa-spin" /> Tailoring your calm study plan...
                                            </p>
                                        ) : evalError ? (
                                            <p className="mental-eval-error">{evalError}</p>
                                        ) : latestEval ? (
                                            <div className="mental-eval-body">
                                                {latestEval.toneBadge && (
                                                    <span className="mental-eval-badge" style={{ alignSelf: 'flex-start' }}>
                                                        {latestEval.toneBadge} · {latestEval.focusMinutes || 15}m sprint
                                                    </span>
                                                )}
                                                <p className="mental-eval-summary">{latestEval.summary}</p>
                                                <div className="mental-eval-tile">
                                                    <small>Tiny 5-minute starter</small>
                                                    <strong>{latestEval.tinyStarterStep}</strong>
                                                    <button
                                                        type="button"
                                                        className="mental-eval-link"
                                                        onClick={() => handleLaunchTinyStep(latestEval.tinyStarterStep)}
                                                    >
                                                        <i className="fas fa-play" /> Start in Focus Timer
                                                    </button>
                                                </div>
                                                <div className="mental-eval-tile">
                                                    <small>Recommended reset</small>
                                                    <strong>{latestEval.recommendedReset}</strong>
                                                </div>
                                                <p className="mental-eval-wait">
                                                    <strong>Can wait today:</strong> {latestEval.canWaitToday}
                                                </p>
                                            </div>
                                        ) : (
                                            <div className="autumn-empty-soft">
                                                Save a quick check-in on the left — your personalized Gemini mood reading, ideal focus sprint length, and 5-minute starter step appear here automatically.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {autumnEvalTab === 'history' && (
                                    <div className="autumn-checklist-box" style={{ maxHeight: '300px' }}>
                                        {checkIns.length === 0 ? (
                                            <div className="autumn-empty-soft">No check-ins logged yet.</div>
                                        ) : (
                                            checkIns.slice(0, 8).map((item) => (
                                                <div className="checkin-row" key={item.id}>
                                                    <div>
                                                        <div className="checkin-row-meta">
                                                            {item.mood && <span className="checkin-pill">Mood: {item.mood}</span>}
                                                            {item.focus && <span className="checkin-pill">Focus: {item.focus}</span>}
                                                            {item.overwhelm && <span className="checkin-pill">Overwhelm: {item.overwhelm}</span>}
                                                        </div>
                                                        {item.support && <p>{item.support}</p>}
                                                        {item.brainDump && <p className="checkin-brain-dump">{item.brainDump}</p>}
                                                        <small>{item.date}</small>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="checkin-delete"
                                                        title="Delete check-in"
                                                        onClick={() => handleDeleteCheckIn(item.id)}
                                                    >
                                                        <i className="fas fa-times" />
                                                    </button>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                )}

                                {autumnEvalTab === 'tips' && (
                                    <div className="autumn-tips-mini-grid">
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="brain" /> Focus Support</strong>
                                            <p>Take a 60-second reset before switching subjects when the next step feels unclear.</p>
                                        </div>
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="heart" /> Zero-Guilt Pacing</strong>
                                            <p>High stress is a cue for smaller 15–20m study sprints and honest recovery breaks.</p>
                                        </div>
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="wind" /> 5-4-3-2-1 Grounding</strong>
                                            <p>Notice 5 things you see, 4 you feel, 3 you hear before starting an exam review.</p>
                                        </div>
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="handshake" /> Support Note</strong>
                                            <p>If stress feels unmanageable, reach out to a trusted person or qualified professional.</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>

                        <WellnessJournals />
                    </div>
                ) : (
                    <>
                <div className="mental-layout">
                    <div className="mental-col">
                        <section className="shell-card mental-hero">
                            <h2>
                                <i className="fas fa-brain" /> Mental health
                            </h2>
                            <p>
                                Hi {displayName}. This page uses only the setup details you save
                                here to shape gentle study support.
                            </p>
                            <div className="mental-chips">
                                <span>{getAgeRange(profile.age)}</span>
                                <span>{profile.gender || 'gender optional'}</span>
                                <span>mind setup</span>
                            </div>
                        </section>

                        {/* Daily-First: Today's Mind Check-in & 4-6 Breathing Reset at top */}
                        <section className="shell-card">
                            <h2>
                                <i className="fas fa-heart" /> Today&apos;s mind check-in &amp; 4-6 reset
                            </h2>
                            <div className="mental-form-grid">
                                <label className="mental-field">
                                    Mood
                                    <select
                                        value={todayMood}
                                        onChange={(e) => setTodayMood(e.target.value)}
                                    >
                                        <option value="">Select...</option>
                                        <option value="steady">Steady</option>
                                        <option value="good">Good</option>
                                        <option value="low">Low</option>
                                        <option value="anxious">Anxious</option>
                                        <option value="overloaded">Overloaded</option>
                                    </select>
                                </label>
                                <label className="mental-field">
                                    Focus level
                                    <select
                                        value={todayFocus}
                                        onChange={(e) => setTodayFocus(e.target.value)}
                                    >
                                        <option value="">Select...</option>
                                        <option value="low">Low</option>
                                        <option value="medium">Medium</option>
                                        <option value="high">High</option>
                                    </select>
                                </label>
                                <label className="mental-field">
                                    Overwhelm
                                    <select
                                        value={todayOverwhelm}
                                        onChange={(e) => setTodayOverwhelm(e.target.value)}
                                    >
                                        <option value="">Select...</option>
                                        <option value="low">Low</option>
                                        <option value="moderate">Moderate</option>
                                        <option value="high">High</option>
                                    </select>
                                </label>
                                <label className="mental-field">
                                    What would make studying easier?
                                    <input
                                        type="text"
                                        value={todaySupport}
                                        onChange={(e) => setTodaySupport(e.target.value)}
                                        placeholder="One small support"
                                    />
                                </label>
                                <label className="mental-field full-width">
                                    Brain dump / what&apos;s on your mind? (optional — AI untangles this automatically)
                                    <textarea
                                        value={todayBrainDump}
                                        onChange={(e) => setTodayBrainDump(e.target.value)}
                                        placeholder="e.g., 3 chapters left for Friday, feeling foggy and don't know where to start..."
                                    />
                                </label>
                            </div>

                            <p className="mental-note" style={{ marginTop: '0.75rem' }}>
                                <strong>Auto-evaluation:</strong> Saving a check-in automatically
                                shows your calm AI mood reading, suggested focus length, and one
                                tiny 5-minute starter step below.
                            </p>

                            {breathingActive && (
                                <div className="breathing-banner">
                                    <div>
                                        <strong>
                                            {breathingState.label} · Round {breathingState.round}/5
                                        </strong>
                                        <br />
                                        <span>
                                            {breathingState.isInhale
                                                ? 'Inhale gently through your nose for 4 seconds'
                                                : 'Exhale slowly through your mouth for 6 seconds'}
                                        </span>
                                    </div>
                                    <div
                                        className={`breathing-circle ${
                                            breathingState.isInhale ? 'inhale' : 'exhale'
                                        }`}
                                    >
                                        {breathingState.countdown}s
                                    </div>
                                </div>
                            )}

                            <div className="mental-actions">
                                <button
                                    className="mental-btn primary"
                                    type="button"
                                    disabled={evalLoading}
                                    onClick={handleSaveCheckIn}
                                >
                                    <i className={`fas ${evalLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                                    {evalLoading ? 'Evaluating check-in...' : 'Save check-in & evaluate'}
                                </button>
                                <button
                                    className={`mental-btn${breathingActive ? ' active' : ''}`}
                                    type="button"
                                    onClick={handleToggleBreathing}
                                >
                                    <i className="fas fa-wind" />{' '}
                                    {breathingActive ? 'Stop 4-6 reset' : 'Start 4-6 breathing'}
                                </button>
                            </div>

                            {/* Auto-Shown Gemini Mood Evaluation (appears automatically right after logging!) */}
                            {(evalLoading || latestEval || evalError) && (
                                <div className="mental-eval-card" role="status">
                                    <div className="mental-eval-head">
                                        <span className="mental-eval-title">
                                            <i className="fas fa-sparkles" /> AI Mood &amp; Study Evaluation
                                        </span>
                                        {latestEval?.toneBadge && !evalLoading && (
                                            <span className="mental-eval-badge">
                                                {latestEval.toneBadge} · {latestEval.focusMinutes || 15}m sprint
                                            </span>
                                        )}
                                    </div>

                                    {evalLoading ? (
                                        <p className="mental-eval-loading">
                                            <i className="fas fa-spinner fa-spin" /> Reading your check-in and tailoring a gentle study plan...
                                        </p>
                                    ) : evalError ? (
                                        <p className="mental-eval-error">{evalError}</p>
                                    ) : (
                                        latestEval && (
                                            <div className="mental-eval-body">
                                                <p className="mental-eval-summary">{latestEval.summary}</p>
                                                <div className="mental-eval-grid">
                                                    <div className="mental-eval-tile">
                                                        <small>Tiny 5-minute starter</small>
                                                        <strong>{latestEval.tinyStarterStep}</strong>
                                                        <button
                                                            type="button"
                                                            className="mental-eval-link"
                                                            onClick={() =>
                                                                handleLaunchTinyStep(latestEval.tinyStarterStep)
                                                            }
                                                        >
                                                            <i className="fas fa-play" /> Start in Focus Timer
                                                        </button>
                                                    </div>
                                                    <div className="mental-eval-tile">
                                                        <small>Recommended reset</small>
                                                        <strong>{latestEval.recommendedReset}</strong>
                                                        {latestEval.shouldSuggestBreathing && !breathingActive && (
                                                            <button
                                                                type="button"
                                                                className="mental-eval-link"
                                                                onClick={handleToggleBreathing}
                                                            >
                                                                <i className="fas fa-wind" /> Start 4-6 breathing
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                                <p className="mental-eval-wait">
                                                    <i className="fas fa-feather" /> <strong>What can wait today:</strong>{' '}
                                                    {latestEval.canWaitToday}
                                                </p>
                                            </div>
                                        )
                                    )}
                                </div>
                            )}
                        </section>
                    </div>

                    <div className="mental-col">
                        {/* Collapsible One-Time Mind Support Setup */}
                        <section className="shell-card">
                            <div className="mental-collapse-head">
                                <h2>
                                    <i className="fas fa-sliders" /> Mind support setup
                                </h2>
                                <button
                                    type="button"
                                    className="mental-btn"
                                    onClick={() => setMindSetupOpen((prev) => !prev)}
                                >
                                    <i className={`fas ${mindSetupOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`} />{' '}
                                    {mindSetupOpen ? 'Hide' : 'Edit'}
                                </button>
                            </div>
                            <p className="mental-note">
                                Save only the support details you want this page to remember. This
                                page is supportive, not a replacement for professional help.
                            </p>
                            {mindSetupOpen && (
                                <div className="mental-form">
                                    <div className="mental-form-grid single-col">
                                        <label className="mental-field">
                                            Current mental wellbeing
                                            <select
                                                value={mentalHealth}
                                                onChange={(e) => setMentalHealth(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="excellent">Excellent</option>
                                                <option value="good">Good</option>
                                                <option value="fair">Fair</option>
                                                <option value="struggling">Struggling</option>
                                            </select>
                                        </label>
                                        <label className="mental-field">
                                            Study stress
                                            <select
                                                value={stressLevel}
                                                onChange={(e) => setStressLevel(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="low">Low</option>
                                                <option value="moderate">Moderate</option>
                                                <option value="high">High</option>
                                                <option value="very-high">Very high</option>
                                            </select>
                                        </label>
                                        <label className="mental-field">
                                            Feeling overwhelmed
                                            <select
                                                value={anxietyLevel}
                                                onChange={(e) => setAnxietyLevel(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="never">Never</option>
                                                <option value="rarely">Rarely</option>
                                                <option value="sometimes">Sometimes</option>
                                                <option value="often">Often</option>
                                                <option value="very-often">Very often</option>
                                            </select>
                                        </label>
                                        <label className="mental-field">
                                            Preferred reset
                                            <select
                                                value={relaxation}
                                                onChange={(e) => setRelaxation(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="breathing">Breathing</option>
                                                <option value="meditation">Meditation</option>
                                                <option value="yoga">Yoga/stretching</option>
                                                <option value="journaling">Journaling</option>
                                                <option value="none">None yet</option>
                                            </select>
                                        </label>
                                        <label className="mental-field">
                                            Mental health resources
                                            <select
                                                value={mentalHealthResources}
                                                onChange={(e) =>
                                                    setMentalHealthResources(e.target.value)
                                                }
                                            >
                                                <option value="">Select...</option>
                                                <option value="yes">Show resources</option>
                                                <option value="maybe">Maybe later</option>
                                                <option value="no">Not right now</option>
                                            </select>
                                        </label>
                                        <label className="mental-field">
                                            What helps when studying feels heavy?
                                            <textarea
                                                value={additionalNotes}
                                                onChange={(e) => setAdditionalNotes(e.target.value)}
                                                placeholder="Optional"
                                            />
                                        </label>
                                    </div>
                                    <div>
                                        <button
                                            className="mental-btn primary"
                                            type="button"
                                            onClick={handleSaveMindSetup}
                                        >
                                            <i className="fas fa-save" /> Save mind setup
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* Recent Check-ins paired in Column 2 so both columns grow together on log! */}
                        <section className="shell-card">
                            <h2>
                                <i className="fas fa-clock-rotate-left" /> Recent check-ins
                            </h2>
                            {checkIns.length === 0 ? (
                                <p className="mental-note">
                                    No check-ins logged yet. Save a quick mood or focus check-in on
                                    the left — your AI mood evaluation will appear automatically
                                    and entries will build your pattern history here.
                                </p>
                            ) : (
                                <div className="checkin-history" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
                                    {checkIns.slice(0, 6).map((item) => (
                                        <div className="checkin-row" key={item.id}>
                                            <div>
                                                <div className="checkin-row-meta">
                                                    {item.mood && (
                                                        <span className="checkin-pill">
                                                            Mood: {item.mood}
                                                        </span>
                                                    )}
                                                    {item.focus && (
                                                        <span className="checkin-pill">
                                                            Focus: {item.focus}
                                                        </span>
                                                    )}
                                                    {item.overwhelm && (
                                                        <span className="checkin-pill">
                                                            Overwhelm: {item.overwhelm}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.support && <p>{item.support}</p>}
                                                {item.brainDump && (
                                                    <p className="checkin-brain-dump">{item.brainDump}</p>
                                                )}
                                                <small>{item.date}</small>
                                            </div>
                                            <button
                                                type="button"
                                                className="checkin-delete"
                                                title="Delete check-in"
                                                onClick={() => handleDeleteCheckIn(item.id)}
                                            >
                                                <i className="fas fa-times" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                </div>

                {/* Balanced Full-Width Calm Support & Resources Band */}
                <div className="mental-tips-band">
                    <section className="mental-tip-tile">
                        <i className="fas fa-brain" />
                        <h3>Focus support</h3>
                        <p>
                            Use small resets before switching tasks, especially when the next step
                            feels unclear.
                        </p>
                    </section>

                    <section className={`mental-tip-tile${showGentleMode ? ' featured' : ''}`}>
                        <i className="fas fa-hand-holding-heart" />
                        <h3>{showGentleMode ? 'Gentle mode active' : 'Zero-guilt pacing'}</h3>
                        <p>
                            High stress is a cue for smaller study blocks, grounding, and honest
                            recovery breaks.
                        </p>
                    </section>

                    <section className="mental-tip-tile">
                        <i className="fas fa-wind" />
                        <h3>4-6 Reset tool</h3>
                        <p>
                            {profile.mentalHealthResources === 'yes'
                                ? 'Try 5-4-3-2-1 sensory grounding or 60 seconds of 4-6 breathing before exams.'
                                : 'Try a 60-second breathing reset before long sessions, tests, or overloaded moments.'}
                        </p>
                    </section>

                    <section className="mental-tip-tile">
                        <i className="fas fa-circle-info" />
                        <h3>Support note</h3>
                        <p>
                            If stress feels unmanageable, reach out to a trusted person or qualified
                            professional. Study Cafe is not crisis care.
                        </p>
                    </section>
                </div>
                <WellnessJournals />
                    </>
                )}
            </main>
    );
}
