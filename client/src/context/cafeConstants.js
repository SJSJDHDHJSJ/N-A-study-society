// ============================================
// STUDY CAFE - SHARED CONSTANTS & PURE HELPERS
// ============================================

export const THEME_ALIASES = {
    light: 'snowy-morning',
    dark: 'cafe-night',
    night: 'cafe-night',
    'midnight-cafe': 'cafe-night',
    'rose-cafe': 'cafe-lavender',
    'summer-cafe': 'cafe-chai',
    'space-cafe': 'cafe-rose',
    'autumn-cafe': 'cafe-mocha',
    'monsoon-cafe': 'cafe-matcha',
    'snowy-cafe': 'snowy-morning',
    'thunder-night': 'thunder-morning',
};

export const VALID_THEMES = [
    'cafe-lavender',
    'cafe-rose',
    'cafe-mocha',
    'cafe-chai',
    'cafe-matcha',
    'snowy-morning',
    'evening',
    'cafe-night',
    'thunder-morning',
];

export const BASE_THEME_GROUPS = [
    {
        title: 'Cafe',
        themes: [
            ['cafe-lavender', 'Rose', '#e7cbc1'],
            ['cafe-rose', 'Space', '#5ecaf5'],
            ['cafe-mocha', 'Autumn', '#c78045'],
            ['cafe-chai', 'Summer', '#e9a94f'],
            ['cafe-matcha', 'Monsoon', '#88b69b'],
            ['snowy-morning', 'Snow', '#a9c0d6'],
            ['evening', 'Evening', '#b66f93'],
            ['cafe-night', 'Night', '#6c8eb2'],
            ['thunder-morning', 'Storm', '#5b7c94'],
        ],
    },
];

// Full-screen background videos (removed for all illustrated StudyLeaf themes)
export const THEME_BG_VIDEOS = {
    'classic-light': '',
    'classic-dark': '',
    'cafe-lavender': '',
    'cafe-chai': '',
    'cafe-night': '',
    'cafe-rose': '',
    'cafe-mocha': '',
    'cafe-matcha': '',
    'snowy-morning': '',
    evening: '',
    'thunder-morning': '',
};

