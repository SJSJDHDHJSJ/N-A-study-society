import { useEffect, useMemo, useState } from 'react';
import CafeIcon from './CafeIcons';
import MealScannerPanel, { MealDetailStrip } from './health/MealScannerPanel';
import BluetoothTreadmillPanel from './health/BluetoothTreadmillPanel';
import { useCafe } from '../context/useCafe';
import { getLocalDateKey } from '../context/cafeConstants';
import { showDeviceNotification } from '../utils/deviceNotifications';
import './Physicalhealth.css';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TREADMILL_TRASH_RETENTION_MS = 7 * MS_PER_DAY;

const CYCLE_CONDITIONS = [
    ['pcos', 'PCOS'],
    ['endometriosis', 'Endometriosis'],
    ['pmdd', 'PMDD'],
    ['thyroid', 'Thyroid disorder'],
    ['fibroids', 'Fibroids'],
    ['adenomyosis', 'Adenomyosis'],
    ['irregular', 'Irregular periods'],
    ['severe-cramps', 'Severe cramps'],
    ['heavy-bleeding', 'Heavy bleeding'],
    ['migraine', 'Migraine around cycle'],
    ['prefer-not', 'Prefer not to say'],
];

function getAgeRange(age) {
    const n = Number(age || 0);
    if (!n) return 'age not set';
    if (n <= 17) return 'teen student';
    if (n <= 25) return 'young adult student';
    if (n <= 40) return 'adult learner';
    return 'experienced learner';
}

function addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + Number(days || 0));
    return next;
}

function dateOnlyToUtcMs(dateString) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateString || ''));
    if (!match) return null;
    const [, yearText, monthText, dayText] = match;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(0, 0, 0, 0);
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }
    return date.getTime();
}

function getPeriodDaysFromDates(startDate, endDate) {
    if (!startDate || !endDate) return null;
    const start = dateOnlyToUtcMs(startDate);
    const end = dateOnlyToUtcMs(endDate);
    if (start === null || end === null || end < start) return null;
    return Math.floor((end - start) / MS_PER_DAY) + 1;
}

function getObservedCycleLength(periodStarts) {
    const starts = [...new Set((Array.isArray(periodStarts) ? periodStarts : [])
        .filter((date) => dateOnlyToUtcMs(date) !== null))]
        .sort((a, b) => dateOnlyToUtcMs(a) - dateOnlyToUtcMs(b));
    const intervals = [];
    for (let index = 1; index < starts.length; index += 1) {
        const days = Math.round(
            (dateOnlyToUtcMs(starts[index]) - dateOnlyToUtcMs(starts[index - 1])) / MS_PER_DAY
        );
        if (days >= 21 && days <= 45) intervals.push(days);
    }
    const recentIntervals = intervals.slice(-6).sort((a, b) => a - b);
    if (recentIntervals.length < 3) return null;
    const middle = Math.floor(recentIntervals.length / 2);
    const median = recentIntervals.length % 2
        ? recentIntervals[middle]
        : (recentIntervals[middle - 1] + recentIntervals[middle]) / 2;
    return {
        length: Math.round(median),
        intervalsUsed: recentIntervals.length,
        min: recentIntervals[0],
        max: recentIntervals[recentIntervals.length - 1],
    };
}

