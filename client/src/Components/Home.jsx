import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AutumnHomeBento from './AutumnHomeBento';
import CafeIcon from './CafeIcons';
import { useCafe } from '../context/useCafe';
import { apiRequest } from '../config/api';
import {
    clampNumber,
    formatClockTime,
    formatDuration,
    getLocalDateKey,
    safeReadJson,
} from '../context/cafeConstants';
import './Home.css';

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];

const MOOD_OPTIONS = [
    { id: 'focused', icon: 'target', label: 'focused', quote: '"you\'re exactly where you need to be · enjoy your cafe time"' },
    { id: 'energetic', icon: 'zap', label: 'energetic', quote: '"channel this spark into your biggest goal · momentum is on your side"' },
    { id: 'distracted', icon: 'feather', label: 'distracted', quote: '"pick just one small step for 10 minutes · clarity follows action"' },
    { id: 'tired', icon: 'moon', label: 'tired', quote: '"gentle progress still counts · sip some water and pace yourself kindly"' },
    { id: 'stressed', icon: 'storm', label: 'stressed', quote: '"exhale slowly · break it into small pieces and take one breath at a time"' },
];

const GOAL_PRESETS = [
    { text: 'Read 30 minutes', icon: 'book', label: 'Read 30m', category: 'study' },
    { text: 'Exercise 15 minutes', icon: 'dumbbell', label: 'Exercise', category: 'health' },
    { text: 'Finish 3 tasks', icon: 'check', label: '3 tasks', category: 'productivity' },
    { text: 'No phone 1 hour', icon: 'clock', label: 'No phone', category: 'personal' },
];

const QUICK_ACCESS_ITEMS = [
    { to: '/notes', icon: 'fas fa-book-open', title: 'Notes Studio', subtitle: 'Notepad, calc & links' },
    { to: '/timetable', icon: 'fas fa-calendar-alt', title: 'Timetable', subtitle: 'Schedule & attendance' },
    { to: '/timetable#routine', icon: 'fas fa-list-check', title: 'Daily Routine', subtitle: 'Habit blocks' },
    { to: '/voice-chat', icon: 'fas fa-headset', title: 'Voice Chat', subtitle: 'Body-doubling rooms' },
    { to: '/physical-health', icon: 'fas fa-heartbeat', title: 'Physical Health', subtitle: 'Hydration & meds' },
    { to: '/mental-health', icon: 'fas fa-brain', title: 'Mental Health', subtitle: 'Check-in & breathing' },
];

const DEADLINE_TYPE_META = {
    exam: { label: 'Exam', icon: 'fas fa-file-alt', iconKey: 'file' },
    assignment: { label: 'Assignment', icon: 'fas fa-tasks', iconKey: 'clipboard' },
    project: { label: 'Project', icon: 'fas fa-project-diagram', iconKey: 'rocket' },
    personal: { label: 'Personal', icon: 'fas fa-star', iconKey: 'sparkles' },
};

function getDateParts(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return { year, month: month - 1, day };
}

function getActivityKey(activity) {
    return (activity || 'Unnamed').trim().toLowerCase();
}

function getSeasonalQuote(monthIndex) {
    if (monthIndex >= 2 && monthIndex <= 4) return { icon: 'fas fa-leaf', text: 'spring forward · new growth, new goals' };
    if (monthIndex >= 5 && monthIndex <= 7) return { icon: 'fas fa-sun', text: 'summer warmth · bright days, steady progress' };
    if (monthIndex >= 8 && monthIndex <= 10) return { icon: 'fas fa-canadian-maple-leaf', text: 'autumn focus · harvest the habits you sow' };
    return { icon: 'fas fa-snowflake', text: 'winter calm · quiet focus warms the season' };
}

function getYearProgress(date) {
    const year = date.getFullYear();
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const totalDays = isLeap ? 366 : 365;
    const startOfYear = new Date(year, 0, 1);
    const todayStart = new Date(year, date.getMonth(), date.getDate());
    const elapsed = Math.floor((todayStart - startOfYear) / 86400000) + 1;
    const remaining = Math.max(0, totalDays - elapsed);
    const percent = Math.min(100, Math.round((elapsed / totalDays) * 100));
    return { year, elapsed, remaining, percent };
}

function getDeadlineStatus(deadline, todayKey) {
    if (deadline.completed) return 'completed';
    if (deadline.date < todayKey) return 'missed';
    if (deadline.date === todayKey) return 'today';
    return 'pending';
}

function getDiffDays(dateStr, todayKey) {
    const d1 = new Date(`${todayKey}T00:00:00`);
    const d2 = new Date(`${dateStr}T00:00:00`);
    return Math.round((d2 - d1) / 86400000);
}

function getRelativeDayLabel(dateStr, todayKey) {
    const diffDays = getDiffDays(dateStr, todayKey);
    if (diffDays === 0) return 'due today';
    if (diffDays === 1) return 'tomorrow';
    if (diffDays > 1) return `in ${diffDays} days`;
    if (diffDays === -1) return 'yesterday';
    return `${Math.abs(diffDays)} days ago`;
}

function getHeatmapLevel(minutes) {
    if (minutes <= 0) return 0;
    if (minutes < 30) return 1;
    if (minutes < 60) return 2;
    if (minutes < 120) return 3;
    return 4;
}