// StudyLeaf multi-theme visual metadata (Pomodoro emblem, ring gradient, Vibes card, greeting badge)
export const STUDY_LEAF_THEMES = {
    'cafe-mocha': {
        name: 'Autumn',
        isDark: false,
        greetingIcon: 'maple',
        greetingImg: '/media/autumn-leaf-br.png?v=2',
        brandIcon: 'maple',
        brandImg: '/media/autumn-leaf-br.png?v=2',
        pomoIcon: 'timer',
        ringIcon: 'maple',
        ringImg: '/media/autumn-leaf-br.png?v=2',
        ringGrad: ['#ef892e', '#cf5012', '#a43207'],
        vibesTitle: 'Autumn Vibes',
        vibesSubtitle: 'Cozy Autumn Lofi',
        vibesArt: '/media/autumn-vibes-thumb.jpg',
    },
    'cafe-lavender': {
        name: 'Rose',
        isDark: false,
        greetingIcon: 'rose',
        brandIcon: 'flower',
        pomoIcon: 'timer',
        ringIcon: 'rose',
        ringGrad: ['#f282a0', '#d6486b', '#a82a4a'],
        vibesTitle: 'Rose Dreams',
        vibesSubtitle: 'Lofi Study',
        vibesArt: '/media/themes/rose-vibes.jpg',
    },
    'cafe-rose': {
        name: 'Space',
        isDark: true,
        greetingIcon: 'rocket',
        brandIcon: 'orbit',
        pomoIcon: 'timer',
        ringIcon: 'planet',
        ringGrad: ['#78f0ff', '#54b4f5', '#6e7ef7'],
        vibesTitle: 'Cosmic Dreams',
        vibesSubtitle: 'Lofi Space Study',
        vibesArt: '/media/themes/space-vibes.jpg',
    },
    'cafe-night': {
        name: 'Night',
        isDark: true,
        greetingIcon: 'moon',
        brandIcon: 'moon',
        pomoIcon: 'timer',
        ringIcon: 'moon',
        ringGrad: ['#c6c2ff', '#9288e0', '#6960c2'],
        vibesTitle: 'Night Dreams',
        vibesSubtitle: 'Lofi Night Study',
        vibesArt: '/media/themes/night-vibes.jpg',
    },
    'thunder-morning': {
        name: 'Storm',
        isDark: true,
        greetingIcon: 'storm',
        brandIcon: 'lightning',
        pomoIcon: 'storm',
        ringIcon: 'storm',
        ringGrad: ['#9cd6f5', '#5ea4cc', '#36759c'],
        vibesTitle: 'Stormy Dreams',
        vibesSubtitle: 'Rain & Thunder Lofi Study',
        vibesArt: '/media/themes/storm-vibes.jpg',
    },
    'cafe-matcha': {
        name: 'Monsoon',
        isDark: false,
        greetingIcon: 'umbrella',
        brandIcon: 'droplet',
        pomoIcon: 'timer',
        ringIcon: 'umbrella',
        ringGrad: ['#7ca6b8', '#4f7a8c', '#335969'],
        vibesTitle: 'Rainy Dreams',
        vibesSubtitle: 'Lofi Rain Study',
        vibesArt: '/media/themes/monsoon-vibes.jpg',
    },
    evening: {
        name: 'Evening',
        isDark: false,
        greetingIcon: 'sunset',
        brandIcon: 'lotus',
        pomoIcon: 'timer',
        ringIcon: 'sun',
        ringGrad: ['#f5b467', '#c25764', '#85314b'],
        vibesTitle: 'Evening Dreams',
        vibesSubtitle: 'Lofi Study',
        vibesArt: '/media/themes/evening-vibes.jpg',
    },
    'snowy-morning': {
        name: 'Snow',
        isDark: false,
        greetingIcon: 'snowflake',
        brandIcon: 'snowflake',
        pomoIcon: 'snowflake',
        ringIcon: 'snowflake',
        ringGrad: ['#e2f2ff', '#7ba4c7', '#4a7399'],
        vibesTitle: 'Winter Dreams',
        vibesSubtitle: 'Lofi Study',
        vibesArt: '/media/themes/snowy-vibes.jpg',
    },
    'cafe-chai': {
        name: 'Summer',
        isDark: false,
        greetingIcon: 'sunflower',
        brandIcon: 'sprout',
        pomoIcon: 'sunflower',
        ringIcon: 'sunflower',
        ringGrad: ['#f5c542', '#e88a4f', '#df5e52'],
        vibesTitle: 'Summer Dreams',
        vibesSubtitle: 'Lofi Study',
        vibesArt: '/media/themes/summer-vibes.jpg',
    },
    'classic-light': {
        name: 'Light',
        isDark: false,
        greetingIcon: 'coffee',
        brandIcon: 'coffee',
        pomoIcon: 'timer',
        ringIcon: 'coffee',
        ringGrad: ['#8095b3', '#566882', '#39475c'],
        vibesTitle: 'Classic Cafe',
        vibesSubtitle: 'Minimal Focus Audio',
        vibesArt: '/media/autumn-vibes-thumb.jpg',
    },
    'classic-dark': {
        name: 'Dark',
        isDark: true,
        greetingIcon: 'coffee',
        brandIcon: 'coffee',
        pomoIcon: 'timer',
        ringIcon: 'sparkles',
        ringGrad: ['#a7b8d4', '#7489ab', '#4c5f7d'],
        vibesTitle: 'Midnight Desk',
        vibesSubtitle: 'Minimal Dark Focus',
        vibesArt: '/media/themes/night-vibes.jpg',
    },
};

