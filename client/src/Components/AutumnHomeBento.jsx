import { useEffect, useRef, useState } from 'react';
import CafeIcon from './CafeIcons';
import {
    formatClockTime,
    formatDuration,
    getStudyLeafThemeMeta,
} from '../context/cafeConstants';

export default function AutumnHomeBento({
    theme,
    // Navigation & global cafe actions
    navigate,
    isAuthenticated,
    showToast,
    openConfirm,

    // Setup & quick access
    setupCards,
    setDismissedSetupCards,
    quickAccessItems,

    // Timer state & controls
    timerType,
    switchTimerType,
    focusSubject,
    setFocusSubject,
    currentPreset,
    setTimerPreset,
    currentTimerDuration,
    timerSeconds,
    stopwatchSeconds,
    timerRunning,
    timerPaused,
    startTimer,
    pauseTimer,
    resetTimer,
    endCurrentSession,
    recordLap,
    laps,
    flowPhase,
    flowFocusSeconds,
    flowBreakSeconds,
    flowBreakTotalSeconds,
    suggestedFlowBreakSecs,
    startFlowBreak,
    skipFlowBreak,
    customHours,
    setCustomHours,
    customMinutes,
    setCustomMinutes,
    customSeconds,
    setCustomSeconds,
    setCustomTimer,
    swHours,
    setSwHours,
    swMinutes,
    setSwMinutes,
    swSeconds,
    setSwSeconds,
    setStopwatchStart,
    timerDisplayText,
    autumnRingRadius,
    autumnRingCircumference,
    autumnArcSpan,
    autumnProgressRatio,
    autumnFilledArc,
    autumnTimerSubLabel,
    timerHistory,
    setTimerHistory,
    setTimerCalendarOpen,

    // Daily goals & quests & AI sprint
    goals,
    incompleteGoals,
    goalsPercent,
    goalsCompletedCount,
    newGoalText,
    setNewGoalText,
    newGoalCategory,
    setNewGoalCategory,
    addGoal,
    toggleGoal,
    deleteGoal,
    goalPresets,
    tasks,
    setTasks,
    newTaskText,
    setNewTaskText,
    addTask,
    setEditModal,
    sprintInput,
    setSprintInput,
    sprintMinutes,
    setSprintMinutes,
    sprintLoading,
    sprintError,
    setSprintError,
    sprintPlan,
    handleGenerateSprintPlan,
    handleAddSprintStepsToGoals,
    handleFocusSprintStep,

    // Mood, hydration & next exam
    moodOptions,
    selectedMood,
    setSelectedMood,
    activeMoodObj,
    waterCount,
    handleCupClick,
    nextUpcomingDeadline,

    // Calendar & deadlines
    todayKey,
    monthNames,
    calendarMonth,
    setCalendarMonth,
    calendarYear,
    setCalendarYear,
    deadlineCalendarCells,
    sortedDeadlines,
    setDeadlines,
    getDeadlineStatus,
    getRelativeDayLabel,
    setDeadlineTitleInput,
    setDeadlineDateInput,
    setDeadlineTypeInput,
    setDeadlineModalOpen,
    setDeadlineDayModalDate,

    // Consistency, AI brief, Exam plan, Year progress
    consistencyData,
    setSelectedActivityDate,
    aiBrief,
    aiBriefLoading,
    aiBriefError,
    fetchDailyBrief,
    examPlan,
    examPlanLoading,
    examPlanError,
    handleGenerateExamPlan,
    yearProgress,
    seasonalQuote,
}) {
    const [timerSettingsOpen, setTimerSettingsOpen] = useState(false);
    const [prodTab, setProdTab] = useState('goals'); // 'goals' | 'quests' | 'sprint'
    const [hubTab, setHubTab] = useState('wellness'); // 'wellness' | 'actions'
    const [dashTab, setDashTab] = useState('overview'); // 'overview' | 'brief' | 'exam'
    const themeMeta = getStudyLeafThemeMeta(theme);

    // 60 FPS continuous SVG arc motion synchronized to active timer / stopwatch / flowmodoro ticks
    const progressCircleRef = useRef(null);
    const tickMetaRef = useRef({ key: '', startedAt: 0 });

    useEffect(() => {
        const el = progressCircleRef.current;
        if (!el) return undefined;

        if (!timerRunning) {
            tickMetaRef.current = { key: '', startedAt: 0 };
            el.style.removeProperty('stroke-dasharray');
            el.style.removeProperty('stroke-opacity');
            return undefined;
        }

        const tickKey = `${timerType}:${flowPhase}:${timerSeconds}:${stopwatchSeconds}:${flowFocusSeconds}:${flowBreakSeconds}`;
        if (tickMetaRef.current.key !== tickKey) {
            tickMetaRef.current = { key: tickKey, startedAt: performance.now() };
        }
        const tickStart = tickMetaRef.current.startedAt;

        let rafId = 0;
        const renderFrame = (now) => {
            const frac = Math.max(0, Math.min(0.999, (now - tickStart) / 1000));
            let ratio = 0;

            if (timerType === 'timer') {
                const liveRemaining = Math.max(0, timerSeconds - frac);
                ratio = currentTimerDuration > 0 ? Math.max(0, Math.min(1, liveRemaining / currentTimerDuration)) : 0;
            } else if (timerType === 'flow' && flowPhase === 'break') {
                const liveRemaining = Math.max(0, flowBreakSeconds - frac);
                ratio =
                    flowBreakTotalSeconds > 0
                        ? Math.max(0, Math.min(1, liveRemaining / flowBreakTotalSeconds))
                        : 0;
            } else {
                const baseSec = timerType === 'stopwatch' ? stopwatchSeconds : flowFocusSeconds;
                ratio = ((baseSec + frac) % 60) / 60;
            }

            const filled = autumnArcSpan * ratio;
            el.style.strokeDasharray = `${filled.toFixed(2)} ${autumnRingCircumference.toFixed(2)}`;
            el.style.strokeOpacity = ratio > 0.006 ? '1' : (ratio / 0.006).toFixed(3);

            rafId = window.requestAnimationFrame(renderFrame);
        };

        renderFrame(performance.now());
        return () => window.cancelAnimationFrame(rafId);
    }, [
        timerRunning,
        timerSettingsOpen,
        timerType,
        flowPhase,
        timerSeconds,
        currentTimerDuration,
        stopwatchSeconds,
        flowFocusSeconds,
        flowBreakSeconds,
        flowBreakTotalSeconds,
        autumnArcSpan,
        autumnRingCircumference,
    ]);

    // Last 7 days focus minutes for the rising mini bar chart in Study Dashboard
    const last7Cells = consistencyData.cells.slice(-7);
    const maxWeekMinutes = Math.max(30, ...last7Cells.map((c) => c.minutes || 0));

    const openNewDeadline = (defaultType = 'exam') => {
        setDeadlineTitleInput('');
        setDeadlineDateInput(todayKey);
        setDeadlineTypeInput(defaultType);
        setDeadlineModalOpen(true);
    };

    const dotClassForType = (type) => {
        if (type === 'exam') return 'exam';
        if (type === 'assignment') return 'assignment';
        if (type === 'project') return 'project';
        return 'personal';
    };

    const showActiveControls =
        timerRunning || timerPaused || Boolean(focusSubject.trim()) || (timerType === 'flow' && flowFocusSeconds >= 10);

    return (
        <div className="autumn-bento-root">
            {/* Optional Setup Cards */}
            {setupCards.length > 0 && (
                <div className="setup-card-grid" id="setup-card-grid">
                    {setupCards.map((card) => (
                        <div key={card.id} className="setup-card" onClick={() => navigate(card.to)}>
                            <button
                                className="setup-card-dismiss"
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setDismissedSetupCards((prev) => [...prev, card.id]);
                                }}
                                aria-label="Dismiss setup card"
                            >
                                &times;
                            </button>
                            <i className={card.icon} />
                            <div>
                                <strong>{card.title}</strong>
                                <span>{card.description}</span>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Caramel Quick Access Ribbon (immediately under the sunlit autumn hero) */}
            <div className="quick-access-strip autumn-caramel-ribbon" aria-label="Quick access">
                {quickAccessItems.map((item) => (
                    <button
                        key={item.to}
                        type="button"
                        className="quick-strip-card"
                        onClick={() => navigate(item.to)}
                        title={item.subtitle}
                    >
                        <i className={item.icon} />
                        <strong>{item.title}</strong>
                    </button>
                ))}
            </div>

            {/* ===== BENTO ROW 1: 4 BALANCED STUDYLEAF CARDS ===== */}
            <section className="autumn-bento-row-1">
                {/* 1. EXACT POMODORO CARD (Full watercolor forest + centered ring + Settings drawer) */}
                <div className="autumn-card autumn-pomodoro-card">
                    <div className="autumn-card-head">
                        <h2 className="autumn-card-title">
                            <span className="autumn-pomo-tomato" aria-hidden="true">
                                <CafeIcon name={themeMeta.pomoIcon || 'timer'} />
                            </span>
                            <span>Pomodoro</span>
                        </h2>
                        <button
                            type="button"
                            className={`autumn-pomo-settings-btn${timerSettingsOpen ? ' active' : ''}`}
                            onClick={() => setTimerSettingsOpen((prev) => !prev)}
                        >
                            <i className={`fas ${timerSettingsOpen ? 'fa-times' : 'fa-cog'}`} />
                            <span>{timerSettingsOpen ? 'Done' : 'Settings'}</span>
                        </button>
                    </div>

                    {!timerSettingsOpen ? (
                        <div className="autumn-pomo-center">
                            <div className="autumn-ring-wrap">
                                <svg
                                    className="autumn-ring-svg"
                                    viewBox="0 0 220 220"
                                    aria-hidden="true"
                                >
                                    <defs>
                                        <linearGradient id="autumnRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stopColor={themeMeta.ringGrad[0]} />
                                            <stop offset="52%" stopColor={themeMeta.ringGrad[1]} />
                                            <stop offset="100%" stopColor={themeMeta.ringGrad[2]} />
                                        </linearGradient>
                                    </defs>
                                    <circle
                                        cx="110"
                                        cy="110"
                                        r={autumnRingRadius}
                                        fill="var(--sl-ring-fill, rgba(255, 249, 241, 0.56))"
                                        stroke="var(--sl-ring-track, rgba(222, 174, 134, 0.54))"
                                        strokeWidth="8.5"
                                        strokeLinecap="round"
                                        strokeDasharray={`${autumnArcSpan} ${autumnRingCircumference}`}
                                        transform="rotate(129.5 110 110)"
                                    />
                                    <circle
                                        ref={progressCircleRef}
                                        cx="110"
                                        cy="110"
                                        r={autumnRingRadius}
                                        fill="none"
                                        stroke="url(#autumnRingGrad)"
                                        strokeWidth="9"
                                        strokeLinecap="round"
                                        strokeDasharray={`${autumnFilledArc.toFixed(2)} ${autumnRingCircumference.toFixed(2)}`}
                                        strokeOpacity={autumnProgressRatio > 0.006 ? 1 : autumnProgressRatio / 0.006}
                                        transform="rotate(129.5 110 110)"
                                        style={{
                                            transition: timerRunning
                                                ? 'none'
                                                : 'stroke-dasharray 0.35s ease, stroke-opacity 0.25s ease',
                                        }}
                                    />
                                </svg>

                                <div className="autumn-ring-inner">
                                    {themeMeta.ringImg ? (
                                        <img
                                            src={themeMeta.ringImg}
                                            alt=""
                                            aria-hidden="true"
                                            className="autumn-ring-leaf-img"
                                        />
                                    ) : (
                                        <span className="sl-ring-emblem-emoji" aria-hidden="true">
                                            <CafeIcon name={themeMeta.ringIcon || 'sparkles'} />
                                        </span>
                                    )}
                                    <div className="autumn-ring-time">{timerDisplayText}</div>
                                    <div className="autumn-ring-label">{autumnTimerSubLabel}</div>
                                </div>

                                <div className="autumn-ring-controls">
                                    <button
                                        type="button"
                                        className="autumn-circle-play"
                                        aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
                                        onClick={timerRunning ? pauseTimer : startTimer}
                                    >
                                        <i className={`fas ${timerRunning ? 'fa-pause' : 'fa-play'}`} />
                                    </button>
                                    <button
                                        type="button"
                                        className="autumn-circle-reset"
                                        aria-label="Reset timer"
                                        onClick={resetTimer}
                                    >
                                        <i className="fas fa-rotate-right" />
                                    </button>
                                </div>
                            </div>

                            {showActiveControls && (
                                <div className="autumn-pomo-live-strip">
                                    {focusSubject.trim() && (
                                        <span className="autumn-focus-chip" title={focusSubject}>
                                            <CafeIcon name="target" /> {focusSubject.trim()}
                                        </span>
                                    )}
                                    <div className="autumn-pomo-sub-actions">
                                        {timerType === 'stopwatch' && (
                                            <button
                                                className="autumn-mini-btn"
                                                type="button"
                                                disabled={!timerRunning}
                                                onClick={recordLap}
                                            >
                                                Lap
                                            </button>
                                        )}
                                        {timerType === 'flow' && flowPhase === 'focus' && (
                                            <button
                                                className="autumn-mini-btn"
                                                type="button"
                                                disabled={flowFocusSeconds < 10}
                                                onClick={startFlowBreak}
                                            >
                                                Break ({formatDuration(suggestedFlowBreakSecs)})
                                            </button>
                                        )}
                                        {timerType === 'flow' && flowPhase === 'break' && (
                                            <button className="autumn-mini-btn" type="button" onClick={skipFlowBreak}>
                                                Skip Break
                                            </button>
                                        )}
                                        {(timerRunning || timerPaused) && (
                                            <button className="autumn-mini-btn danger" type="button" onClick={endCurrentSession}>
                                                Save &amp; End
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="autumn-pomo-drawer">
                            <div className="autumn-pill-tabs compact">
                                <button
                                    type="button"
                                    className={timerType === 'timer' ? 'active' : ''}
                                    onClick={() => switchTimerType('timer')}
                                >
                                    Timer
                                </button>
                                <button
                                    type="button"
                                    className={timerType === 'flow' ? 'active' : ''}
                                    onClick={() => switchTimerType('flow')}
                                >
                                    Flow
                                </button>
                                <button
                                    type="button"
                                    className={timerType === 'stopwatch' ? 'active' : ''}
                                    onClick={() => switchTimerType('stopwatch')}
                                >
                                    Stopwatch
                                </button>
                            </div>

                            <div className="autumn-drawer-field">
                                <input
                                    type="text"
                                    placeholder="Focusing on... (subject or task)"
                                    maxLength={60}
                                    value={focusSubject}
                                    onChange={(e) => setFocusSubject(e.target.value)}
                                />
                                {incompleteGoals.length > 0 && (
                                    <select
                                        aria-label="Pick a daily goal to focus on"
                                        value=""
                                        onChange={(e) => {
                                            if (e.target.value) setFocusSubject(e.target.value);
                                        }}
                                    >
                                        <option value="">Goal...</option>
                                        {incompleteGoals.map((goal) => (
                                            <option key={goal.id} value={goal.text}>
                                                {goal.text}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            {timerType === 'timer' && (
                                <>
                                    <div className="autumn-preset-row">
                                        {[25, 50, 60, 90].map((m) => (
                                            <button
                                                key={m}
                                                type="button"
                                                className={`autumn-preset-chip${currentPreset === m ? ' active' : ''}`}
                                                onClick={() => setTimerPreset(m)}
                                            >
                                                {m}m
                                            </button>
                                        ))}
                                    </div>
                                    <div className="autumn-custom-time-row">
                                        <label><input type="number" min={0} max={999} value={customHours} onChange={(e) => setCustomHours(e.target.value)} /><span>h</span></label>
                                        <label><input type="number" min={0} max={59} value={customMinutes} onChange={(e) => setCustomMinutes(e.target.value)} /><span>m</span></label>
                                        <label><input type="number" min={0} max={59} value={customSeconds} onChange={(e) => setCustomSeconds(e.target.value)} /><span>s</span></label>
                                        <button type="button" onClick={setCustomTimer}>Set</button>
                                    </div>
                                </>
                            )}

                            {timerType === 'stopwatch' && (
                                <div className="autumn-custom-time-row">
                                    <label><input type="number" min={0} max={999} value={swHours} onChange={(e) => setSwHours(e.target.value)} /><span>h</span></label>
                                    <label><input type="number" min={0} max={59} value={swMinutes} onChange={(e) => setSwMinutes(e.target.value)} /><span>m</span></label>
                                    <label><input type="number" min={0} max={59} value={swSeconds} onChange={(e) => setSwSeconds(e.target.value)} /><span>s</span></label>
                                    <button type="button" onClick={setStopwatchStart}>Set</button>
                                </div>
                            )}

                            {timerType === 'flow' && (
                                <p className="autumn-drawer-hint">
                                    Work freely in flow — take a 1/5 proportional break anytime.
                                </p>
                            )}

                            <div className="autumn-drawer-actions">
                                <button
                                    type="button"
                                    className="autumn-drawer-cal-btn"
                                    onClick={() => setTimerCalendarOpen(true)}
                                >
                                    <i className="fas fa-calendar-alt" /> Activity Calendar
                                </button>
                                {timerHistory.length > 0 && (
                                    <button
                                        type="button"
                                        className="autumn-drawer-clear-btn"
                                        onClick={() =>
                                            openConfirm({
                                                title: 'Clear History',
                                                message: 'Clear recent timer history?',
                                                confirmText: 'Clear',
                                                onConfirm: () => setTimerHistory([]),
                                            })
                                        }
                                    >
                                        Clear Log
                                    </button>
                                )}
                            </div>

                            {timerType === 'stopwatch' && laps.length > 0 ? (
                                <div className="autumn-drawer-list">
                                    {laps.map((lap) => (
                                        <div key={lap.number} className="autumn-drawer-row">
                                            <strong>Lap {lap.number}</strong>
                                            <span>+{formatClockTime(lap.splitSeconds)}</span>
                                            <span>{formatClockTime(lap.totalSeconds)}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="autumn-drawer-list">
                                    {timerHistory.length === 0 ? (
                                        <div className="autumn-drawer-empty">No completed sessions yet</div>
                                    ) : (
                                        timerHistory.slice(0, 4).map((item) => (
                                            <div key={item.id} className="autumn-drawer-row">
                                                <strong>{item.type}</strong>
                                                <span>{formatDuration(item.durationSeconds)}</span>
                                                <small>{item.time}</small>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* 2. TABBED PRODUCTIVITY CARD (Daily Goals | Cafe Quests | AI Sprint) */}
                <div className="autumn-card autumn-leaf-corner-br">
                    <div className="autumn-pill-tabs">
                        <button
                            type="button"
                            className={prodTab === 'goals' ? 'active' : ''}
                            onClick={() => setProdTab('goals')}
                        >
                            Daily Goals
                        </button>
                        <button
                            type="button"
                            className={prodTab === 'quests' ? 'active' : ''}
                            onClick={() => setProdTab('quests')}
                        >
                            To-Do Quests
                        </button>
                        <button
                            type="button"
                            className={prodTab === 'sprint' ? 'active' : ''}
                            onClick={() => setProdTab('sprint')}
                        >
                            AI Sprint
                        </button>
                    </div>

                    {prodTab === 'goals' && (
                        <div className="autumn-tab-body">
                            <div className="autumn-compose-bar">
                                <input
                                    type="text"
                                    placeholder="Write a daily goal..."
                                    maxLength={100}
                                    value={newGoalText}
                                    onChange={(e) => setNewGoalText(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && addGoal()}
                                />
                                <select
                                    aria-label="Goal category"
                                    value={newGoalCategory}
                                    onChange={(e) => setNewGoalCategory(e.target.value)}
                                >
                                    <option value="study">Study</option>
                                    <option value="health">Health</option>
                                    <option value="productivity">Focus</option>
                                    <option value="personal">Personal</option>
                                </select>
                                <button
                                    type="button"
                                    className="autumn-send-circle"
                                    aria-label="Add daily goal"
                                    onClick={() => addGoal()}
                                >
                                    <i className="fas fa-paper-plane" />
                                </button>
                            </div>

                            <div className="autumn-checklist-box">
                                {goals.length === 0 ? (
                                    <div className="autumn-empty-soft">
                                        Add your first daily goal or tap a quick preset below.
                                    </div>
                                ) : (
                                    goals.map((goal, idx) => (
                                        <div
                                            key={goal.id || idx}
                                            className={`autumn-check-row${goal.completed ? ' completed' : ''}`}
                                        >
                                            <button
                                                type="button"
                                                className={`autumn-round-check${goal.completed ? ' checked' : ''}`}
                                                aria-label={`Mark "${goal.text}" ${goal.completed ? 'incomplete' : 'complete'}`}
                                                onClick={() => toggleGoal(idx)}
                                            >
                                                {goal.completed && <i className="fas fa-check" />}
                                            </button>
                                            <span className="autumn-check-text">{goal.text}</span>
                                            <div className="autumn-row-actions">
                                                {!goal.completed && (
                                                    <button
                                                        type="button"
                                                        title="Link to Pomodoro timer"
                                                        onClick={() => {
                                                            setFocusSubject(goal.text);
                                                            showToast('Timer linked', `Focusing on "${goal.text}"`, 'info');
                                                        }}
                                                    >
                                                        <i className="fas fa-play" />
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    title="Edit goal"
                                                    onClick={() =>
                                                        setEditModal({
                                                            type: 'goal',
                                                            target: idx,
                                                            title: 'Edit Goal',
                                                            value: goal.text,
                                                        })
                                                    }
                                                >
                                                    <i className="fas fa-pen" />
                                                </button>
                                                <button
                                                    type="button"
                                                    title="Delete goal"
                                                    onClick={() => deleteGoal(idx)}
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="autumn-quick-presets">
                                {goalPresets.map((p) => (
                                    <button
                                        key={p.text}
                                        type="button"
                                        onClick={() => addGoal(p.text, p.category)}
                                    >
                                        <CafeIcon name={p.icon || 'check'} /> {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {prodTab === 'quests' && (
                        <div className="autumn-tab-body">
                            <div className="autumn-compose-bar">
                                <input
                                    type="text"
                                    placeholder="Write a cafe quest..."
                                    value={newTaskText}
                                    onChange={(e) => setNewTaskText(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && addTask()}
                                />
                                <button
                                    type="button"
                                    className="autumn-send-circle"
                                    aria-label="Add quest"
                                    onClick={addTask}
                                >
                                    <i className="fas fa-paper-plane" />
                                </button>
                            </div>

                            <div className="autumn-checklist-box">
                                {tasks.length === 0 ? (
                                    <div className="autumn-empty-soft">
                                        Your quest log is empty — add a quick study task!
                                    </div>
                                ) : (
                                    tasks.map((task, idx) => (
                                        <div
                                            key={task.id || idx}
                                            className={`autumn-check-row${task.completed ? ' completed' : ''}`}
                                        >
                                            <button
                                                type="button"
                                                className={`autumn-round-check${task.completed ? ' checked' : ''}`}
                                                aria-label={`Toggle "${task.text}"`}
                                                onClick={() =>
                                                    setTasks((prev) =>
                                                        prev.map((t, i) =>
                                                            i === idx ? { ...t, completed: !t.completed } : t
                                                        )
                                                    )
                                                }
                                            >
                                                {task.completed && <i className="fas fa-check" />}
                                            </button>
                                            <span className="autumn-check-text">{task.text}</span>
                                            <div className="autumn-row-actions">
                                                <button
                                                    type="button"
                                                    title="Edit quest"
                                                    onClick={() =>
                                                        setEditModal({
                                                            type: 'task',
                                                            target: idx,
                                                            title: 'Edit Quest',
                                                            value: task.text,
                                                        })
                                                    }
                                                >
                                                    <i className="fas fa-pen" />
                                                </button>
                                                <button
                                                    type="button"
                                                    title="Delete quest"
                                                    onClick={() =>
                                                        openConfirm({
                                                            title: 'Delete Quest',
                                                            message: `Delete "${task.text}"?`,
                                                            onConfirm: () =>
                                                                setTasks((prev) => prev.filter((_, i) => i !== idx)),
                                                        })
                                                    }
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {prodTab === 'sprint' && (
                        <div className="autumn-tab-body autumn-sprint-compact">
                            <div className="autumn-compose-bar">
                                <input
                                    type="text"
                                    placeholder="Break down a big chapter or task..."
                                    maxLength={240}
                                    value={sprintInput}
                                    onChange={(e) => {
                                        setSprintInput(e.target.value);
                                        if (sprintError) setSprintError('');
                                    }}
                                    onKeyDown={(e) => e.key === 'Enter' && handleGenerateSprintPlan()}
                                />
                                <select
                                    aria-label="Available study time"
                                    value={sprintMinutes}
                                    onChange={(e) => setSprintMinutes(e.target.value)}
                                >
                                    <option value="30">30m</option>
                                    <option value="60">60m</option>
                                    <option value="90">90m</option>
                                    <option value="120">2h</option>
                                </select>
                                <button
                                    type="button"
                                    className="autumn-send-circle"
                                    disabled={sprintLoading}
                                    aria-label="Generate AI sprint breakdown"
                                    onClick={() => handleGenerateSprintPlan()}
                                >
                                    <i className={`fas ${sprintLoading ? 'fa-spinner fa-spin' : 'fa-bolt'}`} />
                                </button>
                            </div>

                            {sprintError && <p className="ai-brief-error">{sprintError}</p>}

                            {sprintPlan ? (
                                <div className="autumn-sprint-results">
                                    <div className="autumn-sprint-head">
                                        <strong>{sprintPlan.taskTitle}</strong>
                                        <button type="button" onClick={handleAddSprintStepsToGoals}>
                                            + Add all
                                        </button>
                                    </div>
                                    <div className="autumn-checklist-box compact">
                                        {sprintPlan.steps.map((step, idx) => (
                                            <div key={idx} className="autumn-sprint-row">
                                                <span className="autumn-step-badge">{idx + 1}</span>
                                                <div className="autumn-sprint-copy">
                                                    <strong>{step.text}</strong>
                                                    <small>{step.minutes}m · {step.category}</small>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="autumn-focus-mini"
                                                    onClick={() => handleFocusSprintStep(step)}
                                                >
                                                    <i className="fas fa-play" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="autumn-empty-soft">
                                    Type any big chapter or assignment to split it into timed focus sprints.
                                    {(nextUpcomingDeadline || incompleteGoals.length > 0) && (
                                        <div className="autumn-quick-presets" style={{ marginTop: '0.55rem' }}>
                                            {nextUpcomingDeadline && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleGenerateSprintPlan(`Prepare for ${nextUpcomingDeadline.title}`)
                                                    }
                                                >
                                                    <CafeIcon name="calendar" /> {nextUpcomingDeadline.title}
                                                </button>
                                            )}
                                            {incompleteGoals.slice(0, 2).map((g) => (
                                                <button
                                                    key={g.id}
                                                    type="button"
                                                    onClick={() => handleGenerateSprintPlan(g.text)}
                                                >
                                                    <CafeIcon name="target" /> {g.text}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* 3. QUICK HUB & WELLNESS CARD (Matches ⚡ Quick Actions square card) */}
                <div className="autumn-card autumn-leaf-corner-br">
                    <div className="autumn-card-head">
                        <h2 className="autumn-card-title">
                            <i className="fas fa-bolt autumn-bolt-icon" />
                            <span>Quick Hub</span>
                        </h2>
                        <div className="autumn-mini-switch">
                            <button
                                type="button"
                                className={hubTab === 'wellness' ? 'active' : ''}
                                onClick={() => setHubTab('wellness')}
                            >
                                Mood
                            </button>
                            <button
                                type="button"
                                className={hubTab === 'actions' ? 'active' : ''}
                                onClick={() => setHubTab('actions')}
                            >
                                Actions
                            </button>
                        </div>
                    </div>

                    {hubTab === 'wellness' ? (
                        <div className="autumn-wellness-body">
                            <div className="autumn-mood-tiles">
                                {moodOptions.map((mood) => (
                                    <button
                                        key={mood.id}
                                        type="button"
                                        className={`autumn-mood-tile${selectedMood === mood.id ? ' active' : ''}`}
                                        onClick={() => setSelectedMood(mood.id)}
                                    >
                                        <span className="autumn-mood-emoji">
                                            <CafeIcon name={mood.icon || 'target'} />
                                        </span>
                                        <span>{mood.label}</span>
                                    </button>
                                ))}
                            </div>

                            <p className="autumn-mood-quote">
                                <span className="autumn-mq-mark" aria-hidden="true">“</span>
                                {activeMoodObj.quote.replace(/^"|"$/g, '')}
                                <span className="autumn-mq-mark" aria-hidden="true">”</span>
                            </p>

                            {(selectedMood === 'tired' || selectedMood === 'stressed') && (
                                <button
                                    type="button"
                                    className="autumn-breathe-cta"
                                    onClick={() => navigate('/mental-health')}
                                >
                                    <span className="autumn-breathe-icon" aria-hidden="true">
                                        <i className="fas fa-lungs" />
                                    </span>
                                    <span className="autumn-breathe-div" aria-hidden="true" />
                                    <span>1-min 4-6 Breathing Reset →</span>
                                </button>
                            )}

                            {/* Synced 8-cup Hydration Strip */}
                            <div className="autumn-hydration-box">
                                <div className="autumn-hydration-head">
                                    <span><i className="fas fa-tint" /> Hydration</span>
                                    <strong>{waterCount}/8 cups</strong>
                                </div>
                                <div className="autumn-water-dots">
                                    {Array.from({ length: 8 }, (_, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            className={`autumn-cup-dot${idx < waterCount ? ' filled' : ''}`}
                                            aria-label={`Cup ${idx + 1} of 8`}
                                            onClick={() => handleCupClick(idx)}
                                            title={`Cup ${idx + 1} of 8 (synced with Physical Health)`}
                                        >
                                            <i className="fas fa-tint" />
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Next Exam Mini Strip */}
                            <div className="autumn-next-exam-strip">
                                {nextUpcomingDeadline ? (
                                    <>
                                        <span className="autumn-exam-dot-title">
                                            {nextUpcomingDeadline.meta.emoji} {nextUpcomingDeadline.title}
                                        </span>
                                        <span className="autumn-exam-pill">
                                            {nextUpcomingDeadline.daysLeft === 0
                                                ? 'Today'
                                                : `${nextUpcomingDeadline.daysLeft}d left`}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <span className="autumn-exam-dot-title">No upcoming exam</span>
                                        <button
                                            type="button"
                                            className="autumn-exam-add"
                                            onClick={() => openNewDeadline('exam')}
                                        >
                                            + Add
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="autumn-quick-actions-grid">
                            <button type="button" className="autumn-qa-tile" onClick={() => navigate('/notes')}>
                                <span className="autumn-qa-icon"><i className="fas fa-file-alt" /></span>
                                <strong>New Note</strong>
                            </button>
                            <button type="button" className="autumn-qa-tile" onClick={() => navigate('/timetable')}>
                                <span className="autumn-qa-icon"><i className="fas fa-calendar-check" /></span>
                                <strong>View Schedule</strong>
                            </button>
                            <button type="button" className="autumn-qa-tile" onClick={() => navigate('/voice-chat')}>
                                <span className="autumn-qa-icon"><i className="fas fa-headset" /></span>
                                <strong>Study Rooms</strong>
                            </button>
                            <button type="button" className="autumn-qa-tile" onClick={() => navigate('/physical-health')}>
                                <span className="autumn-qa-icon"><i className="fas fa-heartbeat" /></span>
                                <strong>Health Lab</strong>
                            </button>
                        </div>
                    )}
                </div>

                {/* 4. SLEEK COMPACT CALENDAR CARD (Exact StudyLeaf Row 1 Right Card) */}
                <div className="autumn-card autumn-leaf-corner-br autumn-calendar-card">
                    <div className="autumn-card-head">
                        <h2 className="autumn-card-title">
                            <i className="fas fa-calendar-alt autumn-cal-icon" />
                            <span>Calendar</span>
                        </h2>
                        <button
                            type="button"
                            className="autumn-text-action"
                            onClick={() => openNewDeadline('exam')}
                        >
                            + Add
                        </button>
                    </div>

                    <div className="autumn-cal-nav">
                        <div className="autumn-cal-month-group">
                            <button
                                type="button"
                                aria-label="Previous month"
                                onClick={() => {
                                    if (calendarMonth === 0) {
                                        setCalendarMonth(11);
                                        setCalendarYear((y) => y - 1);
                                    } else setCalendarMonth((m) => m - 1);
                                }}
                            >
                                <i className="fas fa-chevron-left" />
                            </button>
                            <strong>
                                {monthNames[calendarMonth]} {calendarYear}
                            </strong>
                            <button
                                type="button"
                                aria-label="Next month"
                                onClick={() => {
                                    if (calendarMonth === 11) {
                                        setCalendarMonth(0);
                                        setCalendarYear((y) => y + 1);
                                    } else setCalendarMonth((m) => m + 1);
                                }}
                            >
                                <i className="fas fa-chevron-right" />
                            </button>
                        </div>
                        <button
                            type="button"
                            className="autumn-cal-today-pill"
                            onClick={() => {
                                const d = new Date();
                                setCalendarMonth(d.getMonth());
                                setCalendarYear(d.getFullYear());
                            }}
                        >
                            Today
                        </button>
                    </div>

                    <div className="autumn-cal-grid">
                        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                            <div key={d} className="autumn-cal-wd">
                                {d}
                            </div>
                        ))}
                        {deadlineCalendarCells.map((cell) => (
                            <button
                                key={cell.dateKey}
                                type="button"
                                className={`autumn-cal-day${cell.dateKey === todayKey ? ' today' : ''}${cell.otherMonth ? ' other' : ''}${cell.deadlines.length ? ' has-dl' : ''}`}
                                onClick={() => setDeadlineDayModalDate(cell.dateKey)}
                            >
                                <span>{cell.dayNumber}</span>
                                {cell.deadlines.length > 0 && (
                                    <span className="autumn-cal-dots">
                                        {cell.deadlines.slice(0, 3).map((d) => (
                                            <i key={d.id} className={`deadline-dot ${d.type}`} />
                                        ))}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            </section>

            {/* ===== BENTO ROW 2: STUDY DASHBOARD + AUTUMN VIBES PLAYER ===== */}
            <section className="autumn-bento-row-2">
                {/* LEFT WIDE CARD: Tabbed Study Dashboard (Matches bottom-left StudyLeaf card!) */}
                <div className="autumn-card autumn-dash-wide autumn-leaf-dual">
                    <div className="autumn-pill-tabs">
                        <button
                            type="button"
                            className={dashTab === 'overview' ? 'active' : ''}
                            onClick={() => setDashTab('overview')}
                        >
                            Study Dashboard
                        </button>
                        <button
                            type="button"
                            className={dashTab === 'brief' ? 'active' : ''}
                            onClick={() => setDashTab('brief')}
                        >
                            AI Brief
                        </button>
                        <button
                            type="button"
                            className={dashTab === 'exam' ? 'active' : ''}
                            onClick={() => setDashTab('exam')}
                        >
                            Progress &amp; Plan
                        </button>
                    </div>

                    {dashTab === 'overview' && (
                        <div className="autumn-dash-overview-split">
                            {/* Left Side: Your Progress + Streak + Rising Weekly Focus Bars */}
                            <div className="autumn-dash-progress-col">
                                <div className="autumn-dash-subhead">
                                    <h3>Your Progress</h3>
                                    <span className="autumn-dash-meta">
                                        {goalsCompletedCount}/{goals.length} goals · {consistencyData.thisWeekLabel} this week
                                    </span>
                                </div>

                                <div className="autumn-progress-row">
                                    <div className="autumn-progress-track">
                                        <div
                                            className="autumn-progress-fill"
                                            style={{ width: `${Math.max(goals.length ? goalsPercent : 0, 4)}%` }}
                                        />
                                    </div>
                                    <strong className="autumn-progress-pct">{goalsPercent}%</strong>
                                </div>

                                <div className="autumn-streak-chart-row">
                                    <button
                                        type="button"
                                        className="autumn-streak-badge"
                                        onClick={() => setTimerCalendarOpen(true)}
                                        title="Open Activity Calendar"
                                    >
                                        <span className="autumn-flame-icon">
                                            <CafeIcon name="calendar" />
                                        </span>
                                        <div>
                                            <small>Activity</small>
                                            <strong>{consistencyData.thisWeekLabel}</strong>
                                        </div>
                                    </button>

                                    <div
                                        className="autumn-mini-bars"
                                        title="Last 7 days focus activity (click a bar to open Activity Calendar)"
                                    >
                                        {last7Cells.map((cell, i) => {
                                            const pct = cell.minutes
                                                ? Math.max(22, Math.round((cell.minutes / maxWeekMinutes) * 100))
                                                : 14 + i * 5;
                                            return (
                                                <button
                                                    key={cell.dateKey}
                                                    type="button"
                                                    className={`autumn-mini-bar${cell.minutes > 0 ? ' active' : ''}${cell.isToday ? ' today' : ''}`}
                                                    style={{ height: `${pct}%` }}
                                                    title={`${cell.dateKey}: ${cell.minutes > 0 ? `${cell.minutes}m focused` : 'rest day'}`}
                                                    onClick={() => {
                                                        setSelectedActivityDate(cell.dateKey);
                                                        setTimerCalendarOpen(true);
                                                    }}
                                                />
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            {/* Right Side: Upcoming Tasks / Deadlines */}
                            <div className="autumn-dash-tasks-col">
                                <div className="autumn-dash-subhead autumn-tasks-head">
                                    <h3>Upcoming Tasks</h3>
                                    <button
                                        type="button"
                                        className="autumn-text-action"
                                        onClick={() => openNewDeadline('assignment')}
                                    >
                                        + Add
                                    </button>
                                </div>

                                <div className="autumn-upcoming-list">
                                    {sortedDeadlines.length === 0 ? (
                                        <div className="autumn-empty-soft">
                                            No upcoming deadlines yet — click <strong>+ Add</strong> to track exams or tasks.
                                        </div>
                                    ) : (
                                        sortedDeadlines.slice(0, 5).map((item) => {
                                            const status = getDeadlineStatus(item, todayKey);
                                            return (
                                                <div
                                                    key={item.id}
                                                    className={`autumn-upcoming-row${item.completed ? ' completed' : ''}`}
                                                >
                                                    <span className={`autumn-up-dot ${dotClassForType(item.type)}`} />
                                                    <span className="autumn-up-title">{item.title}</span>
                                                    <span className="autumn-up-when">
                                                        {status === 'completed'
                                                            ? 'Done'
                                                            : getRelativeDayLabel(item.date, todayKey)}
                                                    </span>
                                                    <div className="autumn-row-actions">
                                                        <button
                                                            type="button"
                                                            title={item.completed ? 'Mark pending' : 'Mark complete'}
                                                            onClick={() =>
                                                                setDeadlines((prev) =>
                                                                    prev.map((d) =>
                                                                        d.id === item.id
                                                                            ? { ...d, completed: !d.completed }
                                                                            : d
                                                                    )
                                                                )
                                                            }
                                                        >
                                                            <i className="fas fa-check" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="Edit deadline"
                                                            onClick={() =>
                                                                setEditModal({
                                                                    type: 'deadline',
                                                                    target: item.id,
                                                                    title: 'Edit Deadline',
                                                                    value: item.title,
                                                                })
                                                            }
                                                        >
                                                            <i className="fas fa-pen" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="Delete deadline"
                                                            onClick={() =>
                                                                openConfirm({
                                                                    title: 'Delete Deadline',
                                                                    message: `Delete "${item.title}"?`,
                                                                    onConfirm: () =>
                                                                        setDeadlines((prev) =>
                                                                            prev.filter((d) => d.id !== item.id)
                                                                        ),
                                                                })
                                                            }
                                                        >
                                                            <i className="fas fa-trash" />
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {dashTab === 'brief' && (
                        <div className="autumn-dash-tab-panel">
                            <div className="autumn-dash-subhead">
                                <h3><i className="fas fa-wand-magic-sparkles" /> Gemini Daily Study Brief</h3>
                                <button
                                    type="button"
                                    className="ai-brief-btn"
                                    disabled={aiBriefLoading}
                                    onClick={fetchDailyBrief}
                                >
                                    <i className={`fas ${aiBriefLoading ? 'fa-spinner fa-spin' : 'fa-rotate'}`} />{' '}
                                    {aiBriefLoading ? 'Thinking...' : aiBrief.length > 0 ? 'Refresh' : 'Generate'}
                                </button>
                            </div>
                            {aiBriefError && <p className="ai-brief-error">{aiBriefError}</p>}
                            {aiBrief.length > 0 ? (
                                <ul className="ai-brief-list">
                                    {aiBrief.map((tip, idx) => (
                                        <li key={idx}>{tip}</li>
                                    ))}
                                </ul>
                            ) : (
                                !aiBriefError && (
                                    <p className="autumn-empty-soft">
                                        {isAuthenticated
                                            ? 'Click Generate for 3 calm, tailored study tips based on your deadlines, goals, and attendance.'
                                            : 'Sign in with a Study Cafe account to unlock live Gemini daily insights.'}
                                    </p>
                                )
                            )}
                        </div>
                    )}

                    {dashTab === 'exam' && (
                        <div className="autumn-dash-overview-split">
                            <div className="autumn-dash-progress-col">
                                <div className="autumn-dash-subhead">
                                    <h3>Year Progress · {yearProgress.year}</h3>
                                    <strong>{yearProgress.percent}%</strong>
                                </div>
                                <div className="autumn-progress-row">
                                    <div className="autumn-progress-track">
                                        <div
                                            className="autumn-progress-fill"
                                            style={{ width: `${yearProgress.percent}%` }}
                                        />
                                    </div>
                                </div>
                                <div className="progress-stats" style={{ marginTop: '0.35rem' }}>
                                    <span>{yearProgress.elapsed} days gone</span>
                                    <span>{yearProgress.remaining} days left</span>
                                </div>
                                <div className="autumn-seasonal-line">
                                    <i className={seasonalQuote.icon} />
                                    <span>{seasonalQuote.text}</span>
                                </div>
                            </div>

                            <div className="autumn-dash-tasks-col">
                                <div className="autumn-dash-subhead">
                                    <h3><i className="fas fa-route" /> AI Exam Plan</h3>
                                    <button
                                        type="button"
                                        className="ai-brief-btn"
                                        disabled={examPlanLoading || !nextUpcomingDeadline}
                                        onClick={() => handleGenerateExamPlan(nextUpcomingDeadline)}
                                    >
                                        <i className={`fas ${examPlanLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                                        {examPlanLoading
                                            ? 'Planning...'
                                            : nextUpcomingDeadline
                                              ? `Plan "${nextUpcomingDeadline.title.slice(0, 14)}"`
                                              : 'Add Deadline'}
                                    </button>
                                </div>
                                {examPlanError && <p className="ai-brief-error">{examPlanError}</p>}
                                {examPlan ? (
                                    <div className="ai-exam-milestones">
                                        {examPlan.milestones.slice(0, 3).map((m, idx) => (
                                            <div key={idx} className="ai-exam-row">
                                                <span className="ai-exam-day">{m.dayLabel}</span>
                                                <span className="ai-exam-focus">{m.focus}</span>
                                                <small>{m.duration}</small>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="autumn-empty-soft">
                                        {nextUpcomingDeadline
                                            ? `Generate a step-by-step countdown roadmap for ${nextUpcomingDeadline.title} (${nextUpcomingDeadline.daysLeft}d left).`
                                            : 'Add an exam or assignment deadline to build an AI revision roadmap.'}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* RIGHT CARD: Dedicated in-place slot for the persistent Spotify Embed Player */}
                <div
                    id="sl-spotify-home-slot"
                    className="sl-spotify-home-slot"
                    aria-label="Spotify embedded player"
                />
            </section>
        </div>
    );
}
