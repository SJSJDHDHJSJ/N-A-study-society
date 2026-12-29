import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CafeContext } from './cafeContextStore';
import {
    DEFAULT_SPOTIFY_EMBEDS,
    DEFAULT_USER_SETTINGS,
    VIDEO_PRESETS,
    baseThemeFor,
    clampNumber,
    extractYouTubeVideoId,
    getInitialTimezone,
    getLocalDateKey,
    getTimeInZone,
    normalizeTheme,
    parseSpotifyEmbed,
    resolveEffectiveTheme,
    safeReadJson,
    safeWriteJson,
} from './cafeConstants';
import {
    apiRequest,
    clearAuthToken,
    getAuthToken,
    setAuthToken,
} from '../config/api';
import { showDeviceNotification } from '../utils/deviceNotifications';

const CURRENT_USER_KEY = 'studyCafeCurrentUser';
const PROFILE_KEY = 'studyCafeUserProfile';
const SETTINGS_KEY = 'studyCafeUserSettings';
const ACTIVE_TIMER_KEY = 'studyCafeActiveTimer';
const NOTIFICATIONS_KEY_PREFIX = 'studyCafeNotifications:';

const USER_WORKSPACE_STORAGE_KEYS = [
    CURRENT_USER_KEY,
    PROFILE_KEY,
    ACTIVE_TIMER_KEY,
    'dailyGoals',
    'goalStreak',
    'lastGoalStreakDate',
    'cafeTasks',
    'deadlines',
    'timerHistory',
    'activitySessions',
    'cafeMood',
    'cafeFocusSubject',
    'waterCount',
    'waterDate',
    'dismissedSetupCards',
    'weekdayTimetableV2',
    'weekendTimetableV2',
    'weekdayRoutine',
    'weekendRoutine',
    'scheduleTemplates',
    'studyHabits',
    'routineHabits',
    'studyCafeSubjectsTracker',
    'studyCafeNotesPages',
    'studyCafeBookshelf',
    'studyCafeRecycleBin',
    'studyCafeResourceLinks',
    'studyCafeFlashcards',
    'studyCafeGraphPaper',
    'studyCafeActiveBookId',
    'studyCafeAiChatHistory',
    'studyCafeAiMemorySettings',
    'calcHistory',
    'studyCafeVoiceSessionGoal',
    'studyCafeVoiceChecklist',
    'voiceChatName',
    'studyCafeCustomVideos',
    'studyCafeVideoCollections',
    'studyCafeYoutubeLoop',
    'studyCafeSpotifyEmbeds',
    'studyCafeActiveSpotifyEmbed',
];

function clearUserWorkspaceStorage() {
    for (const key of USER_WORKSPACE_STORAGE_KEYS) {
        try {
            localStorage.removeItem(key);
        } catch {
            // Ignore storage errors
        }
    }
}

function mergeRemoteUserIntoLocal(remoteUser) {
    const publicUser = {
        id: remoteUser.id,
        email: remoteUser.email || remoteUser.mailid || '',
        username: remoteUser.username || '',
        displayName: remoteUser.displayName || remoteUser.username || '',
        photoURL: remoteUser.avatarUrl || remoteUser.photoURL || '',
        avatarUrl: remoteUser.avatarUrl || remoteUser.photoURL || '',
        birthdate: remoteUser.birthdate || '',
        age: remoteUser.age ?? null,
        gender: remoteUser.gender || '',
        country: remoteUser.country || '',
        profileCompleted: Boolean(remoteUser.profileCompleted),
        status: remoteUser.status || 'active',
    };
    const mergedProfile = {
        ...(remoteUser.profileData || {}),
        ...publicUser,
        firstName: remoteUser.profileData?.firstName || publicUser.displayName,
        usernameChanges: remoteUser.usernameChanges || { date: '', count: 0 },
    };
    return { publicUser, mergedProfile };
}