export function getStudyLeafThemeMeta(rawTheme) {
    const normalized = normalizeTheme(rawTheme);
    return STUDY_LEAF_THEMES[normalized] || STUDY_LEAF_THEMES['cafe-mocha'];
}

// Small theme mood preview videos (stored in client/public/media/videos/)
export const THEME_MOOD_VIDEOS = {
    'classic-light': '',
    'classic-dark': '',
    'cafe-night': '/media/videos/night.mp4',
    'cafe-lavender': '/media/videos/rose.mp4',
    'cafe-chai': '/media/videos/visual-summer.mp4',
    'cafe-rose': '/media/videos/visual-space.mp4',
    'cafe-mocha': '/media/videos/sunny.mp4',
    'cafe-matcha': '/media/videos/nature.mp4',
    'snowy-morning': '/media/videos/snow.mp4',
    evening: '/media/videos/visual-evening.mp4',
    'thunder-morning': '/media/videos/visual-storm.mp4',
};

// Ambient audio tracks (stored in client/public/media/audios/)
export const AMBIENCE_AUDIO_FILES = {
    rain: '/media/audios/rain effects.mp3',
    snow: '/media/audios/snow effects.mp3',
    thunder: '/media/audios/Thunder.mp3',
    autumn: '/media/audios/autumn.mp3',
    morningBird: '/media/audios/morning bird.mp3',
    space: '/media/audios/space.mp3',
    wind: '/media/audios/wind.mp3',
};

export const THEME_EFFECT_CONFIG = {
    evening: { label: 'fireflies', icon: 'fa-moon', mode: 'fireflies', colors: [[255, 208, 152], [239, 181, 155], [215, 160, 224]] },
    'cafe-lavender': { label: 'petals', icon: 'fa-seedling', mode: 'blossom', colors: [[199, 73, 108], [229, 120, 150], [255, 176, 196], [255, 225, 232]] },
    'cafe-chai': { label: 'breeze', icon: 'fa-wind', mode: 'breeze', colors: [[233, 169, 79], [255, 213, 138], [255, 240, 200]] },
    'cafe-night': { label: 'meteors', icon: 'fa-meteor', mode: 'stars', colors: [[250, 243, 224], [126, 198, 255], [247, 196, 110]] },
    'cafe-rose': { label: 'asteroids', icon: 'fa-meteor', mode: 'orbit', colors: [[137, 167, 202], [217, 184, 255], [249, 252, 255]] },
    'cafe-mocha': { label: 'leaves', icon: 'fa-leaf', mode: 'autumn', colors: [[199, 128, 69], [212, 138, 59], [143, 75, 38], [244, 180, 94]] },
    'cafe-matcha': { label: 'lightning', icon: 'fa-bolt', mode: 'monsoon', colors: [[68, 118, 86], [136, 182, 155], [199, 222, 207]] },
    'thunder-morning': { label: 'lightning', icon: 'fa-bolt', mode: 'thunder', colors: [[198, 232, 255], [134, 198, 240], [255, 246, 176]] },
};

export function getThemeEffectConfig(rawTheme) {
    const normalized = normalizeTheme(rawTheme);
    if (
        normalized === 'classic-light' ||
        normalized === 'classic-dark' ||
        normalized === 'cafe-mocha' ||
        normalized === 'snowy-morning'
    ) {
        return null;
    }
    return THEME_EFFECT_CONFIG[normalized] || null;
}