export default function Home() {
    const navigate = useNavigate();
    const {
        theme,
        now,
        profile,
        isAuthenticated,
        showToast,
        openConfirm,
        setActiveTimer,
        waterCount,
        setWaterCount,
    } = useCafe();
    const isAutumnTheme = true;
    const todayKey = getLocalDateKey(now);
    const hydratedWorkspaceRef = useRef(false);

    // ===== LIVE GEMINI AI DAILY BRIEF =====
    const [aiBrief, setAiBrief] = useState([]);
    const [aiBriefLoading, setAiBriefLoading] = useState(false);
    const [aiBriefError, setAiBriefError] = useState('');

    // ===== SETUP CARDS =====
    const [dismissedSetupCards, setDismissedSetupCards] = useState(() =>
        safeReadJson('dismissedSetupCards', [])
    );

    // ===== WATER REMINDER =====
    const [showWaterReminder, setShowWaterReminder] = useState(false);

    // ===== DAILY GOALS =====
    const [goals, setGoals] = useState(() => safeReadJson('dailyGoals', []));
    const [newGoalText, setNewGoalText] = useState('');
    const [newGoalCategory, setNewGoalCategory] = useState('study');

    // ===== ENHANCED TIMER, STOPWATCH & FLOWMODORO =====
    const [timerType, setTimerType] = useState('timer'); // 'timer' | 'stopwatch' | 'flow'
    const [focusSubject, setFocusSubject] = useState(() => localStorage.getItem('cafeFocusSubject') || '');
    const [currentPreset, setCurrentPreset] = useState(50);
    const [currentTimerDuration, setCurrentTimerDuration] = useState(50 * 60);
    const [timerSeconds, setTimerSeconds] = useState(50 * 60);
    const [stopwatchSeconds, setStopwatchSeconds] = useState(0);
    const [flowPhase, setFlowPhase] = useState('focus'); // 'focus' | 'break'
    const [flowFocusSeconds, setFlowFocusSeconds] = useState(0);
    const [flowBreakSeconds, setFlowBreakSeconds] = useState(0);
    const [flowBreakTotalSeconds, setFlowBreakTotalSeconds] = useState(0);
    const [timerRunning, setTimerRunning] = useState(false);
    const [timerPaused, setTimerPaused] = useState(false);
    const [customHours, setCustomHours] = useState('0');
    const [customMinutes, setCustomMinutes] = useState('50');
    const [customSeconds, setCustomSeconds] = useState('0');
    const [swHours, setSwHours] = useState('0');
    const [swMinutes, setSwMinutes] = useState('0');
    const [swSeconds, setSwSeconds] = useState('0');
    const [laps, setLaps] = useState([]);
    const [timerHistory, setTimerHistory] = useState(() => safeReadJson('timerHistory', []));

    // ===== ACTIVITY SESSIONS & CALENDAR MODAL =====
    const [activitySessions, setActivitySessions] = useState(() => {
        const parsed = safeReadJson('activitySessions', []);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .map((session) => ({
                id: session.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                date: session.date || getLocalDateKey(new Date()),
                activity: session.activity || 'Unnamed',
                durationSeconds: Number(session.durationSeconds ?? session.totalSeconds ?? 0),
                sessionType: session.sessionType || session.type || 'Timer',
                startedAt: session.startedAt || null,
                endedAt: session.endedAt || null,
                savedAt: session.savedAt || new Date().toISOString(),
            }))
            .filter((s) => s.durationSeconds > 0);
    });
    const [pendingSession, setPendingSession] = useState(null);
    const [activityNameInput, setActivityNameInput] = useState('');
    const [timerCalendarOpen, setTimerCalendarOpen] = useState(false);
    const [timerCalendarMonth, setTimerCalendarMonth] = useState(() => new Date().getMonth());
    const [timerCalendarYear, setTimerCalendarYear] = useState(() => new Date().getFullYear());
    const [selectedActivityDate, setSelectedActivityDate] = useState(() => getLocalDateKey(new Date()));
    const [pendingActivityEdit, setPendingActivityEdit] = useState(null);
    const [editActivityName, setEditActivityName] = useState('');
    const [editActivityMinutes, setEditActivityMinutes] = useState('');

    // ===== DEADLINE DASHBOARD =====
    const [deadlines, setDeadlines] = useState(() => safeReadJson('deadlines', []));
    const [calendarMonth, setCalendarMonth] = useState(() => new Date().getMonth());
    const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear());
    const [deadlineModalOpen, setDeadlineModalOpen] = useState(false);
    const [deadlineTitleInput, setDeadlineTitleInput] = useState('');
    const [deadlineDateInput, setDeadlineDateInput] = useState(() => getLocalDateKey(new Date()));
    const [deadlineTypeInput, setDeadlineTypeInput] = useState('exam');
    const [deadlineDayModalDate, setDeadlineDayModalDate] = useState(null);

    // ===== CAFE QUESTS =====
    const [tasks, setTasks] = useState(() => safeReadJson('cafeTasks', []));
    const [newTaskText, setNewTaskText] = useState('');

    // ===== MOOD =====
    const [selectedMood, setSelectedMood] = useState(() => localStorage.getItem('cafeMood') || 'focused');

    // ===== EDIT MODAL =====
    const [editModal, setEditModal] = useState(null);

    // ===== AI STUDY SPRINT & TASK BREAKDOWN COACH =====
    const [sprintInput, setSprintInput] = useState('');
    const [sprintMinutes, setSprintMinutes] = useState('90');
    const [sprintLoading, setSprintLoading] = useState(false);
    const [sprintError, setSprintError] = useState('');
    const [sprintPlan, setSprintPlan] = useState(null);

    // ===== AI EXAM REVISION PLANNER (Deadline Band) =====
    const [examPlanLoading, setExamPlanLoading] = useState(false);
    const [examPlanError, setExamPlanError] = useState('');
    const [examPlan, setExamPlan] = useState(null);

    // Refs for accurate timer intervals
    const timerSecondsRef = useRef(timerSeconds);
    const timerDurationRef = useRef(currentTimerDuration);
    const flowBreakSecondsRef = useRef(flowBreakSeconds);
    const timerStartedAtRef = useRef(null);

    // Persist local dashboard data
    useEffect(() => { localStorage.setItem('dailyGoals', JSON.stringify(goals)); }, [goals]);
    useEffect(() => { localStorage.setItem('cafeTasks', JSON.stringify(tasks)); }, [tasks]);
    useEffect(() => { localStorage.setItem('deadlines', JSON.stringify(deadlines)); }, [deadlines]);
    useEffect(() => { localStorage.setItem('timerHistory', JSON.stringify(timerHistory)); }, [timerHistory]);
    useEffect(() => { localStorage.setItem('activitySessions', JSON.stringify(activitySessions)); }, [activitySessions]);
    useEffect(() => { localStorage.setItem('cafeMood', selectedMood); }, [selectedMood]);
    useEffect(() => { localStorage.setItem('cafeFocusSubject', focusSubject); }, [focusSubject]);
    useEffect(() => { localStorage.setItem('dismissedSetupCards', JSON.stringify(dismissedSetupCards)); }, [dismissedSetupCards]);

    // Hydrate Home workspace from MongoDB when signed in
    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let active = true;
        apiRequest('/workspace').then((res) => {
            if (!active || !res.ok || !res.data?.workspace) return;
            const ws = res.data.workspace;
            if (Array.isArray(ws.dailyGoals)) setGoals(ws.dailyGoals);
            if (Array.isArray(ws.cafeQuests)) setTasks(ws.cafeQuests);
            if (Array.isArray(ws.deadlines)) setDeadlines(ws.deadlines);
            if (Array.isArray(ws.timerHistory)) setTimerHistory(ws.timerHistory);
            if (Array.isArray(ws.activitySessions)) setActivitySessions(ws.activitySessions);
            if (ws.cafeMood) setSelectedMood(ws.cafeMood);
            if (typeof ws.focusSubject === 'string') setFocusSubject(ws.focusSubject);
            if (ws.waterDate === todayKey && Number.isFinite(ws.waterCount)) setWaterCount(ws.waterCount);
            else setWaterCount(0);
            hydratedWorkspaceRef.current = true;
        });
        return () => {
            active = false;
        };
    }, [isAuthenticated, todayKey, setWaterCount]);

    // Debounced MongoDB sync for workspace state
    useEffect(() => {
        if (!isAuthenticated || !hydratedWorkspaceRef.current) return undefined;
        const timer = window.setTimeout(() => {
            apiRequest('/workspace', {
                method: 'PUT',
                body: {
                    dailyGoals: goals,
                    cafeQuests: tasks,
                    deadlines,
                    timerHistory,
                    activitySessions,
                    cafeMood: selectedMood,
                    focusSubject,
                },
            });
        }, 700);
        return () => window.clearTimeout(timer);
    }, [
        isAuthenticated,
        goals,
        tasks,
        deadlines,
        timerHistory,
        activitySessions,
        selectedMood,
        focusSubject,
    ]);

    const fetchDailyBrief = useCallback(async () => {
        if (!isAuthenticated) {
            setAiBriefError('Sign in to generate your live Gemini daily study brief.');
            return;
        }
        setAiBriefLoading(true);
        setAiBriefError('');
        const res = await apiRequest('/ai/daily-study-brief');
        setAiBriefLoading(false);
        if (!res.ok || !Array.isArray(res.data?.insights)) {
            setAiBriefError(res.error || 'Live AI brief unavailable right now.');
            return;
        }
        setAiBrief(res.data.insights);
    }, [isAuthenticated]);

    const handleGenerateSprintPlan = async (overrideTask) => {
        const taskText = (typeof overrideTask === 'string' ? overrideTask : sprintInput).trim();
        if (!taskText) {
            setSprintError('Enter a topic, chapter, or assignment to break into focus sprints.');
            return;
        }
        if (typeof overrideTask === 'string') setSprintInput(overrideTask);
        setSprintLoading(true);
        setSprintError('');
        const res = await apiRequest('/ai/breakdown-task', {
            method: 'POST',
            body: { task: taskText, availableMinutes: Number(sprintMinutes) || 90 },
        });
        setSprintLoading(false);
        if (!res.ok || !Array.isArray(res.data?.steps)) {
            setSprintError(res.error || 'Could not break down task right now.');
            return;
        }
        setSprintPlan(res.data);
    };

    const handleAddSprintStepsToGoals = () => {
        if (!sprintPlan?.steps?.length) return;
        const created = sprintPlan.steps.map((s, idx) => ({
            id: `goal-ai-${Date.now()}-${idx}`,
            text: `${s.text} (${s.minutes}m)`,
            category: s.category || 'study',
            completed: false,
            createdAt: new Date().toISOString(),
        }));
        setGoals((prev) => [...prev, ...created]);
        showToast('Sprint added!', `Added ${created.length} micro-steps to Daily Goals.`, 'success');
    };

    const handleFocusSprintStep = (step) => {
        setFocusSubject(step.text);
        if (step.minutes) {
            const secs = Math.max(60, step.minutes * 60);
            setTimerType('timer');
            setCurrentPreset(null);
            setCurrentTimerDuration(secs);
            timerDurationRef.current = secs;
            timerSecondsRef.current = secs;
            setTimerSeconds(secs);
        }
        showToast('Focus Sprint ready', `"${step.text}" loaded into Cafe Timer (${step.minutes}m).`, 'info');
    };

    const handleGenerateExamPlan = async (targetDeadline) => {
        if (!targetDeadline) return;
        setExamPlanLoading(true);
        setExamPlanError('');
        const res = await apiRequest('/ai/exam-plan', {
            method: 'POST',
            body: {
                title: targetDeadline.title,
                date: targetDeadline.date,
                daysLeft: Math.max(1, targetDeadline.daysLeft || 3),
            },
        });
        setExamPlanLoading(false);
        if (!res.ok || !Array.isArray(res.data?.milestones)) {
            setExamPlanError(res.error || 'Could not generate revision roadmap.');
            return;
        }
        setExamPlan(res.data);
    };

    // Sync active timer to CafeContext for cross-page mini timer
    useEffect(() => {
        if (timerRunning) {
            const labelBase =
                timerType === 'timer'
                    ? 'focus timer'
                    : timerType === 'stopwatch'
                      ? 'stopwatch'
                      : flowPhase === 'break'
                        ? 'flow break'
                        : 'flow focus';
            const displaySecs =
                timerType === 'timer'
                    ? timerSeconds
                    : timerType === 'stopwatch'
                      ? stopwatchSeconds
                      : flowPhase === 'break'
                        ? flowBreakSeconds
                        : flowFocusSeconds;
            setActiveTimer({
                running: true,
                type: focusSubject.trim() && flowPhase !== 'break' ? `${labelBase} · ${focusSubject.trim()}` : labelBase,
                seconds: displaySecs,
            });
        } else {
            setActiveTimer(null);
        }
    }, [
        timerRunning,
        timerType,
        timerSeconds,
        stopwatchSeconds,
        flowPhase,
        flowFocusSeconds,
        flowBreakSeconds,
        focusSubject,
        setActiveTimer,
    ]);

    // Periodic hydration reminder
    useEffect(() => {
        const id = window.setInterval(() => {
            setShowWaterReminder((cur) => (cur ? cur : waterCount < 8));
        }, 45 * 60 * 1000);
        return () => window.clearInterval(id);
    }, [waterCount]);

    const finalizeEndedSession = useCallback(
        (elapsedSeconds, typeLabel) => {
            const endedAt = new Date().toISOString();
            const dateKey = getLocalDateKey(new Date());
            const prefilledName = focusSubject.trim();
            setTimerHistory((prev) =>
                [
                    {
                        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                        type: prefilledName ? `${typeLabel} · ${prefilledName}` : typeLabel,
                        durationSeconds: elapsedSeconds,
                        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    },
                    ...prev,
                ].slice(0, 30)
            );
            setActivityNameInput(prefilledName);
            setPendingSession({
                durationSeconds: elapsedSeconds,
                date: dateKey,
                sessionType: typeLabel,
                startedAt: timerStartedAtRef.current,
                endedAt,
            });
            timerStartedAtRef.current = null;
        },
        [focusSubject]
    );

    // Timer / Stopwatch / Flowmodoro interval
    useEffect(() => {
        if (!timerRunning) return undefined;
        const interval = window.setInterval(() => {
            if (timerType === 'timer') {
                const next = timerSecondsRef.current - 1;
                timerSecondsRef.current = Math.max(0, next);
                setTimerSeconds(timerSecondsRef.current);
                if (next <= 0) {
                    window.clearInterval(interval);
                    setTimerRunning(false);
                    setTimerPaused(false);
                    const completedDuration = timerDurationRef.current;
                    timerSecondsRef.current = completedDuration;
                    setTimerSeconds(completedDuration);
                    showToast('Focus session complete!', `Finished ${formatDuration(completedDuration)}`, 'success');
                    finalizeEndedSession(completedDuration, 'Timer');
                }
            } else if (timerType === 'stopwatch') {
                setStopwatchSeconds((prev) => prev + 1);
            } else if (flowPhase === 'focus') {
                setFlowFocusSeconds((prev) => prev + 1);
            } else {
                const nextBreak = flowBreakSecondsRef.current - 1;
                flowBreakSecondsRef.current = Math.max(0, nextBreak);
                setFlowBreakSeconds(flowBreakSecondsRef.current);
                if (nextBreak <= 0) {
                    window.clearInterval(interval);
                    setTimerRunning(false);
                    setTimerPaused(false);
                    setFlowPhase('focus');
                    setFlowFocusSeconds(0);
                    showToast('Flow break complete!', 'Ready whenever you want to start your next flow block.', 'info');
                }
            }
        }, 1000);
        return () => window.clearInterval(interval);
    }, [timerRunning, timerType, flowPhase, finalizeEndedSession, showToast]);

    // Derived dashboard values
    const yearProgress = useMemo(() => getYearProgress(now), [now]);
    const seasonalQuote = useMemo(() => getSeasonalQuote(now.getMonth()), [now]);
    const activeMoodObj = useMemo(() => MOOD_OPTIONS.find((m) => m.id === selectedMood) || MOOD_OPTIONS[0], [selectedMood]);
    const goalsCompletedCount = useMemo(() => goals.filter((g) => g.completed).length, [goals]);
    const goalsPercent = goals.length > 0 ? Math.round((goalsCompletedCount / goals.length) * 100) : 0;
    const incompleteGoals = useMemo(() => goals.filter((g) => !g.completed), [goals]);

    const setupCards = useMemo(() => {
        const cards = [];
        if (!profile.profileCompleted) {
            cards.push({
                id: 'onboarding',
                icon: 'fas fa-sliders',
                title: 'Finish profile setup',
                description: 'Choose your study style, preferences, and optional wellness cards.',
                to: '/questionnaire',
            });
        }
        if (profile.womenHealthOptIn && !profile.cycleSetup?.lastPeriodStart) {
            cards.push({
                id: 'cycle-setup',
                icon: 'fas fa-venus',
                title: 'Set up cycle tools',
                description: 'Add your cycle dates on Physical Health for study-friendly phase estimates.',
                to: '/physical-health',
            });
        }
        return cards.filter((c) => !dismissedSetupCards.includes(c.id));
    }, [profile, dismissedSetupCards]);

    // Next Exam / Deadline Countdown
    const nextUpcomingDeadline = useMemo(() => {
        const upcoming = deadlines
            .filter((d) => !d.completed && d.date >= todayKey)
            .sort((a, b) => a.date.localeCompare(b.date));
        if (upcoming.length === 0) return null;
        const nextExam = upcoming.find((d) => d.type === 'exam');
        const chosen = nextExam || upcoming[0];
        return {
            ...chosen,
            daysLeft: getDiffDays(chosen.date, todayKey),
            meta: DEADLINE_TYPE_META[chosen.type] || DEADLINE_TYPE_META.personal,
        };
    }, [deadlines, todayKey]);

    // 12-Week Study Consistency Heatmap (84 days ending today)
    const consistencyData = useMemo(() => {
        const minutesByDate = {};
        for (const session of activitySessions) {
            const key = session.date;
            if (!key) continue;
            minutesByDate[key] = (minutesByDate[key] || 0) + Number(session.durationSeconds || 0) / 60;
        }

        const totalDays = 84;
        const baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const cells = [];
        let activeDays = 0;
        let totalMinutes12w = 0;
        let thisWeekMinutes = 0;

        for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
            const d = new Date(baseDay);
            d.setDate(baseDay.getDate() - offset);
            const dateKey = getLocalDateKey(d);
            const mins = Math.round(minutesByDate[dateKey] || 0);
            if (mins > 0) activeDays += 1;
            totalMinutes12w += mins;
            if (offset < 7) thisWeekMinutes += mins;
            cells.push({
                dateKey,
                minutes: mins,
                level: getHeatmapLevel(mins),
                isToday: offset === 0,
            });
        }

        return {
            cells,
            activeDays,
            totalHoursLabel: `${(totalMinutes12w / 60).toFixed(1)}h`,
            thisWeekLabel:
                thisWeekMinutes >= 60
                    ? `${Math.floor(thisWeekMinutes / 60)}h ${thisWeekMinutes % 60}m`
                    : `${thisWeekMinutes}m`,
        };
    }, [now, activitySessions]);

    const deadlineCalendarCells = useMemo(() => {
        const firstDay = new Date(calendarYear, calendarMonth, 1);
        const startOffset = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
        const prevMonthDays = new Date(calendarYear, calendarMonth, 0).getDate();
        const byDate = {};
        for (const item of deadlines) {
            if (!byDate[item.date]) byDate[item.date] = [];
            byDate[item.date].push(item);
        }
        const cells = [];
        for (let i = startOffset - 1; i >= 0; i -= 1) {
            const d = new Date(calendarYear, calendarMonth - 1, prevMonthDays - i);
            const dateKey = getLocalDateKey(d);
            cells.push({ dateKey, dayNumber: d.getDate(), otherMonth: true, deadlines: byDate[dateKey] || [] });
        }
        for (let day = 1; day <= daysInMonth; day += 1) {
            const dateKey = getLocalDateKey(new Date(calendarYear, calendarMonth, day));
            cells.push({ dateKey, dayNumber: day, otherMonth: false, deadlines: byDate[dateKey] || [] });
        }
        const totalCells = Math.ceil(cells.length / 7) * 7;
        for (let nextDay = 1; cells.length < totalCells; nextDay += 1) {
            const d = new Date(calendarYear, calendarMonth + 1, nextDay);
            const dateKey = getLocalDateKey(d);
            cells.push({ dateKey, dayNumber: nextDay, otherMonth: true, deadlines: byDate[dateKey] || [] });
        }
        return cells;
    }, [calendarYear, calendarMonth, deadlines]);

    const sortedDeadlines = useMemo(
        () => [...deadlines].sort((a, b) => (a.completed !== b.completed ? (a.completed ? 1 : -1) : a.date.localeCompare(b.date))),
        [deadlines]
    );

    const timerCalendarCells = useMemo(() => {
        const firstDay = new Date(timerCalendarYear, timerCalendarMonth, 1).getDay();
        const daysInMonth = new Date(timerCalendarYear, timerCalendarMonth + 1, 0).getDate();
        const activeDates = new Set();
        for (const s of activitySessions) {
            const p = getDateParts(s.date);
            if (p.month === timerCalendarMonth && p.year === timerCalendarYear) activeDates.add(s.date);
        }
        const cells = [];
        for (let i = 0; i < firstDay; i += 1) cells.push({ empty: true, key: `e-${i}` });
        for (let day = 1; day <= daysInMonth; day += 1) {
            const dateKey = getLocalDateKey(new Date(timerCalendarYear, timerCalendarMonth, day));
            cells.push({ empty: false, key: dateKey, day, dateKey, hasActivity: activeDates.has(dateKey) });
        }
        return cells;
    }, [timerCalendarYear, timerCalendarMonth, activitySessions]);

    const selectedDayActivityGroups = useMemo(() => {
        const daySessions = activitySessions.filter((s) => s.date === selectedActivityDate);
        const grouped = {};
        for (const s of daySessions) {
            const key = getActivityKey(s.activity);
            if (!grouped[key]) grouped[key] = { key, activity: s.activity || 'Unnamed', totalSeconds: 0, sessionTypes: new Set() };
            grouped[key].totalSeconds += Number(s.durationSeconds || 0);
            grouped[key].sessionTypes.add(s.sessionType || 'Session');
        }
        const list = Object.values(grouped)
            .map((g) => ({ ...g, sessionTypesLabel: Array.from(g.sessionTypes).join(', ') }))
            .sort((a, b) => b.totalSeconds - a.totalSeconds);
        return { list, totalSeconds: list.reduce((sum, item) => sum + item.totalSeconds, 0) };
    }, [activitySessions, selectedActivityDate]);

    // ===== HANDLERS =====
    const handleCupClick = (idx) => {
        const next = waterCount === idx + 1 ? idx : idx + 1;
        setWaterCount(next);
        setShowWaterReminder(false);
        if (next === 8) showToast('Hydration complete!', 'You reached 8/8 cups today!', 'success');
    };

    const addGoal = (textOverride, categoryOverride) => {
        const text = (textOverride ?? newGoalText).trim();
        if (!text) return showToast('Empty goal', 'Please write a goal first', 'warning');
        setGoals((prev) => [
            ...prev,
            {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                text,
                category: categoryOverride || newGoalCategory,
                completed: false,
            },
        ]);
        if (textOverride === undefined) setNewGoalText('');
        showToast('Goal added', text, 'success');
    };

    const toggleGoal = (index) => {
        setGoals((prev) =>
            prev.map((g, i) => (i === index ? { ...g, completed: !g.completed } : g))
        );
    };

    const deleteGoal = (index) => {
        const target = goals[index];
        if (!target) return;
        openConfirm({
            title: 'Delete Goal',
            message: `Delete "${target.text}"?`,
            onConfirm: () => {
                setGoals((prev) => prev.filter((_, i) => i !== index));
                showToast('Goal deleted', target.text, 'info');
            },
        });
    };

    const getStopwatchStartSeconds = () =>
        clampNumber(swHours, 0, 999) * 3600 + clampNumber(swMinutes, 0, 59) * 60 + clampNumber(swSeconds, 0, 59);

    const switchTimerType = (type) => {
        setTimerRunning(false);
        setTimerPaused(false);
        setTimerType(type);
        timerStartedAtRef.current = null;
        if (type === 'timer') {
            timerSecondsRef.current = currentTimerDuration;
            setTimerSeconds(currentTimerDuration);
        } else if (type === 'stopwatch') {
            setStopwatchSeconds(getStopwatchStartSeconds());
            setLaps([]);
        } else {
            setFlowPhase('focus');
            setFlowFocusSeconds(0);
            setFlowBreakSeconds(0);
            flowBreakSecondsRef.current = 0;
        }
    };

    const setTimerPreset = (mins) => {
        if (timerRunning) return;
        const secs = mins * 60;
        setCurrentPreset(mins);
        setCurrentTimerDuration(secs);
        timerDurationRef.current = secs;
        timerSecondsRef.current = secs;
        setTimerSeconds(secs);
        setTimerPaused(false);
        setCustomHours(String(Math.floor(secs / 3600)));
        setCustomMinutes(String(Math.floor((secs % 3600) / 60)));
        setCustomSeconds('0');
    };

    const setCustomTimer = () => {
        if (timerRunning) return showToast('Timer running', 'Pause or reset before changing time', 'warning');
        const h = clampNumber(customHours, 0, 999);
        const m = clampNumber(customMinutes, 0, 59);
        const s = clampNumber(customSeconds, 0, 59);
        const total = h * 3600 + m * 60 + s;
        setCustomHours(String(h));
        setCustomMinutes(String(m));
        setCustomSeconds(String(s));
        if (total < 1) return showToast('Invalid time', 'Enter at least 1 second', 'warning');
        setCurrentPreset(null);
        setCurrentTimerDuration(total);
        timerDurationRef.current = total;
        timerSecondsRef.current = total;
        setTimerSeconds(total);
        setTimerPaused(false);
        showToast('Timer set', `Focus time set to ${formatClockTime(total)}`, 'success');
    };

    const setStopwatchStart = () => {
        if (timerRunning && timerType === 'stopwatch') {
            return showToast('Stopwatch running', 'Pause or reset before changing start time', 'warning');
        }
        const total = getStopwatchStartSeconds();
        setStopwatchSeconds(total);
        setLaps([]);
        showToast('Stopwatch set', `Starting from ${formatClockTime(total)}`, 'success');
    };

    const startTimer = () => {
        if (timerRunning) return;
        if (timerType === 'timer') {
            timerSecondsRef.current = timerSeconds <= 0 ? currentTimerDuration : timerSeconds;
            setTimerSeconds(timerSecondsRef.current);
        }
        if (timerType === 'flow' && flowPhase === 'break') {
            flowBreakSecondsRef.current = flowBreakSeconds;
        }
        if (!timerStartedAtRef.current) timerStartedAtRef.current = new Date().toISOString();
        setTimerRunning(true);
        setTimerPaused(false);
    };

    const pauseTimer = () => {
        if (!timerRunning) return;
        setTimerRunning(false);
        setTimerPaused(true);
    };

    const resetTimer = () => {
        setTimerRunning(false);
        setTimerPaused(false);
        timerStartedAtRef.current = null;
        if (timerType === 'timer') {
            timerSecondsRef.current = currentTimerDuration;
            setTimerSeconds(currentTimerDuration);
        } else if (timerType === 'stopwatch') {
            setStopwatchSeconds(getStopwatchStartSeconds());
            setLaps([]);
        } else {
            setFlowPhase('focus');
            setFlowFocusSeconds(0);
            setFlowBreakSeconds(0);
            flowBreakSecondsRef.current = 0;
        }
    };

    const recordLap = () => {
        if (timerType !== 'stopwatch' || !timerRunning) return;
        const prevTotal = laps.length > 0 ? laps[0].totalSeconds : getStopwatchStartSeconds();
        setLaps((prev) => [
            { number: prev.length + 1, totalSeconds: stopwatchSeconds, splitSeconds: Math.max(0, stopwatchSeconds - prevTotal) },
            ...prev,
        ]);
    };

    const startFlowBreak = () => {
        if (timerType !== 'flow' || flowPhase !== 'focus') return;
        if (flowFocusSeconds < 10) {
            return showToast('Stay in flow a little longer', 'Focus for at least 10 seconds before taking a proportional break.', 'info');
        }
        const elapsed = flowFocusSeconds;
        const breakSecs = Math.max(60, Math.round(elapsed / 5));
        const subjectLabel = focusSubject.trim() || 'Flowmodoro Focus';
        const nowIso = new Date().toISOString();
        const dateKey = getLocalDateKey(new Date());

        setTimerHistory((prev) =>
            [
                {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    type: `Flow · ${subjectLabel}`,
                    durationSeconds: elapsed,
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
                ...prev,
            ].slice(0, 30)
        );
        setActivitySessions((prev) => [
            ...prev,
            {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                activity: subjectLabel,
                durationSeconds: elapsed,
                date: dateKey,
                sessionType: 'Flowmodoro',
                startedAt: timerStartedAtRef.current,
                endedAt: nowIso,
                savedAt: nowIso,
            },
        ]);
        timerStartedAtRef.current = null;
        setFlowFocusSeconds(0);
        setFlowPhase('break');
        flowBreakSecondsRef.current = breakSecs;
        setFlowBreakTotalSeconds(breakSecs);
        setFlowBreakSeconds(breakSecs);
        setTimerRunning(true);
        setTimerPaused(false);
        showToast('Flow saved · break started', `Logged ${formatDuration(elapsed)} (${subjectLabel}) · ${formatDuration(breakSecs)} break`, 'success');
    };

    const skipFlowBreak = () => {
        setTimerRunning(false);
        setTimerPaused(false);
        setFlowPhase('focus');
        setFlowFocusSeconds(0);
        setFlowBreakSeconds(0);
        flowBreakSecondsRef.current = 0;
        showToast('Break skipped', 'Ready for your next flow session.', 'info');
    };

    const endCurrentSession = () => {
        setTimerRunning(false);
        setTimerPaused(false);
        if (timerType === 'timer') {
            const elapsed = currentTimerDuration - timerSeconds;
            if (elapsed <= 0) return showToast('No elapsed time', 'Start the timer first', 'warning');
            timerSecondsRef.current = currentTimerDuration;
            setTimerSeconds(currentTimerDuration);
            finalizeEndedSession(elapsed, 'Timer');
        } else if (timerType === 'stopwatch') {
            if (stopwatchSeconds <= 0) return showToast('No elapsed time', 'Start the stopwatch first', 'warning');
            const elapsed = stopwatchSeconds;
            setStopwatchSeconds(getStopwatchStartSeconds());
            setLaps([]);
            finalizeEndedSession(elapsed, 'Stopwatch');
        } else if (flowPhase === 'break') {
            skipFlowBreak();
        } else {
            if (flowFocusSeconds <= 0) return showToast('No elapsed time', 'Start Flowmodoro first', 'warning');
            const elapsed = flowFocusSeconds;
            setFlowFocusSeconds(0);
            finalizeEndedSession(elapsed, 'Flowmodoro');
        }
    };

    const savePendingSession = () => {
        if (!pendingSession) return;
        const name = activityNameInput.trim() || 'Unnamed';
        const durationSeconds = Math.round(pendingSession.durationSeconds);
        setActivitySessions((prev) => [
            ...prev,
            {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                activity: name,
                durationSeconds,
                date: pendingSession.date,
                sessionType: pendingSession.sessionType,
                startedAt: pendingSession.startedAt,
                endedAt: pendingSession.endedAt,
                savedAt: new Date().toISOString(),
            },
        ]);
        setPendingSession(null);
        showToast('Session saved', `${name}: ${formatDuration(durationSeconds)}`, 'success');
    };

    const saveCalendarActivityEdit = () => {
        if (!pendingActivityEdit) return;
        const { dateStr, activityKey } = pendingActivityEdit;
        const cleanedName = editActivityName.trim() || 'Unnamed';
        const mins = Number(editActivityMinutes);
        if (!Number.isFinite(mins) || mins <= 0) return showToast('Invalid time', 'Enter a positive number of minutes', 'warning');
        const totalSeconds = Math.round(mins * 60);
        setActivitySessions((prev) => [
            ...prev.filter((s) => !(s.date === dateStr && getActivityKey(s.activity) === activityKey)),
            {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                activity: cleanedName,
                durationSeconds: totalSeconds,
                date: dateStr,
                sessionType: 'Edited',
                savedAt: new Date().toISOString(),
            },
        ]);
        setPendingActivityEdit(null);
        showToast('Activity updated', `${cleanedName}: ${formatDuration(totalSeconds)}`, 'success');
    };

    const saveDeadline = () => {
        const title = deadlineTitleInput.trim();
        if (!title || !deadlineDateInput) return showToast('Missing details', 'Enter both title and date', 'warning');
        setDeadlines((prev) => [
            ...prev,
            {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                title,
                date: deadlineDateInput,
                type: deadlineTypeInput,
                completed: false,
            },
        ]);
        setDeadlineModalOpen(false);
        showToast('Deadline added', title, 'success');
    };

    const addTask = () => {
        const text = newTaskText.trim();
        if (!text) return showToast('Empty quest', 'Write a quest first', 'warning');
        setTasks((prev) => [...prev, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, completed: false }]);
        setNewTaskText('');
        showToast('Quest added', text, 'success');
    };

    const saveEditModal = () => {
        if (!editModal) return;
        const cleaned = editModal.value.trim();
        if (!cleaned) return showToast('Empty text', 'Please enter text before saving', 'warning');
        if (editModal.type === 'goal') setGoals((prev) => prev.map((g, i) => (i === editModal.target ? { ...g, text: cleaned } : g)));
        if (editModal.type === 'task') setTasks((prev) => prev.map((t, i) => (i === editModal.target ? { ...t, text: cleaned } : t)));
        if (editModal.type === 'deadline') setDeadlines((prev) => prev.map((d) => (d.id === editModal.target ? { ...d, title: cleaned } : d)));
        setEditModal(null);
        showToast('Updated', 'Changes saved', 'success');
    };

    const deadlineDayItems = deadlineDayModalDate ? deadlines.filter((d) => d.date === deadlineDayModalDate) : [];
    const suggestedFlowBreakSecs = Math.max(60, Math.round(flowFocusSeconds / 5));

    const timerDisplayText =
        timerType === 'timer'
            ? formatClockTime(timerSeconds)
            : timerType === 'stopwatch'
              ? formatClockTime(stopwatchSeconds)
              : flowPhase === 'break'
                ? formatClockTime(flowBreakSeconds)
                : formatClockTime(flowFocusSeconds);

    const timerModeLabel =
        timerType === 'timer'
            ? `focus time · ${formatClockTime(currentTimerDuration)}`
            : timerType === 'stopwatch'
              ? timerRunning
                  ? 'stopwatch · running'
                  : timerPaused
                    ? 'stopwatch · paused'
                    : 'stopwatch · ready'
              : flowPhase === 'break'
                ? 'flowmodoro · proportional break (1/5)'
                : `flowmodoro · suggested break ${formatDuration(suggestedFlowBreakSecs)}`;

    // Live progress ratio (0..1) for the circular SVG Pomodoro / Stopwatch / Flowmodoro ring
    const autumnRingRadius = 88;
    const autumnRingCircumference = 2 * Math.PI * autumnRingRadius;
    const autumnArcSpan = autumnRingCircumference * 0.78; // 280° horseshoe arc leaving bottom opening for buttons
    const autumnProgressRatio =
        timerType === 'timer'
            ? currentTimerDuration > 0
                ? Math.max(0, Math.min(1, timerSeconds / currentTimerDuration))
                : 0
            : timerType === 'stopwatch'
              ? stopwatchSeconds === 0
                  ? 0
                  : stopwatchSeconds % 60 === 0 && !timerRunning
                    ? 1
                    : (stopwatchSeconds % 60) / 60
              : flowPhase === 'break'
                ? flowBreakTotalSeconds > 0
                    ? Math.max(0, Math.min(1, flowBreakSeconds / flowBreakTotalSeconds))
                    : 0
                : flowFocusSeconds === 0
                  ? 0
                  : flowFocusSeconds % 60 === 0 && !timerRunning
                    ? 1
                    : (flowFocusSeconds % 60) / 60;
    const autumnFilledArc = autumnArcSpan * autumnProgressRatio;

    const autumnTimerSubLabel =
        timerType === 'timer'
            ? 'Focus Time'
            : timerType === 'stopwatch'
              ? 'Stopwatch'
              : flowPhase === 'break'
                ? 'Flow Break'
                : 'Flow Focus';

    return (
        <>
            {isAutumnTheme ? (
                <AutumnHomeBento
                    theme={theme}
                    navigate={navigate}
                    isAuthenticated={isAuthenticated}
                    showToast={showToast}
                    openConfirm={openConfirm}
                    setupCards={setupCards}
                    setDismissedSetupCards={setDismissedSetupCards}
                    quickAccessItems={QUICK_ACCESS_ITEMS}
                    timerType={timerType}
                    switchTimerType={switchTimerType}
                    focusSubject={focusSubject}
                    setFocusSubject={setFocusSubject}
                    currentPreset={currentPreset}
                    setTimerPreset={setTimerPreset}
                    currentTimerDuration={currentTimerDuration}
                    timerSeconds={timerSeconds}
                    stopwatchSeconds={stopwatchSeconds}
                    timerRunning={timerRunning}
                    timerPaused={timerPaused}
                    startTimer={startTimer}
                    pauseTimer={pauseTimer}
                    resetTimer={resetTimer}
                    endCurrentSession={endCurrentSession}
                    recordLap={recordLap}
                    laps={laps}
                    flowPhase={flowPhase}
                    flowFocusSeconds={flowFocusSeconds}
                    flowBreakSeconds={flowBreakSeconds}
                    flowBreakTotalSeconds={flowBreakTotalSeconds}
                    suggestedFlowBreakSecs={suggestedFlowBreakSecs}
                    startFlowBreak={startFlowBreak}
                    skipFlowBreak={skipFlowBreak}
                    customHours={customHours}
                    setCustomHours={setCustomHours}
                    customMinutes={customMinutes}
                    setCustomMinutes={setCustomMinutes}
                    customSeconds={customSeconds}
                    setCustomSeconds={setCustomSeconds}
                    setCustomTimer={setCustomTimer}
                    swHours={swHours}
                    setSwHours={setSwHours}
                    swMinutes={swMinutes}
                    setSwMinutes={setSwMinutes}
                    swSeconds={swSeconds}
                    setSwSeconds={setSwSeconds}
                    setStopwatchStart={setStopwatchStart}
                    timerDisplayText={timerDisplayText}
                    autumnRingRadius={autumnRingRadius}
                    autumnRingCircumference={autumnRingCircumference}
                    autumnArcSpan={autumnArcSpan}
                    autumnProgressRatio={autumnProgressRatio}
                    autumnFilledArc={autumnFilledArc}
                    autumnTimerSubLabel={autumnTimerSubLabel}
                    timerHistory={timerHistory}
                    setTimerHistory={setTimerHistory}
                    setTimerCalendarOpen={setTimerCalendarOpen}
                    goals={goals}
                    incompleteGoals={incompleteGoals}
                    goalsPercent={goalsPercent}
                    goalsCompletedCount={goalsCompletedCount}
                    newGoalText={newGoalText}
                    setNewGoalText={setNewGoalText}
                    newGoalCategory={newGoalCategory}
                    setNewGoalCategory={setNewGoalCategory}
                    addGoal={addGoal}
                    toggleGoal={toggleGoal}
                    deleteGoal={deleteGoal}
                    goalPresets={GOAL_PRESETS}
                    tasks={tasks}
                    setTasks={setTasks}
                    newTaskText={newTaskText}
                    setNewTaskText={setNewTaskText}
                    addTask={addTask}
                    setEditModal={setEditModal}
                    sprintInput={sprintInput}
                    setSprintInput={setSprintInput}
                    sprintMinutes={sprintMinutes}
                    setSprintMinutes={setSprintMinutes}
                    sprintLoading={sprintLoading}
                    sprintError={sprintError}
                    setSprintError={setSprintError}
                    sprintPlan={sprintPlan}
                    handleGenerateSprintPlan={handleGenerateSprintPlan}
                    handleAddSprintStepsToGoals={handleAddSprintStepsToGoals}
                    handleFocusSprintStep={handleFocusSprintStep}
                    moodOptions={MOOD_OPTIONS}
                    selectedMood={selectedMood}
                    setSelectedMood={setSelectedMood}
                    activeMoodObj={activeMoodObj}
                    waterCount={waterCount}
                    handleCupClick={handleCupClick}
                    nextUpcomingDeadline={nextUpcomingDeadline}
                    todayKey={todayKey}
                    monthNames={MONTH_NAMES}
                    calendarMonth={calendarMonth}
                    setCalendarMonth={setCalendarMonth}
                    calendarYear={calendarYear}
                    setCalendarYear={setCalendarYear}
                    deadlineCalendarCells={deadlineCalendarCells}
                    sortedDeadlines={sortedDeadlines}
                    deadlines={deadlines}
                    setDeadlines={setDeadlines}
                    getDeadlineStatus={getDeadlineStatus}
                    getRelativeDayLabel={getRelativeDayLabel}
                    setDeadlineTitleInput={setDeadlineTitleInput}
                    setDeadlineDateInput={setDeadlineDateInput}
                    setDeadlineTypeInput={setDeadlineTypeInput}
                    setDeadlineModalOpen={setDeadlineModalOpen}
                    setDeadlineDayModalDate={setDeadlineDayModalDate}
                    consistencyData={consistencyData}
                    setSelectedActivityDate={setSelectedActivityDate}
                    aiBrief={aiBrief}
                    aiBriefLoading={aiBriefLoading}
                    aiBriefError={aiBriefError}
                    fetchDailyBrief={fetchDailyBrief}
                    examPlan={examPlan}
                    examPlanLoading={examPlanLoading}
                    examPlanError={examPlanError}
                    handleGenerateExamPlan={handleGenerateExamPlan}
                    yearProgress={yearProgress}
                    seasonalQuote={seasonalQuote}
                />
            ) : (
                <>
            {/* Setup Cards */}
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

            {/* Quick Access Top Strip */}
            <div className="quick-access-strip" aria-label="Quick access">
                {QUICK_ACCESS_ITEMS.map((item) => (
                    <button key={item.to} type="button" className="quick-strip-card" onClick={() => navigate(item.to)}>
                        <i className={item.icon} />
                        <div>
                            <strong>{item.title}</strong>
                            <small>{item.subtitle}</small>
                        </div>
                    </button>
                ))}
            </div>

            {/* Main Dashboard Grid */}
            <div className="dashboard-grid">
                {/* COLUMN 1: Cafe Timer -> Daily Goals -> Deadline Dashboard */}
                <div className="col">
                    {/* Enhanced Cafe Timer (Timer + Stopwatch + Flowmodoro + Goal Link) */}
                    <div className={`card${isAutumnTheme ? ' autumn-pomodoro-card' : ''}`}>
                        <h2>
                            {isAutumnTheme ? (
                                <>
                                    <span className="autumn-pomo-tomato" aria-hidden="true">
                                        <CafeIcon name="timer" />
                                    </span>{' '}
                                    Pomodoro
                                </>
                            ) : (
                                <>
                                    <i className="fas fa-clock" /> cafe timer
                                </>
                            )}
                        </h2>
                        <div className="timer-container">
                            <div className="timer-body-split">
                                <div className="timer-main-pane">
                                    {isAutumnTheme ? (
                                        <div className="autumn-pomo-showcase">
                                            <div className="autumn-ring-wrap">
                                                <svg
                                                    className="autumn-ring-svg"
                                                    viewBox="0 0 216 216"
                                                    aria-hidden="true"
                                                >
                                                    <defs>
                                                        <linearGradient id="autumnRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                                            <stop offset="0%" stopColor="#e87a24" />
                                                            <stop offset="55%" stopColor="#cf5012" />
                                                            <stop offset="100%" stopColor="#a83509" />
                                                        </linearGradient>
                                                    </defs>
                                                    {/* Soft peach-cream open-bottom track */}
                                                    <circle
                                                        cx="108"
                                                        cy="108"
                                                        r={autumnRingRadius}
                                                        fill="rgba(255, 249, 242, 0.56)"
                                                        stroke="rgba(218, 168, 128, 0.52)"
                                                        strokeWidth="9"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${autumnArcSpan} ${autumnRingCircumference}`}
                                                        transform="rotate(129.5 108 108)"
                                                    />
                                                    {/* Burnt-orange animated progress arc */}
                                                    <circle
                                                        cx="108"
                                                        cy="108"
                                                        r={autumnRingRadius}
                                                        fill="none"
                                                        stroke="url(#autumnRingGrad)"
                                                        strokeWidth="9.5"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${autumnFilledArc} ${autumnRingCircumference}`}
                                                        transform="rotate(129.5 108 108)"
                                                        style={{ transition: 'stroke-dasharray 0.45s ease' }}
                                                    />
                                                </svg>

                                                <div className="autumn-ring-inner">
                                                    <svg
                                                        className="autumn-ring-leaf"
                                                        viewBox="0 0 64 64"
                                                        aria-hidden="true"
                                                    >
                                                        <defs>
                                                            <linearGradient id="ringLeafGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                                                <stop offset="0%" stopColor="#f39c38" />
                                                                <stop offset="55%" stopColor="#d45614" />
                                                                <stop offset="100%" stopColor="#9e3009" />
                                                            </linearGradient>
                                                        </defs>
                                                        <path
                                                            d="M32 6 L36 20 L46 14 L42 26 L56 26 L45 36 L52 44 L37 43 L34 51 L33 58 L31 58 L30 51 L27 43 L12 44 L19 36 L8 26 L22 26 L18 14 L28 20 Z"
                                                            fill="url(#ringLeafGrad)"
                                                            stroke="#852707"
                                                            strokeWidth="1.2"
                                                            strokeLinejoin="round"
                                                        />
                                                        <path
                                                            d="M32 16 L32 49 M32 32 L21 28 M32 32 L43 28 M32 39 L22 39 M32 39 L42 39"
                                                            stroke="#ffd9a8"
                                                            strokeWidth="1.1"
                                                            strokeLinecap="round"
                                                            opacity="0.7"
                                                        />
                                                    </svg>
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

                                            <div className="autumn-pomo-sub-actions">
                                                {timerType === 'stopwatch' && (
                                                    <button
                                                        className="timer-btn"
                                                        type="button"
                                                        disabled={!timerRunning}
                                                        onClick={recordLap}
                                                    >
                                                        <CafeIcon name="timer" /> lap
                                                    </button>
                                                )}
                                                {timerType === 'flow' && flowPhase === 'focus' && (
                                                    <button
                                                        className="timer-btn flow-break-btn"
                                                        type="button"
                                                        disabled={flowFocusSeconds < 10}
                                                        onClick={startFlowBreak}
                                                    >
                                                        <CafeIcon name="coffee" /> take break ({formatDuration(suggestedFlowBreakSecs)})
                                                    </button>
                                                )}
                                                {timerType === 'flow' && flowPhase === 'break' && (
                                                    <button className="timer-btn" type="button" onClick={skipFlowBreak}>
                                                        <CafeIcon name="skip" /> skip break
                                                    </button>
                                                )}
                                                <button className="timer-btn end-btn" type="button" onClick={endCurrentSession}>
                                                    <CafeIcon name="stop" /> save &amp; end
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="timer-type-toggle">
                                                <button
                                                    className={`timer-type-btn${timerType === 'timer' ? ' active' : ''}`}
                                                    type="button"
                                                    onClick={() => switchTimerType('timer')}
                                                >
                                                    <i className="fas fa-hourglass-half" /> Timer
                                                </button>
                                                <button
                                                    className={`timer-type-btn${timerType === 'flow' ? ' active' : ''}`}
                                                    type="button"
                                                    onClick={() => switchTimerType('flow')}
                                                >
                                                    <i className="fas fa-wave-square" /> Flowmodoro
                                                </button>
                                                <button
                                                    className={`timer-type-btn${timerType === 'stopwatch' ? ' active' : ''}`}
                                                    type="button"
                                                    onClick={() => switchTimerType('stopwatch')}
                                                >
                                                    <i className="fas fa-stopwatch" /> Stopwatch
                                                </button>
                                            </div>

                                            {/* Focus Goal / Subject Linker */}
                                            <div className="timer-focus-link">
                                                <i className="fas fa-crosshairs" />
                                                <input
                                                    type="text"
                                                    placeholder="Focusing on... (e.g., Calculus Ch. 4)"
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
                                                        <option value="">pick a goal...</option>
                                                        {incompleteGoals.map((goal) => (
                                                            <option key={goal.id} value={goal.text}>
                                                                {goal.text}
                                                            </option>
                                                        ))}
                                                    </select>
                                                )}
                                            </div>

                                            {timerType === 'timer' && (
                                                <div className="timer-mode-selector">
                                                    {[25, 50, 60, 90].map((m) => (
                                                        <button
                                                            key={m}
                                                            className={`timer-mode-btn${currentPreset === m ? ' active' : ''}`}
                                                            type="button"
                                                            onClick={() => setTimerPreset(m)}
                                                        >
                                                            {m}m
                                                        </button>
                                                    ))}
                                                    <div className="custom-timer-input">
                                                        <label className="custom-time-field"><input type="number" min={0} max={999} value={customHours} onChange={(e) => setCustomHours(e.target.value)} /><span>h</span></label>
                                                        <label className="custom-time-field"><input type="number" min={0} max={59} value={customMinutes} onChange={(e) => setCustomMinutes(e.target.value)} /><span>m</span></label>
                                                        <label className="custom-time-field"><input type="number" min={0} max={59} value={customSeconds} onChange={(e) => setCustomSeconds(e.target.value)} /><span>s</span></label>
                                                        <button type="button" onClick={setCustomTimer}>Set</button>
                                                    </div>
                                                </div>
                                            )}

                                            {timerType === 'stopwatch' && (
                                                <div className="custom-timer-input" style={{ marginTop: '0.75rem' }}>
                                                    <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)' }}>start at</span>
                                                    <label className="custom-time-field"><input type="number" min={0} max={999} value={swHours} onChange={(e) => setSwHours(e.target.value)} /><span>h</span></label>
                                                    <label className="custom-time-field"><input type="number" min={0} max={59} value={swMinutes} onChange={(e) => setSwMinutes(e.target.value)} /><span>m</span></label>
                                                    <label className="custom-time-field"><input type="number" min={0} max={59} value={swSeconds} onChange={(e) => setSwSeconds(e.target.value)} /><span>s</span></label>
                                                    <button type="button" onClick={setStopwatchStart}>Set</button>
                                                </div>
                                            )}

                                            {timerType === 'flow' && (
                                                <p className="flow-hint">
                                                    {flowPhase === 'focus'
                                                        ? 'Work freely while in flow — press Take Break anytime for a 1/5 proportional break.'
                                                        : 'Enjoy your earned rest! Skip anytime if you feel refreshed early.'}
                                                </p>
                                            )}

                                            <span id="timer-mode">{timerModeLabel}</span>
                                            <div className="timer-display">{timerDisplayText}</div>

                                            <div className="timer-buttons">
                                                <button className="timer-btn primary" type="button" disabled={timerRunning} onClick={startTimer}><CafeIcon name="play" /> start</button>
                                                <button className="timer-btn" type="button" disabled={!timerRunning} onClick={pauseTimer}><CafeIcon name="pause" /> pause</button>
                                                <button className="timer-btn" type="button" onClick={resetTimer}>↺ reset</button>
                                                {timerType === 'stopwatch' && (
                                                    <button className="timer-btn" type="button" disabled={!timerRunning} onClick={recordLap}><CafeIcon name="timer" /> lap</button>
                                                )}
                                                {timerType === 'flow' && flowPhase === 'focus' && (
                                                    <button className="timer-btn flow-break-btn" type="button" disabled={flowFocusSeconds < 10} onClick={startFlowBreak}>
                                                        <CafeIcon name="coffee" /> take break
                                                    </button>
                                                )}
                                                {timerType === 'flow' && flowPhase === 'break' && (
                                                    <button className="timer-btn" type="button" onClick={skipFlowBreak}><CafeIcon name="skip" /> skip break</button>
                                                )}
                                                <button className="timer-btn end-btn" type="button" onClick={endCurrentSession}><CafeIcon name="stop" /> end</button>
                                            </div>
                                        </>
                                    )}
                                </div>

                                <div className="timer-side-pane">
                                    {isAutumnTheme && (
                                        <div className="autumn-pomo-settings-box">
                                            <div className="timer-type-toggle">
                                                <button
                                                    className={`timer-type-btn${timerType === 'timer' ? ' active' : ''}`}
                                                    type="button"
                                                    onClick={() => switchTimerType('timer')}
                                                >
                                                    Timer
                                                </button>
                                                <button
                                                    className={`timer-type-btn${timerType === 'flow' ? ' active' : ''}`}
                                                    type="button"
                                                    onClick={() => switchTimerType('flow')}
                                                >
                                                    Flow
                                                </button>
                                                <button
                                                    className={`timer-type-btn${timerType === 'stopwatch' ? ' active' : ''}`}
                                                    type="button"
                                                    onClick={() => switchTimerType('stopwatch')}
                                                >
                                                    Stopwatch
                                                </button>
                                            </div>

                                            <div className="timer-focus-link">
                                                <i className="fas fa-crosshairs" />
                                                <input
                                                    type="text"
                                                    placeholder="Focusing on..."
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
                                                        <option value="">goal...</option>
                                                        {incompleteGoals.map((goal) => (
                                                            <option key={goal.id} value={goal.text}>
                                                                {goal.text}
                                                            </option>
                                                        ))}
                                                    </select>
                                                )}
                                            </div>

                                            {timerType === 'timer' && (
                                                <div className="timer-mode-selector">
                                                    {[25, 50, 60, 90].map((m) => (
                                                        <button
                                                            key={m}
                                                            className={`timer-mode-btn${currentPreset === m ? ' active' : ''}`}
                                                            type="button"
                                                            onClick={() => setTimerPreset(m)}
                                                        >
                                                            {m}m
                                                        </button>
                                                    ))}
                                                    <div className="custom-timer-input">
                                                        <label className="custom-time-field"><input type="number" min={0} max={999} value={customHours} onChange={(e) => setCustomHours(e.target.value)} /><span>h</span></label>
                                                        <label className="custom-time-field"><input type="number" min={0} max={59} value={customMinutes} onChange={(e) => setCustomMinutes(e.target.value)} /><span>m</span></label>
                                                        <label className="custom-time-field"><input type="number" min={0} max={59} value={customSeconds} onChange={(e) => setCustomSeconds(e.target.value)} /><span>s</span></label>
                                                        <button type="button" onClick={setCustomTimer}>Set</button>
                                                    </div>
                                                </div>
                                            )}

                                            {timerType === 'stopwatch' && (
                                                <div className="custom-timer-input" style={{ marginTop: '0.4rem' }}>
                                                    <label className="custom-time-field"><input type="number" min={0} max={999} value={swHours} onChange={(e) => setSwHours(e.target.value)} /><span>h</span></label>
                                                    <label className="custom-time-field"><input type="number" min={0} max={59} value={swMinutes} onChange={(e) => setSwMinutes(e.target.value)} /><span>m</span></label>
                                                    <label className="custom-time-field"><input type="number" min={0} max={59} value={swSeconds} onChange={(e) => setSwSeconds(e.target.value)} /><span>s</span></label>
                                                    <button type="button" onClick={setStopwatchStart}>Set</button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <div className="timer-side-top">
                                        <button className="show-calendar-btn" type="button" onClick={() => setTimerCalendarOpen(true)}>
                                            <i className="fas fa-calendar-alt" /> Activity Calendar
                                        </button>
                                    </div>

                                    {timerType === 'stopwatch' && (
                                        <div className="timer-side-block">
                                            <div className="timer-history-header" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
                                                <span><i className="fas fa-flag-checkered" /> laps</span>
                                                <span>{laps.length}</span>
                                            </div>
                                            <div className="stopwatch-laps">
                                                {laps.length === 0 ? (
                                                    <div className="lap-item"><span>No laps recorded yet</span></div>
                                                ) : (
                                                    laps.map((lap) => (
                                                        <div key={lap.number} className="lap-item">
                                                            <span className="lap-number">Lap {lap.number}</span>
                                                            <span>+{formatClockTime(lap.splitSeconds)}</span>
                                                            <span>{formatClockTime(lap.totalSeconds)}</span>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    <div className="timer-side-block timer-history-block">
                                        <div className="timer-history-header" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
                                            <span><i className="fas fa-history" /> recent sessions</span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    timerHistory.length > 0 &&
                                                    openConfirm({
                                                        title: 'Clear History',
                                                        message: 'Clear recent timer history?',
                                                        confirmText: 'Clear',
                                                        onConfirm: () => setTimerHistory([]),
                                                    })
                                                }
                                            >
                                                clear
                                            </button>
                                        </div>
                                        <div className="timer-history">
                                            {timerHistory.length === 0 ? (
                                                <div className="history-item"><span>No completed sessions yet</span></div>
                                            ) : (
                                                timerHistory.map((item) => (
                                                    <div key={item.id} className="history-item">
                                                        <span className="history-type">{item.type}</span>
                                                        <span>{formatDuration(item.durationSeconds)}</span>
                                                        <span>{item.time}</span>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Daily Goals */}
                    <div className="card">
                        <h2><i className="fas fa-bullseye" /> daily goals</h2>
                        <div className="goals-stats">
                            <div className="stat-item">
                                <span className="stat-label">today&apos;s progress</span>
                                <span className="stat-value">{goalsPercent}%</span>
                            </div>
                            <div className="stat-item">
                                <span className="stat-label">completed</span>
                                <span className="stat-value">{goalsCompletedCount}/{goals.length}</span>
                            </div>
                        </div>
                        <div className="goals-progress-container">
                            <div className="goals-progress-bar" style={{ width: `${goalsPercent}%` }} />
                        </div>
                        <div className="goals-list">
                            {goals.length === 0 ? (
                                <div className="goals-empty">
                                    <i className="fas fa-bullseye" />
                                    <p style={{ fontWeight: 500, marginBottom: '0.25rem' }}>no daily goals yet</p>
                                    <p style={{ fontSize: '0.8rem' }}>add a goal below or pick a quick preset</p>
                                </div>
                            ) : (
                                goals.map((goal, idx) => (
                                    <div key={goal.id || idx} className={`goal-item${goal.completed ? ' completed' : ''}`}>
                                        <input type="checkbox" className="goal-checkbox" checked={Boolean(goal.completed)} onChange={() => toggleGoal(idx)} />
                                        <div className="goal-content">
                                            <span className="goal-text">{goal.text}</span>
                                            <span className="goal-category-badge">{goal.category || 'study'}</span>
                                        </div>
                                        <div className="goal-actions">
                                            {!goal.completed && (
                                                <button
                                                    className="goal-edit"
                                                    type="button"
                                                    title="Focus timer on this goal"
                                                    onClick={() => {
                                                        setFocusSubject(goal.text);
                                                        showToast('Timer linked', `Focusing on "${goal.text}"`, 'info');
                                                    }}
                                                >
                                                    <i className="fas fa-play" />
                                                </button>
                                            )}
                                            <button className="goal-edit" type="button" onClick={() => setEditModal({ type: 'goal', target: idx, title: 'Edit Goal', value: goal.text })}><i className="fas fa-pen" /></button>
                                            <button className="goal-delete" type="button" onClick={() => deleteGoal(idx)}><i className="fas fa-trash" /></button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                        <div className="goals-input-group">
                            <input type="text" id="new-goal-input" placeholder="write a daily goal..." maxLength={100} value={newGoalText} onChange={(e) => setNewGoalText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGoal()} />
                            <select id="goal-category-select" value={newGoalCategory} onChange={(e) => setNewGoalCategory(e.target.value)}>
                                <option value="study">study</option>
                                <option value="health">health</option>
                                <option value="productivity">productivity</option>
                                <option value="personal">personal</option>
                            </select>
                            <button className="add-goal-btn" type="button" onClick={() => addGoal()}><i className="fas fa-plus" /></button>
                        </div>
                        <div className="goal-presets">
                            <span className="preset-label">quick add:</span>
                            {GOAL_PRESETS.map((p) => (
                                <button key={p.text} className="preset-goal" type="button" onClick={() => addGoal(p.text, p.category)}>
                                    <CafeIcon name={p.icon} /> {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* AI Study Sprint & Task Breakdown Coach (balances Column 1 with Column 2!) */}
                    <div className="card ai-sprint-card">
                        <h2><i className="fas fa-wand-magic-sparkles" /> ai study sprint coach</h2>
                        <p className="ai-sprint-sub">
                            Feeling stuck on a big chapter or assignment? Split it into bite-sized focus sprints and launch straight into your timer.
                        </p>
                        <div className="ai-sprint-form">
                            <input
                                type="text"
                                placeholder="e.g., Finish Organic Chemistry Ch. 5 & practice problems..."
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
                                <option value="120">2 hrs</option>
                            </select>
                            <button
                                type="button"
                                className="ai-sprint-go-btn"
                                disabled={sprintLoading}
                                onClick={() => handleGenerateSprintPlan()}
                            >
                                <i className={`fas ${sprintLoading ? 'fa-spinner fa-spin' : 'fa-bolt'}`} />{' '}
                                {sprintLoading ? 'Splitting...' : 'Break Down'}
                            </button>
                        </div>

                        {(incompleteGoals.length > 0 || nextUpcomingDeadline) && (
                            <div className="ai-sprint-chips">
                                <span>Quick fill:</span>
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

                        {sprintError && <p className="ai-brief-error">{sprintError}</p>}

                        {sprintPlan ? (
                            <div className="ai-sprint-result">
                                <div className="ai-sprint-result-head">
                                    <div>
                                        <strong>{sprintPlan.taskTitle}</strong>
                                        <p>{sprintPlan.coachingTip}</p>
                                    </div>
                                    <button
                                        type="button"
                                        className="ai-brief-btn"
                                        onClick={handleAddSprintStepsToGoals}
                                    >
                                        <i className="fas fa-plus" /> Add all to Goals
                                    </button>
                                </div>
                                <div className="ai-sprint-steps">
                                    {sprintPlan.steps.map((step, idx) => (
                                        <div key={idx} className="ai-sprint-step-row">
                                            <span className="ai-sprint-step-num">{idx + 1}</span>
                                            <div className="ai-sprint-step-copy">
                                                <strong>{step.text}</strong>
                                                <small>{step.minutes} min · {step.category}</small>
                                            </div>
                                            <button
                                                type="button"
                                                className="ai-sprint-focus-btn"
                                                title="Load into Cafe Timer"
                                                onClick={() => handleFocusSprintStep(step)}
                                            >
                                                <i className="fas fa-play" /> Focus
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="ai-sprint-empty-grid">
                                <div>
                                    <i className="fas fa-layer-group" />
                                    <strong>Micro-steps</strong>
                                    <span>Turns vague goals into clear 15–30m blocks.</span>
                                </div>
                                <div>
                                    <i className="fas fa-stopwatch" />
                                    <strong>1-click timer</strong>
                                    <span>Loads Step 1 directly into your Cafe Timer.</span>
                                </div>
                                <div>
                                    <i className="fas fa-check-double" />
                                    <strong>Goal sync</strong>
                                    <span>Push every step into today&apos;s Daily Goals list.</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* COLUMN 2: Cafe Mood -> Hydration -> Cafe Quests -> Study Consistency & Exam Countdown */}
                <div className="col">
                    {/* Cafe Mood (Top of Column 2) */}
                    <div className="card">
                        <h2><i className="far fa-smile" /> cafe mood</h2>
                        <div className="mood-grid">
                            {MOOD_OPTIONS.map((mood) => (
                                <div key={mood.id} className={`mood-card${selectedMood === mood.id ? ' active' : ''}`} onClick={() => setSelectedMood(mood.id)}>
                                    <div className="mood-emoji">
                                        <CafeIcon name={mood.icon} />
                                    </div>
                                    <div>{mood.label}</div>
                                </div>
                            ))}
                        </div>
                        <div className="mood-quote">{activeMoodObj.quote}</div>
                        {(selectedMood === 'tired' || selectedMood === 'stressed') && (
                            <button
                                type="button"
                                className="mood-mental-link"
                                onClick={() => navigate('/mental-health')}
                            >
                                <i className="fas fa-lungs" />
                                <span>Need a 1-minute reset? Open 4-6 Breathing &amp; Check-in →</span>
                            </button>
                        )}
                    </div>

                    {/* Synced Hydration */}
                    <div className="card">
                        <h2><i className="fas fa-tint" /> hydration</h2>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                            <span><CafeIcon name="coffee" /> cafe water</span>
                            <span id="water-count" style={{ fontWeight: 700 }}>{waterCount}/8 cups</span>
                        </div>
                        <div className="water-cups">
                            {Array.from({ length: 8 }, (_, idx) => (
                                <div
                                    key={idx}
                                    className={`water-cup${idx < waterCount ? ' filled' : ''}`}
                                    role="button"
                                    tabIndex={0}
                                    aria-label={`Cup ${idx + 1} of 8`}
                                    onClick={() => handleCupClick(idx)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            handleCupClick(idx);
                                        }
                                    }}
                                />
                            ))}
                        </div>
                        <p className="hydration-sync-note">
                            <i className="fas fa-sync-alt" /> Synced live with Physical Health
                        </p>
                    </div>

                    {/* Cafe Quests */}
                    <div className="card">
                        <h2><i className="fas fa-scroll" /> cafe quests</h2>
                        <div className="task-list">
                            {tasks.length === 0 ? (
                                <div className="empty-quest">
                                    <i className="fas fa-clipboard-list" />
                                    <p style={{ fontWeight: 500, marginBottom: '0.3rem' }}>your quest log is empty</p>
                                    <p style={{ fontSize: '0.8rem' }}>add your first cafe quest</p>
                                </div>
                            ) : (
                                tasks.map((task, idx) => (
                                    <div key={task.id || idx} className="task-item">
                                        <input type="checkbox" className="task-checkbox" checked={Boolean(task.completed)} onChange={() => setTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, completed: !t.completed } : t)))} />
                                        <span className={`task-text${task.completed ? ' completed' : ''}`}>{task.text}</span>
                                        <div className="task-actions">
                                            <button className="task-edit" type="button" onClick={() => setEditModal({ type: 'task', target: idx, title: 'Edit Quest', value: task.text })}><i className="fas fa-pen" /></button>
                                            <button className="delete-task" type="button" onClick={() => openConfirm({ title: 'Delete Quest', message: `Delete "${task.text}"?`, onConfirm: () => setTasks((prev) => prev.filter((_, i) => i !== idx)) })}><i className="fas fa-trash" /></button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.8rem' }}>
                            <input type="text" placeholder="write a quest..." value={newTaskText} onChange={(e) => setNewTaskText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTask()} style={{ flex: 1, padding: '0.8rem 1rem', borderRadius: '50px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                            <button type="button" onClick={addTask} style={{ background: 'var(--accent-dark)', color: 'white', border: 'none', width: '48px', height: '48px', borderRadius: '50%', cursor: 'pointer' }}><i className="fas fa-plus" /></button>
                        </div>
                    </div>

                    {/* Next Exam / Deadline Countdown (keeps Column 2 equal height with Column 1) */}
                    <div className="card">
                        <h2><i className="fas fa-hourglass-half" /> next exam countdown</h2>
                        <div className="exam-countdown-box" style={{ marginBottom: 0 }}>
                            {nextUpcomingDeadline ? (
                                <>
                                    <div className="exam-countdown-top">
                                        <span className={`exam-type-pill ${nextUpcomingDeadline.type}`}>
                                            {nextUpcomingDeadline.meta.emoji} {nextUpcomingDeadline.meta.label}
                                        </span>
                                        <span className="exam-days-badge">
                                            {nextUpcomingDeadline.daysLeft === 0
                                                ? 'Due today'
                                                : nextUpcomingDeadline.daysLeft === 1
                                                  ? '1 day left'
                                                  : `${nextUpcomingDeadline.daysLeft} days left`}
                                        </span>
                                    </div>
                                    <div className="exam-countdown-title">{nextUpcomingDeadline.title}</div>
                                    <div className="exam-countdown-date">
                                        <i className="far fa-calendar-alt" /> {nextUpcomingDeadline.date}
                                    </div>
                                </>
                            ) : (
                                <div className="exam-countdown-empty">
                                    <div>
                                        <strong>No upcoming exams tracked yet</strong>
                                        <span>Add your next exam or deadline to see a live countdown here.</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="add-deadline-btn"
                                        onClick={() => {
                                            setDeadlineTitleInput('');
                                            setDeadlineDateInput(todayKey);
                                            setDeadlineTypeInput('exam');
                                            setDeadlineModalOpen(true);
                                        }}
                                    >
                                        <i className="fas fa-plus" /> add
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Full-Width Gemini Daily Brief Band (Study Consistency heatmap removed — Activity Calendar covers session timing) */}
            <section className="consistency-full-band" style={{ gridTemplateColumns: '1fr' }}>
                <div className="consistency-band-right">
                    <div className="ai-brief-box full-height">
                        <div className="ai-brief-head">
                            <span>
                                <i className="fas fa-wand-magic-sparkles" /> Gemini Daily Study Brief
                            </span>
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
                                <p className="ai-brief-placeholder">
                                    {isAuthenticated
                                        ? 'Click Generate for 3 calm, tailored study tips based on your deadlines, goals, and attendance.'
                                        : 'Sign in with a Study Cafe account to unlock live Gemini daily insights.'}
                                </p>
                            )
                        )}
                    </div>
                </div>
            </section>

            {/* Full-Width Balanced Deadline Dashboard Band (Calendar Left | Upcoming + Year Progress Right) */}
            <section className="deadline-full-band">
                <div className="deadline-band-left">
                    <h2><i className="fas fa-calendar-alt" /> deadline dashboard · <span>{calendarYear}</span></h2>
                    <div className="calendar-nav">
                        <button className="calendar-nav-btn" type="button" onClick={() => { if (calendarMonth === 0) { setCalendarMonth(11); setCalendarYear((y) => y - 1); } else setCalendarMonth((m) => m - 1); }}><i className="fas fa-chevron-left" /></button>
                        <span className="current-month">{MONTH_NAMES[calendarMonth]} {calendarYear}</span>
                        <button className="calendar-nav-btn" type="button" onClick={() => { if (calendarMonth === 11) { setCalendarMonth(0); setCalendarYear((y) => y + 1); } else setCalendarMonth((m) => m + 1); }}><i className="fas fa-chevron-right" /></button>
                        <button className="calendar-today-btn" type="button" onClick={() => { const d = new Date(); setCalendarMonth(d.getMonth()); setCalendarYear(d.getFullYear()); }}><i className="fas fa-calendar-check" /> today</button>
                    </div>

                    <div className="calendar-grid">
                        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="calendar-weekday">{d}</div>)}
                        {deadlineCalendarCells.map((cell) => (
                            <div
                                key={cell.dateKey}
                                className={`calendar-day${cell.dateKey === todayKey ? ' today' : ''}${cell.deadlines.length ? ' has-deadline' : ''}${cell.otherMonth ? ' other-month' : ''}`}
                                onClick={() => setDeadlineDayModalDate(cell.dateKey)}
                            >
                                <span className="day-number">{cell.dayNumber}</span>
                                {cell.deadlines.length > 0 && (
                                    <>
                                        <div className="deadline-indicator">
                                            {cell.deadlines.slice(0, 4).map((d) => <span key={d.id} className={`deadline-dot ${d.type}`} />)}
                                        </div>
                                        {cell.deadlines.length > 1 && <span className="deadline-count">{cell.deadlines.length}</span>}
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                <div className="deadline-band-right">
                    <div className="deadlines-header">
                        <h3><i className="fas fa-clock" /> upcoming deadlines</h3>
                        <button className="add-deadline-btn" type="button" onClick={() => { setDeadlineTitleInput(''); setDeadlineDateInput(todayKey); setDeadlineTypeInput('exam'); setDeadlineModalOpen(true); }}><i className="fas fa-plus" /> add</button>
                    </div>

                    <div className="deadlines-list">
                        {sortedDeadlines.length === 0 ? (
                            <div className="no-activity-message">No deadlines added yet · click add to track one</div>
                        ) : (
                            sortedDeadlines.map((item) => {
                                const status = getDeadlineStatus(item, todayKey);
                                const meta = DEADLINE_TYPE_META[item.type] || DEADLINE_TYPE_META.personal;
                                return (
                                    <div key={item.id} className={`deadline-item ${status}`}>
                                        <div className={`deadline-icon ${item.type}`}><i className={meta.icon} /></div>
                                        <div className="deadline-content">
                                            <div className="deadline-title">{item.title}</div>
                                            <div className="deadline-meta">
                                                <span><i className="far fa-calendar" /> {item.date}</span>
                                                <span><i className="far fa-clock" /> {getRelativeDayLabel(item.date, todayKey)}</span>
                                                <span className={`deadline-status ${status}`}>{status}</span>
                                            </div>
                                        </div>
                                        <div className="deadline-actions">
                                            <button className={`deadline-complete-btn${item.completed ? ' completed' : ''}`} type="button" onClick={() => setDeadlines((prev) => prev.map((d) => (d.id === item.id ? { ...d, completed: !d.completed } : d)))}><i className="fas fa-check" /></button>
                                            <button className="deadline-action-btn edit" type="button" onClick={() => setEditModal({ type: 'deadline', target: item.id, title: 'Edit Deadline', value: item.title })}><i className="fas fa-pen" /></button>
                                            <button className="deadline-action-btn delete" type="button" onClick={() => openConfirm({ title: 'Delete Deadline', message: `Delete "${item.title}"?`, onConfirm: () => setDeadlines((prev) => prev.filter((d) => d.id !== item.id)) })}><i className="fas fa-trash" /></button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="year-progress">
                        <div className="progress-header">
                            <span><i className="fas fa-chart-line" /> year progress</span>
                            <span>{yearProgress.percent}%</span>
                        </div>
                        <div className="progress-bar-container"><div className="progress-bar" style={{ width: `${yearProgress.percent}%` }} /></div>
                        <div className="progress-stats">
                            <span>{yearProgress.elapsed} days gone</span>
                            <span>{yearProgress.remaining} days left</span>
                        </div>
                    </div>

                    {/* AI Exam Revision Roadmap inside Deadline Band */}
                    <div className="ai-exam-plan-box">
                        <div className="ai-brief-head">
                            <span>
                                <i className="fas fa-route" /> AI Exam Revision Plan
                            </span>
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
                                      ? `Plan "${nextUpcomingDeadline.title.slice(0, 18)}"`
                                      : 'Add a deadline first'}
                            </button>
                        </div>
                        {examPlanError && <p className="ai-brief-error">{examPlanError}</p>}
                        {examPlan ? (
                            <div className="ai-exam-milestones">
                                <p className="ai-exam-strategy">{examPlan.strategy}</p>
                                {examPlan.milestones.map((m, idx) => (
                                    <div key={idx} className="ai-exam-row">
                                        <span className="ai-exam-day">{m.dayLabel}</span>
                                        <span className="ai-exam-focus">{m.focus}</span>
                                        <small>{m.duration}</small>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="ai-brief-placeholder">
                                {nextUpcomingDeadline
                                    ? `Build a step-by-step countdown roadmap for ${nextUpcomingDeadline.title} (${nextUpcomingDeadline.daysLeft}d left).`
                                    : 'Add an exam or assignment deadline to unlock an AI countdown revision plan.'}
                            </p>
                        )}
                    </div>

                    <div className="seasonal-quote">
                        <i className={seasonalQuote.icon} />
                        <span>{seasonalQuote.text}</span>
                    </div>
                </div>
            </section>
                </>
            )}

            {/* Water Reminder */}
            {showWaterReminder && (
                <div className="water-reminder-toast" onClick={() => setShowWaterReminder(false)}>
                    <i className="fas fa-mug-hot" />
                    <div>
                        <p style={{ fontWeight: 600 }}><CafeIcon name="coffee" /> time to hydrate</p>
                        <p style={{ fontSize: '0.8rem' }}>you&apos;ve been studying — take a sip</p>
                    </div>
                </div>
            )}

            {/* Add Deadline Modal */}
            {deadlineModalOpen && (
                <div className="home-modal-overlay" onClick={(e) => e.target === e.currentTarget && setDeadlineModalOpen(false)}>
                    <div className="home-modal-card">
                        <div className="home-modal-header">
                            <h3><i className="fas fa-plus-circle" style={{ color: 'var(--accent-dark)' }} /> Add Deadline</h3>
                            <button type="button" className="home-modal-close" onClick={() => setDeadlineModalOpen(false)}>&times;</button>
                        </div>
                        <div className="home-form-group">
                            <label><i className="fas fa-heading" /> Title</label>
                            <input type="text" placeholder="e.g., Final exam" value={deadlineTitleInput} onChange={(e) => setDeadlineTitleInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveDeadline()} />
                        </div>
                        <div className="home-form-group">
                            <label><i className="fas fa-calendar-day" /> Date</label>
                            <input type="date" value={deadlineDateInput} onChange={(e) => setDeadlineDateInput(e.target.value)} />
                        </div>
                        <div className="home-form-group">
                            <label><i className="fas fa-layer-group" /> Type</label>
                            <select value={deadlineTypeInput} onChange={(e) => setDeadlineTypeInput(e.target.value)}>
                                <option value="exam">Exam</option>
                                <option value="assignment">Assignment</option>
                                <option value="project">Project</option>
                                <option value="personal">Personal</option>
                            </select>
                        </div>
                        <div className="home-modal-footer">
                            <button type="button" className="modal-cancel-btn" onClick={() => setDeadlineModalOpen(false)}>Cancel</button>
                            <button type="button" className="modal-save-btn" onClick={saveDeadline}>Add Deadline</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Deadline Day Modal */}
            {deadlineDayModalDate && (
                <div className="home-modal-overlay" onClick={(e) => e.target === e.currentTarget && setDeadlineDayModalDate(null)}>
                    <div className="home-modal-card">
                        <div className="home-modal-header">
                            <h3><i className="fas fa-calendar-day" style={{ color: 'var(--accent-dark)' }} /> {deadlineDayModalDate}</h3>
                            <button type="button" className="home-modal-close" onClick={() => setDeadlineDayModalDate(null)}>&times;</button>
                        </div>
                        {deadlineDayItems.length === 0 ? (
                            <div className="no-activity-message">No deadlines scheduled for this day</div>
                        ) : (
                            deadlineDayItems.map((item) => {
                                const status = getDeadlineStatus(item, todayKey);
                                const meta = DEADLINE_TYPE_META[item.type] || DEADLINE_TYPE_META.personal;
                                return (
                                    <div key={item.id} className={`deadline-day-item ${status}`}>
                                        <div className="deadline-day-emoji">{meta.emoji}</div>
                                        <div>
                                            <div className="deadline-day-title">{item.title}</div>
                                            <div className="deadline-day-status"><span>{meta.label}</span><span>· {status}</span></div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                        <div className="home-modal-footer">
                            <button type="button" className="modal-cancel-btn" onClick={() => { const d = deadlineDayModalDate; setDeadlineDayModalDate(null); setDeadlineTitleInput(''); setDeadlineDateInput(d); setDeadlineModalOpen(true); }}>+ Add on this day</button>
                            <button type="button" className="modal-save-btn" onClick={() => setDeadlineDayModalDate(null)}>OK</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Modal */}
            {editModal && (
                <div className="home-modal-overlay" onClick={(e) => e.target === e.currentTarget && setEditModal(null)}>
                    <div className="home-modal-card">
                        <div className="home-modal-header">
                            <h3><i className="fas fa-edit" style={{ color: 'var(--accent-dark)' }} /> {editModal.title}</h3>
                            <button type="button" className="home-modal-close" onClick={() => setEditModal(null)}>&times;</button>
                        </div>
                        <div className="home-form-group">
                            <label><i className="fas fa-pencil-alt" /> Edit Text</label>
                            <input type="text" value={editModal.value} onChange={(e) => setEditModal((p) => (p ? { ...p, value: e.target.value } : null))} onKeyDown={(e) => e.key === 'Enter' && saveEditModal()} />
                        </div>
                        <div className="home-modal-footer">
                            <button type="button" className="modal-cancel-btn" onClick={() => setEditModal(null)}>Cancel</button>
                            <button type="button" className="modal-save-btn" onClick={saveEditModal}>Save Changes</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Activity Prompt Modal */}
            {pendingSession && (
                <div className="home-modal-overlay" onClick={(e) => e.target === e.currentTarget && setPendingSession(null)}>
                    <div className="home-modal-card">
                        <div className="home-modal-header">
                            <h3><i className="fas fa-clock" style={{ color: 'var(--accent-dark)' }} /> Save Session</h3>
                            <button type="button" className="home-modal-close" onClick={() => setPendingSession(null)}>&times;</button>
                        </div>
                        <div className="activity-prompt-time">{formatClockTime(pendingSession.durationSeconds)}</div>
                        <div className="home-form-group">
                            <label>What were you studying or doing?</label>
                            <input type="text" placeholder="e.g., Organic Chemistry, Essay Draft..." maxLength={50} value={activityNameInput} onChange={(e) => setActivityNameInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && savePendingSession()} />
                        </div>
                        <div className="home-modal-footer">
                            <button type="button" className="modal-cancel-btn" onClick={() => setPendingSession(null)}>Discard</button>
                            <button type="button" className="modal-save-btn" onClick={savePendingSession}>Save</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Activity Calendar Modal */}
            {timerCalendarOpen && (
                <div className="home-modal-overlay" onClick={(e) => e.target === e.currentTarget && setTimerCalendarOpen(false)}>
                    <div className="home-modal-card wide">
                        <div className="home-modal-header">
                            <h2><i className="fas fa-calendar-alt" /> Activity Calendar</h2>
                            <button type="button" className="home-modal-close" onClick={() => setTimerCalendarOpen(false)}>&times;</button>
                        </div>
                        <div className="calendar-nav">
                            <button className="calendar-nav-btn" type="button" onClick={() => { if (timerCalendarMonth === 0) { setTimerCalendarMonth(11); setTimerCalendarYear((y) => y - 1); } else setTimerCalendarMonth((m) => m - 1); }}><i className="fas fa-chevron-left" /></button>
                            <span>{MONTH_NAMES[timerCalendarMonth]} {timerCalendarYear}</span>
                            <button className="calendar-nav-btn" type="button" onClick={() => { if (timerCalendarMonth === 11) { setTimerCalendarMonth(0); setTimerCalendarYear((y) => y + 1); } else setTimerCalendarMonth((m) => m + 1); }}><i className="fas fa-chevron-right" /></button>
                        </div>
                        <div className="activity-calendar-grid">
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="header">{d}</div>)}
                            {timerCalendarCells.map((cell) =>
                                cell.empty ? (
                                    <div key={cell.key} className="calendar-day-cell other-month" />
                                ) : (
                                    <div key={cell.key} className={`calendar-day-cell${cell.hasActivity ? ' has-activity' : ''}${cell.dateKey === selectedActivityDate ? ' selected' : ''}`} onClick={() => setSelectedActivityDate(cell.dateKey)}>
                                        {cell.day}
                                    </div>
                                )
                            )}
                        </div>
                        <div className="day-activity-details">
                            <h4 style={{ marginBottom: '0.6rem' }}>Activities for {selectedActivityDate}</h4>
                            {selectedDayActivityGroups.list.length === 0 ? (
                                <div className="no-activity-message">No activities recorded for this day</div>
                            ) : (
                                <>
                                    {selectedDayActivityGroups.list.map((group) => (
                                        <div key={group.key} className="activity-item">
                                            <span className="activity-name">{group.activity}<small>{group.sessionTypesLabel}</small></span>
                                            <span className="activity-total">{formatDuration(group.totalSeconds)}</span>
                                            <div className="activity-actions">
                                                <button className="activity-action-btn" type="button" onClick={() => { setPendingActivityEdit({ dateStr: selectedActivityDate, activityKey: group.key }); setEditActivityName(group.activity); setEditActivityMinutes(String(Math.max(1, Math.round(group.totalSeconds / 60)))); }}><i className="fas fa-pen" /></button>
                                                <button className="activity-action-btn delete" type="button" onClick={() => openConfirm({ title: 'Delete Activity', message: `Delete ${group.activity} from ${selectedActivityDate}?`, onConfirm: () => setActivitySessions((prev) => prev.filter((s) => !(s.date === selectedActivityDate && getActivityKey(s.activity) === group.key))) })}><i className="fas fa-trash" /></button>
                                            </div>
                                        </div>
                                    ))}
                                    <div className="activity-item" style={{ background: 'var(--accent-medium)', fontWeight: 700 }}>
                                        <span>Total</span>
                                        <span className="activity-total">{formatDuration(selectedDayActivityGroups.totalSeconds)}</span>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Activity Edit Modal */}
            {pendingActivityEdit && (
                <div className="home-modal-overlay" onClick={(e) => e.target === e.currentTarget && setPendingActivityEdit(null)}>
                    <div className="home-modal-card">
                        <div className="home-modal-header">
                            <h3><i className="fas fa-pen" /> Edit Activity</h3>
                            <button type="button" className="home-modal-close" onClick={() => setPendingActivityEdit(null)}>&times;</button>
                        </div>
                        <div className="home-form-group">
                            <label>Activity name</label>
                            <input type="text" maxLength={50} value={editActivityName} onChange={(e) => setEditActivityName(e.target.value)} />
                        </div>
                        <div className="home-form-group">
                            <label>Total minutes</label>
                            <input type="number" min={1} value={editActivityMinutes} onChange={(e) => setEditActivityMinutes(e.target.value)} />
                        </div>
                        <div className="home-modal-footer">
                            <button type="button" className="modal-cancel-btn" onClick={() => setPendingActivityEdit(null)}>Cancel</button>
                            <button type="button" className="modal-save-btn" onClick={saveCalendarActivityEdit}>Save</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