export default function CafeProvider({ children }) {
    // ===== USER SETTINGS & THEME =====
    const [settings, setSettings] = useState(() => {
        const stored = safeReadJson(SETTINGS_KEY, {});
        const savedTheme = localStorage.getItem('cafeTheme');
        return {
            ...DEFAULT_USER_SETTINGS,
            ...stored,
            themeMode: 'manual',
            manualTheme: normalizeTheme(stored.manualTheme || savedTheme || 'cafe-mocha'),
            activityPresence: {
                ...DEFAULT_USER_SETTINGS.activityPresence,
                ...(stored.activityPresence || {}),
            },
            privacy: {
                ...DEFAULT_USER_SETTINGS.privacy,
                ...(stored.privacy || {}),
            },
        };
    });

    // ===== TIMEZONE & LIVE CLOCK =====
    const [selectedTimezone, setSelectedTimezoneState] = useState(getInitialTimezone);
    const [now, setNow] = useState(() => new Date());

    // ===== AMBIENCE =====
    const [rainActive, setRainActive] = useState(
        () => localStorage.getItem('studyCafeRainActive') === 'true' || localStorage.getItem('cafeRain') === 'true'
    );
    const [snowActive, setSnowActive] = useState(
        () => localStorage.getItem('studyCafeSnowActive') === 'true' || localStorage.getItem('cafeSnow') === 'true'
    );
    const [themeEffectActive, setThemeEffectActive] = useState(
        () => localStorage.getItem('cafeThemeEffectActive') !== 'false'
    );
    const [soundActive, setSoundActive] = useState(false);
    const [ambientVolume, setAmbientVolumeState] = useState(() => {
        const stored = parseFloat(localStorage.getItem('studyCafeAmbientVolume') || '');
        return Number.isFinite(stored) ? Math.min(1, Math.max(0, stored)) : 0.45;
    });
    const [youtubeVideoId, setYoutubeVideoIdState] = useState(
        () => localStorage.getItem('cafeYoutubeVideo') || 'Mme-aS1ZiLo'
    );
    const [youtubeLoop, setYoutubeLoopState] = useState(
        () => localStorage.getItem('studyCafeYoutubeLoop') !== 'false'
    );
    const [customVideos, setCustomVideosState] = useState(() => {
        const stored = safeReadJson('studyCafeCustomVideos', []);
        return Array.isArray(stored) ? stored.filter((v) => v && v.videoId) : [];
    });
    const [videoCollections, setVideoCollectionsState] = useState(() => {
        const stored = safeReadJson('studyCafeVideoCollections', []);
        return Array.isArray(stored)
            ? stored.filter((c) => typeof c === 'string' && c.trim())
            : [];
    });

    // ===== SPOTIFY EMBED PLAYER (ZERO API KEY, WORKS FOR ALL USERS) =====
    const [spotifyEmbeds, setSpotifyEmbedsState] = useState(() => {
        const stored = safeReadJson('studyCafeSpotifyEmbeds', []);
        return Array.isArray(stored) ? stored.filter((e) => e && e.embedUrl) : [];
    });
    const [activeSpotifyEmbed, setActiveSpotifyEmbedState] = useState(() => {
        const stored = safeReadJson('studyCafeActiveSpotifyEmbed', null);
        return stored && stored.embedUrl ? stored : DEFAULT_SPOTIFY_EMBEDS[0];
    });
    const [spotifyPanelOpen, setSpotifyPanelOpen] = useState(
        () => localStorage.getItem('studyCafeSpotifyPanelOpen') === 'true'
    );

    // ===== AUTH & PROFILE (LIVE MERN + ISOLATED LOCAL CACHE) =====
    const [authToken, setAuthTokenState] = useState(() => getAuthToken());
    const [user, setUser] = useState(() => (getAuthToken() ? safeReadJson(CURRENT_USER_KEY, null) : null));
    const [profile, setProfile] = useState(() => (getAuthToken() ? safeReadJson(PROFILE_KEY, {}) : {}));

    // ===== SESSION CONTINUITY MINI TIMER =====
    const [activeTimer, setActiveTimerState] = useState(() => safeReadJson(ACTIVE_TIMER_KEY, null));

    // ===== SHARED DAILY HYDRATION =====
    const [waterCount, setWaterCountState] = useState(() => {
        if (!getAuthToken() || localStorage.getItem('waterDate') !== getLocalDateKey(new Date())) return 0;
        return clampNumber(localStorage.getItem('waterCount') || 0, 0, 8);
    });

    // ===== TOASTS & CONFIRM MODAL =====
    const [toasts, setToasts] = useState([]);
    const [appNotifications, setAppNotifications] = useState(() => {
        if (!getAuthToken()) return [];
        const savedUserId = safeReadJson(CURRENT_USER_KEY, null)?.id;
        const saved = savedUserId
            ? safeReadJson(`${NOTIFICATIONS_KEY_PREFIX}${savedUserId}`, [])
            : [];
        return Array.isArray(saved) ? saved : [];
    });
    const [confirmModal, setConfirmModal] = useState(null);

    const profileSyncTimerRef = useRef(null);
    const appNotificationsRef = useRef(appNotifications);
    const notificationChannelRef = useRef(null);
    const [desktopNotificationPermission, setDesktopNotificationPermission] = useState(() =>
        typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
    );

    // Derived clock & effective theme
    const clockInfo = useMemo(() => getTimeInZone(now, selectedTimezone), [now, selectedTimezone]);
    const effectiveTheme = useMemo(() => resolveEffectiveTheme(settings), [settings]);
    const baseTheme = useMemo(() => baseThemeFor(effectiveTheme), [effectiveTheme]);
    const isAuthenticated = Boolean(authToken);

    const applyAuthenticatedSession = useCallback((token, remoteUser) => {
        // Clear any previous account's localStorage cache before activating this session
        const prevUser = safeReadJson(CURRENT_USER_KEY, null);
        if (!prevUser || prevUser.id !== remoteUser.id) {
            clearUserWorkspaceStorage();
            setWaterCountState(0);
        }

        setAuthToken(token);
        setAuthTokenState(token);
        const { publicUser, mergedProfile } = mergeRemoteUserIntoLocal(remoteUser);
        const savedNotifications = safeReadJson(
            `${NOTIFICATIONS_KEY_PREFIX}${publicUser.id}`,
            []
        );
        appNotificationsRef.current = Array.isArray(savedNotifications) ? savedNotifications : [];
        setAppNotifications(appNotificationsRef.current);
        setUser(publicUser);
        setProfile(mergedProfile);
        safeWriteJson(CURRENT_USER_KEY, publicUser);
        safeWriteJson(PROFILE_KEY, mergedProfile);

        if (remoteUser.theme) {
            setSettings((prev) => ({
                ...prev,
                ...(remoteUser.settings || {}),
                themeMode: 'manual',
                manualTheme: normalizeTheme(remoteUser.theme),
                activityPresence: {
                    ...prev.activityPresence,
                    ...(remoteUser.settings?.activityPresence || {}),
                },
                privacy: {
                    ...prev.privacy,
                    ...(remoteUser.settings?.privacy || {}),
                },
            }));
        }
        if (remoteUser.timezone) {
            setSelectedTimezoneState(remoteUser.timezone);
        }

        return publicUser;
    }, []);

    // Hydrate profile from MongoDB when JWT token exists
    useEffect(() => {
        if (!authToken) return undefined;
        let active = true;
        apiRequest('/user/profile').then((res) => {
            if (!active) return;
            if (res.status === 401 || res.status === 403) {
                clearAuthToken();
                clearUserWorkspaceStorage();
                setAuthTokenState('');
                setUser(null);
                setProfile({});
                setWaterCountState(0);
                appNotificationsRef.current = [];
                setAppNotifications([]);
                return;
            }
            if (!res.ok || !res.data?.user) return;
            const remoteUser = res.data.user;
            const { publicUser, mergedProfile } = mergeRemoteUserIntoLocal(remoteUser);
            if (safeReadJson(CURRENT_USER_KEY, null)?.id !== publicUser.id) {
                const savedNotifications = safeReadJson(
                    `${NOTIFICATIONS_KEY_PREFIX}${publicUser.id}`,
                    []
                );
                appNotificationsRef.current = Array.isArray(savedNotifications) ? savedNotifications : [];
                setAppNotifications(appNotificationsRef.current);
            }
            setUser(publicUser);
            setProfile(mergedProfile);
            safeWriteJson(CURRENT_USER_KEY, publicUser);
            safeWriteJson(PROFILE_KEY, mergedProfile);
            if (remoteUser.theme) {
                const normalized = normalizeTheme(remoteUser.theme);
                setSettings((prev) => ({
                    ...prev,
                    ...(remoteUser.settings || {}),
                    themeMode: 'manual',
                    manualTheme: normalized,
                    activityPresence: {
                        ...prev.activityPresence,
                        ...(remoteUser.settings?.activityPresence || {}),
                    },
                    privacy: {
                        ...prev.privacy,
                        ...(remoteUser.settings?.privacy || {}),
                    },
                }));
            }
            if (remoteUser.timezone) {
                setSelectedTimezoneState(remoteUser.timezone);
            }
        });
        apiRequest('/workspace').then((res) => {
            if (!active || !res.ok || !res.data?.workspace) return;
            const ws = res.data.workspace;
            if (Array.isArray(ws.customVideos)) {
                const cleaned = ws.customVideos.filter((v) => v && v.videoId);
                setCustomVideosState(cleaned);
                safeWriteJson('studyCafeCustomVideos', cleaned);
            }
            if (typeof ws.youtubeVideoId === 'string' && ws.youtubeVideoId) {
                setYoutubeVideoIdState(ws.youtubeVideoId);
            }
            if (typeof ws.youtubeLoop === 'boolean') {
                setYoutubeLoopState(ws.youtubeLoop);
                localStorage.setItem('studyCafeYoutubeLoop', String(ws.youtubeLoop));
            }
            if (Array.isArray(ws.spotifyEmbeds)) {
                const cleanedEmbeds = ws.spotifyEmbeds.filter((e) => e && e.embedUrl);
                setSpotifyEmbedsState(cleanedEmbeds);
                safeWriteJson('studyCafeSpotifyEmbeds', cleanedEmbeds);
            }
            if (ws.activeSpotifyEmbed && ws.activeSpotifyEmbed.embedUrl) {
                setActiveSpotifyEmbedState(ws.activeSpotifyEmbed);
                safeWriteJson('studyCafeActiveSpotifyEmbed', ws.activeSpotifyEmbed);
            }
        });
        return () => {
            active = false;
        };
    }, [authToken]);

    // Tick clock every second
    useEffect(() => {
        const id = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(id);
    }, []);

    // Sync document theme attributes
    useEffect(() => {
        document.documentElement.setAttribute('data-theme', effectiveTheme);
        document.documentElement.setAttribute('data-selected-theme', effectiveTheme);
        document.body.setAttribute('data-theme', effectiveTheme);
        document.body.setAttribute('data-selected-theme', effectiveTheme);
        localStorage.setItem('cafeTheme', effectiveTheme);
    }, [effectiveTheme]);

    // Persist preferences locally
    useEffect(() => {
        safeWriteJson(SETTINGS_KEY, settings);
    }, [settings]);

    useEffect(() => {
        localStorage.setItem('studyCafeTimezone', selectedTimezone);
        localStorage.setItem('cafeTimezone', selectedTimezone);
    }, [selectedTimezone]);

    useEffect(() => {
        localStorage.setItem('studyCafeRainActive', String(rainActive));
        localStorage.setItem('cafeRain', String(rainActive));
    }, [rainActive]);

    useEffect(() => {
        localStorage.setItem('studyCafeSnowActive', String(snowActive));
        localStorage.setItem('cafeSnow', String(snowActive));
    }, [snowActive]);

    useEffect(() => {
        localStorage.setItem('cafeThemeEffectActive', String(themeEffectActive));
    }, [themeEffectActive]);

    useEffect(() => {
        localStorage.setItem('cafeYoutubeVideo', youtubeVideoId);
    }, [youtubeVideoId]);

    useEffect(() => {
        safeWriteJson('studyCafeCustomVideos', customVideos);
    }, [customVideos]);

    useEffect(() => {
        localStorage.setItem('studyCafeYoutubeLoop', String(youtubeLoop));
    }, [youtubeLoop]);

    useEffect(() => {
        safeWriteJson('studyCafeSpotifyEmbeds', spotifyEmbeds);
    }, [spotifyEmbeds]);

    useEffect(() => {
        safeWriteJson('studyCafeActiveSpotifyEmbed', activeSpotifyEmbed);
    }, [activeSpotifyEmbed]);

    useEffect(() => {
        localStorage.setItem('studyCafeSpotifyPanelOpen', String(spotifyPanelOpen));
    }, [spotifyPanelOpen]);

    useEffect(() => {
        if (!authToken) return;
        const todayStr = getLocalDateKey(new Date());
        localStorage.setItem('waterCount', String(waterCount));
        localStorage.setItem('waterDate', todayStr);
        apiRequest('/workspace', {
            method: 'PUT',
            body: { waterCount, waterDate: todayStr },
        });
    }, [waterCount, authToken]);

    const setWaterCount = useCallback((nextValue) => {
        setWaterCountState((prev) => {
            const resolved = typeof nextValue === 'function' ? nextValue(prev) : nextValue;
            return clampNumber(resolved, 0, 8);
        });
    }, []);

    // ===== TOASTS & CONFIRM =====
    const dismissToast = useCallback((id) => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const showToast = useCallback((title, message = '', type = 'success') => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setToasts((prev) => [...prev, { id, title, message, type }]);
        window.setTimeout(() => {
            setToasts((prev) => prev.filter((item) => item.id !== id));
        }, 3500);
    }, []);

    const persistAppNotifications = useCallback((next, broadcast = false) => {
        appNotificationsRef.current = next;
        setAppNotifications(next);
        if (user?.id) {
            safeWriteJson(`${NOTIFICATIONS_KEY_PREFIX}${user.id}`, next);
            if (broadcast) {
                notificationChannelRef.current?.postMessage({
                    type: 'sync',
                    userId: user.id,
                    notifications: next,
                });
            }
        }
    }, [user]);

    const addAppNotification = useCallback((notification, options = {}) => {
        if (!user?.id) return;
        const item = {
            id: notification.id || `notification-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: String(notification.title || 'Notification'),
            message: String(notification.message || ''),
            kind: notification.kind || 'chat',
            roomId: notification.roomId || '',
            createdAt: notification.createdAt || new Date().toISOString(),
            read: false,
        };
        if (appNotificationsRef.current.some((existing) => existing.id === item.id)) return;

        const next = [item, ...appNotificationsRef.current].slice(0, 100);
        persistAppNotifications(next);
        if (options.showToast !== false) showToast(item.title, item.message, 'info');

        let desktopNotificationSent = false;
        if (
            options.desktop !== false &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted' &&
            document.visibilityState === 'hidden'
        ) {
            try {
                showDeviceNotification(item.title, {
                    body: item.message,
                    icon: '/icons/icon-192.png',
                    tag: item.id,
                }).then((shown) => {
                    if (!shown) {
                        showToast('Device notification unavailable', 'Study Cafe could not display a system notification.', 'warning');
                    }
                });
                desktopNotificationSent = true;
            } catch {
                desktopNotificationSent = false;
            }
        }
        if (options.broadcast !== false && user?.id) {
            notificationChannelRef.current?.postMessage({
                type: 'new',
                userId: user.id,
                notification: item,
                desktopNotificationSent,
            });
        }
    }, [persistAppNotifications, showToast, user]);

    const addChatNotification = useCallback((notification) => {
        addAppNotification({ ...notification, kind: 'chat' });
    }, [addAppNotification]);

    const markNotificationRead = useCallback((id) => {
        const next = appNotificationsRef.current.map((item) =>
            item.id === id ? { ...item, read: true } : item
        );
        persistAppNotifications(next, true);
    }, [persistAppNotifications]);

    const markAllNotificationsRead = useCallback(() => {
        const next = appNotificationsRef.current.map((item) => ({ ...item, read: true }));
        persistAppNotifications(next, true);
    }, [persistAppNotifications]);

    const requestDesktopNotifications = useCallback(async () => {
        if (typeof Notification === 'undefined') {
            setDesktopNotificationPermission('unsupported');
            showToast('Desktop notifications unavailable', 'This browser does not support system notifications.', 'warning');
            return 'unsupported';
        }
        try {
            const permission = await Notification.requestPermission();
            setDesktopNotificationPermission(permission);
            if (permission !== 'granted') {
                showToast('Notifications not enabled', 'You can still see chat alerts in Study Cafe.', 'info');
            } else {
                showToast('Notifications enabled', 'Chat alerts can appear when Study Cafe is in the background.', 'success');
            }
            return permission;
        } catch (error) {
            showToast(
                'Could not enable notifications',
                error instanceof Error ? error.message : 'The browser denied the permission request.',
                'warning'
            );
            return 'denied';
        }
    }, [showToast]);

    useEffect(() => {
        const userId = user?.id;
        const storageKey = userId ? `${NOTIFICATIONS_KEY_PREFIX}${userId}` : null;
        if (!userId) return undefined;

        const applyRemoteList = (remoteList) => {
            if (!Array.isArray(remoteList)) return;
            persistAppNotifications(remoteList);
        };
        const channel = typeof BroadcastChannel === 'undefined'
            ? null
            : new BroadcastChannel('study-cafe-app-notifications');
        notificationChannelRef.current = channel;
        if (channel) {
            channel.onmessage = (event) => {
                const data = event.data;
                if (data?.userId !== userId) return;
                if (data.type === 'sync') {
                    applyRemoteList(data.notifications);
                } else if (data.type === 'new' && data.notification) {
                    addAppNotification(data.notification, {
                        broadcast: false,
                        showToast: true,
                        desktop: !data.desktopNotificationSent,
                    });
                }
            };
        }

        const handleStorage = (event) => {
            if (event.key !== storageKey) return;
            try {
                const remoteList = event.newValue ? JSON.parse(event.newValue) : [];
                if (Array.isArray(remoteList)) {
                    const knownIds = new Set(appNotificationsRef.current.map((item) => item.id));
                    remoteList
                        .filter((item) => item && !item.read && !knownIds.has(item.id))
                        .reverse()
                        .forEach((item) => addAppNotification(item, {
                            broadcast: false,
                            showToast: true,
                            desktop: true,
                        }));
                }
                applyRemoteList(remoteList);
            } catch {
                showToast('Notification sync issue', 'Could not read the updated notification list.', 'warning');
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => {
            window.removeEventListener('storage', handleStorage);
            channel?.close();
            if (notificationChannelRef.current === channel) notificationChannelRef.current = null;
        };
    }, [addAppNotification, persistAppNotifications, showToast, user?.id]);

    const openConfirm = useCallback((options) => {
        setConfirmModal({
            title: options.title || 'Confirm Delete',
            message: options.message || 'Are you sure you want to continue?',
            cancelText: options.cancelText || 'Cancel',
            confirmText: options.confirmText || 'Delete',
            danger: options.danger !== false,
            onConfirm: options.onConfirm,
        });
    }, []);

    const closeConfirm = useCallback(() => setConfirmModal(null), []);

    // ===== THEME & SETTINGS ACTIONS =====
    const setTheme = useCallback((nextTheme) => {
        const normalized = normalizeTheme(nextTheme);
        setSettings((prev) => ({
            ...prev,
            themeMode: 'manual',
            manualTheme: normalized,
        }));
        const isSnow = normalized === 'snowy-morning' || normalized.startsWith('snow-');
        if (isSnow) {
            setSnowActive(true);
            setRainActive(false);
        } else {
            setSnowActive(false);
        }
        if (getAuthToken()) {
            apiRequest('/user/theme', { method: 'PUT', body: { theme: normalized } });
        }
    }, []);

    const updateSettings = useCallback((updater) => {
        setSettings((prev) => {
            const patch = typeof updater === 'function' ? updater(prev) : updater;
            const merged = {
                ...prev,
                ...patch,
                activityPresence: {
                    ...prev.activityPresence,
                    ...(patch.activityPresence || {}),
                },
                privacy: {
                    ...prev.privacy,
                    ...(patch.privacy || {}),
                },
            };
            if (getAuthToken()) {
                apiRequest('/user/profile', { method: 'PUT', body: { settings: merged } });
            }
            return merged;
        });
    }, []);

    const setSelectedTimezone = useCallback(
        (tz) => {
            try {
                new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
                setSelectedTimezoneState(tz);
                if (getAuthToken()) {
                    apiRequest('/user/profile', { method: 'PUT', body: { timezone: tz } });
                }
                showToast('Timezone updated', tz, 'info');
            } catch {
                showToast('Timezone not found', 'Try Asia/Kolkata, Europe/London, or America/New_York.', 'warning');
            }
        },
        [showToast]
    );

    const toggleRain = useCallback(() => {
        setRainActive((prev) => {
            const next = !prev;
            if (next) setSnowActive(false);
            return next;
        });
    }, []);

    const toggleSnow = useCallback(() => {
        setSnowActive((prev) => {
            const next = !prev;
            if (next) setRainActive(false);
            return next;
        });
    }, []);

    const toggleThemeEffect = useCallback(() => setThemeEffectActive((prev) => !prev), []);
    const toggleSound = useCallback(() => setSoundActive((prev) => !prev), []);

    const setAmbientVolume = useCallback((nextVal) => {
        const clamped = Math.min(1, Math.max(0, Number(nextVal)));
        if (!Number.isFinite(clamped)) return;
        setAmbientVolumeState(clamped);
        try {
            localStorage.setItem('studyCafeAmbientVolume', String(clamped));
        } catch {
            // Ignore
        }
    }, []);

    const setYoutubeVideoId = useCallback((nextId) => {
        if (!nextId) return;
        setYoutubeVideoIdState(nextId);
        if (getAuthToken()) {
            apiRequest('/workspace', {
                method: 'PUT',
                body: { youtubeVideoId: nextId },
            });
        }
    }, []);

    const toggleYoutubeLoop = useCallback(() => {
        setYoutubeLoopState((prev) => {
            const next = !prev;
            if (getAuthToken()) {
                apiRequest('/workspace', {
                    method: 'PUT',
                    body: { youtubeLoop: next },
                });
            }
            return next;
        });
    }, []);

    const addVideoCollection = useCallback(
        (rawName) => {
            const clean = String(rawName || '').trim().slice(0, 24);
            if (!clean) return { ok: false };
            setVideoCollectionsState((prev) => {
                if (prev.some((c) => c.toLowerCase() === clean.toLowerCase())) return prev;
                const next = [...prev, clean].slice(0, 20);
                safeWriteJson('studyCafeVideoCollections', next);
                return next;
            });
            showToast('Collection created', `"${clean}" is ready for your videos.`, 'success');
            return { ok: true, name: clean };
        },
        [showToast]
    );

    const removeVideoCollection = useCallback(
        (colName) => {
            setVideoCollectionsState((prev) => {
                const next = prev.filter((c) => c !== colName);
                safeWriteJson('studyCafeVideoCollections', next);
                return next;
            });
            setCustomVideosState((prev) => {
                const next = prev.map((v) =>
                    v.collection === colName ? { ...v, collection: 'General' } : v
                );
                safeWriteJson('studyCafeCustomVideos', next);
                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { customVideos: next },
                    });
                }
                return next;
            });
            showToast('Collection removed', `Videos moved to General.`, 'info');
        },
        [showToast]
    );

    const addCustomVideo = useCallback(
        async (rawInput, optionalLabel = '', optionalCollection = 'General') => {
            const videoId = extractYouTubeVideoId(rawInput);
            if (!videoId) {
                showToast(
                    'Invalid YouTube link',
                    'Paste a valid youtube.com, youtu.be, shorts, live link, or 11-character video ID.',
                    'warning'
                );
                return { ok: false };
            }

            const existingPreset = VIDEO_PRESETS.find((p) => p.id === videoId);
            if (existingPreset) {
                setYoutubeVideoId(videoId);
                showToast('Now playing', `Switched Discover to ${existingPreset.label}.`, 'info');
                return { ok: true, videoId };
            }

            let resolvedLabel = String(optionalLabel || '').trim().slice(0, 28);
            if (!resolvedLabel) {
                try {
                    const controller = new AbortController();
                    const timer = window.setTimeout(() => controller.abort(), 2400);
                    const oembedRes = await fetch(
                        `https://www.youtube.com/oembed?url=${encodeURIComponent(
                            `https://www.youtube.com/watch?v=${videoId}`
                        )}&format=json`,
                        { signal: controller.signal }
                    );
                    window.clearTimeout(timer);
                    if (oembedRes.ok) {
                        const meta = await oembedRes.json();
                        if (meta?.title) {
                            resolvedLabel = String(meta.title).trim().slice(0, 26);
                        }
                    }
                } catch {
                    // Fallback below if offline or blocked
                }
            }
            if (!resolvedLabel) resolvedLabel = 'My Video';

            const cleanCollection = String(optionalCollection || 'General').trim().slice(0, 24) || 'General';
            if (cleanCollection !== 'General') {
                setVideoCollectionsState((prev) => {
                    if (prev.some((c) => c.toLowerCase() === cleanCollection.toLowerCase())) return prev;
                    const nextCols = [...prev, cleanCollection].slice(0, 20);
                    safeWriteJson('studyCafeVideoCollections', nextCols);
                    return nextCols;
                });
            }

            setCustomVideosState((prev) => {
                const already = prev.find((item) => item.videoId === videoId);
                const next = already
                    ? prev.map((item) =>
                          item.videoId === videoId
                              ? {
                                    ...item,
                                    label: optionalLabel.trim() ? resolvedLabel : item.label,
                                    collection: cleanCollection,
                                }
                              : item
                      )
                    : [
                          {
                              id: `yt-${Date.now()}`,
                              videoId,
                              label: resolvedLabel,
                              collection: cleanCollection,
                          },
                          ...prev,
                      ].slice(0, 40);

                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { customVideos: next, youtubeVideoId: videoId },
                    });
                }
                return next;
            });

            setYoutubeVideoIdState(videoId);
            showToast(
                'Video added',
                `"${resolvedLabel}" saved to ${cleanCollection}.`,
                'success'
            );
            return { ok: true, videoId, label: resolvedLabel, collection: cleanCollection };
        },
        [setYoutubeVideoId, showToast]
    );

    const addUploadedVideo = useCallback(
        ({ url, publicId = '', label = 'My Video', collection = 'General' }) => {
            if (!url) return { ok: false };
            const cleanLabel = String(label || 'My Video').trim().slice(0, 28) || 'My Video';
            const cleanCollection = String(collection || 'General').trim().slice(0, 24) || 'General';
            const vidId = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

            if (cleanCollection !== 'General') {
                setVideoCollectionsState((prev) => {
                    if (prev.some((c) => c.toLowerCase() === cleanCollection.toLowerCase())) return prev;
                    const nextCols = [...prev, cleanCollection].slice(0, 20);
                    safeWriteJson('studyCafeVideoCollections', nextCols);
                    return nextCols;
                });
            }

            setCustomVideosState((prev) => {
                const next = [
                    {
                        id: vidId,
                        videoId: vidId,
                        type: 'video',
                        url,
                        publicId,
                        label: cleanLabel,
                        collection: cleanCollection,
                    },
                    ...prev,
                ].slice(0, 40);

                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { customVideos: next, youtubeVideoId: vidId },
                    });
                }
                return next;
            });

            setYoutubeVideoIdState(vidId);
            showToast('Video added', `"${cleanLabel}" saved to ${cleanCollection}.`, 'success');
            return { ok: true, videoId: vidId };
        },
        [showToast]
    );

    const removeCustomVideo = useCallback(
        (videoId) => {
            setCustomVideosState((prev) => {
                const next = prev.filter((item) => item.videoId !== videoId);
                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { customVideos: next },
                    });
                }
                return next;
            });
            setYoutubeVideoIdState((cur) => {
                if (cur !== videoId) return cur;
                const fallback = VIDEO_PRESETS[0].id;
                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { youtubeVideoId: fallback },
                    });
                }
                return fallback;
            });
            showToast('Removed video', 'Custom video removed from Discover.', 'info');
        },
        [showToast]
    );

    // ===== SPOTIFY EMBED ACTIONS (NO OAUTH, NO PREMIUM REQUIRED) =====
    const selectSpotifyEmbed = useCallback((embed) => {
        if (!embed?.embedUrl) return;
        setActiveSpotifyEmbedState(embed);
        setSpotifyPanelOpen(true);
        if (getAuthToken()) {
            apiRequest('/workspace', {
                method: 'PUT',
                body: { activeSpotifyEmbed: embed },
            });
        }
    }, []);

    const addSpotifyEmbed = useCallback(
        (rawInput, optionalLabel = '') => {
            const parsed = parseSpotifyEmbed(rawInput);
            if (!parsed) {
                showToast(
                    'Invalid Spotify link',
                    'Paste a Spotify playlist, album, track, artist, or podcast link.',
                    'warning'
                );
                return { ok: false };
            }

            const defaultLabel =
                optionalLabel.trim().slice(0, 26) ||
                `${parsed.type.charAt(0).toUpperCase()}${parsed.type.slice(1)}`;

            const entry = {
                id: `sp-${parsed.type}-${parsed.spotifyId}`,
                type: parsed.type,
                spotifyId: parsed.spotifyId,
                label: defaultLabel,
                embedUrl: parsed.embedUrl,
                openUrl: parsed.openUrl,
            };

            setSpotifyEmbedsState((prev) => {
                const exists = prev.find((e) => e.id === entry.id);
                const next = exists
                    ? prev.map((e) =>
                          e.id === entry.id && optionalLabel.trim()
                              ? { ...e, label: defaultLabel }
                              : e
                      )
                    : [entry, ...prev].slice(0, 12);

                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { spotifyEmbeds: next, activeSpotifyEmbed: entry },
                    });
                }
                return next;
            });

            setActiveSpotifyEmbedState(entry);
            setSpotifyPanelOpen(true);
            showToast('Spotify loaded!', `Now embedded: ${defaultLabel}`, 'success');
            return { ok: true, entry };
        },
        [showToast]
    );

    const removeSpotifyEmbed = useCallback(
        (id) => {
            setSpotifyEmbedsState((prev) => {
                const next = prev.filter((e) => e.id !== id);
                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { spotifyEmbeds: next },
                    });
                }
                return next;
            });
            setActiveSpotifyEmbedState((cur) => {
                if (cur?.id !== id) return cur;
                const fallback = DEFAULT_SPOTIFY_EMBEDS[0];
                if (getAuthToken()) {
                    apiRequest('/workspace', {
                        method: 'PUT',
                        body: { activeSpotifyEmbed: fallback },
                    });
                }
                return fallback;
            });
            showToast('Removed', 'Spotify link removed from saved embeds.', 'info');
        },
        [showToast]
    );

    const saveAllSettings = useCallback(async () => {
        safeWriteJson(SETTINGS_KEY, settings);
        safeWriteJson(PROFILE_KEY, profile);
        localStorage.setItem('cafeTheme', effectiveTheme);
        localStorage.setItem('studyCafeTimezone', selectedTimezone);
        localStorage.setItem('cafeTimezone', selectedTimezone);

        if (getAuthToken()) {
            const res = await apiRequest('/user/profile', {
                method: 'PUT',
                body: {
                    theme: effectiveTheme,
                    timezone: selectedTimezone,
                    settings,
                    profileData: profile,
                },
            });
            if (res.ok) {
                showToast('Settings synced', 'Saved to your Study Cafe cloud account.', 'success');
                return;
            }
        }
        showToast('Settings saved', 'Your Study Cafe workspace preferences are saved.', 'success');
    }, [settings, profile, effectiveTheme, selectedTimezone, showToast]);

    // ===== ACTIVE MINI-TIMER SYNC =====
    const setActiveTimer = useCallback((timerState) => {
        setActiveTimerState(timerState);
        if (timerState) {
            safeWriteJson(ACTIVE_TIMER_KEY, timerState);
        } else {
            localStorage.removeItem(ACTIVE_TIMER_KEY);
        }
    }, []);

    // ===== PROFILE SYNC (LOCAL + MONGODB) =====
    const updateProfile = useCallback((updates, options = {}) => {
        setProfile((prev) => {
            const next = { ...prev, ...updates, updatedAt: new Date().toISOString() };
            safeWriteJson(PROFILE_KEY, next);
            return next;
        });
        setUser((prev) => {
            if (!prev) return prev;
            const nextUser = {
                ...prev,
                displayName: updates.displayName ?? updates.firstName ?? prev.displayName,
                username: updates.username ?? prev.username,
                email: updates.email ?? prev.email,
                photoURL: updates.avatarUrl ?? updates.photoURL ?? prev.photoURL,
                avatarUrl: updates.avatarUrl ?? updates.photoURL ?? prev.avatarUrl,
                profileCompleted: updates.profileCompleted ?? prev.profileCompleted,
            };
            safeWriteJson(CURRENT_USER_KEY, nextUser);
            return nextUser;
        });

        if (getAuthToken() && !options.localOnly) {
            if (profileSyncTimerRef.current) window.clearTimeout(profileSyncTimerRef.current);
            profileSyncTimerRef.current = window.setTimeout(() => {
                apiRequest('/user/profile', {
                    method: 'PUT',
                    body: {
                        displayName: updates.displayName ?? updates.firstName,
                        birthdate: updates.birthdate,
                        age: updates.age,
                        gender: updates.gender,
                        country: updates.country,
                        profileCompleted: updates.profileCompleted,
                        profileData: updates,
                    },
                });
            }, 250);
        }
    }, []);

    const saveAccountCredentials = useCallback(async (payload) => {
        const res = await apiRequest('/user/profile', {
            method: 'PUT',
            body: payload,
        });
        if (!res.ok) return { ok: false, error: res.error };
        if (res.data?.user) {
            const { publicUser, mergedProfile } = mergeRemoteUserIntoLocal(res.data.user);
            setUser(publicUser);
            setProfile(mergedProfile);
            safeWriteJson(CURRENT_USER_KEY, publicUser);
            safeWriteJson(PROFILE_KEY, mergedProfile);
        }
        return { ok: true, user: res.data?.user };
    }, []);

    // ===== LIVE MERN AUTH ACTIONS =====
    const registerUser = useCallback(async ({ email, username, password, dob, gender }) => {
        const res = await apiRequest('/auth/register', {
            method: 'POST',
            auth: false,
            body: {
                email: email.trim(),
                mailid: email.trim(),
                username: username.trim(),
                password,
                dob: dob || '',
                gender: gender || '',
            },
        });

        if (!res.ok) {
            return {
                ok: false,
                code: res.data?.code || '',
                error: res.error || 'Registration failed.',
            };
        }

        return {
            ok: true,
            requiresVerification: Boolean(res.data?.requiresVerification),
            mailid: res.data?.mailid || email.trim().toLowerCase(),
            username: res.data?.username || username.trim(),
            message: res.data?.message || 'Verification code sent to your email.',
        };
    }, []);

    const verifyEmailOtp = useCallback(
        async ({ identifier, otp }) => {
            const res = await apiRequest('/auth/verify-email', {
                method: 'POST',
                auth: false,
                body: { identifier: identifier.trim(), otp: otp.trim() },
            });
            if (!res.ok) {
                return { ok: false, code: res.data?.code || '', error: res.error || 'Verification failed.' };
            }
            const publicUser = applyAuthenticatedSession(res.data.token, res.data.user);
            return { ok: true, user: publicUser, message: res.data?.message };
        },
        [applyAuthenticatedSession]
    );

    const resendVerificationOtp = useCallback(async (identifier) => {
        const res = await apiRequest('/auth/resend-verification', {
            method: 'POST',
            auth: false,
            body: { identifier: identifier.trim() },
        });
        if (!res.ok) {
            return {
                ok: false,
                code: res.data?.code || '',
                error: res.error || 'Could not resend verification code.',
            };
        }
        return { ok: true, message: res.data?.message || 'Verification code sent!' };
    }, []);

    const cancelPendingSignup = useCallback(async (email) => {
        if (!email) return;
        await apiRequest('/auth/cancel-pending-signup', {
            method: 'POST',
            auth: false,
            body: { email: email.trim() },
        });
    }, []);

    const loginUser = useCallback(
        async ({ identifier, password }) => {
            const res = await apiRequest('/auth/login', {
                method: 'POST',
                auth: false,
                body: {
                    identifier: identifier.trim(),
                    username: identifier.trim(),
                    password,
                },
            });

            if (!res.ok) {
                return {
                    ok: false,
                    code: res.data?.code || '',
                    data: res.data || {},
                    error: res.error || 'Login failed.',
                };
            }

            if (res.data?.requiresLoginOtp) {
                return {
                    ok: true,
                    requiresLoginOtp: true,
                    challengeId: res.data.challengeId,
                    mailid: res.data.mailid,
                    purpose: res.data.purpose || 'login',
                    message: res.data.message || 'Verification code sent to your email.',
                };
            }

            const publicUser = applyAuthenticatedSession(res.data.token, res.data.user);
            return { ok: true, user: publicUser };
        },
        [applyAuthenticatedSession]
    );

    const verifyLoginOtp = useCallback(
        async ({ challengeId, otp }) => {
            const res = await apiRequest('/auth/verify-login-otp', {
                method: 'POST',
                auth: false,
                body: { challengeId, otp: otp.trim() },
            });
            if (!res.ok) {
                return {
                    ok: false,
                    code: res.data?.code || '',
                    error: res.error || 'Login verification failed.',
                };
            }
            const publicUser = applyAuthenticatedSession(res.data.token, res.data.user);
            return {
                ok: true,
                user: publicUser,
                restored: Boolean(res.data?.restored),
                message: res.data?.message,
            };
        },
        [applyAuthenticatedSession]
    );

    const resendLoginOtp = useCallback(async (challengeId) => {
        const res = await apiRequest('/auth/resend-login-otp', {
            method: 'POST',
            auth: false,
            body: { challengeId },
        });
        if (!res.ok) {
            return {
                ok: false,
                code: res.data?.code || '',
                error: res.error || 'Could not resend verification code.',
            };
        }
        return { ok: true, message: res.data?.message || 'Verification code sent!' };
    }, []);

    const cancelPendingLogin = useCallback(async (challengeId) => {
        if (!challengeId) return;
        await apiRequest('/auth/cancel-pending-login', {
            method: 'POST',
            auth: false,
            body: { challengeId },
        });
    }, []);

    const restoreScheduledAccount = useCallback(
        async ({ identifier, password }) => {
            const res = await apiRequest('/auth/restore-account', {
                method: 'POST',
                auth: false,
                body: { identifier: identifier.trim(), password },
            });
            if (!res.ok) {
                return { ok: false, error: res.error || 'Could not restore account.' };
            }
            if (res.data?.requiresLoginOtp) {
                return {
                    ok: true,
                    requiresLoginOtp: true,
                    challengeId: res.data.challengeId,
                    mailid: res.data.mailid,
                    purpose: res.data.purpose || 'restore',
                    message: res.data.message || 'Restore verification code sent to your email.',
                };
            }
            const publicUser = applyAuthenticatedSession(res.data.token, res.data.user);
            return { ok: true, user: publicUser, message: res.data?.message };
        },
        [applyAuthenticatedSession]
    );

    const logoutUser = useCallback(() => {
        // Preserve the user's active theme on the device so Login/Signup render in the theme they logged out with
        try {
            localStorage.setItem('cafeTheme', effectiveTheme);
        } catch {
            // ignore storage errors
        }
        clearAuthToken();
        clearUserWorkspaceStorage();
        setAuthTokenState('');
        setUser(null);
        setProfile({});
        setWaterCountState(0);
        appNotificationsRef.current = [];
        setAppNotifications([]);
        setActiveTimerState(null);
        setCustomVideosState([]);
        setSpotifyEmbedsState([]);
        setActiveSpotifyEmbedState(DEFAULT_SPOTIFY_EMBEDS[0]);
        setSpotifyPanelOpen(false);
        showToast('Logged out', 'See you next study session!', 'info');
    }, [effectiveTheme, showToast]);

    const scheduleAccountDeletion = useCallback(async (password) => {
        const currentEmail = safeReadJson(CURRENT_USER_KEY, null)?.email || '';
        const res = await apiRequest('/user/account', {
            method: 'DELETE',
            body: { password },
        });
        if (!res.ok) {
            return { ok: false, error: res.error || 'Could not schedule account deletion.' };
        }
        const notice =
            res.data?.message ||
            'Your account is scheduled for permanent deletion in 30 days. Log in anytime within 30 days to restore it.';
        try {
            sessionStorage.setItem(
                'studyCafeAuthFlash',
                JSON.stringify({ prefillEmail: currentEmail, notice })
            );
        } catch {
            // ignore storage errors
        }
        clearAuthToken();
        clearUserWorkspaceStorage();
        setAuthTokenState('');
        setUser(null);
        setProfile({});
        setWaterCountState(0);
        appNotificationsRef.current = [];
        setAppNotifications([]);
        setActiveTimerState(null);
        setCustomVideosState([]);
        setSpotifyEmbedsState([]);
        setActiveSpotifyEmbedState(DEFAULT_SPOTIFY_EMBEDS[0]);
        setSpotifyPanelOpen(false);
        return {
            ok: true,
            deletionScheduledFor: res.data?.deletionScheduledFor,
            message: notice,
        };
    }, []);

    const value = useMemo(
        () => ({
            theme: effectiveTheme,
            baseTheme,
            setTheme,
            settings,
            updateSettings,
            selectedTimezone,
            setSelectedTimezone,
            now,
            clockInfo,
            rainActive,
            toggleRain,
            snowActive,
            toggleSnow,
            themeEffectActive,
            toggleThemeEffect,
            soundActive,
            toggleSound,
            ambientVolume,
            setAmbientVolume,
            youtubeVideoId,
            setYoutubeVideoId,
            youtubeLoop,
            toggleYoutubeLoop,
            customVideos,
            videoCollections,
            addVideoCollection,
            removeVideoCollection,
            addCustomVideo,
            addUploadedVideo,
            removeCustomVideo,
            spotifyEmbeds,
            activeSpotifyEmbed,
            spotifyPanelOpen,
            setSpotifyPanelOpen,
            selectSpotifyEmbed,
            addSpotifyEmbed,
            removeSpotifyEmbed,
            authToken,
            isAuthenticated,
            user,
            profile,
            loginUser,
            verifyLoginOtp,
            resendLoginOtp,
            cancelPendingLogin,
            registerUser,
            verifyEmailOtp,
            resendVerificationOtp,
            cancelPendingSignup,
            restoreScheduledAccount,
            logoutUser,
            updateProfile,
            saveAccountCredentials,
            scheduleAccountDeletion,
            activeTimer,
            setActiveTimer,
            waterCount,
            setWaterCount,
            toasts,
            showToast,
            dismissToast,
            appNotifications,
            addChatNotification,
            markNotificationRead,
            markAllNotificationsRead,
            desktopNotificationPermission,
            requestDesktopNotifications,
            confirmModal,
            openConfirm,
            closeConfirm,
            saveAllSettings,
        }),
        [
            effectiveTheme,
            baseTheme,
            setTheme,
            settings,
            updateSettings,
            selectedTimezone,
            setSelectedTimezone,
            now,
            clockInfo,
            rainActive,
            toggleRain,
            snowActive,
            toggleSnow,
            themeEffectActive,
            toggleThemeEffect,
            soundActive,
            toggleSound,
            ambientVolume,
            setAmbientVolume,
            youtubeVideoId,
            setYoutubeVideoId,
            youtubeLoop,
            toggleYoutubeLoop,
            customVideos,
            videoCollections,
            addVideoCollection,
            removeVideoCollection,
            addCustomVideo,
            addUploadedVideo,
            removeCustomVideo,
            spotifyEmbeds,
            activeSpotifyEmbed,
            spotifyPanelOpen,
            setSpotifyPanelOpen,
            selectSpotifyEmbed,
            addSpotifyEmbed,
            removeSpotifyEmbed,
            authToken,
            isAuthenticated,
            user,
            profile,
            loginUser,
            verifyLoginOtp,
            resendLoginOtp,
            cancelPendingLogin,
            registerUser,
            verifyEmailOtp,
            resendVerificationOtp,
            cancelPendingSignup,
            restoreScheduledAccount,
            logoutUser,
            updateProfile,
            saveAccountCredentials,
            scheduleAccountDeletion,
            activeTimer,
            setActiveTimer,
            waterCount,
            setWaterCount,
            toasts,
            showToast,
            dismissToast,
            appNotifications,
            addChatNotification,
            markNotificationRead,
            markAllNotificationsRead,
            desktopNotificationPermission,
            requestDesktopNotifications,
            confirmModal,
            openConfirm,
            closeConfirm,
            saveAllSettings,
        ]
    );

    return <CafeContext.Provider value={value}>{children}</CafeContext.Provider>;
}