export const CURSOR_THEMES = {
    'cafe-night': { glyph: '✦', palette: [[126, 198, 255], [87, 145, 210], [179, 220, 255], [247, 196, 110]], cursorColor: [126, 198, 255], cursorStroke: [255, 255, 255], particle: 'shooting', size: 26, trailLength: 38 },
    evening: { glyph: '☾', palette: [[182, 111, 147], [213, 138, 115], [187, 149, 224], [255, 204, 170]], cursorColor: [182, 111, 147], cursorStroke: [255, 220, 198], particle: 'dusk', size: 24 },
    'cafe-rose': { glyph: '⊕', palette: [[137, 167, 202], [196, 216, 236], [217, 184, 255], [249, 252, 255]], cursorColor: [69, 96, 130], cursorStroke: [238, 246, 255], particle: 'orbit', size: 25, trailLength: 26 },
    'cafe-lavender': { glyph: '✿', palette: [[199, 73, 108], [229, 120, 150], [255, 176, 196], [255, 225, 232]], cursorColor: [210, 78, 118], cursorStroke: [255, 226, 236], particle: 'petal', size: 24, glow: false },
    'cafe-chai': { glyph: '☀', palette: [[233, 169, 79], [255, 213, 138], [255, 231, 184], [255, 250, 240]], cursorColor: [218, 137, 35], cursorStroke: [255, 245, 214], particle: 'sparkle', size: 24 },
    'cafe-mocha': { shape: 'maple', glyph: '🍁', palette: [[199, 128, 69], [212, 138, 59], [143, 75, 38], [255, 207, 128]], cursorColor: [143, 75, 38], cursorStroke: [255, 223, 171], particle: 'maple', size: 24, glow: false },
    'cafe-matcha': { shape: 'leaf', glyph: '❦', palette: [[71, 111, 55], [105, 143, 82], [148, 176, 123], [204, 225, 187]], cursorColor: [57, 93, 49], cursorStroke: [218, 235, 203], particle: 'leaf', size: 24, glow: false },
    'snowy-morning': { shape: 'snowflake', glyph: '❄', palette: [[169, 192, 214], [201, 217, 232], [240, 248, 255], [116, 148, 176]], cursorColor: [45, 72, 100], cursorStroke: [224, 241, 255], particle: 'snow', size: 24, glow: false },
    'thunder-morning': { shape: 'bolt', glyph: '⚡', palette: [[198, 232, 255], [134, 198, 240], [255, 246, 176], [176, 214, 248]], cursorColor: [224, 242, 255], cursorStroke: [34, 62, 84], particle: 'electric', size: 25, glow: true },
};

export const VIDEO_PRESETS = [
    { id: 'TA9SZawYm2k', icon: 'coffee', label: '3hr deep focus' },
    { id: 'U04t-8dMjQM', icon: 'rain', label: '6hr deep focus' },
    { id: 'OCb1gCrSlBk', icon: 'book', label: '12hr deep focus' },
];

export const TIMEZONE_GROUPS = [
    {
        region: 'ASIA',
        options: [
            { label: 'India (IST)', tz: 'Asia/Kolkata', code: 'IST' },
            { label: 'Japan (Tokyo)', tz: 'Asia/Tokyo', code: 'JST' },
            { label: 'South Korea (Seoul)', tz: 'Asia/Seoul', code: 'KST' },
            { label: 'Singapore', tz: 'Asia/Singapore', code: 'SGT' },
            { label: 'China (Shanghai)', tz: 'Asia/Shanghai', code: 'CST' },
            { label: 'UAE (Dubai)', tz: 'Asia/Dubai', code: 'GST' },
            { label: 'Thailand (Bangkok)', tz: 'Asia/Bangkok', code: 'ICT' },
        ],
    },
    {
        region: 'AMERICAS',
        options: [
            { label: 'New York (EST/EDT)', tz: 'America/New_York', code: 'ET' },
            { label: 'Chicago (CST/CDT)', tz: 'America/Chicago', code: 'CT' },
            { label: 'Denver (MST/MDT)', tz: 'America/Denver', code: 'MT' },
            { label: 'Los Angeles (PST/PDT)', tz: 'America/Los_Angeles', code: 'PT' },
            { label: 'Toronto', tz: 'America/Toronto', code: 'ET' },
            { label: 'São Paulo', tz: 'America/Sao_Paulo', code: 'BRT' },
        ],
    },
    {
        region: 'EUROPE',
        options: [
            { label: 'London (GMT/BST)', tz: 'Europe/London', code: 'UK' },
            { label: 'Paris (CET/CEST)', tz: 'Europe/Paris', code: 'CET' },
            { label: 'Berlin (CET/CEST)', tz: 'Europe/Berlin', code: 'CET' },
            { label: 'Madrid', tz: 'Europe/Madrid', code: 'CET' },
            { label: 'Rome', tz: 'Europe/Rome', code: 'CET' },
            { label: 'Amsterdam', tz: 'Europe/Amsterdam', code: 'CET' },
        ],
    },
    {
        region: 'OCEANIA & AFRICA',
        options: [
            { label: 'Sydney (AEST)', tz: 'Australia/Sydney', code: 'AEST' },
            { label: 'Melbourne', tz: 'Australia/Melbourne', code: 'AEST' },
            { label: 'Auckland', tz: 'Pacific/Auckland', code: 'NZST' },
            { label: 'Cairo', tz: 'Africa/Cairo', code: 'EET' },
            { label: 'Johannesburg', tz: 'Africa/Johannesburg', code: 'SAST' },
            { label: 'UTC', tz: 'UTC', code: 'UTC' },
        ],
    },
];

