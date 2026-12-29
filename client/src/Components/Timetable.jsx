import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useCafe } from '../context/useCafe';
import { apiRequest } from '../config/api';
import { getLocalDateKey, safeReadJson, safeWriteJson } from '../context/cafeConstants';
import './Timetable.css';

const PRESET_COLORS = [
    { label: 'clear', value: '' },
    { label: 'amber', value: '#e9a94f' },
    { label: 'sage', value: '#7ba88d' },
    { label: 'rose', value: '#d67895' },
    { label: 'sky', value: '#5596c4' },
    { label: 'lavender', value: '#9c7cc9' },
    { label: 'coral', value: '#e87570' },
];

const TIMETABLE_FONTS = [
    { label: 'Clean Sans', value: "'Inter', sans-serif" },
    { label: 'Cozy Serif', value: "'Playfair Display', serif" },
    { label: 'Handwritten', value: "'Caveat', cursive" },
    { label: 'Pen Script', value: "'Kalam', cursive" },
    { label: 'Cute Print', value: "'Gaegu', cursive" },
];

const INK_SWATCHES = ['#3d1d0c', '#c95114', '#2f6b47', '#2d6499', '#9d3456'];

function createDefaultTimetable(dayType) {
    const days = dayType === 'weekday' ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] : ['Saturday', 'Sunday'];
    const times =
        dayType === 'weekday'
            ? [
                  { start: '9:00 AM', end: '10:30 AM' },
                  { start: '11:00 AM', end: '12:30 PM' },
                  { start: '2:00 PM', end: '3:30 PM' },
                  { start: '5:00 PM', end: '6:30 PM' },
              ]
            : [
                  { start: '10:00 AM', end: '11:30 AM' },
                  { start: '2:00 PM', end: '3:30 PM' },
                  { start: '5:00 PM', end: '6:00 PM' },
              ];
    return {
        days,
        rows: times.map((slot, rowIdx) => ({
            id: `${dayType}-r-${rowIdx}`,
            start: slot.start,
            end: slot.end,
            cells: days.map(() => ({ subject: '', color: '', completed: false })),
        })),
    };
}

function createDefaultRoutine(dayType) {
    if (dayType === 'weekday') {
        return [
            { id: 'wd-1', time: '7:00 AM', endTime: '7:45 AM', task: 'Wake up & morning stretch', completed: false },
            { id: 'wd-2', time: '8:00 AM', endTime: '8:30 AM', task: 'Breakfast & coffee', completed: false },
            { id: 'wd-3', time: '9:00 AM', endTime: '11:00 AM', task: 'Deep focus study block', completed: false },
            { id: 'wd-4', time: '1:00 PM', endTime: '2:00 PM', task: 'Lunch & rest', completed: false },
            { id: 'wd-5', time: '6:00 PM', endTime: '6:45 PM', task: 'Evening walk', completed: false },
            { id: 'wd-6', time: '9:30 PM', endTime: '10:15 PM', task: 'Review notes & wind down', completed: false },
        ];
    }
    return [
        { id: 'we-1', time: '8:30 AM', endTime: '9:15 AM', task: 'Slow morning & breakfast', completed: false },
        { id: 'we-2', time: '10:30 AM', endTime: '12:00 PM', task: 'Weekly review & revision', completed: false },
        { id: 'we-3', time: '1:00 PM', endTime: '2:30 PM', task: 'Lunch with family', completed: false },
        { id: 'we-4', time: '3:00 PM', endTime: '4:30 PM', task: 'Catch up on shows', completed: false },
        { id: 'we-5', time: '6:00 PM', endTime: '6:45 PM', task: 'Evening walk', completed: false },
        { id: 'we-6', time: '9:00 PM', endTime: '9:45 PM', task: 'Relax & journal', completed: false },
    ];
}

function splitTime(str) {
    const clean = String(str || '').trim();
    const meridiems = clean.match(/\b(?:AM|PM)\b/gi) || [];
    const time = clean.replace(/\b(?:AM|PM)\b/gi, '').trim();
    if (!/^\d{1,2}(?::\d{2})?$/.test(time)) {
        return { time: time || '9:00', meridiem: meridiems.at(-1)?.toUpperCase() || 'AM' };
    }
    return { time, meridiem: meridiems.at(-1)?.toUpperCase() || 'AM' };
}

function cleanRoutineTimeInput(value) {
    return String(value || '').replace(/\b(?:AM|PM)\b/gi, '').trim();
}

function parseMinutes(str) {
    const clean = String(str || '').trim();
    const match = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(clean);
    if (!match) return null;
    let h = Number(match[1]);
    const m = Number(match[2] || 0);
    const mer = (match[3] || '').toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
}