function formatShortDate(date) {
    if (!date || Number.isNaN(date.getTime())) return 'Not enough data';
    return date.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

function minutesFromTime(time) {
    const [h, m] = String(time || '').split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
}

function formatMedicationTime(time) {
    const minutes = minutesFromTime(time);
    if (minutes === null) return String(time || '');
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    return `${hour % 12 || 12}:${String(minute).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`;
}

function computeCyclePhase(cycleSetup, todayStr) {
    const lastStartMs = dateOnlyToUtcMs(cycleSetup?.lastPeriodStart);
    const todayMs = dateOnlyToUtcMs(todayStr);
    const rawCycleLength = Number(cycleSetup?.cycleLength || 28);
    const rawPeriodLength = Number(cycleSetup?.periodLength || 5);
    if (
        lastStartMs === null ||
        todayMs === null ||
        lastStartMs > todayMs ||
        !Number.isInteger(rawCycleLength) ||
        rawCycleLength < 21 ||
        rawCycleLength > 45 ||
        !Number.isInteger(rawPeriodLength) ||
        rawPeriodLength < 1 ||
        rawPeriodLength > 10
    ) {
        return null;
    }

    const cycleLength = rawCycleLength;
    const periodLength = rawPeriodLength;
    const elapsed = Math.floor((todayMs - lastStartMs) / MS_PER_DAY);
    const cycleDay = (elapsed % cycleLength) + 1;
    const cyclesAhead = Math.floor(elapsed / cycleLength) + 1;
    const nextPeriod = new Date(lastStartMs + cyclesAhead * cycleLength * MS_PER_DAY);
    const ovulationDay = cycleLength - 14;
    const fertileWindowStartDay = Math.max(periodLength + 1, ovulationDay - 5);
    const fertileWindowEndDay = Math.max(fertileWindowStartDay, ovulationDay + 1);

    let phase = 'Follicular';
    let study = 'Some people notice energy changes in this phase; use your own experience to guide your routine.';
    if (cycleDay <= periodLength) {
        phase = 'Menstrual';
        study = 'If you feel discomfort or lower energy, lighter review and extra rest may suit you.';
    } else if (cycleDay >= fertileWindowStartDay && cycleDay <= fertileWindowEndDay) {
        phase = 'Estimated fertile window';
        study = 'Calendar estimate only; ovulation timing can vary from cycle to cycle.';
    } else if (cycleDay > fertileWindowEndDay) {
        phase = 'Luteal';
        study = 'Some people prefer flexible, shorter focus blocks; individual experience varies.';
    }

    return {
        cycleDay,
        cycleLength,
        periodLength,
        nextPeriod,
        ovulationDay,
        fertileWindowStartDay,
        fertileWindowEndDay,
        phase,
        study,
    };
}

function wantsCycleFromProfile(profile) {
    return Boolean(
        profile?.usePeriodTracker ||
            profile?.womenHealthOptIn ||
            profile?.womenHealthDashboard === 'show'
    );
}

export default function Physicalhealth() {
    const { profile, user, now, updateProfile, showToast, waterCount, setWaterCount } = useCafe();
    const isAutumnTheme = true;
    const [autumnWellTab, setAutumnWellTab] = useState('cycle'); // 'cycle' | 'tips'
    const [waterUnit, setWaterUnit] = useState(() => {
        const saved = localStorage.getItem('studyCafeWaterUnit');
        return ['cups', 'litres', 'ml'].includes(saved) ? saved : 'cups';
    });
    const [customWaterAdd, setCustomWaterAdd] = useState('');
    const todayStr = getLocalDateKey(now);

    useEffect(() => {
        try {
            localStorage.setItem('studyCafeWaterUnit', waterUnit);
        } catch {
            // Ignore
        }
    }, [waterUnit]);

    // Start setup/add drawers collapsed by default so daily trackers stay balanced with zero empty voids
    const [wellnessSetupOpen, setWellnessSetupOpen] = useState(false);
    const [medFormOpen, setMedFormOpen] = useState(false);

    // Wellness form state
    const [healthRating, setHealthRating] = useState(() => profile.healthRating || '');
    const [sleepHours, setSleepHours] = useState(() => profile.sleepHours || '');
    const [waterIntake, setWaterIntake] = useState(() => profile.waterIntake || '');
    const [exerciseHabits, setExerciseHabits] = useState(() => profile.exerciseHabits || '');
    const [usePeriodChoice, setUsePeriodChoice] = useState(() =>
        wantsCycleFromProfile(profile) ? 'yes' : 'no'
    );
    const [allergies, setAllergies] = useState(() => profile.allergies || '');

    // Cycle tools state
    const [cycleLastStart, setCycleLastStart] = useState(
        () => profile.cycleSetup?.lastPeriodStart || ''
    );
    const [cycleLastEnd, setCycleLastEnd] = useState(
        () => profile.cycleSetup?.lastPeriodEnd || ''
    );
    const [cycleLength, setCycleLength] = useState(
        () => String(profile.cycleSetup?.cycleLength || 28)
    );
    const [cycleRegularity, setCycleRegularity] = useState(
        () => profile.cycleSetup?.regularity || ''
    );
    const [cycleConditions, setCycleConditions] = useState(
        () => profile.cycleSetup?.conditions || []
    );
    const [cycleLogDate, setCycleLogDate] = useState(todayStr);
    const [cycleSymptoms, setCycleSymptoms] = useState(
        () => profile.cycleSetup?.symptomLog?.[todayStr] || profile.cycleSetup?.symptoms || ''
    );

    // Medication form state
    const [medName, setMedName] = useState('');
    const [medKind, setMedKind] = useState('');
    const [medDose, setMedDose] = useState('');
    const [medTimes, setMedTimes] = useState('');
    const [medFrequency, setMedFrequency] = useState('daily');
    const [medFoodTiming, setMedFoodTiming] = useState('');
    const [medFoodNote, setMedFoodNote] = useState('');
    const [medReminder, setMedReminder] = useState('yes');
    const [medNotes, setMedNotes] = useState('');
    const [medRefillDate, setMedRefillDate] = useState('');

    const displayName =
        profile.firstName || profile.displayName || profile.username || user?.displayName || 'there';
    const wantsCycle = wantsCycleFromProfile(profile);
    const cycleMealSyncEnabled = Boolean(profile.cycleMealSyncEnabled);
    const periodDaysFromDates = getPeriodDaysFromDates(cycleLastStart, cycleLastEnd);
    const todayDateMs = dateOnlyToUtcMs(todayStr);
    const startDateMs = dateOnlyToUtcMs(cycleLastStart);
    const endDateMs = dateOnlyToUtcMs(cycleLastEnd);
    const invalidCycleStart = Boolean(
        cycleLastStart && (startDateMs === null || todayDateMs === null || startDateMs > todayDateMs)
    );
    const invalidCycleEnd = Boolean(
        cycleLastEnd &&
            (!cycleLastStart ||
                endDateMs === null ||
                todayDateMs === null ||
                endDateMs > todayDateMs ||
                periodDaysFromDates === null ||
                periodDaysFromDates > 10)
    );
    const storedPeriodLength = Number(profile.cycleSetup?.periodLength || 5);
    const effectivePeriodLength =
        periodDaysFromDates !== null && periodDaysFromDates >= 1 && periodDaysFromDates <= 10
            ? periodDaysFromDates
            : Number.isInteger(storedPeriodLength) && storedPeriodLength >= 1 && storedPeriodLength <= 10
              ? storedPeriodLength
              : 5;
    const enteredCycleLength = Number(cycleLength);
    const observedCycleLength =
        cycleRegularity === 'regular'
            ? getObservedCycleLength([
                  ...(Array.isArray(profile.cycleSetup?.periodStarts)
                      ? profile.cycleSetup.periodStarts
                      : []),
                  cycleLastStart,
              ])
            : null;
    const validCycleLength =
        Boolean(observedCycleLength) ||
        (Number.isInteger(enteredCycleLength) && enteredCycleLength >= 21 && enteredCycleLength <= 45);
    const effectiveCycleLength = observedCycleLength?.length || enteredCycleLength;
    const invalidCycleInputs =
        invalidCycleStart || invalidCycleEnd || !validCycleLength;
    const cycleEstimateNote = observedCycleLength
        ? observedCycleLength.max - observedCycleLength.min > 7
            ? `Logged cycle lengths vary widely (${observedCycleLength.min}–${observedCycleLength.max} days), so phase and ovulation estimates may be less reliable.`
            : `Calendar estimate using the median of ${observedCycleLength.intervalsUsed} recent cycles. Ovulation can still vary; this is not contraception.`
        : 'Calendar estimate from your saved start date and typical cycle length. Ovulation can vary; this is not contraception.';

    const cycleInfo = useMemo(
        () =>
            invalidCycleInputs
                ? null
                : computeCyclePhase({
                      ...(profile.cycleSetup || {}),
                      lastPeriodStart: cycleLastStart,
                      lastPeriodEnd: cycleLastEnd,
                      cycleLength: effectiveCycleLength,
                      periodLength: effectivePeriodLength,
                  }, todayStr),
        [
            cycleLastEnd,
            cycleLastStart,
            effectiveCycleLength,
            effectivePeriodLength,
            invalidCycleInputs,
            profile.cycleSetup,
            todayStr,
        ]
    );

    const hormonePoints = useMemo(() => {
        if (!cycleInfo) return null;
        const { cycleDay, cycleLength: cycle, ovulationDay } = cycleInfo;
        const estrogenAt = (d) =>
            Math.max(
                10,
                Math.min(
                    92,
                    d < ovulationDay
                        ? 18 + (d / ovulationDay) * 72
                        : 62 - ((d - ovulationDay) / (cycle - ovulationDay || 1)) * 32
                )
            );
        const progesteroneAt = (d) =>
            Math.max(
                10,
                d <= ovulationDay
                    ? 14
                    : 18 + ((d - ovulationDay) / (cycle - ovulationDay || 1)) * 64
            );

        const days = Array.from({ length: cycle }, (_, idx) => idx + 1);
        const toPolyline = (fn) =>
            days
                .map((d) => {
                    const x = 24 + ((d - 1) / Math.max(1, cycle - 1)) * 312;
                    const y = 118 - (fn(d) / 100) * 92;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ');

        const markerX = 24 + ((cycleDay - 1) / Math.max(1, cycle - 1)) * 312;
        return {
            estrogen: toPolyline(estrogenAt),
            progesterone: toPolyline(progesteroneAt),
            markerX,
            cycle,
        };
    }, [cycleInfo]);

    const calendarDays = useMemo(() => {
        const base = new Date(`${todayStr}T00:00:00`);
        const symptomLog = profile.cycleSetup?.symptomLog || {};
        return Array.from({ length: 14 }, (_, idx) => {
            const offset = idx - 6;
            const date = addDays(base, offset);
            const key = getLocalDateKey(date);
            const cycleLabel = cycleInfo
                ? `D${((((cycleInfo.cycleDay + offset - 1) % cycleInfo.cycleLength) + cycleInfo.cycleLength) % cycleInfo.cycleLength) + 1}`
                : '';
            return {
                key,
                weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
                dayNum: date.getDate(),
                cycleLabel,
                isToday: key === todayStr,
                isLogged: Boolean(symptomLog[key]),
            };
        });
    }, [todayStr, profile.cycleSetup, cycleInfo]);

    const medicationItems = useMemo(
        () => (Array.isArray(profile.medicationItems) ? profile.medicationItems : []),
        [profile.medicationItems]
    );

    const hydrationHistory = useMemo(
        () =>
            (Array.isArray(profile.hydrationHistory) ? profile.hydrationHistory : [])
                .filter((entry) =>
                    entry &&
                    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
                    Number.isFinite(Number(entry.cups)) &&
                    Number(entry.cups) >= 0 &&
                    Number(entry.cups) <= 8
                )
                .map((entry) => ({ date: entry.date, cups: Number(entry.cups) }))
                .sort((a, b) => a.date.localeCompare(b.date))
                .slice(-30),
        [profile.hydrationHistory]
    );

    useEffect(() => {
        const nextHistory = hydrationHistory.filter((entry) => entry.date !== todayStr);
        if (waterCount > 0) nextHistory.push({ date: todayStr, cups: waterCount });
        nextHistory.sort((a, b) => a.date.localeCompare(b.date));
        const limitedHistory = nextHistory.slice(-30);
        if (JSON.stringify(limitedHistory) !== JSON.stringify(hydrationHistory)) {
            updateProfile({ hydrationHistory: limitedHistory });
        }
    }, [hydrationHistory, todayStr, updateProfile, waterCount]);

    const recentHydrationDays = Array.from({ length: 4 }, (_, index) => {
        const date = addDays(new Date(`${todayStr}T00:00:00`), index - 3);
        const dateKey = getLocalDateKey(date);
        const entry = hydrationHistory.find((item) => item.date === dateKey);
        return {
            dateKey,
            weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
            cups: dateKey === todayStr ? waterCount : entry?.cups,
        };
    });

    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nextMedicationDose = medicationItems
        .filter((item) => item.active !== false && item.reminderEnabled)
        .flatMap((item) =>
            (Array.isArray(item.times) ? item.times : [])
                .map((time) => {
                    const targetMinutes = minutesFromTime(time);
                    return targetMinutes === null
                        ? null
                        : {
                              item,
                              time,
                              minutesUntil: (targetMinutes - nowMinutes + 1440) % 1440,
                          };
                })
                .filter(Boolean)
        )
        .sort((a, b) => a.minutesUntil - b.minutesUntil)[0];

    const nextRefill = medicationItems
        .filter((item) => dateOnlyToUtcMs(item.refillDate) !== null)
        .map((item) => ({
            item,
            daysUntil: Math.ceil((dateOnlyToUtcMs(item.refillDate) - todayDateMs) / MS_PER_DAY),
        }))
        .sort((a, b) => a.daysUntil - b.daysUntil)[0];

    const mealLogs = useMemo(
        () => (Array.isArray(profile.mealLogs) ? profile.mealLogs : []),
        [profile.mealLogs]
    );

    const nowMs = now.getTime();

    const treadmillSessions = useMemo(() => {
        const raw = Array.isArray(profile.treadmillSessions) ? profile.treadmillSessions : [];
        const cutoff = nowMs - TREADMILL_TRASH_RETENTION_MS;
        return raw.filter((s) => {
            if (!s?.deletedAt) return true;
            const deletedMs = new Date(s.deletedAt).getTime();
            return !Number.isNaN(deletedMs) && deletedMs > cutoff;
        });
    }, [profile.treadmillSessions, nowMs]);

    // Permanently purge trashed treadmill records older than 7 days
    useEffect(() => {
        const raw = Array.isArray(profile.treadmillSessions) ? profile.treadmillSessions : [];
        if (raw.length === 0) return;
        const cutoff = Date.now() - TREADMILL_TRASH_RETENTION_MS;
        const cleaned = raw.filter((s) => {
            if (!s?.deletedAt) return true;
            const deletedMs = new Date(s.deletedAt).getTime();
            return !Number.isNaN(deletedMs) && deletedMs > cutoff;
        });
        if (cleaned.length !== raw.length) {
            updateProfile({ treadmillSessions: cleaned });
        }
    }, [profile.treadmillSessions, updateProfile]);

    const dailyEnergy = profile.dailyEnergyLog?.[todayStr] || { sleep: '', energy: '', activity: '' };

    const handleUpdateDailyEnergy = (patch) => {
        const nextLog = {
            ...(profile.dailyEnergyLog || {}),
            [todayStr]: { ...dailyEnergy, ...patch },
        };
        updateProfile({ dailyEnergyLog: nextLog });
    };

    const handleAddMeal = (meal) => {
        updateProfile({ mealLogs: [meal, ...mealLogs].slice(0, 40) });
    };

    const [expandedMealId, setExpandedMealId] = useState(null);

    const handleDeleteMeal = (id) => {
        if (expandedMealId === id) setExpandedMealId(null);
        updateProfile({ mealLogs: mealLogs.filter((m) => m.id !== id) });
    };

    const expandedMeal = useMemo(
        () => mealLogs.find((m) => m.id === expandedMealId && m.date === todayStr) || null,
        [mealLogs, expandedMealId, todayStr]
    );

    const handleSaveTreadmillSession = (session) => {
        updateProfile({ treadmillSessions: [session, ...treadmillSessions].slice(0, 100) });
    };

    const handleDeleteTreadmillSession = (id) => {
        const deletedAt = new Date().toISOString();
        updateProfile({
            treadmillSessions: treadmillSessions.map((s) =>
                s.id === id ? { ...s, deletedAt, archived: false } : s
            ),
        });
    };

    const handleRestoreTreadmillSession = (id) => {
        updateProfile({
            treadmillSessions: treadmillSessions.map((s) =>
                s.id === id ? { ...s, deletedAt: null } : s
            ),
        });
    };

    const handlePermanentDeleteTreadmillSession = (id) => {
        updateProfile({
            treadmillSessions: treadmillSessions.filter((s) => s.id !== id),
        });
    };

    const handleArchiveTreadmillSession = (id) => {
        updateProfile({
            treadmillSessions: treadmillSessions.map((s) =>
                s.id === id
                    ? { ...s, archived: true, archivedAt: new Date().toISOString(), deletedAt: null }
                    : s
            ),
        });
    };

    const handleUnarchiveTreadmillSession = (id) => {
        updateProfile({
            treadmillSessions: treadmillSessions.map((s) =>
                s.id === id ? { ...s, archived: false, archivedAt: null } : s
            ),
        });
    };

    // Medication reminder check loop every 30s
    useEffect(() => {
        const activeItems = medicationItems.filter((item) => item.active && item.reminderEnabled);
        if (!activeItems.length) return undefined;

        const checkReminders = () => {
            const now = new Date();
            const nowMinutes = now.getHours() * 60 + now.getMinutes();
            const today = getLocalDateKey(now);

            activeItems.forEach((item) => {
                (item.times || []).forEach((time) => {
                    const target = minutesFromTime(time);
                    const noticeKey = `medNotice:${item.id}:${today}:${time}`;
                    if (
                        target !== null &&
                        Math.abs(nowMinutes - target) <= 1 &&
                        localStorage.getItem(noticeKey) !== 'shown'
                    ) {
                        localStorage.setItem(noticeKey, 'shown');
                        const detail = `${item.name}${item.dose ? ` (${item.dose})` : ''}${
                            item.foodTiming ? ` - ${item.foodTiming.replace(/-/g, ' ')}` : ''
                        }`;
                        showToast('Medication reminder', detail, 'info');
                        if ('Notification' in window && Notification.permission === 'granted') {
                            try {
                                showDeviceNotification('Study Cafe reminder', {
                                    body: detail,
                                    icon: '/icons/icon-192.png',
                                    tag: noticeKey,
                                });
                            } catch {
                                // Ignore notification errors in restricted contexts
                            }
                        }
                    }
                });
            });
        };

        const id = window.setInterval(checkReminders, 30000);
        return () => window.clearInterval(id);
    }, [medicationItems, showToast]);

    const handleSaveWellness = () => {
        const enableCycle = usePeriodChoice === 'yes';
        updateProfile({
            healthRating,
            sleepHours,
            waterIntake,
            exerciseHabits,
            usePeriodTracker: enableCycle,
            womenHealthOptIn: enableCycle,
            womenHealthDashboard: enableCycle ? 'show' : 'hide',
            allergies: allergies.trim(),
        });
        showToast('Saved', 'Your health setup was updated.', 'success');
    };

    const handleEnableCycleTools = () => {
        setUsePeriodChoice('yes');
        updateProfile({
            usePeriodTracker: true,
            womenHealthOptIn: true,
            womenHealthDashboard: 'show',
        });
        showToast('Saved', 'Cycle tools are enabled.', 'success');
    };

    const handleToggleCondition = (val) => {
        setCycleConditions((prev) =>
            prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
        );
    };

    const handleSelectCalendarDate = (dateKey) => {
        setCycleLogDate(dateKey);
        const logged = profile.cycleSetup?.symptomLog?.[dateKey];
        setCycleSymptoms(logged !== undefined ? logged : profile.cycleSetup?.symptoms || '');
    };

    const handleSaveCycleSetup = () => {
        if (cycleLastEnd && !cycleLastStart) {
            showToast('Add a period start date', 'Choose the start date before saving an end date.', 'warning');
            return;
        }
        if (invalidCycleStart) {
            showToast('Check the period start date', 'The start date must be a valid date that is not in the future.', 'warning');
            return;
        }
        if (invalidCycleEnd) {
            const endMessage = endDateMs !== null && todayDateMs !== null && endDateMs > todayDateMs
                ? 'The period end date cannot be in the future.'
                : periodDaysFromDates > 10
                  ? 'Enter a period lasting 10 days or fewer, or check the dates.'
                  : 'The end date must be the same as or later than the start date.';
            showToast('Check the period dates', endMessage, 'warning');
            return;
        }
        if (!validCycleLength) {
            showToast('Check cycle length', 'Enter a whole number from 21 to 45 days.', 'warning');
            return;
        }
        const periodStarts = [...new Set([
            ...(Array.isArray(profile.cycleSetup?.periodStarts)
                ? profile.cycleSetup.periodStarts
                : []),
            cycleLastStart,
        ])]
            .filter((date) => {
                const dateMs = dateOnlyToUtcMs(date);
                return dateMs !== null && todayDateMs !== null && dateMs <= todayDateMs;
            })
            .sort((a, b) => dateOnlyToUtcMs(a) - dateOnlyToUtcMs(b))
            .slice(-12);
        const cycleLengthToSave = observedCycleLength?.length || enteredCycleLength;
        const nextLog = {
            ...(profile.cycleSetup?.symptomLog || {}),
            [cycleLogDate || todayStr]: cycleSymptoms.trim(),
        };
        const cycleSetup = {
            lastPeriodStart: cycleLastStart,
            lastPeriodEnd: cycleLastEnd,
            periodStarts,
            cycleLength: cycleLengthToSave,
            periodLength: effectivePeriodLength,
            regularity: cycleRegularity,
            conditions: cycleConditions,
            symptoms: cycleSymptoms.trim(),
            symptomLog: nextLog,
            updatedAt: new Date().toISOString(),
        };
        setUsePeriodChoice('yes');
        updateProfile({
            cycleSetup,
            usePeriodTracker: true,
            womenHealthOptIn: true,
            womenHealthDashboard: 'show',
        });
        setCycleLength(String(cycleLengthToSave));
        showToast('Saved', 'Cycle setup was updated.', 'success');
    };

    const handleAddMedication = () => {
        const trimmedName = medName.trim();
        if (!trimmedName) {
            showToast('Name needed', 'Add the medication or supplement name first.', 'warning');
            return;
        }
        const item = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: trimmedName,
            kind: medKind || 'other',
            dose: medDose.trim(),
            times: medTimes
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
            frequency: medFrequency || 'daily',
            foodTiming: medFoodTiming,
            foodNote: medFoodNote.trim(),
            refillDate: medRefillDate,
            reminderEnabled: medReminder !== 'no',
            notes: medNotes.trim(),
            active: true,
            takenLog: {},
        };
        updateProfile({ medicationItems: [...medicationItems, item] });
        setMedName('');
        setMedKind('');
        setMedDose('');
        setMedTimes('');
        setMedFoodTiming('');
        setMedFoodNote('');
        setMedRefillDate('');
        setMedNotes('');
        showToast('Saved', 'Medication reminder added.', 'success');
    };

    const handleToggleMedTaken = (id) => {
        const nextItems = medicationItems.map((item) => {
            if (item.id !== id) return item;
            const currentlyTaken = Boolean(item.takenLog?.[todayStr]);
            return {
                ...item,
                lastTakenAt: currentlyTaken ? item.lastTakenAt : new Date().toISOString(),
                takenLog: { ...(item.takenLog || {}), [todayStr]: !currentlyTaken },
            };
        });
        updateProfile({ medicationItems: nextItems });
        showToast('Updated', 'Medication log updated for today.', 'success');
    };

    const handleDeleteMedication = (id) => {
        updateProfile({ medicationItems: medicationItems.filter((item) => item.id !== id) });
        showToast('Removed', 'Medication reminder removed.', 'info');
    };

    const handleRequestNotifications = () => {
        if (!('Notification' in window)) {
            showToast('Not supported', 'This browser does not support notifications.', 'warning');
            return;
        }
        Notification.requestPermission().then((permission) => {
            showToast(
                permission === 'granted' ? 'Notifications enabled' : 'Notifications off',
                permission === 'granted'
                    ? 'Medication reminders can show while Study Cafe is in the background.'
                    : 'You can still use in-page reminders.',
                permission === 'granted' ? 'success' : 'warning'
            );
        });
    };

    const handleCupClick = (idx) => {
        const next = waterCount === idx + 1 ? idx : idx + 1;
        setWaterCount(next);
        if (next === 8) showToast('Hydration complete!', 'You reached 8/8 cups today!', 'success');
    };

    const normalizedGender = String(profile?.gender || '').trim().toLowerCase().replace(/\s+/g, '-');
    const canShowCycleTools = ['female', 'prefer-not-to-say', 'other'].includes(normalizedGender);
    const showOptionalCycleCard = !wantsCycle && canShowCycleTools;
    const effectiveWellTab = canShowCycleTools ? autumnWellTab : 'tips';
    const effectiveWantsCycle = wantsCycle && canShowCycleTools;
    const cycleMealContext = effectiveWantsCycle && cycleInfo
        ? {
              phase: cycleInfo.phase,
              cycleDay: cycleInfo.cycleDay,
              cycleLength: cycleInfo.cycleLength,
              periodLength: cycleInfo.periodLength,
          }
        : null;
    const physicalHealthContext = useMemo(() => {
        const symptomLog = profile.cycleSetup?.symptomLog || {};
        const dailyEnergyLog = profile.dailyEnergyLog || {};
        return {
            profile: {
                age: profile.age,
                gender: profile.gender,
                healthRating,
                usualSleep: sleepHours,
                hydrationTarget: waterIntake,
                exerciseHabits,
                allergies,
            },
            hydration: { cupsToday: waterCount },
            cycle: {
                lastPeriodStart: cycleLastStart,
                lastPeriodEnd: cycleLastEnd,
                periodStarts: Array.isArray(profile.cycleSetup?.periodStarts)
                    ? profile.cycleSetup.periodStarts.slice(-12)
                    : [],
                cycleLength: cycleInfo?.cycleLength || enteredCycleLength,
                periodLength: effectivePeriodLength,
                regularity: cycleRegularity,
                phase: cycleInfo?.phase || '',
                cycleDay: cycleInfo?.cycleDay || null,
                conditions: Array.isArray(cycleConditions) ? cycleConditions : [],
                symptoms: cycleSymptoms,
                symptomLog: Object.entries(symptomLog)
                    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
                    .slice(-60)
                    .map(([date, symptoms]) => ({ date, symptoms })),
            },
            meals: mealLogs.slice(0, 40).map((meal) => ({
                date: meal.date,
                mealType: meal.mealType,
                mealName: meal.mealName,
                itemsDetected: meal.itemsDetected,
                estimatedCalories: meal.estimatedCalories,
                macros: meal.macros,
                cycleContext: meal.cycleContext,
                cycleMealNote: meal.cycleMealNote,
            })),
            medications: medicationItems.slice(0, 50).map((item) => ({
                name: item.name,
                kind: item.kind,
                dose: item.dose,
                times: item.times,
                frequency: item.frequency,
                foodTiming: item.foodTiming,
                foodNote: item.foodNote,
                reminderEnabled: item.reminderEnabled,
                active: item.active,
                notes: item.notes,
                takenLog: Object.entries(item.takenLog || {})
                    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
                    .slice(-30)
                    .map(([date, taken]) => ({ date, taken: Boolean(taken) })),
            })),
            treadmillSessions: treadmillSessions
                .filter((session) => !session.deletedAt)
                .slice(0, 50)
                .map((session) => ({
                    date: session.date,
                    deviceName: session.deviceName,
                    durationSeconds: session.durationSeconds,
                    distanceKm: session.distanceKm,
                    avgSpeedKmh: session.avgSpeedKmh,
                    calories: session.calories,
                    steps: session.steps,
                    inclinePct: session.inclinePct,
                    heartRate: session.heartRate,
                    archived: session.archived,
                })),
            dailyEnergyLog: Object.entries(dailyEnergyLog)
                .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
                .slice(-60)
                .map(([date, value]) => ({
                    date,
                    sleep: value?.sleep,
                    energy: value?.energy,
                })),
        };
    }, [
        allergies,
        cycleConditions,
        cycleInfo,
        cycleLastEnd,
        cycleLastStart,
        cycleRegularity,
        cycleSymptoms,
        effectivePeriodLength,
        enteredCycleLength,
        exerciseHabits,
        healthRating,
        mealLogs,
        medicationItems,
        profile.age,
        profile.cycleSetup,
        profile.dailyEnergyLog,
        profile.gender,
        sleepHours,
        treadmillSessions,
        waterCount,
        waterIntake,
    ]);

    const formatWaterDisplay = (cups) => {
        const safe = Math.max(0, Number(cups) || 0);
        if (waterUnit === 'litres') return `${(safe * 0.25).toFixed(2)}/2.00 L`;
        if (waterUnit === 'ml') return `${Math.round(safe * 250)}/2000 mL`;
        return `${safe}/8 cups`;
    };

    const formatWaterRingMain = (cups) => {
        const safe = Math.max(0, Number(cups) || 0);
        if (waterUnit === 'litres') return `${(safe * 0.25).toFixed(2)} L`;
        if (waterUnit === 'ml') return `${Math.round(safe * 250)}`;
        return `${safe}/8`;
    };

    const formatWaterRingUnit = () => {
        if (waterUnit === 'litres') return 'of 2.00 L today';
        if (waterUnit === 'ml') return 'mL of 2000 today';
        return 'cups today';
    };

    const handleLogCustomWater = (e) => {
        e.preventDefault();
        const raw = parseFloat(customWaterAdd);
        if (!Number.isFinite(raw) || raw <= 0) return;
        const addedCups =
            waterUnit === 'litres'
                ? raw / 0.25
                : waterUnit === 'ml'
                  ? raw / 250
                  : raw;
        const rounded = Math.max(0, Math.min(8, Math.round((waterCount + addedCups) * 4) / 4));
        setWaterCount(rounded);
        setCustomWaterAdd('');
        if (rounded >= 8) {
            showToast('Hydration complete!', `Reached ${formatWaterDisplay(8)} today!`, 'success');
        } else {
            showToast('Water logged', `Now at ${formatWaterDisplay(rounded)}.`, 'success');
        }
    };

    const waterRingR = 66;
    const waterRingC = 2 * Math.PI * waterRingR;
    const waterRingArc = waterRingC * 0.72;
    const waterRingFill = waterCount > 0 ? Math.max(waterRingArc * 0.08, waterRingArc * Math.min(1, waterCount / 8)) : 0;

    return (
        <main className={`physical-health-page${isAutumnTheme ? ' autumn-health-bento' : ''}`}>
                {isAutumnTheme ? (
                    <div className="autumn-bento-root">
                        {/* Caramel Health Status Ribbon */}
                        <div className="autumn-tab-ribbon" role="toolbar" aria-label="Physical health summary">
                            <div className="autumn-ribbon-group">
                                <span className="autumn-ribbon-stat">
                                    <CafeIcon name="droplet" /> {formatWaterDisplay(waterCount)}
                                </span>
                                <span className="autumn-ribbon-stat">
                                    <CafeIcon name="moon" /> Sleep: {dailyEnergy.sleep || 'Not logged'}
                                </span>
                                <span className="autumn-ribbon-stat">
                                    <CafeIcon name="zap" /> Energy: {dailyEnergy.energy || 'Not logged'}
                                </span>
                                {effectiveWantsCycle && cycleInfo && (
                                    <span className="autumn-ribbon-stat">
                                        <CafeIcon name="flower" /> {cycleInfo.phase} · Day {cycleInfo.cycleDay}
                                    </span>
                                )}
                            </div>
                            <div className="autumn-ribbon-group">
                                <button type="button" className="autumn-ribbon-pill" onClick={handleRequestNotifications}>
                                    <i className="fas fa-bell" /> Reminders
                                </button>
                                <button
                                    type="button"
                                    className={`autumn-ribbon-pill${wellnessSetupOpen ? ' active' : ''}`}
                                    onClick={() => setWellnessSetupOpen((prev) => !prev)}
                                >
                                    <i className="fas fa-sliders" /> {wellnessSetupOpen ? 'Close Setup' : 'Wellness Setup'}
                                </button>
                            </div>
                        </div>

                        {/* Optional Collapsible Wellness Profile Setup Drawer */}
                        {wellnessSetupOpen && (
                            <section className="autumn-card autumn-leaf-corner-br">
                                <div className="autumn-card-head">
                                    <h2 className="autumn-card-title">
                                        <i className="fas fa-sliders autumn-cal-icon" />
                                        <span>Wellness Profile Setup</span>
                                    </h2>
                                    <button
                                        type="button"
                                        className="autumn-text-action"
                                        onClick={() => setWellnessSetupOpen(false)}
                                    >
                                        Done
                                    </button>
                                </div>
                                <div className="health-form-grid">
                                    <label className="health-field">
                                        Overall health
                                        <select value={healthRating} onChange={(e) => setHealthRating(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="excellent">Excellent</option>
                                            <option value="good">Good</option>
                                            <option value="fair">Fair</option>
                                            <option value="poor">Needs attention</option>
                                        </select>
                                    </label>
                                    <label className="health-field">
                                        Typical sleep
                                        <select value={sleepHours} onChange={(e) => setSleepHours(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="<5">Less than 5 hours</option>
                                            <option value="5-6">5-6 hours</option>
                                            <option value="7-8">7-8 hours</option>
                                            <option value="9+">9+ hours</option>
                                        </select>
                                    </label>
                                    <label className="health-field">
                                        Daily water goal
                                        <select value={waterIntake} onChange={(e) => setWaterIntake(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="<4">Less than 4 glasses</option>
                                            <option value="4-6">4-6 glasses</option>
                                            <option value="7-8">7-8 glasses</option>
                                            <option value="9+">9+ glasses</option>
                                        </select>
                                    </label>
                                    <label className="health-field">
                                        Movement
                                        <select value={exerciseHabits} onChange={(e) => setExerciseHabits(e.target.value)}>
                                            <option value="">Select...</option>
                                            <option value="yes">Regularly</option>
                                            <option value="sometimes">Sometimes</option>
                                            <option value="no">Not much yet</option>
                                        </select>
                                    </label>
                                    {canShowCycleTools && (
                                        <label className="health-field">
                                            Cycle tools
                                            <select value={usePeriodChoice} onChange={(e) => setUsePeriodChoice(e.target.value)}>
                                                <option value="yes">Show cycle tools</option>
                                                <option value="no">Not right now</option>
                                            </select>
                                        </label>
                                    )}
                                    <label className="health-field">
                                        Food allergies
                                        <input value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="Optional" />
                                    </label>
                                </div>
                                <div className="health-actions" style={{ marginTop: '0.75rem' }}>
                                    <button className="health-btn primary" type="button" onClick={handleSaveWellness}>
                                        <i className="fas fa-save" /> Save wellness setup
                                    </button>
                                </div>
                            </section>
                        )}

                        {/* BENTO ROW 1: Hydration Ring | AI Meal Scanner | Medications */}
                        <section className="autumn-health-row-1">
                            {/* 1. Circular Hydration & Energy Ring Card (Watercolor Focal Twin of Pomodoro!) */}
                            <div className="autumn-card autumn-watercolor-focal autumn-hydration-ring-card">
                                <div className="autumn-card-head">
                                    <h2 className="autumn-card-title">
                                        <span className="autumn-cal-icon" aria-hidden="true">
                                            <CafeIcon name="droplet" />
                                        </span>
                                        <span>Hydration &amp; Energy</span>
                                    </h2>
                                    <span className="autumn-ribbon-stat">Synced</span>
                                </div>

                                <div className="autumn-ring-wrap autumn-water-ring-wrap">
                                    <svg className="autumn-ring-svg" viewBox="0 0 168 168" aria-hidden="true">
                                        <defs>
                                            <linearGradient id="autumnWaterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                                <stop offset="0%" stopColor="#63b5f7" />
                                                <stop offset="100%" stopColor="#2a74c9" />
                                            </linearGradient>
                                        </defs>
                                        <circle
                                            cx="84"
                                            cy="84"
                                            r={waterRingR}
                                            fill="var(--sl-ring-fill, rgba(255, 249, 241, 0.58))"
                                            stroke="var(--sl-ring-track, rgba(218, 170, 130, 0.52))"
                                            strokeWidth="8.5"
                                            strokeLinecap="round"
                                            strokeDasharray={`${waterRingArc} ${waterRingC}`}
                                            transform="rotate(140.4 84 84)"
                                        />
                                        {waterCount > 0 && (
                                            <circle
                                                cx="84"
                                                cy="84"
                                                r={waterRingR}
                                                fill="none"
                                                stroke="url(#autumnWaterGrad)"
                                                strokeWidth="9"
                                                strokeLinecap="round"
                                                strokeDasharray={`${waterRingFill} ${waterRingC}`}
                                                transform="rotate(140.4 84 84)"
                                                style={{ transition: 'stroke-dasharray 0.4s ease' }}
                                            />
                                        )}
                                    </svg>
                                    <div className="autumn-ring-inner" style={{ paddingBottom: '1.25rem' }}>
                                        <div className="autumn-ring-time" style={{ fontSize: waterUnit === 'litres' ? '1.46rem' : '1.72rem' }}>
                                            {formatWaterRingMain(waterCount)}
                                        </div>
                                        <div className="autumn-ring-label">{formatWaterRingUnit()}</div>
                                    </div>
                                    <div className="autumn-ring-controls" style={{ bottom: '0px' }}>
                                        <button
                                            type="button"
                                            className="autumn-circle-reset"
                                            aria-label="Decrease water logged"
                                            onClick={() => setWaterCount((c) => Math.max(0, Math.round((c - 1) * 4) / 4))}
                                        >
                                            <i className="fas fa-minus" />
                                        </button>
                                        <button
                                            type="button"
                                            className="autumn-circle-play"
                                            aria-label="Increase water logged"
                                            onClick={() => {
                                                const next = Math.min(8, Math.round((waterCount + 1) * 4) / 4);
                                                setWaterCount(next);
                                                if (next >= 8) {
                                                    showToast('Hydration complete!', `You reached ${formatWaterDisplay(8)} today!`, 'success');
                                                }
                                            }}
                                        >
                                            <i className="fas fa-plus" />
                                        </button>
                                    </div>
                                </div>

                                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', margin: '0.2rem 0 0.45rem', flexWrap: 'wrap' }}>
                                    <select
                                        className="toolbar-select"
                                        style={{ fontSize: '0.72rem', padding: '0.24rem 0.45rem' }}
                                        value={waterUnit}
                                        onChange={(e) => setWaterUnit(e.target.value)}
                                        aria-label="Water logging unit"
                                    >
                                        <option value="cups">Cups (250 mL)</option>
                                        <option value="litres">Litres (L)</option>
                                        <option value="ml">Millilitres (mL)</option>
                                    </select>
                                    <form onSubmit={handleLogCustomWater} style={{ display: 'flex', gap: '0.28rem', flex: 1, minWidth: 110 }}>
                                        <input
                                            type="number"
                                            step={waterUnit === 'litres' ? '0.1' : waterUnit === 'ml' ? '50' : '0.5'}
                                            min="0"
                                            placeholder={waterUnit === 'litres' ? '+0.5 L' : waterUnit === 'ml' ? '+250 mL' : '+1 cup'}
                                            value={customWaterAdd}
                                            onChange={(e) => setCustomWaterAdd(e.target.value)}
                                            style={{
                                                minWidth: 0,
                                                flex: 1,
                                                borderRadius: 8,
                                                border: '1px solid rgba(var(--border-color-rgb), 0.6)',
                                                background: 'var(--accent-soft)',
                                                color: 'var(--text-primary)',
                                                padding: '0.22rem 0.45rem',
                                                fontSize: '0.72rem',
                                            }}
                                        />
                                        <button
                                            type="submit"
                                            className="health-btn primary"
                                            style={{ padding: '0.22rem 0.55rem', fontSize: '0.72rem' }}
                                            disabled={!customWaterAdd.trim()}
                                        >
                                            Log
                                        </button>
                                    </form>
                                </div>

                                <div className="autumn-health-section-heading">Daily Logs</div>
                                <div className="autumn-energy-mini-grid">
                                    <label className="health-field">
                                        Sleep Log
                                        <select
                                            value={dailyEnergy.sleep || ''}
                                            onChange={(e) => handleUpdateDailyEnergy({ sleep: e.target.value })}
                                        >
                                            <option value="">Log...</option>
                                            <option value="<5h">&lt; 5 hrs</option>
                                            <option value="5-6h">5–6 hrs</option>
                                            <option value="7-8h">7–8 hrs</option>
                                            <option value="9+h">9+ hrs</option>
                                        </select>
                                    </label>
                                    <label className="health-field">
                                        Energy Log
                                        <select
                                            value={dailyEnergy.energy || ''}
                                            onChange={(e) => handleUpdateDailyEnergy({ energy: e.target.value })}
                                        >
                                            <option value="">Log...</option>
                                            <option value="low">Low</option>
                                            <option value="steady">Steady</option>
                                            <option value="high">High</option>
                                        </select>
                                    </label>
                                </div>
                                <label className="health-field autumn-activity-log">
                                    Activity Log
                                    <input
                                        type="text"
                                        maxLength={80}
                                        value={dailyEnergy.activity || ''}
                                        onChange={(e) => handleUpdateDailyEnergy({ activity: e.target.value })}
                                        placeholder="e.g., Walk 45m"
                                    />
                                </label>
                                <div className="autumn-hydration-history">
                                    <strong>Hydration History</strong>
                                    <div className="autumn-hydration-history-days">
                                        {recentHydrationDays.map((day) => (
                                            <div key={day.dateKey}>
                                                <span>{day.weekday}</span>
                                                <strong>{day.cups === undefined ? '—' : `${day.cups}/8`}</strong>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="autumn-hydration-target">
                                    <span><i className="fas fa-circle-check" /> Daily Target: 8 cups (2,000 mL)</span>
                                    {waterCount >= 8 && <i className="fas fa-check" aria-label="Daily target reached" />}
                                </div>
                            </div>

                            {/* 2. AI Meal Scanner Card */}
                            <div className="autumn-bento-panel-wrap autumn-leaf-corner-br">
                                <MealScannerPanel
                                    todayStr={todayStr}
                                    mealLogs={mealLogs}
                                    onAddMeal={handleAddMeal}
                                    onDeleteMeal={handleDeleteMeal}
                                    showToast={showToast}
                                    cycleContext={cycleMealContext}
                                    physicalHealthContext={physicalHealthContext}
                                    mealPlan={profile.mealPlan}
                                    onMealPlanChange={(mealPlan) => updateProfile({ mealPlan })}
                                    mealShoppingList={profile.mealShoppingList}
                                    onMealShoppingListChange={(mealShoppingList) => updateProfile({ mealShoppingList })}
                                    workoutPlan={profile.workoutPlan}
                                    onWorkoutPlanChange={(workoutPlan) => updateProfile({ workoutPlan })}
                                    cycleSyncEnabled={cycleMealSyncEnabled}
                                    onCycleSyncChange={(enabled) => updateProfile({ cycleMealSyncEnabled: enabled })}
                                    expandedMealId={expandedMealId}
                                    onSelectExpandedMeal={setExpandedMealId}
                                    inlineDetails={false}
                                />
                            </div>

                            {/* 3. Daily Medications Card (with Settings-style Add Drawer) */}
                            <div className="autumn-card autumn-leaf-corner-br autumn-medication-card">
                                <div className="autumn-card-head">
                                    <h2 className="autumn-card-title">
                                        <i className="fas fa-pills autumn-cal-icon" />
                                        <span>Medications</span>
                                    </h2>
                                    <button
                                        type="button"
                                        className={`autumn-pomo-settings-btn${medFormOpen ? ' active' : ''}`}
                                        onClick={() => setMedFormOpen((prev) => !prev)}
                                    >
                                        <i className={`fas ${medFormOpen ? 'fa-times' : 'fa-plus'}`} />
                                        <span>{medFormOpen ? 'Done' : 'Add'}</span>
                                    </button>
                                </div>

                                {!medFormOpen ? (
                                    <div className="autumn-checklist-box health-medication-list">
                                        {medicationItems.length === 0 ? (
                                            <div className="autumn-empty-soft">
                                                No medications or supplements added yet. Tap <strong>+ Add</strong> to track daily doses.
                                            </div>
                                        ) : (
                                            medicationItems.map((item) => {
                                                const takenToday = Boolean(item.takenLog?.[todayStr]);
                                                return (
                                                    <div key={item.id} className={`autumn-check-row${takenToday ? ' completed' : ''}`}>
                                                        <button
                                                            type="button"
                                                            className={`autumn-round-check${takenToday ? ' checked' : ''}`}
                                                            onClick={() => handleToggleMedTaken(item.id)}
                                                            aria-label={`Mark ${item.name} taken`}
                                                        >
                                                            {takenToday && <i className="fas fa-check" />}
                                                        </button>
                                                        <div className="autumn-sprint-copy">
                                                            <strong className="autumn-check-text">{item.name}</strong>
                                                            <small className="autumn-medication-meta">
                                                                {item.dose || item.kind}
                                                                {(item.times || []).length
                                                                    ? ` · ${item.times.map(formatMedicationTime).join(', ')}`
                                                                    : ''}
                                                                <span className={takenToday ? 'taken' : 'pending'}>
                                                                    <i className={`fas ${takenToday ? 'fa-check' : 'fa-clock'}`} />
                                                                    {takenToday ? 'Taken' : 'Pending'}
                                                                </span>
                                                            </small>
                                                            <div
                                                                className="autumn-medication-progress"
                                                                role="meter"
                                                                aria-label={`${item.name} dose status`}
                                                                aria-valuemin="0"
                                                                aria-valuemax="100"
                                                                aria-valuenow={takenToday ? 100 : 0}
                                                            >
                                                                <span style={{ width: takenToday ? '100%' : '0%' }} />
                                                            </div>
                                                        </div>
                                                        <div className="autumn-row-actions">
                                                            <button
                                                                type="button"
                                                                title="Remove reminder"
                                                                onClick={() => handleDeleteMedication(item.id)}
                                                            >
                                                                <i className="fas fa-trash" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                ) : (
                                    <div className="autumn-pomo-drawer" style={{ gap: '0.45rem' }}>
                                        <div className="health-form-grid">
                                            <label className="health-field">
                                                Name
                                                <input type="text" value={medName} onChange={(e) => setMedName(e.target.value)} placeholder="Vitamin D, iron..." />
                                            </label>
                                            <label className="health-field">
                                                Type
                                                <select value={medKind} onChange={(e) => setMedKind(e.target.value)}>
                                                    <option value="">Select...</option>
                                                    <option value="medication">Medication</option>
                                                    <option value="supplement">Supplement</option>
                                                    <option value="vitamin">Vitamin</option>
                                                    <option value="other">Other</option>
                                                </select>
                                            </label>
                                            <label className="health-field">
                                                Dose
                                                <input type="text" value={medDose} onChange={(e) => setMedDose(e.target.value)} placeholder="1000 IU, 1 tab" />
                                            </label>
                                            <label className="health-field">
                                                Time(s)
                                                <input type="text" value={medTimes} onChange={(e) => setMedTimes(e.target.value)} placeholder="09:00, 21:00" />
                                            </label>
                                            <label className="health-field">
                                                Refill date
                                                <input
                                                    type="date"
                                                    min={todayStr}
                                                    value={medRefillDate}
                                                    onChange={(e) => setMedRefillDate(e.target.value)}
                                                />
                                            </label>
                                            <label className="health-field">
                                                Food timing
                                                <select value={medFoodTiming} onChange={(e) => setMedFoodTiming(e.target.value)}>
                                                    <option value="">Select...</option>
                                                    <option value="before-food">Before food</option>
                                                    <option value="after-food">After food</option>
                                                    <option value="with-food">With food</option>
                                                    <option value="empty-stomach">Empty stomach</option>
                                                    <option value="no-preference">No preference</option>
                                                </select>
                                            </label>
                                            <label className="health-field">
                                                Frequency
                                                <select value={medFrequency} onChange={(e) => setMedFrequency(e.target.value)}>
                                                    <option value="daily">Daily</option>
                                                    <option value="weekdays">Weekdays</option>
                                                    <option value="every-x-days">Every X days</option>
                                                    <option value="as-needed">As needed</option>
                                                </select>
                                            </label>
                                        </div>
                                        <button className="health-btn primary" type="button" onClick={handleAddMedication}>
                                            <i className="fas fa-plus" /> Save reminder
                                        </button>
                                    </div>
                                )}
                                <div className="autumn-med-reminders">
                                    <strong>Reminders &amp; Refills</strong>
                                    <p>
                                        {nextRefill
                                            ? `Refill ${nextRefill.daysUntil < 0
                                                ? `overdue by ${Math.abs(nextRefill.daysUntil)} days`
                                                : nextRefill.daysUntil === 0
                                                  ? 'due today'
                                                  : `due in ${nextRefill.daysUntil} days`}: ${nextRefill.item.name}`
                                            : 'No refill dates saved.'}
                                    </p>
                                    <p>
                                        {nextMedicationDose
                                            ? `Next dose: ${nextMedicationDose.item.name} ${
                                                nextMedicationDose.minutesUntil === 0
                                                    ? 'now'
                                                    : `in ${Math.floor(nextMedicationDose.minutesUntil / 60)}h ${nextMedicationDose.minutesUntil % 60}m`
                                            }`
                                            : 'Add dose times to show the next reminder.'}
                                    </p>
                                    {!medFormOpen && (
                                        <button type="button" onClick={() => setMedFormOpen(true)}>
                                            <i className="fas fa-plus" /> Add Medication
                                        </button>
                                    )}
                                </div>
                            </div>
                        </section>

                        {/* Full-Width Expanded Meal Breakdown Strip (prevents ANY empty side gaps in Row 1!) */}
                        {expandedMeal && (
                            <MealDetailStrip
                                meal={expandedMeal}
                                onClose={() => setExpandedMealId(null)}
                                onDelete={handleDeleteMeal}
                            />
                        )}

                        {/* BENTO ROW 2: Bluetooth Treadmill | Tabbed Cycle & Wellness Tips */}
                        <section className="autumn-health-row-2">
                            <div className="autumn-bento-panel-wrap autumn-leaf-corner-br">
                                <BluetoothTreadmillPanel
                                    todayStr={todayStr}
                                    sessions={treadmillSessions}
                                    onSaveSession={handleSaveTreadmillSession}
                                    onDeleteSession={handleDeleteTreadmillSession}
                                    onRestoreSession={handleRestoreTreadmillSession}
                                    onPermanentDeleteSession={handlePermanentDeleteTreadmillSession}
                                    onArchiveSession={handleArchiveTreadmillSession}
                                    onUnarchiveSession={handleUnarchiveTreadmillSession}
                                    showToast={showToast}
                                />
                            </div>

                            <div className="autumn-card autumn-leaf-dual">
                                <div className="autumn-pill-tabs">
                                    {canShowCycleTools && (
                                        <button
                                            type="button"
                                            className={effectiveWellTab === 'cycle' ? 'active' : ''}
                                            onClick={() => setAutumnWellTab('cycle')}
                                        >
                                            Cycle Tools
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className={effectiveWellTab === 'tips' ? 'active' : ''}
                                        onClick={() => setAutumnWellTab('tips')}
                                    >
                                        Wellness Guide
                                    </button>
                                </div>

                                {effectiveWellTab === 'cycle' ? (
                                    !effectiveWantsCycle ? (
                                        <div className="autumn-tab-body" style={{ justifyContent: 'center' }}>
                                            <p className="autumn-empty-soft">
                                                Cycle tools &amp; study-friendly phase estimates are hidden by default. Enable them only if useful to you.
                                            </p>
                                            <div>
                                                <button className="health-btn primary" type="button" onClick={handleEnableCycleTools}>
                                                    <i className="fas fa-plus" /> Enable cycle tools
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="autumn-cycle-compact">
                                            <div className="health-form-grid">
                                                <label className="health-field">
                                                    Last period start
                                                    <input type="date" max={todayStr} value={cycleLastStart} onChange={(e) => setCycleLastStart(e.target.value)} />
                                                </label>
                                                <label className="health-field">
                                                    {observedCycleLength ? 'Median cycle days' : 'Typical cycle days'}
                                                    <input
                                                        type="number"
                                                        min="21"
                                                        max="45"
                                                        step="1"
                                                        value={observedCycleLength?.length ?? cycleLength}
                                                        disabled={Boolean(observedCycleLength)}
                                                        onChange={(e) => setCycleLength(e.target.value)}
                                                        placeholder="28"
                                                    />
                                                </label>
                                                <label className="health-field">
                                                    Last period end
                                                    <input type="date" value={cycleLastEnd} min={cycleLastStart || undefined} max={todayStr} onChange={(e) => setCycleLastEnd(e.target.value)} />
                                                </label>
                                                <label className="health-field">
                                                    Regularity
                                                    <select value={cycleRegularity} onChange={(e) => setCycleRegularity(e.target.value)}>
                                                        <option value="">Select...</option>
                                                        <option value="regular">Regular</option>
                                                        <option value="varies">Varies</option>
                                                        <option value="irregular">Irregular</option>
                                                        <option value="unsure">Not sure</option>
                                                    </select>
                                                </label>
                                            </div>
                                            {observedCycleLength && (
                                                <small className="health-note">
                                                    Using the median of {observedCycleLength.intervalsUsed} recent cycle intervals ({observedCycleLength.min}–{observedCycleLength.max} days).
                                                </small>
                                            )}
                                            {periodDaysFromDates >= 1 && periodDaysFromDates <= 10 && (
                                                <small className="health-note">Period length from your dates: {effectivePeriodLength} days.</small>
                                            )}
                                            {invalidCycleInputs && (
                                                <small className="cycle-estimate-note" role="status">
                                                    Check the dates and enter a whole cycle length from 21 to 45 days before estimates appear.
                                                </small>
                                            )}
                                            {cycleInfo && hormonePoints && (
                                                <div className="cycle-summary" style={{ marginTop: '0.55rem' }}>
                                                    <strong>{cycleInfo.phase} · Day {cycleInfo.cycleDay}</strong>
                                                    <span>Next est: {formatShortDate(cycleInfo.nextPeriod)}</span>
                                                    <p>{cycleInfo.study}</p>
                                                </div>
                                            )}
                                            {cycleInfo && (
                                                <small className="cycle-estimate-note">
                                                    {cycleEstimateNote}
                                                </small>
                                            )}
                                            <div className="cycle-calendar" style={{ marginTop: '0.5rem' }}>
                                                {calendarDays.slice(0, 14).map((day) => (
                                                    <button
                                                        key={day.key}
                                                        type="button"
                                                        className={`cycle-day${day.isToday ? ' today' : ''}${day.isLogged ? ' logged' : ''}${cycleLogDate === day.key ? ' selected' : ''}`}
                                                        onClick={() => handleSelectCalendarDate(day.key)}
                                                    >
                                                        <strong>{day.weekday}</strong>
                                                        <span>{day.dayNum}</span>
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="autumn-compose-bar" style={{ marginTop: '0.55rem' }}>
                                                <input
                                                    value={cycleSymptoms}
                                                    onChange={(e) => setCycleSymptoms(e.target.value)}
                                                    placeholder={`Symptoms for ${cycleLogDate}...`}
                                                />
                                                <button type="button" className="autumn-send-circle" onClick={handleSaveCycleSetup} title="Save cycle setup">
                                                    <i className="fas fa-save" />
                                                </button>
                                            </div>
                                        </div>
                                    )
                                ) : (
                                    <div className="autumn-tips-mini-grid">
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="droplet" /> Hydration Live</strong>
                                            <p>{waterCount}/8 cups today — synced live with your Home Dashboard.</p>
                                        </div>
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="footprints" /> Movement Breaks</strong>
                                            <p>Short walking pad or stretch breaks between sprints boost memory retention.</p>
                                        </div>
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="pill" /> Medication Safety</strong>
                                            <p>Follow your pharmacist or clinician&apos;s meal timing instructions.</p>
                                        </div>
                                        <div className="autumn-tip-mini">
                                            <strong><CafeIcon name="leaf" /> Gentle Pacing</strong>
                                            <p>Match heavy chapters to high-energy hours and lighter recall to tired evenings.</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>
                    </div>
                ) : (
                    <>
                <div className="health-layout">
                    {/* COLUMN 1: Daily-First Trackers (Hydration -> Medication Checklist -> Collapsible Setup) */}
                    <div className="health-col">
                        <section className="shell-card health-hero">
                            <h2>
                                <i className="fas fa-heart-pulse" /> Physical health
                            </h2>
                            <p>
                                Hi {displayName}. Your daily hydration and medication checklists sit
                                right at the top, synced gently with your Study Cafe workspace.
                            </p>
                            <div className="health-chips">
                                <span>{getAgeRange(profile.age)}</span>
                                <span>{profile.gender || 'gender optional'}</span>
                                <span>hydration: {waterCount}/8 cups</span>
                            </div>
                        </section>

                        {/* Synced Daily Hydration + Quick Sleep & Energy Check (fills full horizontal row) */}
                        <section className="shell-card">
                            <div className="health-collapse-head">
                                <h2>
                                    <i className="fas fa-tint" /> Today&apos;s hydration &amp; energy
                                </h2>
                                <span className="health-sync-pill">
                                    <i className="fas fa-sync-alt" /> Synced with Home · {waterCount}/8 cups
                                </span>
                            </div>
                            <div className="hydration-energy-split">
                                <div className="health-water-row">
                                    <div className="health-water-cups">
                                        {Array.from({ length: 8 }, (_, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                className={`health-water-cup${idx < waterCount ? ' filled' : ''}`}
                                                aria-label={`Cup ${idx + 1} of 8`}
                                                onClick={() => handleCupClick(idx)}
                                            />
                                        ))}
                                    </div>
                                    <div className="health-water-controls">
                                        <button
                                            type="button"
                                            className="health-btn"
                                            onClick={() => setWaterCount((c) => Math.max(0, c - 1))}
                                        >
                                            <i className="fas fa-minus" /> 1 cup
                                        </button>
                                        <button
                                            type="button"
                                            className="health-btn primary"
                                            onClick={() => {
                                                const next = Math.min(8, waterCount + 1);
                                                setWaterCount(next);
                                                if (next === 8) {
                                                    showToast('Hydration complete!', 'You reached 8/8 cups today!', 'success');
                                                }
                                            }}
                                        >
                                            <i className="fas fa-plus" /> Log cup
                                        </button>
                                    </div>
                                </div>

                                <div className="quick-energy-box">
                                    <label className="health-field">
                                        Last night&apos;s sleep
                                        <select
                                            value={dailyEnergy.sleep || ''}
                                            onChange={(e) => handleUpdateDailyEnergy({ sleep: e.target.value })}
                                        >
                                            <option value="">Log sleep...</option>
                                            <option value="<5h">&lt; 5 hrs (rest gently)</option>
                                            <option value="5-6h">5–6 hrs (lighter blocks)</option>
                                            <option value="7-8h">7–8 hrs (steady focus)</option>
                                            <option value="9+h">9+ hrs (well rested)</option>
                                        </select>
                                    </label>
                                    <label className="health-field">
                                        Body energy now
                                        <select
                                            value={dailyEnergy.energy || ''}
                                            onChange={(e) => handleUpdateDailyEnergy({ energy: e.target.value })}
                                        >
                                            <option value="">Log energy...</option>
                                            <option value="low">Low — short bursts</option>
                                            <option value="steady">Steady — normal pace</option>
                                            <option value="high">High — deep work ready</option>
                                        </select>
                                    </label>
                                </div>
                            </div>
                        </section>

                        {/* AI Meal Scanner (Gemini Vision) */}
                        <MealScannerPanel
                            todayStr={todayStr}
                            mealLogs={mealLogs}
                            onAddMeal={handleAddMeal}
                            onDeleteMeal={handleDeleteMeal}
                            showToast={showToast}
                            cycleContext={cycleMealContext}
                            physicalHealthContext={physicalHealthContext}
                            mealPlan={profile.mealPlan}
                            onMealPlanChange={(mealPlan) => updateProfile({ mealPlan })}
                            mealShoppingList={profile.mealShoppingList}
                            onMealShoppingListChange={(mealShoppingList) => updateProfile({ mealShoppingList })}
                            workoutPlan={profile.workoutPlan}
                            onWorkoutPlanChange={(workoutPlan) => updateProfile({ workoutPlan })}
                            cycleSyncEnabled={cycleMealSyncEnabled}
                            onCycleSyncChange={(enabled) => updateProfile({ cycleMealSyncEnabled: enabled })}
                        />

                        {/* Daily Medication & Supplements Checklist First */}
                        <section className="shell-card">
                            <div className="health-collapse-head">
                                <h2>
                                    <i className="fas fa-pills" /> Medication &amp; supplements
                                </h2>
                                <div className="health-head-actions">
                                    <button
                                        className="health-btn"
                                        type="button"
                                        onClick={handleRequestNotifications}
                                    >
                                        <i className="fas fa-bell" /> Notifications
                                    </button>
                                    <button
                                        className={`health-btn${medFormOpen ? '' : ' primary'}`}
                                        type="button"
                                        onClick={() => setMedFormOpen((prev) => !prev)}
                                    >
                                        <i className={`fas ${medFormOpen ? 'fa-chevron-up' : 'fa-plus'}`} />{' '}
                                        {medFormOpen ? 'Hide form' : 'Add reminder'}
                                    </button>
                                </div>
                            </div>

                            <div className="med-list" style={{ marginTop: 0 }}>
                                {medicationItems.length === 0 ? (
                                    <p className="health-note">
                                        No medication or supplement reminders yet. Add one below to
                                        check it off daily.
                                    </p>
                                ) : (
                                    medicationItems.map((item) => {
                                        const takenToday = Boolean(item.takenLog?.[todayStr]);
                                        return (
                                            <div className="med-row" key={item.id}>
                                                <div className="med-row-info">
                                                    <strong>{item.name}</strong>
                                                    <span>
                                                        {item.dose || item.kind}
                                                        {item.foodTiming
                                                            ? ` | ${item.foodTiming.replace(/-/g, ' ')}`
                                                            : ''}
                                                    </span>
                                                    <small>
                                                        {(item.times || []).join(', ') ||
                                                            'No time set'}
                                                        {item.foodNote ? ` · ${item.foodNote}` : ''}
                                                    </small>
                                                </div>
                                                <div className="med-row-actions">
                                                    <button
                                                        className={`health-btn${
                                                            takenToday ? ' taken' : ''
                                                        }`}
                                                        type="button"
                                                        onClick={() => handleToggleMedTaken(item.id)}
                                                    >
                                                        <i className="fas fa-check" />{' '}
                                                        {takenToday ? 'Taken today' : 'Taken'}
                                                    </button>
                                                    <button
                                                        className="health-btn icon-danger"
                                                        type="button"
                                                        title="Remove reminder"
                                                        onClick={() =>
                                                            handleDeleteMedication(item.id)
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

                            {medFormOpen && (
                                <div className="med-form-drawer">
                                    <p className="health-note">
                                        Track what your label, pharmacist, or clinician told you. Do
                                        not start, stop, or change medication based on this app.
                                    </p>
                                    <div className="health-form">
                                        <div className="health-form-grid">
                                            <label className="health-field">
                                                Name
                                                <input
                                                    type="text"
                                                    value={medName}
                                                    onChange={(e) => setMedName(e.target.value)}
                                                    placeholder="Vitamin D, iron, etc."
                                                />
                                            </label>
                                            <label className="health-field">
                                                Type
                                                <select
                                                    value={medKind}
                                                    onChange={(e) => setMedKind(e.target.value)}
                                                >
                                                    <option value="">Select...</option>
                                                    <option value="medication">Medication</option>
                                                    <option value="supplement">Supplement</option>
                                                    <option value="vitamin">Vitamin</option>
                                                    <option value="other">Other</option>
                                                </select>
                                            </label>
                                            <label className="health-field">
                                                Dose / amount
                                                <input
                                                    type="text"
                                                    value={medDose}
                                                    onChange={(e) => setMedDose(e.target.value)}
                                                    placeholder="1000 IU, 1 tablet, etc."
                                                />
                                            </label>
                                            <label className="health-field">
                                                Time(s)
                                                <input
                                                    type="text"
                                                    value={medTimes}
                                                    onChange={(e) => setMedTimes(e.target.value)}
                                                    placeholder="09:00, 21:00"
                                                />
                                            </label>
                                            <label className="health-field">
                                                Frequency
                                                <select
                                                    value={medFrequency}
                                                    onChange={(e) => setMedFrequency(e.target.value)}
                                                >
                                                    <option value="daily">Daily</option>
                                                    <option value="weekdays">Specific weekdays</option>
                                                    <option value="every-x-days">Every X days</option>
                                                    <option value="as-needed">As needed</option>
                                                </select>
                                            </label>
                                            <label className="health-field">
                                                Food timing
                                                <select
                                                    value={medFoodTiming}
                                                    onChange={(e) => setMedFoodTiming(e.target.value)}
                                                >
                                                    <option value="">Select...</option>
                                                    <option value="before-food">Before food</option>
                                                    <option value="after-food">After food</option>
                                                    <option value="with-food">With food</option>
                                                    <option value="empty-stomach">Empty stomach</option>
                                                    <option value="no-preference">
                                                        No preference / as directed
                                                    </option>
                                                </select>
                                            </label>
                                            <label className="health-field">
                                                Food timing note
                                                <input
                                                    type="text"
                                                    value={medFoodNote}
                                                    onChange={(e) => setMedFoodNote(e.target.value)}
                                                    placeholder="e.g. 30 minutes before breakfast"
                                                />
                                            </label>
                                            <label className="health-field">
                                                Reminder
                                                <select
                                                    value={medReminder}
                                                    onChange={(e) => setMedReminder(e.target.value)}
                                                >
                                                    <option value="yes">Enable reminder</option>
                                                    <option value="no">No reminder</option>
                                                </select>
                                            </label>
                                        </div>

                                        <label className="health-field">
                                            Notes
                                            <textarea
                                                value={medNotes}
                                                onChange={(e) => setMedNotes(e.target.value)}
                                                placeholder="Optional instructions from your label/provider"
                                            />
                                        </label>
                                    </div>
                                    <div className="health-actions">
                                        <button
                                            className="health-btn primary"
                                            type="button"
                                            onClick={handleAddMedication}
                                        >
                                            <i className="fas fa-plus" /> Save reminder
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>
                    </div>

                    {/* COLUMN 2: Universal Bluetooth Treadmill + Wellness Setup + Cycle Toggle */}
                    <div className="health-col">
                        <BluetoothTreadmillPanel
                            todayStr={todayStr}
                            sessions={treadmillSessions}
                            onSaveSession={handleSaveTreadmillSession}
                            onDeleteSession={handleDeleteTreadmillSession}
                            onRestoreSession={handleRestoreTreadmillSession}
                            onPermanentDeleteSession={handlePermanentDeleteTreadmillSession}
                            onArchiveSession={handleArchiveTreadmillSession}
                            onUnarchiveSession={handleUnarchiveTreadmillSession}
                            showToast={showToast}
                        />

                        {/* Collapsible One-Time Wellness Profile Setup (balanced in right column) */}
                        <section className="shell-card">
                            <div className="health-collapse-head">
                                <h2>
                                    <i className="fas fa-sliders" /> Wellness setup
                                </h2>
                                <button
                                    type="button"
                                    className="health-btn"
                                    onClick={() => setWellnessSetupOpen((prev) => !prev)}
                                >
                                    <i className={`fas ${wellnessSetupOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`} />{' '}
                                    {wellnessSetupOpen ? 'Hide' : 'Edit'}
                                </button>
                            </div>
                            <p className="health-note">
                                Save only the wellness details you want this page to remember. This
                                is not medical advice or diagnosis.
                            </p>
                            {wellnessSetupOpen && (
                                <div className="health-form">
                                    <div className="health-form-grid single-col">
                                        <label className="health-field">
                                            Overall health
                                            <select
                                                value={healthRating}
                                                onChange={(e) => setHealthRating(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="excellent">Excellent</option>
                                                <option value="good">Good</option>
                                                <option value="fair">Fair</option>
                                                <option value="poor">Needs attention</option>
                                            </select>
                                        </label>
                                        <label className="health-field">
                                            Typical sleep
                                            <select
                                                value={sleepHours}
                                                onChange={(e) => setSleepHours(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="<5">Less than 5 hours</option>
                                                <option value="5-6">5-6 hours</option>
                                                <option value="7-8">7-8 hours</option>
                                                <option value="9+">9+ hours</option>
                                            </select>
                                        </label>
                                        <label className="health-field">
                                            Daily water goal
                                            <select
                                                value={waterIntake}
                                                onChange={(e) => setWaterIntake(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="<4">Less than 4 glasses</option>
                                                <option value="4-6">4-6 glasses</option>
                                                <option value="7-8">7-8 glasses</option>
                                                <option value="9+">9+ glasses</option>
                                            </select>
                                        </label>
                                        <label className="health-field">
                                            Movement
                                            <select
                                                value={exerciseHabits}
                                                onChange={(e) => setExerciseHabits(e.target.value)}
                                            >
                                                <option value="">Select...</option>
                                                <option value="yes">Regularly</option>
                                                <option value="sometimes">Sometimes</option>
                                                <option value="no">Not much yet</option>
                                            </select>
                                        </label>
                                        <label className="health-field">
                                            Cycle tools
                                            <select
                                                value={usePeriodChoice}
                                                onChange={(e) => setUsePeriodChoice(e.target.value)}
                                            >
                                                <option value="yes">Show cycle tools</option>
                                                <option value="no">Not right now</option>
                                            </select>
                                        </label>
                                        <label className="health-field">
                                            Food allergies or intolerances
                                            <textarea
                                                value={allergies}
                                                onChange={(e) => setAllergies(e.target.value)}
                                                placeholder="Optional"
                                            />
                                        </label>
                                    </div>
                                    <div>
                                        <button
                                            className="health-btn primary"
                                            type="button"
                                            onClick={handleSaveWellness}
                                        >
                                            <i className="fas fa-save" /> Save wellness setup
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>

                        {canShowCycleTools && !wantsCycle && (
                            <section className="shell-card">
                                <h2>
                                    <i className="fas fa-venus" /> Cycle tools
                                </h2>
                                <p className="health-note">
                                    Cycle tools are hidden by default. Enable them only if they are
                                    useful to you.
                                </p>
                                <button
                                    className="health-btn primary"
                                    type="button"
                                    onClick={handleEnableCycleTools}
                                >
                                    <i className="fas fa-plus" /> Enable cycle tools
                                </button>
                            </section>
                        )}
                    </div>
                </div>

                {/* Balanced Full-Width Wellness Summary & Quick Reference Band */}
                <div className="health-tips-band">
                    <section className="health-tip-tile">
                        <i className="fas fa-bottle-water" />
                        <h3>Hydration live</h3>
                        <p>
                            {waterCount}/8 cups logged today.
                            {profile.waterIntake
                                ? ` Profile target: ${profile.waterIntake} glasses.`
                                : ' Synced live with your Home Dashboard.'}
                        </p>
                    </section>
                    <section className="health-tip-tile">
                        <i className="fas fa-person-walking" />
                        <h3>Movement plan</h3>
                        <p>
                            Short desk-walk breaks between study blocks keep circulation and memory
                            retention sharp.
                        </p>
                    </section>
                    <section className="health-tip-tile">
                        <i className="fas fa-pills" />
                        <h3>Medication safety</h3>
                        <p>
                            Follow your label or clinician&apos;s instructions; ask a pharmacist if
                            timing with meals is unclear.
                        </p>
                    </section>
                    <section className={`health-tip-tile${wantsCycle ? ' featured' : ''}`}>
                        <i className="fas fa-venus" />
                        <h3>
                            {wantsCycle && cycleInfo
                                ? `${cycleInfo.phase} phase`
                                : wantsCycle
                                  ? 'Cycle tools active'
                                  : showOptionalCycleCard
                                    ? 'Cycle tools optional'
                                    : 'Gentle pacing'}
                        </h3>
                        <p>
                            {wantsCycle && cycleInfo
                                ? `Day ${cycleInfo.cycleDay}/${cycleInfo.cycleLength} · Next: ${formatShortDate(cycleInfo.nextPeriod)}. ${cycleInfo.study}`
                                : wantsCycle
                                  ? 'Add your last period date below to plot hormone & study phase estimates.'
                                  : 'Enable cycle or study-energy tracking anytime—it stays hidden unless you opt in.'}
                        </p>
                    </section>
                </div>

                {effectiveWantsCycle && (
                    <section className="cycle-full-band">
                        <div className="cycle-band-header">
                            <h2>
                                <i className="fas fa-venus" /> Cycle tools
                            </h2>
                            <p className="health-note">
                                Predictions use recorded period starts when enough regular-cycle history is available; otherwise they use your entered typical length. These are estimates, not measured hormones, diagnosis, or contraception.
                            </p>
                        </div>

                        <div className="cycle-two-col">
                            <div className="cycle-panel">
                                <div className="health-form-grid">
                                    <label className="health-field">
                                        Last period start date
                                        <input
                                            type="date"
                                            max={todayStr}
                                            value={cycleLastStart}
                                            onChange={(e) => setCycleLastStart(e.target.value)}
                                        />
                                    </label>
                                    <label className="health-field">
                                        {observedCycleLength ? 'Median cycle length' : 'Typical cycle length'}
                                        <input
                                            type="number"
                                            min="21"
                                            max="45"
                                            step="1"
                                            value={observedCycleLength?.length ?? cycleLength}
                                            disabled={Boolean(observedCycleLength)}
                                            onChange={(e) => setCycleLength(e.target.value)}
                                            placeholder="28"
                                        />
                                    </label>
                                    <label className="health-field">
                                        Last period end date
                                        <input
                                            type="date"
                                            value={cycleLastEnd}
                                            min={cycleLastStart || undefined}
                                            max={todayStr}
                                            onChange={(e) => setCycleLastEnd(e.target.value)}
                                        />
                                    </label>
                                    <label className="health-field">
                                        Cycle regularity
                                        <select
                                            value={cycleRegularity}
                                            onChange={(e) => setCycleRegularity(e.target.value)}
                                        >
                                            <option value="">Select...</option>
                                            <option value="regular">Usually regular</option>
                                            <option value="varies">Varies</option>
                                            <option value="irregular">Often irregular</option>
                                            <option value="unsure">Not sure</option>
                                        </select>
                                    </label>
                                </div>
                                {observedCycleLength && (
                                    <small className="health-note">
                                        Using the median of {observedCycleLength.intervalsUsed} recent cycle intervals ({observedCycleLength.min}–{observedCycleLength.max} days).
                                    </small>
                                )}
                                {periodDaysFromDates >= 1 && periodDaysFromDates <= 10 && (
                                    <small className="health-note">
                                        Period length inferred from these dates: {effectivePeriodLength} days.
                                    </small>
                                )}
                                {invalidCycleInputs && (
                                    <small className="cycle-estimate-note" role="status">
                                        Check the dates and enter a whole cycle length from 21 to 45 days before estimates appear.
                                    </small>
                                )}

                                {cycleInfo && hormonePoints && (
                                    <>
                                        <div className="cycle-summary">
                                            <strong>{cycleInfo.phase}</strong>
                                            <span>
                                                Cycle day {cycleInfo.cycleDay}. Estimated next
                                                period: {formatShortDate(cycleInfo.nextPeriod)}.
                                            </span>
                                            <p>{cycleInfo.study}</p>
                                        </div>
                                        <small className="cycle-estimate-note">{cycleEstimateNote}</small>

                                        <div className="health-graph" aria-label="Illustrative, unmeasured hormone pattern">
                                            <svg
                                                className="cycle-hormone-svg"
                                                viewBox="0 0 360 140"
                                                role="img"
                                                aria-label="Illustrative estrogen and progesterone pattern by cycle day, not measured hormone levels"
                                            >
                                                <line x1="24" y1="118" x2="336" y2="118" />
                                                <line x1="24" y1="20" x2="24" y2="118" />
                                                <polyline
                                                    className="estrogen-line"
                                                    points={hormonePoints.estrogen}
                                                />
                                                <polyline
                                                    className="progesterone-line"
                                                    points={hormonePoints.progesterone}
                                                />
                                                <line
                                                    className="today-line"
                                                    x1={hormonePoints.markerX.toFixed(1)}
                                                    y1="16"
                                                    x2={hormonePoints.markerX.toFixed(1)}
                                                    y2="122"
                                                />
                                                <text x="24" y="134">
                                                    day 1
                                                </text>
                                                <text x="286" y="134">
                                                    day {hormonePoints.cycle}
                                                </text>
                                                <text
                                                    x={Math.min(
                                                        304,
                                                        hormonePoints.markerX + 6
                                                    ).toFixed(1)}
                                                    y="28"
                                                >
                                                    today
                                                </text>
                                            </svg>
                                            <div className="cycle-legend">
                                                <span>
                                                    <b className="estrogen-dot" /> Estrogen estimate
                                                </span>
                                                <span>
                                                    <b className="progesterone-dot" /> Progesterone
                                                    estimate
                                                </span>
                                            </div>
                                            <small>
                                                Illustrative pattern only; these are not measured hormone levels. Calendar phase estimates are not suitable for contraception.
                                            </small>
                                        </div>
                                    </>
                                )}
                                {!cycleInfo && (
                                    <div className="cycle-phase-guide">
                                        <h3>Study-friendly phase guide</h3>
                                        <p className="health-note">
                                            Enter your last period start date above to plot your
                                            personalized hormone trend and next-period estimate.
                                        </p>
                                        <div className="cycle-phase-mini-grid">
                                            <div>
                                                <strong>Menstrual</strong>
                                                <span>If energy is lower, lighter review and extra rest may feel better.</span>
                                            </div>
                                            <div>
                                                <strong>Follicular</strong>
                                                <span>Some people notice energy changes; use your own pattern.</span>
                                            </div>
                                            <div>
                                                <strong>Ovulation</strong>
                                                <span>Calendar timing is uncertain; follow how you feel.</span>
                                            </div>
                                            <div>
                                                <strong>Luteal</strong>
                                                <span>Flexible review blocks may help if your energy shifts.</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="cycle-panel">
                                <h3>Symptom calendar</h3>
                                <div className="cycle-calendar">
                                    {calendarDays.map((day) => (
                                        <button
                                            key={day.key}
                                            type="button"
                                            className={`cycle-day${day.isToday ? ' today' : ''}${
                                                day.isLogged ? ' logged' : ''
                                            }${cycleLogDate === day.key ? ' selected' : ''}`}
                                            onClick={() => handleSelectCalendarDate(day.key)}
                                        >
                                            <strong>{day.weekday}</strong>
                                            <span>{day.dayNum}</span>
                                            <small>{day.cycleLabel}</small>
                                        </button>
                                    ))}
                                </div>

                                <h3>Symptoms and conditions to track</h3>
                                <div className="health-check-grid">
                                    {CYCLE_CONDITIONS.map(([val, label]) => (
                                        <label key={val}>
                                            <input
                                                type="checkbox"
                                                checked={cycleConditions.includes(val)}
                                                onChange={() => handleToggleCondition(val)}
                                            />
                                            <span>{label}</span>
                                        </label>
                                    ))}
                                </div>

                                <div className="health-form">
                                    <label className="health-field">
                                        Log date
                                        <input
                                            type="date"
                                            value={cycleLogDate}
                                            onChange={(e) =>
                                                handleSelectCalendarDate(e.target.value)
                                            }
                                        />
                                    </label>
                                    <label className="health-field">
                                        Current symptoms or notes
                                        <textarea
                                            value={cycleSymptoms}
                                            onChange={(e) => setCycleSymptoms(e.target.value)}
                                            placeholder="Cramps, fatigue, mood changes, headache, bloating, acne, cravings, sleep changes..."
                                        />
                                    </label>
                                </div>

                                <div className="health-actions">
                                    <button
                                        className="health-btn primary"
                                        type="button"
                                        onClick={handleSaveCycleSetup}
                                    >
                                        <i className="fas fa-save" /> Save cycle setup
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>
                )}
                    </>
                )}
            </main>
    );
}