export const RAINDROPS = Array.from({ length: 75 }, (_, i) => ({
    id: i,
    left: `${(i * 13.7 + (i % 5) * 3.1) % 100}%`,
    duration: `${0.55 + ((i * 17) % 10) * 0.07}s`,
    delay: `${((i * 23) % 20) * 0.1}s`,
    opacity: 0.35 + ((i * 7) % 6) * 0.1,
}));

export const SNOWFLAKES = Array.from({ length: 45 }, (_, i) => ({
    id: i,
    symbol: ['❄', '❅', '❆'][i % 3],
    left: `${(i * 19.3 + (i % 7) * 2.4) % 100}%`,
    duration: `${3.5 + ((i * 11) % 7) * 0.65}s`,
    delay: `${((i * 13) % 15) * 0.3}s`,
}));

export const DEFAULT_USER_SETTINGS = {
    plan: 'free',
    themeMode: 'manual',
    manualTheme: 'cafe-mocha',
    activityPresence: {
        status: 'online', // 'online' | 'idle' | 'dnd' | 'offline'
        showStudyStatus: true,
        showFocusTimer: true,
        showSpotify: true,
        showVoiceRoom: true,
        spotifyOnDashboard: true,
        spotifyOnProfile: false,
        chatNotifications: true,
        notificationSound: true,
        visibility: 'friends',
    },
    privacy: {
        profileVisibility: 'private',
        allowFriendRequests: true,
        shareStudyStats: false,
    },
};

export function normalizeTheme(rawTheme) {
    const saved = rawTheme || 'cafe-mocha';
    const aliased = THEME_ALIASES[saved] || saved;
    if (aliased === 'classic-light') return 'snowy-morning';
    if (aliased === 'classic-dark') return 'cafe-night';
    if (VALID_THEMES.includes(aliased)) return aliased;
    if (aliased.startsWith('snow-')) return 'snowy-morning';
    if (aliased.startsWith('thunder-')) return 'thunder-morning';
    if (aliased.startsWith('rain-') || aliased.startsWith('heavyRain-')) return 'cafe-matcha';
    return 'cafe-mocha';
}

export function baseThemeFor(rawTheme) {
    return normalizeTheme(rawTheme);
}

export function getBgVideoForTheme(rawTheme) {
    const normalized = normalizeTheme(rawTheme);
    const src = THEME_BG_VIDEOS[normalized] || '';
    return src ? encodeURI(src) : '';
}