function minutesToTimeStr(totalMinutes) {
    const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
    const h24 = Math.floor(wrapped / 60);
    const mins = wrapped % 60;
    const mer = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(mins).padStart(2, '0')} ${mer}`;
}

function shiftTimeString(timeStr, deltaMinutes) {
    const mins = parseMinutes(timeStr);
    if (mins === null) return timeStr;
    return minutesToTimeStr(mins + deltaMinutes);
}

function formatDiff(minutes) {
    if (minutes <= 0) return 'now';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

function analyzeSlots(slots, nowMinutes) {
    const parsed = slots
        .map((s, idx) => {
            const start = parseMinutes(s.start);
            const end = parseMinutes(s.end) ?? (start !== null ? start + 60 : null);
            return { ...s, idx, start, end: end !== null && start !== null && end > start ? end : start !== null ? start + 45 : null };
        })
        .filter((s) => s.title.trim() && s.start !== null)
        .sort((a, b) => a.start - b.start);

    const current = parsed.find((s) => nowMinutes >= s.start && nowMinutes < s.end) || null;
    const next = parsed.find((s) => s.start > nowMinutes) || null;

    let totalMinutes = 0;
    let conflicts = 0;
    let longestGap = 0;
    let gapLabel = 'Plenty of open blocks';

    for (let i = 0; i < parsed.length; i += 1) {
        totalMinutes += Math.max(15, parsed[i].end - parsed[i].start);
        if (i > 0) {
            const diff = parsed[i].start - parsed[i - 1].end;
            if (diff < 0) conflicts += 1;
            else if (diff > longestGap) {
                longestGap = diff;
                gapLabel = `${formatDiff(diff)} free (${minutesToTimeStr(parsed[i - 1].end)} – ${minutesToTimeStr(parsed[i].start)})`;
            }
        }
    }

    const loadPercent = Math.min(100, Math.round((totalMinutes / 480) * 100));
    const completedCount = parsed.filter((s) => s.completed).length;

    return {
        current,
        next,
        totalCount: parsed.length,
        completedCount,
        totalMinutes,
        loadPercent,
        conflicts,
        gapLabel: parsed.length < 2 ? 'Add 2+ timed items to spot gaps' : gapLabel,
        breakSuggestion:
            totalMinutes >= 300
                ? 'Heavy day — add a 15-minute screen-free break every 90 minutes.'
                : totalMinutes >= 150
                  ? 'Balanced pace — stretch & hydrate between blocks.'
                  : 'Light schedule — great for deep focus on 1 priority task.',
    };
}

export default function Timetable() {
    const location = useLocation();
    const { now, isAuthenticated, showToast, openConfirm } = useCafe();
    const isAutumnTheme = true;
    const [autumnSideTab, setAutumnSideTab] = useState('smart'); // 'smart' | 'ai' | 'habits'
    const [timetableExpanded, setTimetableExpanded] = useState(true);
    const [routineExpanded, setRoutineExpanded] = useState(true);

    // Open Plain-Space Typing + Stylus / Pen Handwriting state
    const [ttTool, setTtTool] = useState('type'); // 'type' | 'pen' | 'highlighter' | 'eraser'
    const [ttFont, setTtFont] = useState(() => localStorage.getItem('studyCafeTtFont') || TIMETABLE_FONTS[0].value);
    const [selectedCell, setSelectedCell] = useState({ rowIdx: 0, colIdx: 0 });
    const [inkColor, setInkColor] = useState('#3d1d0c');
    const [inkSize, setInkSize] = useState(3);
    const [weekdayInk, setWeekdayInk] = useState(() => localStorage.getItem('studyCafeTtInk_weekday') || '');
    const [weekendInk, setWeekendInk] = useState(() => localStorage.getItem('studyCafeTtInk_weekend') || '');
    const [canUndoInk, setCanUndoInk] = useState(false);

    const ttContainerRef = useRef(null);
    const ttCanvasRef = useRef(null);
    const inkDrawingRef = useRef(false);
    const inkLastPtRef = useRef(null);
    const inkUndoStackRef = useRef([]);

    const todayKey = getLocalDateKey(now);
    const todayWeekdayName = now.toLocaleDateString('en-US', { weekday: 'long' });
    const isWeekendToday = now.getDay() === 0 || now.getDay() === 6;
    const hydratedScheduleRef = useRef(false);

    const [dayType, setDayType] = useState(() => (isWeekendToday ? 'weekend' : 'weekday'));
    const [activeView, setActiveView] = useState(() =>
        location.hash === '#routine' ? 'routine' : localStorage.getItem('scheduleActiveView') || 'timetable'
    );

    // Timetables
    const [weekdayTable, setWeekdayTable] = useState(() =>
        safeReadJson('weekdayTimetableV2', createDefaultTimetable('weekday'))
    );
    const [weekendTable, setWeekendTable] = useState(() =>
        safeReadJson('weekendTimetableV2', createDefaultTimetable('weekend'))
    );

    // Routines
    const [weekdayRoutine, setWeekdayRoutine] = useState(() =>
        safeReadJson('weekdayRoutine', createDefaultRoutine('weekday'))
    );
    const [weekendRoutine, setWeekendRoutine] = useState(() =>
        safeReadJson('weekendRoutine', createDefaultRoutine('weekend'))
    );

    // Templates
    const [templates, setTemplates] = useState(() => safeReadJson('scheduleTemplates', []));
    const [ttTemplateName, setTtTemplateName] = useState('');
    const [ttSelectedTemplate, setTtSelectedTemplate] = useState('');
    const [rtTemplateName, setRtTemplateName] = useState('');
    const [rtSelectedTemplate, setRtSelectedTemplate] = useState('');

    // Habits
    const [studyHabits, setStudyHabits] = useState(() => safeReadJson('studyHabits', []));
    const [routineHabits, setRoutineHabits] = useState(() => safeReadJson('routineHabits', []));
    const [newStudyHabit, setNewStudyHabit] = useState('');
    const [newRoutineHabit, setNewRoutineHabit] = useState('');

    // Subject Syllabus & Attendance Tracker
    const [subjectsTracker, setSubjectsTracker] = useState(() => {
        const stored = safeReadJson('studyCafeSubjectsTracker', []);
        return Array.isArray(stored) ? stored : [];
    });
    const [newSubjectName, setNewSubjectName] = useState('');
    const [newSubjectChapters, setNewSubjectChapters] = useState('10');
    const [newSubjectTarget, setNewSubjectTarget] = useState('75');

    // Drag state for routine cards
    const [draggedRoutineIndex, setDraggedRoutineIndex] = useState(null);

    // AI Schedule & Study-Block Builder (eliminates vertical empty space under Timetable / Routine)
    const [aiSchedPrompt, setAiSchedPrompt] = useState('');
    const [aiSchedLoading, setAiSchedLoading] = useState(false);
    const [aiSchedError, setAiSchedError] = useState('');
    const [aiSchedPreview, setAiSchedPreview] = useState(null);

    // Sync view with #routine hash navigation without cascading effect renders
    const [lastHash, setLastHash] = useState(location.hash);
    if (location.hash !== lastHash) {
        setLastHash(location.hash);
        if (location.hash === '#routine') {
            setActiveView('routine');
        }
    }

    useEffect(() => {
        localStorage.setItem('scheduleActiveView', activeView);
    }, [activeView]);

    useEffect(() => { safeWriteJson('weekdayTimetableV2', weekdayTable); }, [weekdayTable]);
    useEffect(() => { safeWriteJson('weekendTimetableV2', weekendTable); }, [weekendTable]);
    useEffect(() => { safeWriteJson('weekdayRoutine', weekdayRoutine); }, [weekdayRoutine]);
    useEffect(() => { safeWriteJson('weekendRoutine', weekendRoutine); }, [weekendRoutine]);
    useEffect(() => { safeWriteJson('scheduleTemplates', templates); }, [templates]);
    useEffect(() => { safeWriteJson('studyHabits', studyHabits); }, [studyHabits]);
    useEffect(() => { safeWriteJson('routineHabits', routineHabits); }, [routineHabits]);
    useEffect(() => { safeWriteJson('studyCafeSubjectsTracker', subjectsTracker); }, [subjectsTracker]);

    // Hydrate schedule from MongoDB when authenticated
    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let active = true;
        apiRequest('/schedule').then((res) => {
            if (!active || !res.ok || !res.data?.schedule) return;
            const s = res.data.schedule;
            if (s.weekdayTable?.rows) setWeekdayTable(s.weekdayTable);
            if (s.weekendTable?.rows) setWeekendTable(s.weekendTable);
            if (Array.isArray(s.weekdayRoutine)) setWeekdayRoutine(s.weekdayRoutine);
            if (Array.isArray(s.weekendRoutine)) setWeekendRoutine(s.weekendRoutine);
            if (Array.isArray(s.templates)) setTemplates(s.templates);
            if (Array.isArray(s.studyHabits)) setStudyHabits(s.studyHabits);
            if (Array.isArray(s.routineHabits)) setRoutineHabits(s.routineHabits);
            if (Array.isArray(s.subjectsTracker)) setSubjectsTracker(s.subjectsTracker);
            hydratedScheduleRef.current = true;
        });
        return () => {
            active = false;
        };
    }, [isAuthenticated]);

    // Debounced MongoDB sync for schedule changes
    useEffect(() => {
        if (!isAuthenticated || !hydratedScheduleRef.current) return undefined;
        const timer = window.setTimeout(() => {
            apiRequest('/schedule', {
                method: 'PUT',
                body: {
                    weekdayTable,
                    weekendTable,
                    weekdayRoutine,
                    weekendRoutine,
                    templates,
                    studyHabits,
                    routineHabits,
                    subjectsTracker,
                },
            });
        }, 650);
        return () => window.clearTimeout(timer);
    }, [
        isAuthenticated,
        weekdayTable,
        weekendTable,
        weekdayRoutine,
        weekendRoutine,
        templates,
        studyHabits,
        routineHabits,
        subjectsTracker,
    ]);

    const currentTable = dayType === 'weekday' ? weekdayTable : weekendTable;
    const setCurrentTable = dayType === 'weekday' ? setWeekdayTable : setWeekendTable;
    const currentRoutine = dayType === 'weekday' ? weekdayRoutine : weekendRoutine;
    const setCurrentRoutine = dayType === 'weekday' ? setWeekdayRoutine : setWeekendRoutine;
    const currentInk = dayType === 'weekday' ? weekdayInk : weekendInk;
    const setCurrentInk = dayType === 'weekday' ? setWeekdayInk : setWeekendInk;

    useEffect(() => {
        localStorage.setItem('studyCafeTtFont', ttFont);
    }, [ttFont]);

    useEffect(() => {
        try {
            if (weekdayInk) localStorage.setItem('studyCafeTtInk_weekday', weekdayInk);
            else localStorage.removeItem('studyCafeTtInk_weekday');
        } catch {
            // Ignore storage quota errors
        }
    }, [weekdayInk]);

    useEffect(() => {
        try {
            if (weekendInk) localStorage.setItem('studyCafeTtInk_weekend', weekendInk);
            else localStorage.removeItem('studyCafeTtInk_weekend');
        } catch {
            // Ignore storage quota errors
        }
    }, [weekendInk]);

    // Sync transparent stylus/pen ink canvas with timetable grid dimensions & saved strokes
    useEffect(() => {
        if (activeView !== 'timetable' || !timetableExpanded) return undefined;
        const container = ttContainerRef.current;
        const canvas = ttCanvasRef.current;
        if (!container || !canvas) return undefined;

        const paintFromDataUrl = (url) => {
            const w = Math.max(300, Math.floor(container.clientWidth));
            const h = Math.max(180, Math.floor(container.clientHeight));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (!url) return;
            const img = new Image();
            img.onload = () => {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            };
            img.src = url;
        };

        paintFromDataUrl(currentInk);

        const observer = typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver(() => paintFromDataUrl(currentInk))
            : null;
        observer?.observe(container);
        return () => observer?.disconnect();
    }, [activeView, timetableExpanded, dayType, currentInk, currentTable.rows.length, currentTable.days.length]);

    const getInkPoint = (e) => {
        const canvas = ttCanvasRef.current;
        if (!canvas) return { x: 0, y: 0, pressure: 0.5 };
        const rect = canvas.getBoundingClientRect();
        return {
            x: ((e.clientX - rect.left) * canvas.width) / Math.max(1, rect.width),
            y: ((e.clientY - rect.top) * canvas.height) / Math.max(1, rect.height),
            pressure: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.55,
        };
    };

    const handleInkPointerDown = (e) => {
        if (ttTool === 'type') return;
        const canvas = ttCanvasRef.current;
        if (!canvas) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        // Save undo snapshot before starting stroke
        try {
            inkUndoStackRef.current = [...inkUndoStackRef.current.slice(-14), canvas.toDataURL('image/png')];
            setCanUndoInk(true);
        } catch {
            // Ignore serialization issues
        }
        inkDrawingRef.current = true;
        const pt = getInkPoint(e);
        inkLastPtRef.current = pt;

        // Draw single dot for quick taps
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (ttTool === 'eraser') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.lineWidth = Math.max(14, inkSize * 4);
        } else if (ttTool === 'highlighter') {
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 0.24;
            ctx.strokeStyle = inkColor;
            ctx.lineWidth = Math.max(14, inkSize * 4.5);
        } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = inkColor;
            ctx.lineWidth = Math.max(1.2, inkSize * (0.65 + pt.pressure * 0.9));
        }
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + 0.2, pt.y + 0.2);
        ctx.stroke();
        ctx.restore();
    };

    const handleInkPointerMove = (e) => {
        if (!inkDrawingRef.current || ttTool === 'type') return;
        const canvas = ttCanvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        e.preventDefault();
        const pt = getInkPoint(e);
        const last = inkLastPtRef.current || pt;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (ttTool === 'eraser') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.lineWidth = Math.max(14, inkSize * 4);
        } else if (ttTool === 'highlighter') {
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 0.24;
            ctx.strokeStyle = inkColor;
            ctx.lineWidth = Math.max(14, inkSize * 4.5);
        } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = inkColor;
            ctx.lineWidth = Math.max(1.2, inkSize * (0.65 + pt.pressure * 0.9));
        }
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        ctx.restore();
        inkLastPtRef.current = pt;
    };

    const handleInkPointerUp = () => {
        if (!inkDrawingRef.current || !ttCanvasRef.current) return;
        inkDrawingRef.current = false;
        inkLastPtRef.current = null;
        try {
            setCurrentInk(ttCanvasRef.current.toDataURL('image/png'));
        } catch {
            // Ignore serialization issues
        }
    };

    const handleUndoInk = () => {
        const stack = inkUndoStackRef.current;
        if (stack.length === 0) return;
        const prevUrl = stack[stack.length - 1];
        inkUndoStackRef.current = stack.slice(0, -1);
        setCanUndoInk(inkUndoStackRef.current.length > 0);
        setCurrentInk(prevUrl);
    };

    const handleClearInk = () => {
        const canvas = ttCanvasRef.current;
        if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        inkUndoStackRef.current = [];
        setCanUndoInk(false);
        setCurrentInk('');
        showToast('Ink cleared', `Cleared stylus writing on ${dayType} timetable.`, 'info');
    };

    const activeSelectedCellObj =
        currentTable.rows[selectedCell.rowIdx]?.cells?.[selectedCell.colIdx] || null;

    const patchActiveCell = (patch) => {
        if (
            selectedCell.rowIdx < 0 ||
            selectedCell.rowIdx >= currentTable.rows.length ||
            selectedCell.colIdx < 0 ||
            selectedCell.colIdx >= currentTable.days.length
        ) {
            return;
        }
        updateCell(selectedCell.rowIdx, selectedCell.colIdx, patch);
    };

    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const timetableAnalysis = useMemo(() => {
        const dayIdx = Math.max(
            0,
            currentTable.days.findIndex((d) => d.toLowerCase() === todayWeekdayName.toLowerCase())
        );
        const slots = currentTable.rows.map((row, rowIdx) => ({
            rowIdx,
            dayIdx,
            start: row.start,
            end: row.end,
            title: row.cells[dayIdx]?.subject || '',
            completed: Boolean(row.cells[dayIdx]?.completed),
        }));
        return analyzeSlots(slots, nowMinutes);
    }, [currentTable, todayWeekdayName, nowMinutes]);

    const routineAnalysis = useMemo(() => {
        const slots = currentRoutine.map((item, idx) => ({
            itemIdx: idx,
            start: item.time,
            end: item.endTime || '',
            title: item.task || '',
            completed: Boolean(item.completed),
        }));
        return analyzeSlots(slots, nowMinutes);
    }, [currentRoutine, nowMinutes]);

    // ===== TIMETABLE MUTATIONS =====
    const updateRowTime = (rowIdx, field, timePart, meridiemPart) => {
        setCurrentTable((prev) => ({
            ...prev,
            rows: prev.rows.map((row, idx) =>
                idx === rowIdx ? { ...row, [field]: `${timePart} ${meridiemPart}` } : row
            ),
        }));
    };

    const updateCell = (rowIdx, colIdx, patch) => {
        setCurrentTable((prev) => ({
            ...prev,
            rows: prev.rows.map((row, r) =>
                r === rowIdx
                    ? { ...row, cells: row.cells.map((cell, c) => (c === colIdx ? { ...cell, ...patch } : cell)) }
                    : row
            ),
        }));
    };

    const updateDayName = (colIdx, value) => {
        setCurrentTable((prev) => ({
            ...prev,
            days: prev.days.map((d, idx) => (idx === colIdx ? value : d)),
        }));
    };

    const addRow = () => {
        setCurrentTable((prev) => ({
            ...prev,
            rows: [
                ...prev.rows,
                {
                    id: `r-${Date.now()}`,
                    start: '7:00 PM',
                    end: '8:00 PM',
                    cells: prev.days.map(() => ({ subject: '', color: '', completed: false })),
                },
            ],
        }));
    };

    const removeRow = () => {
        if (currentTable.rows.length <= 1) return showToast('Minimum 1 row', 'Cannot remove the last row', 'warning');
        setCurrentTable((prev) => ({ ...prev, rows: prev.rows.slice(0, -1) }));
    };

    const addColumn = () => {
        setCurrentTable((prev) => ({
            days: [...prev.days, `Day ${prev.days.length + 1}`],
            rows: prev.rows.map((r) => ({ ...r, cells: [...r.cells, { subject: '', color: '', completed: false }] })),
        }));
    };

    const removeColumn = () => {
        if (currentTable.days.length <= 1) return showToast('Minimum 1 day', 'Cannot remove the last column', 'warning');
        setCurrentTable((prev) => ({
            days: prev.days.slice(0, -1),
            rows: prev.rows.map((r) => ({ ...r, cells: r.cells.slice(0, -1) })),
        }));
    };

    const resetTimetable = () => {
        openConfirm({
            title: 'Reset Timetable',
            message: `Reset ${dayType} timetable back to defaults?`,
            confirmText: 'Reset',
            onConfirm: () => {
                setCurrentTable(createDefaultTimetable(dayType));
                showToast('Timetable reset', `${dayType} timetable restored`, 'info');
            },
        });
    };

    // ===== ROUTINE MUTATIONS =====
    const updateRoutineItem = (index, patch) => {
        setCurrentRoutine((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
    };

    const handleRoutineDrop = (targetIndex) => {
        if (draggedRoutineIndex === null || draggedRoutineIndex === targetIndex) return;
        setCurrentRoutine((prev) => {
            const copy = [...prev];
            const [moved] = copy.splice(draggedRoutineIndex, 1);
            copy.splice(targetIndex, 0, moved);
            return copy;
        });
        setDraggedRoutineIndex(null);
    };

    // ===== TEMPLATES =====
    const saveTemplate = (section) => {
        const name = (section === 'timetable' ? ttTemplateName : rtTemplateName).trim();
        if (!name) return showToast('Name needed', 'Enter a template name first', 'warning');
        const payload = section === 'timetable' ? currentTable : currentRoutine;
        const entry = { id: `${Date.now()}`, name, section, dayType, data: payload };
        setTemplates((prev) => [entry, ...prev]);
        if (section === 'timetable') {
            setTtTemplateName('');
            setTtSelectedTemplate(entry.id);
        } else {
            setRtTemplateName('');
            setRtSelectedTemplate(entry.id);
        }
        showToast('Template saved', name, 'success');
    };

    const loadTemplate = (section) => {
        const id = section === 'timetable' ? ttSelectedTemplate : rtSelectedTemplate;
        const found = templates.find((t) => t.id === id);
        if (!found) return showToast('Select a template', 'Choose a saved template first', 'warning');
        if (section === 'timetable') setCurrentTable(found.data);
        else setCurrentRoutine(found.data);
        showToast('Template loaded', found.name, 'success');
    };

    const deleteTemplate = (section) => {
        const id = section === 'timetable' ? ttSelectedTemplate : rtSelectedTemplate;
        const found = templates.find((t) => t.id === id);
        if (!found) return;
        openConfirm({
            title: 'Delete Template',
            message: `Delete template "${found.name}"?`,
            onConfirm: () => {
                setTemplates((prev) => prev.filter((t) => t.id !== id));
                if (section === 'timetable') setTtSelectedTemplate('');
                else setRtSelectedTemplate('');
                showToast('Template deleted', found.name, 'info');
            },
        });
    };

    const addHabit = (kind) => {
        const text = (kind === 'study' ? newStudyHabit : newRoutineHabit).trim();
        if (!text) return;
        const item = { id: `${Date.now()}`, name: text, doneDates: {} };
        if (kind === 'study') {
            setStudyHabits((prev) => [...prev, item]);
            setNewStudyHabit('');
        } else {
            setRoutineHabits((prev) => [...prev, item]);
            setNewRoutineHabit('');
        }
    };

    const toggleHabit = (kind, id) => {
        const setter = kind === 'study' ? setStudyHabits : setRoutineHabits;
        setter((prev) =>
            prev.map((h) => {
                if (h.id !== id) return h;
                const nextDone = { ...(h.doneDates || {}) };
                if (nextDone[todayKey]) delete nextDone[todayKey];
                else nextDone[todayKey] = true;
                return { ...h, doneDates: nextDone };
            })
        );
    };

    const timetableTemplates = templates.filter((t) => t.section === 'timetable');
    const routineTemplates = templates.filter((t) => t.section === 'routine');

    // ===== SUBJECT SYLLABUS & ATTENDANCE TRACKER =====
    const addSubjectItem = (e) => {
        e.preventDefault();
        const name = newSubjectName.trim();
        if (!name) return showToast('Subject name needed', 'Enter a subject or course name.', 'warning');
        const chaptersTotal = Math.max(1, Math.min(200, Number(newSubjectChapters) || 10));
        const targetPercent = Math.max(50, Math.min(99, Number(newSubjectTarget) || 75));
        setSubjectsTracker((prev) => [
            ...prev,
            {
                id: `subj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                chaptersDone: 0,
                chaptersTotal,
                attended: 0,
                totalClasses: 0,
                targetPercent,
            },
        ]);
        setNewSubjectName('');
        showToast('Subject added', `${name} (${chaptersTotal} chapters · ${targetPercent}% target)`, 'success');
    };

    const importSubjectsFromTimetable = () => {
        const names = new Set();
        [weekdayTable, weekendTable].forEach((tbl) => {
            (tbl.rows || []).forEach((row) => {
                (row.cells || []).forEach((cell) => {
                    const clean = (cell.subject || '').trim();
                    if (clean) names.add(clean);
                });
            });
        });
        const existingLower = new Set(subjectsTracker.map((s) => s.name.trim().toLowerCase()));
        const toAdd = Array.from(names).filter((n) => !existingLower.has(n.toLowerCase()));
        if (toAdd.length === 0) {
            return showToast('Up to date', 'No new subjects found in your timetable cells.', 'info');
        }
        setSubjectsTracker((prev) => [
            ...prev,
            ...toAdd.map((name, idx) => ({
                id: `subj-${Date.now()}-${idx}`,
                name,
                chaptersDone: 0,
                chaptersTotal: 10,
                attended: 0,
                totalClasses: 0,
                targetPercent: 75,
            })),
        ]);
        showToast('Imported subjects', `Added ${toAdd.length} subject(s) from your timetable.`, 'success');
    };

    const updateSubjectTracker = (id, updater) => {
        setSubjectsTracker((prev) =>
            prev.map((item) => (item.id === id ? updater(item) : item))
        );
    };

    const deleteSubjectTracker = (item) => {
        openConfirm({
            title: 'Remove Subject',
            message: `Remove "${item.name}" from syllabus & attendance tracker?`,
            confirmText: 'Remove',
            onConfirm: () => {
                setSubjectsTracker((prev) => prev.filter((s) => s.id !== item.id));
                showToast('Subject removed', item.name, 'info');
            },
        });
    };

    const handleBuildAiSchedule = async (overridePrompt) => {
        const promptText = (typeof overridePrompt === 'string' ? overridePrompt : aiSchedPrompt).trim();
        if (!promptText) {
            setAiSchedError('Describe your free hours and study priorities first.');
            return;
        }
        if (typeof overridePrompt === 'string') setAiSchedPrompt(overridePrompt);
        setAiSchedLoading(true);
        setAiSchedError('');
        const res = await apiRequest('/ai/build-schedule', {
            method: 'POST',
            body: { prompt: promptText, mode: activeView, dayType },
        });
        setAiSchedLoading(false);
        if (!res.ok) {
            setAiSchedError(res.error || 'Could not generate AI schedule.');
            return;
        }
        setAiSchedPreview(res.data);
    };

    const handleApplyAiSchedule = () => {
        if (!aiSchedPreview) return;
        if (aiSchedPreview.mode === 'routine' && Array.isArray(aiSchedPreview.routine)) {
            setCurrentRoutine(aiSchedPreview.routine);
            showToast('AI Routine applied!', `Updated your ${dayType} routine.`, 'success');
            setAiSchedPreview(null);
            return;
        }
        if (aiSchedPreview.mode === 'timetable' && Array.isArray(aiSchedPreview.rows)) {
            const colorPalette = ['', '#e9a94f', '#7ba88d', '#5596c4', '#9c7cc9', '#d67895'];
            const nextRows = aiSchedPreview.rows.map((r, rIdx) => ({
                id: r.id || `${dayType}-ai-${Date.now()}-${rIdx}`,
                start: r.start,
                end: r.end,
                cells: (r.cells || []).map((cell, cIdx) => ({
                    subject: typeof cell === 'string' ? cell : cell.text || cell.subject || '',
                    color: colorPalette[(rIdx + cIdx) % colorPalette.length],
                    completed: false,
                })),
            }));
            setCurrentTable((prev) => ({ ...prev, rows: nextRows }));
            showToast('AI Timetable applied!', `Updated your ${dayType} timetable.`, 'success');
            setAiSchedPreview(null);
        }
    };

    const getAttendanceMeta = (item) => {
        const a = Number(item.attended || 0);
        const t = Number(item.totalClasses || 0);
        const target = Math.max(50, Math.min(99, Number(item.targetPercent || 75)));
        const p = target / 100;
        if (t <= 0) {
            return { percent: null, tone: 'neutral', message: 'Log classes to calculate safe skips' };
        }
        const pct = Math.round((a / t) * 1000) / 10;
        if (a / t >= p) {
            const safeSkips = Math.max(0, Math.floor(a / p - t));
            if (safeSkips > 0) {
                return {
                    percent: pct,
                    tone: 'safe',
                    message: `Safe to skip ${safeSkips} class${safeSkips === 1 ? '' : 'es'}`,
                };
            }
            return {
                percent: pct,
                tone: 'borderline',
                message: `Right on ${target}% — attend next class`,
            };
        }
        const needed = Math.max(1, Math.ceil((p * t - a) / (1 - p)));
        return {
            percent: pct,
            tone: 'danger',
            message: `Attend next ${needed} class${needed === 1 ? '' : 'es'} for ${target}%`,
        };
    };

    const activeAnalysis = activeView === 'timetable' ? timetableAnalysis : routineAnalysis;
    const loadRingR = 46;
    const loadRingC = 2 * Math.PI * loadRingR;
    const loadRingArc = loadRingC * 0.78;
    const loadRingFill = Math.max(loadRingArc * 0.08, loadRingArc * (Math.min(100, activeAnalysis.loadPercent) / 100));

    return (
        <div className={`timetable-page-wrap${isAutumnTheme ? ' autumn-tt-bento' : ''}`}>
                {/* Unified Top Schedule Toolbar */}
                <div className={isAutumnTheme ? 'autumn-tab-ribbon autumn-tt-ribbon' : 'schedule-top-bar'}>
                    <div className="day-type-group">
                        <button
                            type="button"
                            className={`day-type-btn${dayType === 'weekday' ? ' active' : ''}`}
                            onClick={() => setDayType('weekday')}
                        >
                            <i className="fas fa-briefcase" /> Weekday - Mon-Fri
                        </button>
                        <button
                            type="button"
                            className={`day-type-btn${dayType === 'weekend' ? ' active' : ''}`}
                            onClick={() => setDayType('weekend')}
                        >
                            <i className="fas fa-umbrella-beach" /> Weekend - Sat-Sun
                        </button>
                        <span className="current-day-badge">today: {todayWeekdayName}</span>
                    </div>

                    <div className="schedule-view-group" role="tablist">
                        <button
                            type="button"
                            className={`schedule-view-btn${activeView === 'timetable' ? ' active' : ''}`}
                            onClick={() => setActiveView('timetable')}
                        >
                            <i className="fas fa-calendar-alt" /> Timetable
                        </button>
                        <button
                            type="button"
                            className={`schedule-view-btn${activeView === 'routine' ? ' active' : ''}`}
                            onClick={() => setActiveView('routine')}
                        >
                            <i className="fas fa-list-check" /> Daily Routine
                        </button>
                        {activeView === 'timetable' ? (
                            <button
                                type="button"
                                className={`schedule-view-btn tt-collapse-ribbon-btn${timetableExpanded ? ' active' : ''}`}
                                onClick={() => setTimetableExpanded((prev) => !prev)}
                                title={timetableExpanded ? 'Collapse timetable grid' : 'Expand timetable grid'}
                            >
                                <i className={`fas ${timetableExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}`} />{' '}
                                {timetableExpanded ? 'Hide Grid' : 'Show Grid'}
                            </button>
                        ) : (
                            <button
                                type="button"
                                className={`schedule-view-btn tt-collapse-ribbon-btn${routineExpanded ? ' active' : ''}`}
                                onClick={() => setRoutineExpanded((prev) => !prev)}
                                title={routineExpanded ? 'Collapse daily routine' : 'Expand daily routine'}
                            >
                                <i className={`fas ${routineExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}`} />{' '}
                                {routineExpanded ? 'Hide Routine' : 'Show Routine'}
                            </button>
                        )}
                    </div>
                </div>

                {/* ===== TIMETABLE VIEW ===== */}
                {activeView === 'timetable' ? (
                    <div className={`schedule-view-layout tt-adaptive-layout${timetableExpanded ? ' is-expanded' : ' is-collapsed'}`}>
                        <div className="timetable-col tt-grid-col">
                            <div className={`tt-card tt-grid-card${timetableExpanded ? '' : ' is-collapsed'}`}>
                                <div className="tt-card-header-bar">
                                    <h2>
                                        <i className="fas fa-calendar-alt" /> {dayType} timetable
                                    </h2>
                                    <div className="tt-header-bar-right">
                                        {!timetableExpanded && (
                                            <span className="tt-collapsed-summary">
                                                {currentTable.days.length} days · {currentTable.rows.length} slots · {timetableAnalysis.completedCount}/{timetableAnalysis.totalCount} done today
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            className="table-control-btn tt-toggle-expand-btn"
                                            onClick={() => setTimetableExpanded((prev) => !prev)}
                                        >
                                            <i className={`fas ${timetableExpanded ? 'fa-compress-alt' : 'fa-expand-alt'}`} />{' '}
                                            {timetableExpanded ? 'Collapse Timetable' : 'Expand Timetable'}
                                        </button>
                                    </div>
                                </div>

                                {timetableExpanded && (
                                    <>
                                {/* Sleek Unified Writing, Styling & Stylus Toolbar */}
                                <div className="tt-studio-toolbar">
                                    <div className="tt-tool-group" role="tablist" aria-label="Writing mode">
                                        <button
                                            type="button"
                                            className={`tt-tool-pill${ttTool === 'type' ? ' active' : ''}`}
                                            onClick={() => setTtTool('type')}
                                            title="Type directly into plain cells"
                                        >
                                            <i className="fas fa-keyboard" /> Type
                                        </button>
                                        <button
                                            type="button"
                                            className={`tt-tool-pill${ttTool === 'pen' ? ' active' : ''}`}
                                            onClick={() => setTtTool('pen')}
                                            title="Handwrite with stylus or mouse"
                                        >
                                            <i className="fas fa-pen-nib" /> Stylus
                                        </button>
                                        <button
                                            type="button"
                                            className={`tt-tool-pill${ttTool === 'highlighter' ? ' active' : ''}`}
                                            onClick={() => setTtTool('highlighter')}
                                            title="Highlight directly on timetable"
                                        >
                                            <i className="fas fa-highlighter" /> Highlight
                                        </button>
                                        <button
                                            type="button"
                                            className={`tt-tool-pill${ttTool === 'eraser' ? ' active' : ''}`}
                                            onClick={() => setTtTool('eraser')}
                                            title="Erase stylus ink"
                                        >
                                            <i className="fas fa-eraser" /> Erase
                                        </button>
                                    </div>

                                    {ttTool === 'type' ? (
                                        <div className="tt-tool-group">
                                            <select
                                                className="tt-font-select"
                                                value={activeSelectedCellObj?.font || ttFont}
                                                onChange={(e) => {
                                                    setTtFont(e.target.value);
                                                    patchActiveCell({ font: e.target.value });
                                                }}
                                                title="Writing font style"
                                            >
                                                {TIMETABLE_FONTS.map((f) => (
                                                    <option key={f.label} value={f.value}>{f.label}</option>
                                                ))}
                                            </select>

                                            <button
                                                type="button"
                                                className={`tt-icon-chip${activeSelectedCellObj?.bold ? ' active' : ''}`}
                                                onClick={() => patchActiveCell({ bold: !activeSelectedCellObj?.bold })}
                                                title="Bold selected cell"
                                            >
                                                <strong>B</strong>
                                            </button>
                                            <button
                                                type="button"
                                                className={`tt-icon-chip${activeSelectedCellObj?.italic ? ' active' : ''}`}
                                                onClick={() => patchActiveCell({ italic: !activeSelectedCellObj?.italic })}
                                                title="Italic selected cell"
                                            >
                                                <em>I</em>
                                            </button>

                                            <div className="tt-swatch-row" aria-label="Cell tint color">
                                                {PRESET_COLORS.map((p) => (
                                                    <button
                                                        key={p.label}
                                                        type="button"
                                                        className={`tt-color-dot${(activeSelectedCellObj?.color || '') === p.value ? ' active' : ''}${!p.value ? ' clear-dot' : ''}`}
                                                        style={p.value ? { backgroundColor: p.value } : undefined}
                                                        title={`Cell tint: ${p.label}`}
                                                        onClick={() => patchActiveCell({ color: p.value })}
                                                    >
                                                        {!p.value && '×'}
                                                    </button>
                                                ))}
                                                <input
                                                    type="color"
                                                    className="tt-color-custom"
                                                    title="Custom cell tint"
                                                    value={activeSelectedCellObj?.color || '#c95114'}
                                                    onChange={(e) => patchActiveCell({ color: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="tt-tool-group">
                                            <div className="tt-swatch-row" aria-label="Stylus ink color">
                                                {INK_SWATCHES.map((c) => (
                                                    <button
                                                        key={c}
                                                        type="button"
                                                        className={`tt-color-dot${inkColor === c ? ' active' : ''}`}
                                                        style={{ backgroundColor: c }}
                                                        title="Ink color"
                                                        onClick={() => setInkColor(c)}
                                                    />
                                                ))}
                                                <input
                                                    type="color"
                                                    className="tt-color-custom"
                                                    title="Custom ink color"
                                                    value={inkColor}
                                                    onChange={(e) => setInkColor(e.target.value)}
                                                />
                                            </div>
                                            <label className="tt-size-slider" title="Stylus stroke thickness">
                                                <i className="fas fa-circle" style={{ fontSize: '0.45rem' }} />
                                                <input
                                                    type="range"
                                                    min="1.5"
                                                    max="10"
                                                    step="0.5"
                                                    value={inkSize}
                                                    onChange={(e) => setInkSize(Number(e.target.value))}
                                                />
                                            </label>
                                            <button
                                                type="button"
                                                className="tt-tool-pill"
                                                disabled={!canUndoInk}
                                                onClick={handleUndoInk}
                                                title="Undo last stroke"
                                            >
                                                <i className="fas fa-undo" />
                                            </button>
                                            <button
                                                type="button"
                                                className="tt-tool-pill"
                                                onClick={handleClearInk}
                                                title="Clear all ink strokes"
                                            >
                                                <i className="fas fa-broom" /> Clear Ink
                                            </button>
                                        </div>
                                    )}

                                    <div className="tt-tool-group tt-grid-edit-group">
                                        <button type="button" className="tt-tool-pill" onClick={addRow} title="Add time row"><i className="fas fa-plus" /> Row</button>
                                        <button type="button" className="tt-tool-pill" onClick={addColumn} title="Add day column"><i className="fas fa-plus" /> Day</button>
                                        <button type="button" className="tt-tool-pill remove" onClick={removeRow} title="Remove last row"><i className="fas fa-minus" /> Row</button>
                                        <button type="button" className="tt-tool-pill remove" onClick={removeColumn} title="Remove last day"><i className="fas fa-minus" /> Day</button>
                                        <button type="button" className="tt-tool-pill" onClick={resetTimetable} title="Reset timetable"><i className="fas fa-undo" /></button>
                                    </div>
                                </div>

                                <div
                                    className={`timetable-container tt-plain-canvas-wrap${ttTool !== 'type' ? ' is-drawing' : ''}`}
                                    ref={ttContainerRef}
                                >
                                    <table className="timetable tt-plain-grid">
                                        <thead>
                                            <tr>
                                                <th>Time</th>
                                                {currentTable.days.map((day, colIdx) => (
                                                    <th key={colIdx}>
                                                        <input
                                                            className="day-header-input"
                                                            value={day}
                                                            onChange={(e) => updateDayName(colIdx, e.target.value)}
                                                        />
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {currentTable.rows.map((row, rowIdx) => {
                                                const startParts = splitTime(row.start);
                                                const endParts = splitTime(row.end);
                                                return (
                                                    <tr key={row.id || rowIdx}>
                                                        <td className="time-col">
                                                            <div className="time-range-control">
                                                                <div className="time-input-group">
                                                                    <input
                                                                        value={startParts.time}
                                                                        onChange={(e) => updateRowTime(rowIdx, 'start', e.target.value, startParts.meridiem)}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        className="time-meridiem"
                                                                        onClick={() => updateRowTime(rowIdx, 'start', startParts.time, startParts.meridiem === 'AM' ? 'PM' : 'AM')}
                                                                    >
                                                                        {startParts.meridiem}
                                                                    </button>
                                                                </div>
                                                                <span className="time-range-divider">to</span>
                                                                <div className="time-input-group">
                                                                    <input
                                                                        value={endParts.time}
                                                                        onChange={(e) => updateRowTime(rowIdx, 'end', e.target.value, endParts.meridiem)}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        className="time-meridiem"
                                                                        onClick={() => updateRowTime(rowIdx, 'end', endParts.time, endParts.meridiem === 'AM' ? 'PM' : 'AM')}
                                                                    >
                                                                        {endParts.meridiem}
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        {row.cells.map((cell, colIdx) => {
                                                            const isSelected =
                                                                ttTool === 'type' &&
                                                                selectedCell.rowIdx === rowIdx &&
                                                                selectedCell.colIdx === colIdx;
                                                            return (
                                                                <td
                                                                    key={colIdx}
                                                                    className={`tt-open-cell${cell.color ? ' has-subject-color' : ''}${cell.completed ? ' status-complete' : ''}${isSelected ? ' is-selected' : ''}`}
                                                                    style={cell.color ? { '--subject-color': cell.color } : undefined}
                                                                    onClick={() => setSelectedCell({ rowIdx, colIdx })}
                                                                >
                                                                    <div className="tt-plain-cell-inner">
                                                                        <textarea
                                                                            className="tt-plain-textarea"
                                                                            rows={3}
                                                                            placeholder=""
                                                                            aria-label={`${currentTable.days[colIdx] || 'Day'} ${row.start}`}
                                                                            value={cell.subject}
                                                                            style={{
                                                                                fontFamily: cell.font || ttFont,
                                                                                fontWeight: cell.bold ? 700 : 500,
                                                                                fontStyle: cell.italic ? 'italic' : 'normal',
                                                                            }}
                                                                            onFocus={() => setSelectedCell({ rowIdx, colIdx })}
                                                                            onChange={(e) => updateCell(rowIdx, colIdx, { subject: e.target.value })}
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            className={`tt-quiet-check${cell.completed ? ' checked' : ''}${cell.subject?.trim() ? ' has-text' : ''}`}
                                                                            title={cell.completed ? 'Mark pending' : 'Mark complete'}
                                                                            aria-label={cell.completed ? 'Mark pending' : 'Mark complete'}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                updateCell(rowIdx, colIdx, { completed: !cell.completed });
                                                                            }}
                                                                        >
                                                                            {cell.completed && <i className="fas fa-check" />}
                                                                        </button>
                                                                    </div>
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>

                                    {/* Transparent Stylus / Pen / Highlighter Drawing Canvas */}
                                    <canvas
                                        ref={ttCanvasRef}
                                        className={`tt-ink-canvas${ttTool !== 'type' ? ' active' : ''}`}
                                        onPointerDown={handleInkPointerDown}
                                        onPointerMove={handleInkPointerMove}
                                        onPointerUp={handleInkPointerUp}
                                        onPointerCancel={handleInkPointerUp}
                                    />
                                </div>

                                <div className="schedule-actions-bar">
                                    <button type="button" className="save-schedule-btn" onClick={() => showToast('Timetable saved', `${dayType} schedule saved locally`, 'success')}>
                                        <i className="fas fa-save" /> save timetable
                                    </button>
                                    <div className="inline-templates-strip">
                                        <input
                                            className="template-input"
                                            placeholder="save as template..."
                                            value={ttTemplateName}
                                            onChange={(e) => setTtTemplateName(e.target.value)}
                                        />
                                        <button type="button" className="now-next-action" onClick={() => saveTemplate('timetable')}>
                                            <i className="fas fa-folder-plus" /> save
                                        </button>
                                        <select
                                            className="template-select"
                                            value={ttSelectedTemplate}
                                            onChange={(e) => setTtSelectedTemplate(e.target.value)}
                                            aria-label="Saved timetable templates"
                                        >
                                            <option value="">saved templates ({timetableTemplates.length})</option>
                                            {timetableTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                                        </select>
                                        <button type="button" className="now-next-action" onClick={() => loadTemplate('timetable')}>
                                            <i className="fas fa-upload" /> load
                                        </button>
                                        <button type="button" className="now-next-action" onClick={() => deleteTemplate('timetable')} title="Delete selected template">
                                            <i className="fas fa-trash" />
                                        </button>
                                    </div>
                                </div>
                                    </>
                                )}
                            </div>

                            {/* AI Schedule Builder Card (non-Autumn; in Autumn it lives in the tabbed right card!) */}
                            {!isAutumnTheme && (
                            <div className="tt-card ai-schedule-card">
                                <h2>
                                    <i className="fas fa-wand-magic-sparkles" /> ai timetable builder
                                </h2>
                                <p className="ai-sched-sub">
                                    Describe your free study hours &amp; priorities — Gemini automatically pulls your tracked subjects &amp; deadlines to draft a conflict-free {dayType} timetable.
                                </p>
                                <div className="ai-sched-input-row">
                                    <input
                                        className="template-input"
                                        placeholder="e.g., Free 4 PM – 10 PM, prioritize Math & Data Structures with 15m breaks..."
                                        value={aiSchedPrompt}
                                        onChange={(e) => {
                                            setAiSchedPrompt(e.target.value);
                                            if (aiSchedError) setAiSchedError('');
                                        }}
                                        onKeyDown={(e) => e.key === 'Enter' && handleBuildAiSchedule()}
                                    />
                                    <button
                                        type="button"
                                        className="save-schedule-btn"
                                        disabled={aiSchedLoading}
                                        onClick={() => handleBuildAiSchedule()}
                                    >
                                        <i className={`fas ${aiSchedLoading ? 'fa-spinner fa-spin' : 'fa-sparkles'}`} />{' '}
                                        {aiSchedLoading ? 'Building...' : 'Generate'}
                                    </button>
                                </div>
                                <div className="ai-sched-presets">
                                    <span>Presets:</span>
                                    <button type="button" onClick={() => handleBuildAiSchedule('Exam week intensive study from 9 AM to 8 PM with 15-minute breaks and lunch')}>
                                        Exam week intensive
                                    </button>
                                    <button type="button" onClick={() => handleBuildAiSchedule('After-college study blocks from 5 PM to 10 PM mixing tough subjects and light review')}>
                                        After-class 5–10 PM
                                    </button>
                                    <button type="button" onClick={() => handleBuildAiSchedule('Light low-stress revision schedule with active recall and long rest breaks')}>
                                        Low-stress revision
                                    </button>
                                </div>
                                {aiSchedError && <p className="ai-sched-error">{aiSchedError}</p>}
                                {aiSchedPreview && aiSchedPreview.mode === 'timetable' && (
                                    <div className="ai-sched-preview">
                                        <div className="ai-sched-preview-head">
                                            <span>{aiSchedPreview.summary}</span>
                                            <button type="button" className="save-schedule-btn" onClick={handleApplyAiSchedule}>
                                                <i className="fas fa-check" /> Apply to Timetable
                                            </button>
                                        </div>
                                        <div className="ai-sched-preview-list">
                                            {aiSchedPreview.rows.map((r, i) => (
                                                <div key={i} className="ai-sched-preview-row">
                                                    <strong>{r.start} – {r.end}</strong>
                                                    <span>{(r.cells || []).map((c) => c.text || c.subject || 'Free').join(' · ')}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            )}
                        </div>

                        <div className="timetable-col tt-companion-col">
                            {isAutumnTheme ? (
                                <>
                                    {/* Signature Circular Daily Load Ring + Live Now/Next Card */}
                                    <div className="autumn-card autumn-watercolor-focal autumn-tt-ring-card">
                                        <div className="autumn-card-head">
                                            <h2 className="autumn-card-title">
                                                <i className="fas fa-clock autumn-cal-icon" />
                                                <span>Now &amp; Study Load</span>
                                            </h2>
                                            <span className="autumn-ribbon-stat">
                                                {timetableAnalysis.completedCount}/{timetableAnalysis.totalCount} done
                                            </span>
                                        </div>
                                        <div className="autumn-tt-focal-split">
                                            <div className="autumn-mini-ring-wrap">
                                                <svg viewBox="0 0 120 120" aria-hidden="true">
                                                    <circle
                                                        cx="60"
                                                        cy="60"
                                                        r={loadRingR}
                                                        fill="rgba(255, 249, 241, 0.56)"
                                                        stroke="rgba(var(--accent-dark-rgb, 203, 181, 155), 0.36)"
                                                        strokeWidth="8"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${loadRingArc} ${loadRingC}`}
                                                        transform="rotate(129.5 60 60)"
                                                    />
                                                    <circle
                                                        cx="60"
                                                        cy="60"
                                                        r={loadRingR}
                                                        fill="none"
                                                        stroke="var(--sl-accent, #c95114)"
                                                        strokeWidth="8.5"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${loadRingFill} ${loadRingC}`}
                                                        transform="rotate(129.5 60 60)"
                                                    />
                                                </svg>
                                                <div className="autumn-mini-ring-center">
                                                    <strong>{timetableAnalysis.loadPercent}%</strong>
                                                    <span>load</span>
                                                </div>
                                            </div>

                                            <div className="autumn-tt-now-stack">
                                                <div className="autumn-tt-now-pill">
                                                    <small>NOW</small>
                                                    <strong>{timetableAnalysis.current ? timetableAnalysis.current.title : 'Free block right now'}</strong>
                                                    <span>
                                                        {timetableAnalysis.current
                                                            ? `${formatDiff(timetableAnalysis.current.end - nowMinutes)} left`
                                                            : 'Relaxed window'}
                                                    </span>
                                                </div>
                                                <div className="autumn-tt-now-pill">
                                                    <small>NEXT</small>
                                                    <strong>{timetableAnalysis.next ? timetableAnalysis.next.title : 'Clear rest of day'}</strong>
                                                    <span>
                                                        {timetableAnalysis.next
                                                            ? `in ${formatDiff(timetableAnalysis.next.start - nowMinutes)}`
                                                            : '--'}
                                                    </span>
                                                </div>
                                                {timetableAnalysis.current && (
                                                    <div className="autumn-pomo-sub-actions" style={{ justifyContent: 'flex-start' }}>
                                                        <button
                                                            type="button"
                                                            className="autumn-mini-btn"
                                                            onClick={() =>
                                                                updateCell(
                                                                    timetableAnalysis.current.rowIdx,
                                                                    timetableAnalysis.current.dayIdx,
                                                                    { completed: true }
                                                                )
                                                            }
                                                        >
                                                            ✓ Done
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="autumn-mini-btn"
                                                            onClick={() => {
                                                                const row = currentTable.rows[timetableAnalysis.current.rowIdx];
                                                                const nextEnd = shiftTimeString(row.end, 15);
                                                                const parts = splitTime(nextEnd);
                                                                updateRowTime(
                                                                    timetableAnalysis.current.rowIdx,
                                                                    'end',
                                                                    parts.time,
                                                                    parts.meridiem
                                                                );
                                                            }}
                                                        >
                                                            +15m
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Tabbed Side Companion: Smart View | AI Builder | Habits */}
                                    <div className="autumn-card autumn-leaf-corner-br autumn-tt-companion">
                                        <div className="autumn-pill-tabs">
                                            <button
                                                type="button"
                                                className={autumnSideTab === 'smart' ? 'active' : ''}
                                                onClick={() => setAutumnSideTab('smart')}
                                            >
                                                Smart View
                                            </button>
                                            <button
                                                type="button"
                                                className={autumnSideTab === 'ai' ? 'active' : ''}
                                                onClick={() => setAutumnSideTab('ai')}
                                            >
                                                AI Builder
                                            </button>
                                            <button
                                                type="button"
                                                className={autumnSideTab === 'habits' ? 'active' : ''}
                                                onClick={() => setAutumnSideTab('habits')}
                                            >
                                                Habits ({studyHabits.length})
                                            </button>
                                        </div>

                                        {autumnSideTab === 'smart' && (
                                            <div className="smart-panel-list">
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-battery-half" /> Study load</div>
                                                    <div className="smart-stat-value">{formatDiff(timetableAnalysis.totalMinutes)} scheduled ({timetableAnalysis.loadPercent}%)</div>
                                                    <div className="load-meter-track"><div className="load-meter-fill" style={{ width: `${timetableAnalysis.loadPercent}%` }} /></div>
                                                </div>
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-mug-hot" /> Free time finder</div>
                                                    <div className="smart-stat-value">{timetableAnalysis.gapLabel}</div>
                                                </div>
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-heart-pulse" /> Break suggestion</div>
                                                    <div className="smart-stat-value">{timetableAnalysis.breakSuggestion}</div>
                                                </div>
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-triangle-exclamation" /> Conflicts</div>
                                                    <div className="smart-stat-value">{timetableAnalysis.conflicts === 0 ? 'No overlapping blocks' : `${timetableAnalysis.conflicts} overlapping slot(s)`}</div>
                                                </div>
                                            </div>
                                        )}

                                        {autumnSideTab === 'ai' && (
                                            <div className="autumn-tab-body">
                                                <div className="autumn-compose-bar">
                                                    <input
                                                        placeholder="e.g., Free 4–10 PM, focus Math & DS..."
                                                        value={aiSchedPrompt}
                                                        onChange={(e) => {
                                                            setAiSchedPrompt(e.target.value);
                                                            if (aiSchedError) setAiSchedError('');
                                                        }}
                                                        onKeyDown={(e) => e.key === 'Enter' && handleBuildAiSchedule()}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="autumn-send-circle"
                                                        disabled={aiSchedLoading}
                                                        aria-label="Generate AI timetable"
                                                        onClick={() => handleBuildAiSchedule()}
                                                    >
                                                        <i className={`fas ${aiSchedLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
                                                    </button>
                                                </div>
                                                <div className="autumn-quick-presets">
                                                    <button type="button" onClick={() => handleBuildAiSchedule('Exam week intensive study from 9 AM to 8 PM with 15-minute breaks and lunch')}>
                                                        Exam week
                                                    </button>
                                                    <button type="button" onClick={() => handleBuildAiSchedule('After-college study blocks from 5 PM to 10 PM mixing tough subjects and light review')}>
                                                        5–10 PM blocks
                                                    </button>
                                                    <button type="button" onClick={() => handleBuildAiSchedule('Light low-stress revision schedule with active recall and long rest breaks')}>
                                                        Low-stress
                                                    </button>
                                                </div>
                                                {aiSchedError && <p className="ai-sched-error">{aiSchedError}</p>}
                                                {aiSchedPreview && aiSchedPreview.mode === 'timetable' && (
                                                    <div className="ai-sched-preview">
                                                        <div className="ai-sched-preview-head">
                                                            <span>{aiSchedPreview.summary}</span>
                                                            <button type="button" className="save-schedule-btn" onClick={handleApplyAiSchedule}>
                                                                <i className="fas fa-check" /> Apply
                                                            </button>
                                                        </div>
                                                        <div className="ai-sched-preview-list">
                                                            {aiSchedPreview.rows.map((r, i) => (
                                                                <div key={i} className="ai-sched-preview-row">
                                                                    <strong>{r.start} – {r.end}</strong>
                                                                    <span>{(r.cells || []).map((c) => c.text || c.subject || 'Free').join(' · ')}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {autumnSideTab === 'habits' && (
                                            <div className="autumn-tab-body">
                                                <div className="autumn-compose-bar">
                                                    <input
                                                        placeholder="Add a study habit..."
                                                        value={newStudyHabit}
                                                        onChange={(e) => setNewStudyHabit(e.target.value)}
                                                        onKeyDown={(e) => e.key === 'Enter' && addHabit('study')}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="autumn-send-circle"
                                                        aria-label="Add study habit"
                                                        onClick={() => addHabit('study')}
                                                    >
                                                        <i className="fas fa-plus" />
                                                    </button>
                                                </div>
                                                <div className="autumn-checklist-box">
                                                    {studyHabits.length === 0 ? (
                                                        <div className="autumn-empty-soft">No study habits yet.</div>
                                                    ) : (
                                                        studyHabits.map((h) => {
                                                            const done = Boolean(h.doneDates?.[todayKey]);
                                                            return (
                                                                <div key={h.id} className={`autumn-check-row${done ? ' completed' : ''}`}>
                                                                    <button
                                                                        type="button"
                                                                        className={`autumn-round-check${done ? ' checked' : ''}`}
                                                                        onClick={() => toggleHabit('study', h.id)}
                                                                    >
                                                                        {done && <i className="fas fa-check" />}
                                                                    </button>
                                                                    <span className="autumn-check-text">{h.name}</span>
                                                                    <div className="autumn-row-actions">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setStudyHabits((prev) => prev.filter((item) => item.id !== h.id))}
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
                                        )}
                                    </div>
                                </>
                            ) : (
                                <>
                            {/* Now / Next */}
                            <div className="tt-card now-next-grid">
                                <section className="now-next-panel">
                                    <div className="now-next-label"><i className="fas fa-clock" /> timetable now</div>
                                    <div className="now-next-title">{timetableAnalysis.current ? timetableAnalysis.current.title : 'Free block right now'}</div>
                                    <div className="now-next-meta">
                                        <span className="now-next-pill"><i className="fas fa-hourglass-half" /> {timetableAnalysis.current ? `${timetableAnalysis.current.start >= 0 ? minutesToTimeStr(timetableAnalysis.current.start) : '--'} – ${minutesToTimeStr(timetableAnalysis.current.end)}` : '--'}</span>
                                        <span className="now-next-pill"><i className="fas fa-stopwatch" /> {timetableAnalysis.current ? `${formatDiff(timetableAnalysis.current.end - nowMinutes)} left` : 'relaxed'}</span>
                                    </div>
                                    {timetableAnalysis.current && (
                                        <div className="now-next-actions">
                                            <button type="button" className="now-next-action" onClick={() => updateCell(timetableAnalysis.current.rowIdx, timetableAnalysis.current.dayIdx, { completed: true })}><i className="fas fa-check" /> done</button>
                                            <button type="button" className="now-next-action" onClick={() => updateCell(timetableAnalysis.current.rowIdx, timetableAnalysis.current.dayIdx, { completed: false })}><i className="fas fa-clock" /> pending</button>
                                            <button type="button" className="now-next-action" onClick={() => { const row = currentTable.rows[timetableAnalysis.current.rowIdx]; const nextEnd = shiftTimeString(row.end, 15); const parts = splitTime(nextEnd); updateRowTime(timetableAnalysis.current.rowIdx, 'end', parts.time, parts.meridiem); }}><i className="fas fa-plus" /> extend 15m</button>
                                        </div>
                                    )}
                                </section>
                                <section className="now-next-panel">
                                    <div className="now-next-label"><i className="fas fa-arrow-right" /> timetable next</div>
                                    <div className="now-next-title">{timetableAnalysis.next ? timetableAnalysis.next.title : 'Nothing else scheduled today'}</div>
                                    <div className="now-next-meta">
                                        <span className="now-next-pill"><i className="fas fa-calendar-day" /> {timetableAnalysis.next ? minutesToTimeStr(timetableAnalysis.next.start) : '--'}</span>
                                        <span className="now-next-pill"><i className="fas fa-bell" /> {timetableAnalysis.next ? `in ${formatDiff(timetableAnalysis.next.start - nowMinutes)}` : '--'}</span>
                                    </div>
                                </section>
                            </div>

                            {/* Smart View */}
                            <div className="tt-card">
                                <h2><i className="fas fa-chart-line" /> timetable smart view</h2>
                                <div className="smart-panel-list">
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-battery-half" /> study load</div>
                                        <div className="smart-stat-value">{formatDiff(timetableAnalysis.totalMinutes)} scheduled ({timetableAnalysis.loadPercent}%)</div>
                                        <div className="load-meter-track"><div className="load-meter-fill" style={{ width: `${timetableAnalysis.loadPercent}%` }} /></div>
                                    </div>
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-mug-hot" /> free time finder</div>
                                        <div className="smart-stat-value">{timetableAnalysis.gapLabel}</div>
                                    </div>
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-heart-pulse" /> break suggestion</div>
                                        <div className="smart-stat-value">{timetableAnalysis.breakSuggestion}</div>
                                    </div>
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-triangle-exclamation" /> conflicts</div>
                                        <div className="smart-stat-value">{timetableAnalysis.conflicts === 0 ? 'No overlapping blocks detected' : `${timetableAnalysis.conflicts} overlapping time slot(s)`}</div>
                                    </div>
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-clipboard-check" /> summary</div>
                                        <div className="smart-stat-value">{timetableAnalysis.completedCount}/{timetableAnalysis.totalCount} blocks completed today</div>
                                    </div>
                                </div>
                            </div>

                            {/* Study Habit Tracker (balanced under Smart View) */}
                            <div className="tt-card">
                                <h2><i className="fas fa-repeat" /> habit tracker</h2>
                                <div className="smart-panel-list">
                                    {studyHabits.length === 0 ? (
                                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>No study habits yet.</p>
                                    ) : (
                                        studyHabits.map((h) => {
                                            const done = Boolean(h.doneDates?.[todayKey]);
                                            return (
                                                <div key={h.id} className={`habit-row${done ? ' done' : ''}`}>
                                                    <label>
                                                        <input type="checkbox" checked={done} onChange={() => toggleHabit('study', h.id)} />
                                                        <span>{h.name}</span>
                                                    </label>
                                                    <button type="button" className="habit-delete-btn" onClick={() => setStudyHabits((prev) => prev.filter((item) => item.id !== h.id))}><i className="fas fa-trash" /></button>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                                <div className="template-row" style={{ marginTop: '0.75rem' }}>
                                    <input className="template-input" placeholder="new habit" value={newStudyHabit} onChange={(e) => setNewStudyHabit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addHabit('study')} />
                                    <button type="button" className="now-next-action" onClick={() => addHabit('study')}><i className="fas fa-plus" /> add</button>
                                </div>
                            </div>
                                </>
                            )}
                        </div>
                    </div>
                ) : (
                    /* ===== DAILY ROUTINE VIEW ===== */
                    <div className={`schedule-view-layout tt-adaptive-layout${routineExpanded ? ' is-expanded' : ' is-collapsed'}`}>
                        <div className="timetable-col tt-grid-col">
                            <div className={`tt-card tt-grid-card${routineExpanded ? '' : ' is-collapsed'}`}>
                                <div className="tt-card-header-bar">
                                    <h2><i className="fas fa-list-check" /> {dayType} routine</h2>
                                    <div className="tt-header-bar-right">
                                        {!routineExpanded && (
                                            <span className="tt-collapsed-summary">
                                                {currentRoutine.length} blocks · {routineAnalysis.completedCount}/{routineAnalysis.totalCount} done today
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            className="table-control-btn tt-toggle-expand-btn"
                                            onClick={() => setRoutineExpanded((prev) => !prev)}
                                        >
                                            <i className={`fas ${routineExpanded ? 'fa-compress-alt' : 'fa-expand-alt'}`} />{' '}
                                            {routineExpanded ? 'Collapse Routine' : 'Expand Routine'}
                                        </button>
                                    </div>
                                </div>

                                {routineExpanded && (
                                    <>
                                <div className="routine-container">
                                    {currentRoutine.map((item, idx) => {
                                        const startParts = splitTime(item.time);
                                        const endParts = splitTime(item.endTime || shiftTimeString(item.time, 45));
                                        return (
                                            <div
                                                key={item.id || idx}
                                                className={`routine-item${item.completed ? ' completed' : ''}`}
                                                draggable
                                                onDragStart={() => setDraggedRoutineIndex(idx)}
                                                onDragOver={(e) => e.preventDefault()}
                                                onDrop={() => handleRoutineDrop(idx)}
                                            >
                                                <div className="time-range-control">
                                                    <div className="time-input-group">
                                                        <input value={startParts.time} onChange={(e) => updateRoutineItem(idx, { time: `${cleanRoutineTimeInput(e.target.value)} ${startParts.meridiem}` })} />
                                                        <button type="button" className="time-meridiem" onClick={() => updateRoutineItem(idx, { time: `${startParts.time} ${startParts.meridiem === 'AM' ? 'PM' : 'AM'}` })}>{startParts.meridiem}</button>
                                                    </div>
                                                    <span className="time-range-divider">to</span>
                                                    <div className="time-input-group">
                                                        <input value={endParts.time} onChange={(e) => updateRoutineItem(idx, { endTime: `${cleanRoutineTimeInput(e.target.value)} ${endParts.meridiem}` })} />
                                                        <button type="button" className="time-meridiem" onClick={() => updateRoutineItem(idx, { endTime: `${endParts.time} ${endParts.meridiem === 'AM' ? 'PM' : 'AM'}` })}>{endParts.meridiem}</button>
                                                    </div>
                                                </div>
                                                <input className="routine-task" value={item.task} placeholder="task description" onChange={(e) => updateRoutineItem(idx, { task: e.target.value })} />
                                                <div className="routine-item-footer">
                                                    <div className="routine-status-actions">
                                                        <button type="button" className={`routine-status-btn${!item.completed ? ' active' : ''}`} onClick={() => updateRoutineItem(idx, { completed: false })}>pending</button>
                                                        <button type="button" className={`routine-status-btn${item.completed ? ' active' : ''}`} onClick={() => updateRoutineItem(idx, { completed: true })}>done</button>
                                                    </div>
                                                    <button type="button" className="delete-routine" onClick={() => setCurrentRoutine((prev) => prev.filter((_, i) => i !== idx))} aria-label="Delete routine item">
                                                        <i className="fas fa-times-circle" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="schedule-actions-bar">
                                    <div className="routine-actions" style={{ marginTop: 0 }}>
                                        <button type="button" className="add-routine-btn" onClick={() => setCurrentRoutine((prev) => [...prev, { id: `rt-${Date.now()}`, time: '9:00 AM', endTime: '9:45 AM', task: 'New task', completed: false }])}><i className="fas fa-plus-circle" /> add task</button>
                                        <button type="button" className="save-routine-btn" onClick={() => showToast('Routine saved', `${dayType} routine updated`, 'success')}><i className="fas fa-save" /> save</button>
                                    </div>
                                    <div className="inline-templates-strip">
                                        <input
                                            className="template-input"
                                            placeholder="save routine template..."
                                            value={rtTemplateName}
                                            onChange={(e) => setRtTemplateName(e.target.value)}
                                        />
                                        <button type="button" className="now-next-action" onClick={() => saveTemplate('routine')}>
                                            <i className="fas fa-folder-plus" /> save
                                        </button>
                                        <select
                                            className="template-select"
                                            value={rtSelectedTemplate}
                                            onChange={(e) => setRtSelectedTemplate(e.target.value)}
                                            aria-label="Saved routine templates"
                                        >
                                            <option value="">saved templates ({routineTemplates.length})</option>
                                            {routineTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                                        </select>
                                        <button type="button" className="now-next-action" onClick={() => loadTemplate('routine')}>
                                            <i className="fas fa-upload" /> load
                                        </button>
                                        <button type="button" className="now-next-action" onClick={() => deleteTemplate('routine')} title="Delete selected template">
                                            <i className="fas fa-trash" />
                                        </button>
                                    </div>
                                </div>
                                    </>
                                )}
                            </div>

                            {/* AI Routine Builder Card (non-Autumn; in Autumn it lives in the tabbed right card!) */}
                            {!isAutumnTheme && (
                            <div className="tt-card ai-schedule-card">
                                <h2>
                                    <i className="fas fa-wand-magic-sparkles" /> ai daily routine builder
                                </h2>
                                <p className="ai-sched-sub">
                                    Tell Gemini your wake-up time, energy peak, and study goals to craft a balanced {dayType} routine with built-in rest &amp; meals.
                                </p>
                                <div className="ai-sched-input-row">
                                    <input
                                        className="template-input"
                                        placeholder="e.g., Wake at 7:30 AM, deep focus before noon, gym at 6 PM, wind down at 10 PM..."
                                        value={aiSchedPrompt}
                                        onChange={(e) => {
                                            setAiSchedPrompt(e.target.value);
                                            if (aiSchedError) setAiSchedError('');
                                        }}
                                        onKeyDown={(e) => e.key === 'Enter' && handleBuildAiSchedule()}
                                    />
                                    <button
                                        type="button"
                                        className="save-schedule-btn"
                                        disabled={aiSchedLoading}
                                        onClick={() => handleBuildAiSchedule()}
                                    >
                                        <i className={`fas ${aiSchedLoading ? 'fa-spinner fa-spin' : 'fa-sparkles'}`} />{' '}
                                        {aiSchedLoading ? 'Building...' : 'Generate'}
                                    </button>
                                </div>
                                <div className="ai-sched-presets">
                                    <span>Presets:</span>
                                    <button type="button" onClick={() => handleBuildAiSchedule('Early bird 6:30 AM routine with morning deep focus, walks, and 10 PM wind-down')}>
                                        Early bird flow
                                    </button>
                                    <button type="button" onClick={() => handleBuildAiSchedule('Night owl study routine starting at 10 AM with late-evening deep work and breaks')}>
                                        Night owl pace
                                    </button>
                                    <button type="button" onClick={() => handleBuildAiSchedule('Gentle weekend reset mixing light revision, movement, and guilt-free rest')}>
                                        Weekend reset
                                    </button>
                                </div>
                                {aiSchedError && <p className="ai-sched-error">{aiSchedError}</p>}
                                {aiSchedPreview && aiSchedPreview.mode === 'routine' && (
                                    <div className="ai-sched-preview">
                                        <div className="ai-sched-preview-head">
                                            <span>{aiSchedPreview.summary}</span>
                                            <button type="button" className="save-schedule-btn" onClick={handleApplyAiSchedule}>
                                                <i className="fas fa-check" /> Apply to Routine
                                            </button>
                                        </div>
                                        <div className="ai-sched-preview-list">
                                            {aiSchedPreview.routine.map((r, i) => (
                                                <div key={i} className="ai-sched-preview-row">
                                                    <strong>{r.time} – {r.endTime}</strong>
                                                    <span>{r.task}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            )}
                        </div>

                        <div className="timetable-col tt-companion-col">
                            {isAutumnTheme ? (
                                <>
                                    {/* Signature Circular Routine Load Ring + Live Now/Next Card */}
                                    <div className="autumn-card autumn-watercolor-focal autumn-tt-ring-card">
                                        <div className="autumn-card-head">
                                            <h2 className="autumn-card-title">
                                                <i className="fas fa-list-check autumn-cal-icon" />
                                                <span>Routine Flow</span>
                                            </h2>
                                            <span className="autumn-ribbon-stat">
                                                {routineAnalysis.completedCount}/{routineAnalysis.totalCount} done
                                            </span>
                                        </div>
                                        <div className="autumn-tt-focal-split">
                                            <div className="autumn-mini-ring-wrap">
                                                <svg viewBox="0 0 120 120" aria-hidden="true">
                                                    <circle
                                                        cx="60"
                                                        cy="60"
                                                        r={loadRingR}
                                                        fill="rgba(255, 249, 241, 0.56)"
                                                        stroke="rgba(var(--accent-dark-rgb, 203, 181, 155), 0.36)"
                                                        strokeWidth="8"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${loadRingArc} ${loadRingC}`}
                                                        transform="rotate(129.5 60 60)"
                                                    />
                                                    <circle
                                                        cx="60"
                                                        cy="60"
                                                        r={loadRingR}
                                                        fill="none"
                                                        stroke="var(--sl-accent, #c95114)"
                                                        strokeWidth="8.5"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${loadRingFill} ${loadRingC}`}
                                                        transform="rotate(129.5 60 60)"
                                                    />
                                                </svg>
                                                <div className="autumn-mini-ring-center">
                                                    <strong>{routineAnalysis.loadPercent}%</strong>
                                                    <span>planned</span>
                                                </div>
                                            </div>

                                            <div className="autumn-tt-now-stack">
                                                <div className="autumn-tt-now-pill">
                                                    <small>NOW</small>
                                                    <strong>{routineAnalysis.current ? routineAnalysis.current.title : 'Open time right now'}</strong>
                                                    <span>
                                                        {routineAnalysis.current
                                                            ? `${formatDiff(routineAnalysis.current.end - nowMinutes)} left`
                                                            : '--'}
                                                    </span>
                                                </div>
                                                <div className="autumn-tt-now-pill">
                                                    <small>NEXT</small>
                                                    <strong>{routineAnalysis.next ? routineAnalysis.next.title : 'No more items today'}</strong>
                                                    <span>
                                                        {routineAnalysis.next
                                                            ? `in ${formatDiff(routineAnalysis.next.start - nowMinutes)}`
                                                            : '--'}
                                                    </span>
                                                </div>
                                                {routineAnalysis.current && (
                                                    <div className="autumn-pomo-sub-actions" style={{ justifyContent: 'flex-start' }}>
                                                        <button
                                                            type="button"
                                                            className="autumn-mini-btn"
                                                            onClick={() => updateRoutineItem(routineAnalysis.current.itemIdx, { completed: true })}
                                                        >
                                                            ✓ Done
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="autumn-mini-btn"
                                                            onClick={() => {
                                                                const cur = currentRoutine[routineAnalysis.current.itemIdx];
                                                                updateRoutineItem(routineAnalysis.current.itemIdx, {
                                                                    endTime: shiftTimeString(cur.endTime || shiftTimeString(cur.time, 45), 15),
                                                                });
                                                            }}
                                                        >
                                                            +15m
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Tabbed Routine Companion: Smart View | AI Routine | Habits */}
                                    <div className="autumn-card autumn-leaf-corner-br autumn-tt-companion">
                                        <div className="autumn-pill-tabs">
                                            <button
                                                type="button"
                                                className={autumnSideTab === 'smart' ? 'active' : ''}
                                                onClick={() => setAutumnSideTab('smart')}
                                            >
                                                Smart View
                                            </button>
                                            <button
                                                type="button"
                                                className={autumnSideTab === 'ai' ? 'active' : ''}
                                                onClick={() => setAutumnSideTab('ai')}
                                            >
                                                AI Routine
                                            </button>
                                            <button
                                                type="button"
                                                className={autumnSideTab === 'habits' ? 'active' : ''}
                                                onClick={() => setAutumnSideTab('habits')}
                                            >
                                                Habits ({routineHabits.length})
                                            </button>
                                        </div>

                                        {autumnSideTab === 'smart' && (
                                            <div className="smart-panel-list">
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-battery-half" /> Routine load</div>
                                                    <div className="smart-stat-value">{formatDiff(routineAnalysis.totalMinutes)} planned ({routineAnalysis.loadPercent}%)</div>
                                                    <div className="load-meter-track"><div className="load-meter-fill" style={{ width: `${routineAnalysis.loadPercent}%` }} /></div>
                                                </div>
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-mug-hot" /> Free time finder</div>
                                                    <div className="smart-stat-value">{routineAnalysis.gapLabel}</div>
                                                </div>
                                                <div className="smart-stat">
                                                    <div className="smart-stat-label"><i className="fas fa-fire" /> Completion</div>
                                                    <div className="smart-stat-value">
                                                        {routineAnalysis.completedCount}/{routineAnalysis.totalCount} items done
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {autumnSideTab === 'ai' && (
                                            <div className="autumn-tab-body">
                                                <div className="autumn-compose-bar">
                                                    <input
                                                        placeholder="e.g., Wake 7:30 AM, deep focus, gym 6 PM..."
                                                        value={aiSchedPrompt}
                                                        onChange={(e) => {
                                                            setAiSchedPrompt(e.target.value);
                                                            if (aiSchedError) setAiSchedError('');
                                                        }}
                                                        onKeyDown={(e) => e.key === 'Enter' && handleBuildAiSchedule()}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="autumn-send-circle"
                                                        disabled={aiSchedLoading}
                                                        aria-label="Generate AI routine"
                                                        onClick={() => handleBuildAiSchedule()}
                                                    >
                                                        <i className={`fas ${aiSchedLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
                                                    </button>
                                                </div>
                                                <div className="autumn-quick-presets">
                                                    <button type="button" onClick={() => handleBuildAiSchedule('Early bird 6:30 AM routine with morning deep focus, walks, and 10 PM wind-down')}>
                                                        Early bird
                                                    </button>
                                                    <button type="button" onClick={() => handleBuildAiSchedule('Night owl study routine starting at 10 AM with late-evening deep work and breaks')}>
                                                        Night owl
                                                    </button>
                                                    <button type="button" onClick={() => handleBuildAiSchedule('Gentle weekend reset mixing light revision, movement, and guilt-free rest')}>
                                                        Weekend reset
                                                    </button>
                                                </div>
                                                {aiSchedError && <p className="ai-sched-error">{aiSchedError}</p>}
                                                {aiSchedPreview && aiSchedPreview.mode === 'routine' && (
                                                    <div className="ai-sched-preview">
                                                        <div className="ai-sched-preview-head">
                                                            <span>{aiSchedPreview.summary}</span>
                                                            <button type="button" className="save-schedule-btn" onClick={handleApplyAiSchedule}>
                                                                <i className="fas fa-check" /> Apply
                                                            </button>
                                                        </div>
                                                        <div className="ai-sched-preview-list">
                                                            {aiSchedPreview.routine.map((r, i) => (
                                                                <div key={i} className="ai-sched-preview-row">
                                                                    <strong>{r.time} – {r.endTime}</strong>
                                                                    <span>{r.task}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {autumnSideTab === 'habits' && (
                                            <div className="autumn-tab-body">
                                                <div className="autumn-compose-bar">
                                                    <input
                                                        placeholder="Add a routine habit..."
                                                        value={newRoutineHabit}
                                                        onChange={(e) => setNewRoutineHabit(e.target.value)}
                                                        onKeyDown={(e) => e.key === 'Enter' && addHabit('routine')}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="autumn-send-circle"
                                                        aria-label="Add routine habit"
                                                        onClick={() => addHabit('routine')}
                                                    >
                                                        <i className="fas fa-plus" />
                                                    </button>
                                                </div>
                                                <div className="autumn-checklist-box">
                                                    {routineHabits.length === 0 ? (
                                                        <div className="autumn-empty-soft">No routine habits yet.</div>
                                                    ) : (
                                                        routineHabits.map((h) => {
                                                            const done = Boolean(h.doneDates?.[todayKey]);
                                                            return (
                                                                <div key={h.id} className={`autumn-check-row${done ? ' completed' : ''}`}>
                                                                    <button
                                                                        type="button"
                                                                        className={`autumn-round-check${done ? ' checked' : ''}`}
                                                                        onClick={() => toggleHabit('routine', h.id)}
                                                                    >
                                                                        {done && <i className="fas fa-check" />}
                                                                    </button>
                                                                    <span className="autumn-check-text">{h.name}</span>
                                                                    <div className="autumn-row-actions">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setRoutineHabits((prev) => prev.filter((item) => item.id !== h.id))}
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
                                        )}
                                    </div>
                                </>
                            ) : (
                                <>
                            {/* Routine Now / Next */}
                            <div className="tt-card now-next-grid">
                                <section className="now-next-panel">
                                    <div className="now-next-label"><i className="fas fa-clock" /> routine now</div>
                                    <div className="now-next-title">{routineAnalysis.current ? routineAnalysis.current.title : 'Open time right now'}</div>
                                    <div className="now-next-meta">
                                        <span className="now-next-pill"><i className="fas fa-hourglass-half" /> {routineAnalysis.current ? `${minutesToTimeStr(routineAnalysis.current.start)} – ${minutesToTimeStr(routineAnalysis.current.end)}` : '--'}</span>
                                        <span className="now-next-pill"><i className="fas fa-stopwatch" /> {routineAnalysis.current ? `${formatDiff(routineAnalysis.current.end - nowMinutes)} left` : '--'}</span>
                                    </div>
                                    {routineAnalysis.current && (
                                        <div className="now-next-actions">
                                            <button type="button" className="now-next-action" onClick={() => updateRoutineItem(routineAnalysis.current.itemIdx, { completed: true })}><i className="fas fa-check" /> done</button>
                                            <button type="button" className="now-next-action" onClick={() => updateRoutineItem(routineAnalysis.current.itemIdx, { completed: false })}><i className="fas fa-clock" /> pending</button>
                                            <button type="button" className="now-next-action" onClick={() => { const cur = currentRoutine[routineAnalysis.current.itemIdx]; updateRoutineItem(routineAnalysis.current.itemIdx, { time: shiftTimeString(cur.time, 15), endTime: shiftTimeString(cur.endTime || shiftTimeString(cur.time, 45), 15) }); }}><i className="fas fa-forward" /> shift 15m</button>
                                            <button type="button" className="now-next-action" onClick={() => { const cur = currentRoutine[routineAnalysis.current.itemIdx]; updateRoutineItem(routineAnalysis.current.itemIdx, { endTime: shiftTimeString(cur.endTime || shiftTimeString(cur.time, 45), 15) }); }}><i className="fas fa-plus" /> extend 15m</button>
                                        </div>
                                    )}
                                </section>
                                <section className="now-next-panel">
                                    <div className="now-next-label"><i className="fas fa-arrow-right" /> routine next</div>
                                    <div className="now-next-title">{routineAnalysis.next ? routineAnalysis.next.title : 'No more routine items today'}</div>
                                    <div className="now-next-meta">
                                        <span className="now-next-pill"><i className="fas fa-calendar-day" /> {routineAnalysis.next ? minutesToTimeStr(routineAnalysis.next.start) : '--'}</span>
                                        <span className="now-next-pill"><i className="fas fa-bell" /> {routineAnalysis.next ? `in ${formatDiff(routineAnalysis.next.start - nowMinutes)}` : '--'}</span>
                                    </div>
                                </section>
                            </div>

                            {/* Routine Smart View */}
                            <div className="tt-card">
                                <h2><i className="fas fa-chart-line" /> routine smart view</h2>
                                <div className="smart-panel-list">
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-battery-half" /> routine load</div>
                                        <div className="smart-stat-value">{formatDiff(routineAnalysis.totalMinutes)} planned ({routineAnalysis.loadPercent}%)</div>
                                        <div className="load-meter-track"><div className="load-meter-fill" style={{ width: `${routineAnalysis.loadPercent}%` }} /></div>
                                    </div>
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-mug-hot" /> free time finder</div>
                                        <div className="smart-stat-value">{routineAnalysis.gapLabel}</div>
                                    </div>
                                    <div className="smart-stat">
                                        <div className="smart-stat-label"><i className="fas fa-fire" /> completion track</div>
                                        <div className="smart-stat-value">
                                            {routineAnalysis.completedCount}/{routineAnalysis.totalCount} routine items done (
                                            {routineAnalysis.totalCount ? Math.round((routineAnalysis.completedCount / routineAnalysis.totalCount) * 100) : 0}%)
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Routine Habit Tracker (balanced under Smart View) */}
                            <div className="tt-card">
                                <h2><i className="fas fa-seedling" /> routine habit tracker</h2>
                                <div className="smart-panel-list">
                                    {routineHabits.length === 0 ? (
                                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>No routine habits yet.</p>
                                    ) : (
                                        routineHabits.map((h) => {
                                            const done = Boolean(h.doneDates?.[todayKey]);
                                            return (
                                                <div key={h.id} className={`habit-row${done ? ' done' : ''}`}>
                                                    <label>
                                                        <input type="checkbox" checked={done} onChange={() => toggleHabit('routine', h.id)} />
                                                        <span>{h.name}</span>
                                                    </label>
                                                    <button type="button" className="habit-delete-btn" onClick={() => setRoutineHabits((prev) => prev.filter((item) => item.id !== h.id))}><i className="fas fa-trash" /></button>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                                <div className="template-row" style={{ marginTop: '0.75rem' }}>
                                    <input className="template-input" placeholder="new routine habit" value={newRoutineHabit} onChange={(e) => setNewRoutineHabit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addHabit('routine')} />
                                    <button type="button" className="now-next-action" onClick={() => addHabit('routine')}><i className="fas fa-plus" /> add</button>
                                </div>
                            </div>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {/* Full-Width Subject Syllabus & Attendance ("Safe Skip") Tracker */}
                <section className="subjects-tracker-band">
                    <div className="subjects-tracker-head">
                        <div>
                            <h2>
                                <i className="fas fa-graduation-cap" /> Subject Syllabus &amp; Attendance Tracker
                            </h2>
                            <p className="subjects-tracker-sub">
                                Track chapter completion and calculate how many classes are safe to skip while meeting your target attendance.
                            </p>
                        </div>
                        <button
                            type="button"
                            className="table-control-btn"
                            onClick={importSubjectsFromTimetable}
                        >
                            <i className="fas fa-download" /> Import from Timetable
                        </button>
                    </div>

                    <form className="subjects-add-form" onSubmit={addSubjectItem}>
                        <input
                            className="template-input"
                            placeholder="Subject / course name (e.g., Data Structures)"
                            maxLength={60}
                            value={newSubjectName}
                            onChange={(e) => setNewSubjectName(e.target.value)}
                        />
                        <label className="subjects-inline-field">
                            <span>Chapters</span>
                            <input
                                type="number"
                                min={1}
                                max={200}
                                value={newSubjectChapters}
                                onChange={(e) => setNewSubjectChapters(e.target.value)}
                            />
                        </label>
                        <label className="subjects-inline-field">
                            <span>Target %</span>
                            <input
                                type="number"
                                min={50}
                                max={99}
                                value={newSubjectTarget}
                                onChange={(e) => setNewSubjectTarget(e.target.value)}
                            />
                        </label>
                        <button type="submit" className="save-schedule-btn">
                            <i className="fas fa-plus" /> Add Subject
                        </button>
                    </form>

                    {subjectsTracker.length === 0 ? (
                        <div className="subjects-empty">
                            No subjects tracked yet — add a course above or click <strong>Import from Timetable</strong>.
                        </div>
                    ) : (
                        <div className="subjects-grid">
                            {subjectsTracker.map((item) => {
                                const syllabusPct =
                                    item.chaptersTotal > 0
                                        ? Math.min(100, Math.round((item.chaptersDone / item.chaptersTotal) * 100))
                                        : 0;
                                const att = getAttendanceMeta(item);
                                return (
                                    <div key={item.id} className="subject-tracker-card">
                                        <div className="subject-tracker-top">
                                            <strong>{item.name}</strong>
                                            <div className="subject-tracker-top-right">
                                                <span className="subject-target-pill">Goal {item.targetPercent}%</span>
                                                <button
                                                    type="button"
                                                    className="habit-delete-btn"
                                                    title="Remove subject"
                                                    onClick={() => deleteSubjectTracker(item)}
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Syllabus Progress */}
                                        <div className="subject-metric-block">
                                            <div className="subject-metric-row">
                                                <span><i className="fas fa-book" /> Syllabus: {item.chaptersDone}/{item.chaptersTotal} chapters ({syllabusPct}%)</span>
                                                <div className="subject-step-btns">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            updateSubjectTracker(item.id, (s) => ({
                                                                ...s,
                                                                chaptersDone: Math.max(0, s.chaptersDone - 1),
                                                            }))
                                                        }
                                                    >
                                                        −
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            updateSubjectTracker(item.id, (s) => ({
                                                                ...s,
                                                                chaptersDone: Math.min(s.chaptersTotal, s.chaptersDone + 1),
                                                            }))
                                                        }
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            </div>
                                            <div className="load-meter-track">
                                                <div className="load-meter-fill" style={{ width: `${syllabusPct}%` }} />
                                            </div>
                                        </div>

                                        {/* Attendance & Safe Skip */}
                                        <div className="subject-metric-block">
                                            <div className="subject-metric-row">
                                                <span>
                                                    <i className="fas fa-user-check" /> Attendance: {item.attended}/{item.totalClasses}{' '}
                                                    {att.percent !== null ? `(${att.percent}%)` : ''}
                                                </span>
                                                <div className="subject-att-btns">
                                                    <button
                                                        type="button"
                                                        className="att-btn present"
                                                        onClick={() =>
                                                            updateSubjectTracker(item.id, (s) => ({
                                                                ...s,
                                                                attended: s.attended + 1,
                                                                totalClasses: s.totalClasses + 1,
                                                            }))
                                                        }
                                                    >
                                                        + Present
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="att-btn missed"
                                                        onClick={() =>
                                                            updateSubjectTracker(item.id, (s) => ({
                                                                ...s,
                                                                totalClasses: s.totalClasses + 1,
                                                            }))
                                                        }
                                                    >
                                                        + Missed
                                                    </button>
                                                    {item.totalClasses > 0 && (
                                                        <button
                                                            type="button"
                                                            className="att-btn reset"
                                                            title="Reset attendance counts"
                                                            onClick={() =>
                                                                updateSubjectTracker(item.id, (s) => ({
                                                                    ...s,
                                                                    attended: 0,
                                                                    totalClasses: 0,
                                                                }))
                                                            }
                                                        >
                                                            ↺
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                            <div className={`safe-skip-badge ${att.tone}`}>
                                                <i className={`fas ${att.tone === 'safe' ? 'fa-shield-check' : att.tone === 'danger' ? 'fa-triangle-exclamation' : 'fa-circle-info'}`} />{' '}
                                                {att.message}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            </div>
    );
}