export function getMoodVideoForTheme(rawTheme) {
    const normalized = normalizeTheme(rawTheme);
    if (normalized === 'classic-light' || normalized === 'classic-dark') return '';
    const src = THEME_MOOD_VIDEOS[normalized] ?? THEME_MOOD_VIDEOS['cafe-mocha'];
    return src ? encodeURI(src) : '';
}

export function getAmbienceAudioForState({ rainActive, snowActive, theme }) {
    const normalized = normalizeTheme(theme);

    // Explicit weather buttons take priority
    if (snowActive) return encodeURI(AMBIENCE_AUDIO_FILES.snow);
    if (rainActive) {
        if (normalized === 'thunder-morning') {
            return encodeURI(AMBIENCE_AUDIO_FILES.thunder);
        }
        return encodeURI(AMBIENCE_AUDIO_FILES.rain);
    }

    // Theme-matched ambience when Sound is active on its own
    if (normalized === 'thunder-morning') {
        return encodeURI(AMBIENCE_AUDIO_FILES.thunder);
    }
    if (normalized === 'snowy-morning') return encodeURI(AMBIENCE_AUDIO_FILES.snow);
    if (normalized === 'cafe-matcha') return encodeURI(AMBIENCE_AUDIO_FILES.rain);
    if (normalized === 'cafe-mocha') return encodeURI(AMBIENCE_AUDIO_FILES.autumn);
    if (normalized === 'cafe-rose') return encodeURI(AMBIENCE_AUDIO_FILES.space);
    if (normalized === 'cafe-lavender') return encodeURI(AMBIENCE_AUDIO_FILES.morningBird);
    if (normalized === 'cafe-chai' || normalized === 'evening' || normalized === 'cafe-night') {
        return encodeURI(AMBIENCE_AUDIO_FILES.wind);
    }
    return encodeURI(AMBIENCE_AUDIO_FILES.rain);
}

export function getLocalDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function formatDuration(seconds) {
    const totalSecs = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    let result = '';
    if (hours > 0) result += `${hours}h `;
    if (mins > 0) result += `${mins}m `;
    if (secs > 0 || result === '') result += `${secs}s`;
    return result.trim();
}

export function formatClockTime(seconds) {
    const totalSecs = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function clampNumber(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.min(max, Math.max(min, Math.floor(number)));
}

export function safeReadJson(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

export function safeWriteJson(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota errors cleanly
    }
}

export function getInitialTimezone() {
    try {
        const saved = localStorage.getItem('studyCafeTimezone') || localStorage.getItem('cafeTimezone');
        if (saved) return saved;
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    } catch {
        return 'Asia/Kolkata';
    }
}

export function getTimezoneLabel(tz) {
    for (const group of TIMEZONE_GROUPS) {
        const match = group.options.find((opt) => opt.tz === tz);
        if (match) return match.label;
    }
    const parts = String(tz).split('/');
    return parts[parts.length - 1].replace(/_/g, ' ');
}

export function getHourInZone(date, timeZone) {
    try {
        return Number(
            new Intl.DateTimeFormat('en-US', {
                timeZone,
                hour: '2-digit',
                hourCycle: 'h23',
            }).format(date)
        );
    } catch {
        return date.getHours();
    }
}

export function getPeriodForHour(hour) {
    if (hour >= 5 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 16) return 'afternoon';
    if (hour >= 16 && hour < 18) return 'evening';
    return 'night';
}

export function getTimeInZone(date, timeZone) {
    try {
        const timeStr = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
        }).format(date);

        const dateStr = new Intl.DateTimeFormat('en-US', {
            timeZone,
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
        }).format(date);

        const hour24 = getHourInZone(date, timeZone);

        const tzParts = new Intl.DateTimeFormat('en-US', {
            timeZone,
            timeZoneName: 'short',
        }).formatToParts(date);
        const tzCode = tzParts.find((p) => p.type === 'timeZoneName')?.value || 'UTC';

        let greeting = 'welcome back!';
        if (hour24 >= 5 && hour24 < 12) greeting = 'good morning!';
        else if (hour24 >= 12 && hour24 < 17) greeting = 'good afternoon!';
        else if (hour24 >= 17 && hour24 < 21) greeting = 'good evening!';
        else greeting = 'good night!';

        return { timeStr, dateStr, tzCode, greeting, hour24 };
    } catch {
        return {
            timeStr: date.toLocaleTimeString(),
            dateStr: date.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
            }),
            tzCode: 'LOCAL',
            greeting: 'welcome back!',
            hour24: date.getHours(),
        };
    }
}

export function resolveEffectiveTheme(settings) {
    const safeSettings = { ...DEFAULT_USER_SETTINGS, ...(settings || {}) };
    return normalizeTheme(
        safeSettings.manualTheme || localStorage.getItem('cafeTheme') || 'cafe-mocha'
    );
}

export function extractYouTubeVideoId(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return null;

    // Raw 11-char YouTube video ID
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
        return trimmed;
    }

    try {
        const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        const url = new URL(normalized);
        const host = url.hostname.replace(/^www\./i, '').toLowerCase();

        if (host === 'youtu.be') {
            const id = url.pathname.replace(/^\/+/, '').split('/')[0];
            return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
        }

        if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
            const vParam = url.searchParams.get('v');
            if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
                return vParam;
            }
            const parts = url.pathname.split('/').filter(Boolean);
            if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
                const candidate = parts[1];
                return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
            }
        }
    } catch {
        // Fall through to regex extraction
    }

    const fallbackMatch = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([a-zA-Z0-9_-]{11})/);
    return fallbackMatch ? fallbackMatch[1] : null;
}

export function formatTrackTime(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const DEFAULT_SPOTIFY_EMBEDS = [
    {
        id: 'sp-lofi-beats',
        type: 'playlist',
        spotifyId: '37i9dQZF1DWWQRwui0ExPn',
        label: 'Lofi Beats',
        embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DWWQRwui0ExPn?utm_source=generator',
    },
    {
        id: 'sp-deep-focus',
        type: 'playlist',
        spotifyId: '37i9dQZF1DWZeKCadgRdKQ',
        label: 'Deep Focus',
        embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DWZeKCadgRdKQ?utm_source=generator',
    },
];

export function parseSpotifyEmbed(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return null;

    // Support Spotify URI format: spotify:playlist:37i9dQZF1DWWQRwui0ExPn
    const uriMatch = /^spotify:(playlist|album|track|artist|show|episode):([a-zA-Z0-9]+)$/i.exec(trimmed);
    if (uriMatch) {
        const type = uriMatch[1].toLowerCase();
        const spotifyId = uriMatch[2];
        return {
            type,
            spotifyId,
            embedUrl: `https://open.spotify.com/embed/${type}/${spotifyId}?utm_source=generator`,
            openUrl: `https://open.spotify.com/${type}/${spotifyId}`,
        };
    }

    // Support URL format (including regional /intl-xx/ paths and embed links)
    try {
        const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        const url = new URL(normalized);
        if (!url.hostname.toLowerCase().includes('spotify.com')) return null;

        const parts = url.pathname
            .split('/')
            .filter(Boolean)
            .filter((seg) => seg.toLowerCase() !== 'embed' && !/^intl-/i.test(seg));

        if (parts.length >= 2) {
            const type = parts[0].toLowerCase();
            const spotifyId = parts[1].replace(/[^a-zA-Z0-9]/g, '');
            if (['playlist', 'album', 'track', 'artist', 'show', 'episode'].includes(type) && spotifyId.length >= 10) {
                return {
                    type,
                    spotifyId,
                    embedUrl: `https://open.spotify.com/embed/${type}/${spotifyId}?utm_source=generator`,
                    openUrl: `https://open.spotify.com/${type}/${spotifyId}`,
                };
            }
        }
    } catch {
        return null;
    }

    return null;
}
