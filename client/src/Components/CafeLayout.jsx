import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useCafe } from '../context/useCafe';
import { uploadFileToCloud } from '../config/api';
import {
    CURSOR_THEMES,
    RAINDROPS,
    SNOWFLAKES,
    TIMEZONE_GROUPS,
    VIDEO_PRESETS,
    formatClockTime,
    getAmbienceAudioForState,
    getBgVideoForTheme,
    getMoodVideoForTheme,
    getStudyLeafThemeMeta,
    getThemeEffectConfig,
} from '../context/cafeConstants';
import {
    createAmbientParticles,
    createAmbientSpecialState,
    drawCursorTrailParticle,
    drawCustomCursorPointer,
    renderAmbientFrame,
    spawnCursorTrailParticles,
} from '../context/themeCanvasEffects';
import CafeIcon from './CafeIcons';
import SpotifyEmbedDock from './SpotifyEmbedPlayer';
import ProgressiveQuestionnaire from './ProgressiveQuestionnaire';
import './CafeLayout.css';

const NAV_LINKS = [
    { to: '/', icon: 'fas fa-home', label: 'Dashboard', end: true },
    { to: '/timetable', icon: 'fas fa-calendar-alt', label: 'Timetable & Routine' },
    { to: '/notes', icon: 'fas fa-book-open', label: 'Notes' },
    { to: '/voice-chat', icon: 'fas fa-headset', label: 'Voice Chat' },
    { to: '/physical-health', icon: 'fas fa-heartbeat', label: 'Physical Health' },
    { to: '/mental-health', icon: 'fas fa-brain', label: 'Mental Health' },
];

const ROUTE_PAGE_KICKERS = {
    '/': '',
    '/timetable': 'timetable & routine',
    '/notes': 'notes',
    '/voice-chat': 'voice chat',
    '/physical-health': 'physical health',
    '/mental-health': 'mental health',
    '/profile-settings': 'profile settings',
};

function getNotificationPanelPosition(button) {
    if (!button) return { top: 12, left: 12 };
    const rect = button.getBoundingClientRect();
    const menuWidth = Math.min(360, window.innerWidth - 24);
    return {
        top: Math.min(rect.bottom + 8, Math.max(12, window.innerHeight * 0.28)),
        left: Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)),
    };
}

export default function CafeLayout({
    children,
    pageKicker: pageKickerProp,
    showVideoRow = true,
}) {
    const {
        theme,
        baseTheme,
        setSelectedTimezone,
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
        showToast,
        user,
        profile,
        logoutUser,
        activeTimer,
        toasts,
        appNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        desktopNotificationPermission,
        requestDesktopNotifications,
        confirmModal,
        openConfirm,
        closeConfirm,
        saveAllSettings,
    } = useCafe();

    const navigate = useNavigate();
    const location = useLocation();
    const pageKicker = pageKickerProp ?? ROUTE_PAGE_KICKERS[location.pathname] ?? '';

    const [sideMenuOpen, setSideMenuOpen] = useState(false);
    const [notificationPanelOpen, setNotificationPanelOpen] = useState(false);
    const [notificationPanelPosition, setNotificationPanelPosition] = useState({ top: 12, left: 12 });
    const [sidebarCollapsed, setSidebarCollapsed] = useState(
        () => localStorage.getItem('studyCafeSidebarCollapsed') === 'true'
    );
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    const [timezoneMenuOpen, setTimezoneMenuOpen] = useState(false);
    const [timezoneSearch, setTimezoneSearch] = useState('');
    const [videoExpanded, setVideoExpanded] = useState(() => {
        const saved = localStorage.getItem('studyCafeDiscoverOpen');
        return saved === null ? true : saved === 'true';
    });
    const [addVideoOpen, setAddVideoOpen] = useState(false);
    const [ytDropdownOpen, setYtDropdownOpen] = useState(false);
    const [ytTheaterOpen, setYtTheaterOpen] = useState(false);
    const [customVideoUrl, setCustomVideoUrl] = useState('');
    const [customVideoLabel, setCustomVideoLabel] = useState('');
    const [customVideoCollection, setCustomVideoCollection] = useState('General');
    const [selectedVideoCol, setSelectedVideoCol] = useState('All');
    const [newColInput, setNewColInput] = useState('');
    const [addingVideo, setAddingVideo] = useState(false);
    const localVideoInputRef = useRef(null);
    const notificationPanelRef = useRef(null);
    const notificationDropdownRef = useRef(null);
    const unreadNotificationCount = appNotifications.filter((item) => !item.read).length;

    const activeCustomVideo = useMemo(
        () => customVideos.find((v) => v.videoId === youtubeVideoId) || null,
        [customVideos, youtubeVideoId]
    );
    const isUploadedVideoActive = Boolean(activeCustomVideo?.url || activeCustomVideo?.type === 'video');

    const handleUploadLocalVideo = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setAddingVideo(true);
        try {
            const uploaded = await uploadFileToCloud(file, 'video');
            const fallbackLabel =
                customVideoLabel.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'My Video';
            if (uploaded.ok && uploaded.url) {
                addUploadedVideo({
                    url: uploaded.url,
                    publicId: uploaded.public_id,
                    label: fallbackLabel,
                    collection: customVideoCollection,
                });
                setCustomVideoLabel('');
                setAddVideoOpen(false);
            } else {
                const localUrl = URL.createObjectURL(file);
                addUploadedVideo({
                    url: localUrl,
                    label: fallbackLabel,
                    collection: customVideoCollection,
                });
                setCustomVideoLabel('');
                setAddVideoOpen(false);
                showToast(
                    'Playing local video',
                    uploaded.error || 'Playing from your device for this session.',
                    'info'
                );
            }
        } finally {
            setAddingVideo(false);
        }
    };

    const allVideoCollections = useMemo(() => {
        const set = new Set(['General']);
        for (const c of videoCollections || []) {
            if (c && String(c).trim()) set.add(String(c).trim());
        }
        for (const v of customVideos || []) {
            if (v?.collection && String(v.collection).trim()) set.add(String(v.collection).trim());
        }
        return Array.from(set);
    }, [videoCollections, customVideos]);

    const filteredCustomVideos = useMemo(() => {
        if (selectedVideoCol === 'All') return customVideos;
        return customVideos.filter((v) => (v.collection || 'General') === selectedVideoCol);
    }, [customVideos, selectedVideoCol]);

    useEffect(() => {
        if (!ytTheaterOpen) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') setYtTheaterOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [ytTheaterOpen]);

    const ambienceAudioRef = useRef(null);
    const particlesCanvasRef = useRef(null);
    const splashCanvasRef = useRef(null);
    const timezoneWrapperRef = useRef(null);
    const userMenuRef = useRef(null);
    const ytDropdownRef = useRef(null);

    const isSnowTheme = baseTheme === 'snowy-morning' || theme.startsWith('snow-');
    const isStudyLeafShell = true;
    const themeMeta = useMemo(() => getStudyLeafThemeMeta(theme), [theme]);
    const bgVideoSrc = useMemo(() => getBgVideoForTheme(theme), [theme]);
    const moodVideoSrc = useMemo(() => getMoodVideoForTheme(theme), [theme]);
    const ambienceAudioSrc = useMemo(
        () => getAmbienceAudioForState({ rainActive, snowActive, theme, baseTheme }),
        [rainActive, snowActive, theme, baseTheme]
    );
    const effectMeta = useMemo(() => getThemeEffectConfig(theme, baseTheme), [theme, baseTheme]);

    const filteredTimezones = useMemo(() => {
        const query = timezoneSearch.trim().toLowerCase();
        if (!query) return TIMEZONE_GROUPS;
        return TIMEZONE_GROUPS.map((group) => ({
            ...group,
            options: group.options.filter(
                (opt) =>
                    opt.label.toLowerCase().includes(query) ||
                    opt.tz.toLowerCase().includes(query) ||
                    opt.code.toLowerCase().includes(query) ||
                    group.region.toLowerCase().includes(query)
            ),
        })).filter((group) => group.options.length > 0);
    }, [timezoneSearch]);

    // Persist desktop sidebar collapse state on <html> so all workspace views adapt smoothly
    useEffect(() => {
        document.documentElement.classList.toggle('sl-sidebar-collapsed', sidebarCollapsed);
        localStorage.setItem('studyCafeSidebarCollapsed', String(sidebarCollapsed));
        return () => {
            document.documentElement.classList.remove('sl-sidebar-collapsed');
        };
    }, [sidebarCollapsed]);

    useEffect(() => {
        if (!notificationPanelOpen) return undefined;
        const updatePosition = () => {
            setNotificationPanelPosition(getNotificationPanelPosition(notificationPanelRef.current));
        };
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [notificationPanelOpen]);

    // Close menus on outside click / Escape
    useEffect(() => {
        const handleClick = (e) => {
            if (timezoneWrapperRef.current && !timezoneWrapperRef.current.contains(e.target)) {
                setTimezoneMenuOpen(false);
            }
            if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
                setUserMenuOpen(false);
            }
            if (
                !notificationPanelRef.current?.contains(e.target) &&
                !notificationDropdownRef.current?.contains(e.target)
            ) {
                setNotificationPanelOpen(false);
            }
            if (ytDropdownRef.current && !ytDropdownRef.current.contains(e.target)) {
                setYtDropdownOpen(false);
            }
        };
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            if (confirmModal) closeConfirm();
            else if (sideMenuOpen) setSideMenuOpen(false);
            else if (timezoneMenuOpen) setTimezoneMenuOpen(false);
            else if (notificationPanelOpen) setNotificationPanelOpen(false);
            else if (userMenuOpen) setUserMenuOpen(false);
            else if (ytDropdownOpen) setYtDropdownOpen(false);
        };
        document.addEventListener('mousedown', handleClick);
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('mousedown', handleClick);
            document.removeEventListener('keydown', handleKey);
        };
    }, [confirmModal, closeConfirm, notificationPanelOpen, sideMenuOpen, timezoneMenuOpen, userMenuOpen, ytDropdownOpen]);

    // Ambient sound sync (switches mp3 according to rain button, snow button, and active theme)
    useEffect(() => {
        const audio = ambienceAudioRef.current;
        if (!audio) return;

        if (!soundActive || !ambienceAudioSrc) {
            audio.pause();
            return;
        }

        if (audio.getAttribute('src') !== ambienceAudioSrc) {
            audio.setAttribute('src', ambienceAudioSrc);
            audio.load();
        }
        audio.volume = Number.isFinite(ambientVolume) ? Math.min(1, Math.max(0, ambientVolume)) : 0.45;
        audio.play().catch(() => {});
    }, [soundActive, ambienceAudioSrc, ambientVolume]);

    // Ambient theme-specific particles & special overlays (leaves, petals, meteors, asteroids, breeze, rays, fireflies, clouds, mist, wind, thunder)
    useEffect(() => {
        const canvas = particlesCanvasRef.current;
        if (!canvas) return undefined;
        const ctx = canvas.getContext('2d');
        if (!ctx) return undefined;

        if (!themeEffectActive || !effectMeta) {
            canvas.style.opacity = '0';
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return undefined;
        }

        let animationId = 0;
        let width = window.innerWidth;
        let height = window.innerHeight;
        let particles = createAmbientParticles(effectMeta, width, height);
        const special = createAmbientSpecialState();

        const resize = () => {
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            width = window.innerWidth;
            height = window.innerHeight;
            canvas.width = Math.floor(width * ratio);
            canvas.height = Math.floor(height * ratio);
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            particles = createAmbientParticles(effectMeta, width, height);
        };

        resize();
        canvas.style.opacity = '1';
        window.addEventListener('resize', resize);

        const draw = () => {
            renderAmbientFrame(ctx, particles, effectMeta, special, width, height);
            animationId = window.requestAnimationFrame(draw);
        };

        animationId = window.requestAnimationFrame(draw);
        return () => {
            window.cancelAnimationFrame(animationId);
            window.removeEventListener('resize', resize);
        };
    }, [themeEffectActive, effectMeta]);

    // Custom theme-specific cursor pointer & trails (disabled on classic-light & classic-dark)
    useEffect(() => {
        const canvas = splashCanvasRef.current;
        if (!canvas) return undefined;
        const ctx = canvas.getContext('2d');
        if (!ctx) return undefined;

        const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
        if (isCoarsePointer || ['classic-light', 'classic-dark'].includes(theme)) {
            document.documentElement.classList.remove('theme-cursor-active');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return undefined;
        }

        const cursorConfig =
            CURSOR_THEMES[theme] || CURSOR_THEMES[baseTheme] || CURSOR_THEMES['cafe-mocha'];
        document.documentElement.classList.add('theme-cursor-active');

        let width = window.innerWidth;
        let height = window.innerHeight;
        let pointerX = width / 2;
        let pointerY = height / 2;
        let lastX = pointerX;
        let lastY = pointerY;
        let hasPointer = false;
        let animationId = 0;
        const trails = [];

        const resize = () => {
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            width = window.innerWidth;
            height = window.innerHeight;
            canvas.width = Math.floor(width * ratio);
            canvas.height = Math.floor(height * ratio);
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        };

        resize();
        window.addEventListener('resize', resize);

        const onMove = (event) => {
            pointerX = event.clientX;
            pointerY = event.clientY;
            const dist = Math.hypot(pointerX - lastX, pointerY - lastY);
            if (!hasPointer || dist > 9) {
                spawnCursorTrailParticles(trails, pointerX, pointerY, lastX, lastY, cursorConfig);
                lastX = pointerX;
                lastY = pointerY;
                hasPointer = true;
            }
        };

        const onLeave = (event) => {
            if (!event.relatedTarget) {
                hasPointer = false;
            }
        };

        window.addEventListener('pointermove', onMove, { capture: true, passive: true });
        window.addEventListener('pointerdown', onMove, { capture: true, passive: true });
        document.documentElement.addEventListener('pointerleave', onLeave);

        const renderCursor = () => {
            ctx.clearRect(0, 0, width, height);
            for (let i = trails.length - 1; i >= 0; i -= 1) {
                const p = trails[i];
                p.life += 1;
                if (p.life >= p.maxLife) {
                    trails.splice(i, 1);
                    continue;
                }
                p.swayPhase += 0.08;
                const sway =
                    p.type === 'maple' || p.type === 'petal' || p.type === 'leaf' || p.type === 'snow'
                        ? Math.sin(p.swayPhase) * 0.4
                        : 0;
                p.x += p.vx + sway;
                p.y += p.vy;
                p.rotation += p.spin;
                drawCursorTrailParticle(ctx, p);
            }

            if (hasPointer) {
                drawCustomCursorPointer(ctx, pointerX, pointerY, cursorConfig);
            }

            animationId = window.requestAnimationFrame(renderCursor);
        };

        animationId = window.requestAnimationFrame(renderCursor);
        return () => {
            document.documentElement.classList.remove('theme-cursor-active');
            window.cancelAnimationFrame(animationId);
            window.removeEventListener('resize', resize);
            window.removeEventListener('pointermove', onMove, { capture: true });
            window.removeEventListener('pointerdown', onMove, { capture: true });
            document.documentElement.removeEventListener('pointerleave', onLeave);
        };
    }, [theme, baseTheme]);

    const handleLogout = () => {
        setSideMenuOpen(false);
        setUserMenuOpen(false);
        openConfirm({
            title: 'Logout',
            message: 'Are you sure you want to log out of Study Cafe?',
            cancelText: 'Cancel',
            confirmText: 'Logout',
            onConfirm: () => {
                logoutUser();
                navigate('/login');
            },
        });
    };

    const displayName =
        profile.firstName || profile.displayName || user?.displayName || user?.username || '';
    const avatarUrl =
        user?.photoURL ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'Cafe')}&background=c78045&color=fff`;

    const showMiniTimer = Boolean(activeTimer?.running && location.pathname !== '/');

    return (
        <>
            {/* Background Media & Canvases */}
            <canvas id="midnight-particles-bg" ref={particlesCanvasRef} aria-hidden="true" />
            {bgVideoSrc ? (
                <video
                    key={bgVideoSrc}
                    id="theme-video-background"
                    className="theme-video-background"
                    src={bgVideoSrc}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="auto"
                    aria-hidden="true"
                />
            ) : null}
            {typeof document !== 'undefined'
                ? createPortal(
                      <canvas
                          id="midnight-splash-cursor"
                          ref={splashCanvasRef}
                          aria-hidden="true"
                      />,
                      document.body
                  )
                : null}

            {/* Rain & Snow Overlays */}
            <div className={`rain-overlay${rainActive ? ' active' : ''}`} id="rain-overlay">
                {rainActive &&
                    RAINDROPS.map((drop) => (
                        <div
                            key={drop.id}
                            className="raindrop"
                            style={{
                                left: drop.left,
                                animationDuration: drop.duration,
                                animationDelay: drop.delay,
                                opacity: drop.opacity,
                            }}
                        />
                    ))}
            </div>

            <div className={`snow-overlay${snowActive ? ' active' : ''}`} id="snow-overlay">
                {snowActive &&
                    SNOWFLAKES.map((flake) => (
                        <div
                            key={flake.id}
                            className="snowflake"
                            style={{
                                left: flake.left,
                                animationDuration: flake.duration,
                                animationDelay: flake.delay,
                            }}
                        >
                            {flake.symbol}
                        </div>
                    ))}
            </div>

            {/* Ambient Audio (rain, snow, and theme ambience mp3s) */}
            <audio id="ambience-sound" ref={ambienceAudioRef} loop preload="auto" />

            {/* Side Drawer Menu */}
            <div
                id="side-menu-overlay"
                className={`side-menu-overlay${sideMenuOpen ? ' show' : ''}`}
                onClick={() => setSideMenuOpen(false)}
            />
            <div
                id="side-menu"
                className={`side-menu${sideMenuOpen ? ' show' : ''}${sidebarCollapsed ? ' collapsed' : ''}`}
            >
                <div className="side-menu-header">
                    <div className="side-brand-lockup">
                        <img
                            src="/brand/n-and-a-study-society.png"
                            alt=""
                            aria-hidden="true"
                            className="side-brand-logo"
                        />
                        <span className="side-brand-text">
                            <strong>N&amp;A</strong>
                            <small>Study Society</small>
                        </span>
                    </div>
                    <button
                        className="side-menu-collapse-btn"
                        type="button"
                        onClick={() => setSidebarCollapsed((prev) => !prev)}
                        title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        <i className={`fas ${sidebarCollapsed ? 'fa-angles-right' : 'fa-angles-left'}`} />
                    </button>
                    <button
                        className="side-menu-close"
                        type="button"
                        onClick={() => setSideMenuOpen(false)}
                    >
                        &times;
                    </button>
                </div>
                <nav className="side-menu-nav">
                    {NAV_LINKS.map((item) => (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            title={item.label}
                            className={({ isActive }) => `side-menu-item${isActive ? ' active' : ''}`}
                            onClick={() => setSideMenuOpen(false)}
                        >
                            <i className={item.icon} />
                            <span className="side-nav-label">{item.label}</span>
                        </NavLink>
                    ))}
                    <div className="side-menu-divider" />
                    <NavLink
                        to="/profile-settings"
                        title="Profile"
                        className={({ isActive }) => `side-menu-item${isActive ? ' active' : ''}`}
                        onClick={() => setSideMenuOpen(false)}
                    >
                        <i className="fas fa-user-circle" />
                        <span className="side-nav-label">Profile</span>
                    </NavLink>
                    <button
                        type="button"
                        title="Logout"
                        className="side-menu-item logout"
                        onClick={handleLogout}
                    >
                        <i className="fas fa-sign-out-alt" />
                        <span className="side-nav-label">Logout</span>
                    </button>
                </nav>
                <div className="autumn-sidebar-motto" aria-hidden="true">
                    <span className="motto-line-1">Dream</span>
                    <span className="motto-line-2">Study</span>
                    <span className="motto-line-3">
                        Achieve <em className="motto-heart">♡</em>
                    </span>
                </div>
                <div className="sl-sidebar-footer-art" aria-hidden="true" />
            </div>

            {/* Main Container */}
            <div className="container">
                {/* Shared Top Ambience Bar */}
                <div className={`cafe-ambience${isStudyLeafShell ? ' autumn-hero-shell' : ''}`}>
                    <div className="cafe-ambience-top">
                        <div className="cafe-brand-group">
                            <button
                                id="menu-toggle"
                                className="menu-toggle-btn"
                                type="button"
                                onClick={() => setSideMenuOpen((prev) => !prev)}
                                aria-label="Toggle navigation menu"
                            >
                                <i className="fas fa-bars" />
                            </button>

                            <div className="cafe-title">
                                <img
                                    className="cafe-title-logo"
                                    src="/brand/n-and-a-study-society.png"
                                    alt=""
                                    aria-hidden="true"
                                />
                                <div className="cafe-title-brand">
                                    <h1>N&amp;A</h1>
                                    <small>Study Society</small>
                                </div>
                                {pageKicker && <span className="page-kicker">· {pageKicker}</span>}
                            </div>
                        </div>

                        {isStudyLeafShell && (
                            <div className="time-zone-complex autumn-top-search-pill" ref={timezoneWrapperRef}>
                                <div className="timezone-search">
                                    <i className="fas fa-search" />
                                    <input
                                        type="text"
                                        id="timezone-search"
                                        placeholder="Search timezone..."
                                        value={timezoneSearch}
                                        onFocus={() => setTimezoneMenuOpen(true)}
                                        onChange={(e) => {
                                            setTimezoneSearch(e.target.value);
                                            setTimezoneMenuOpen(true);
                                        }}
                                    />
                                </div>
                                <div className="timezone-dropdown">
                                    <button
                                        className="timezone-btn"
                                        id="timezone-btn"
                                        type="button"
                                        onClick={() => setTimezoneMenuOpen((prev) => !prev)}
                                        title="Change timezone"
                                    >
                                        <span id="live-clock">{clockInfo.timeStr}</span>
                                        <span id="tz-code" className="tz-code">
                                            {clockInfo.tzCode}
                                        </span>
                                        <i className="fas fa-chevron-down" />
                                    </button>
                                    <div
                                        className={`timezone-menu${timezoneMenuOpen ? ' show' : ''}`}
                                        id="timezone-menu"
                                    >
                                        {filteredTimezones.length === 0 ? (
                                            <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                                No matching timezones
                                            </div>
                                        ) : (
                                            filteredTimezones.map((group) => (
                                                <div key={group.region}>
                                                    <div className="timezone-region">{group.region}</div>
                                                    {group.options.map((opt) => (
                                                        <div
                                                            key={opt.tz}
                                                            className="timezone-option"
                                                            onClick={() => {
                                                                setSelectedTimezone(opt.tz);
                                                                setTimezoneSearch('');
                                                                setTimezoneMenuOpen(false);
                                                            }}
                                                        >
                                                            <span>{opt.label}</span>
                                                            <span>{opt.code}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="autumn-hero-right-cluster">
                        <div className="ambience-toggle">
                            <button
                                id="rain-toggle"
                                className={`rain-toggle${rainActive ? ' active' : ''}`}
                                type="button"
                                onClick={toggleRain}
                                title="Toggle rain ambience"
                            >
                                <i className="fas fa-cloud-rain" />
                                <span className="toggle-label"> rain</span>
                            </button>
                            {isSnowTheme && (
                                <button
                                    id="snow-toggle"
                                    className={`snow-toggle${snowActive ? ' active' : ''}`}
                                    type="button"
                                    style={{ display: 'inline-flex' }}
                                    onClick={toggleSnow}
                                    title="Toggle snow"
                                >
                                    <i className="fas fa-snowflake" />
                                    <span className="toggle-label"> snow</span>
                                </button>
                            )}
                            {effectMeta && (
                                <button
                                    id="theme-effect-toggle"
                                    className={`theme-effect-toggle${themeEffectActive ? ' active' : ''}`}
                                    type="button"
                                    onClick={toggleThemeEffect}
                                    title={`Toggle ${effectMeta.label}`}
                                >
                                    <i className={`fas ${effectMeta.icon}`} />
                                    <span className="toggle-label"> {effectMeta.label}</span>
                                </button>
                            )}
                            <button
                                id="sound-toggle"
                                className={`sound-toggle${soundActive ? ' active' : ''}`}
                                type="button"
                                onClick={toggleSound}
                                title="Toggle ambient audio"
                            >
                                <i className={`fas ${soundActive ? 'fa-volume-up' : 'fa-volume-mute'}`} />
                                <span className="toggle-label"> sound</span>
                            </button>
                            {showVideoRow && (
                                <button
                                    id="visuals-toggle"
                                    className={`visuals-toggle${videoExpanded ? ' active' : ''}`}
                                    type="button"
                                    onClick={() =>
                                        setVideoExpanded((prev) => {
                                            const next = !prev;
                                            localStorage.setItem('studyCafeDiscoverOpen', String(next));
                                            return next;
                                        })
                                    }
                                    title={videoExpanded ? 'Hide Discover visuals' : 'Show Discover visuals'}
                                >
                                    <i className={`fas ${videoExpanded ? 'fa-eye-slash' : 'fa-film'}`} />
                                    <span className="toggle-label">
                                        {' '}
                                        {videoExpanded ? 'hide visuals' : 'visuals'}
                                    </span>
                                </button>
                            )}
                        </div>

                        <div className="action-buttons">
                            <div className="notification-center" ref={notificationPanelRef}>
                                <button
                                    type="button"
                                    className="notification-bell-btn"
                                    onClick={(event) => {
                                        if (!notificationPanelOpen) {
                                            setNotificationPanelPosition(
                                                getNotificationPanelPosition(event.currentTarget)
                                            );
                                        }
                                        setNotificationPanelOpen((open) => !open);
                                    }}
                                    aria-label={`Notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ''}`}
                                    aria-controls="study-cafe-notifications-menu"
                                    aria-expanded={notificationPanelOpen}
                                    title="Notifications"
                                >
                                    <i className="fas fa-bell" />
                                    {unreadNotificationCount > 0 && (
                                        <span className="notification-unread-dot" aria-label="Unread notifications" />
                                    )}
                                </button>
                                {notificationPanelOpen && createPortal(
                                    <div
                                        ref={notificationDropdownRef}
                                        id="study-cafe-notifications-menu"
                                        className="notification-dropdown"
                                        style={{
                                            top: `${notificationPanelPosition.top}px`,
                                            left: `${notificationPanelPosition.left}px`,
                                        }}
                                        role="dialog"
                                        aria-label="Notifications"
                                    >
                                        <div className="notification-dropdown-head">
                                            <strong>Notifications</strong>
                                            {unreadNotificationCount > 0 && (
                                                <button type="button" onClick={markAllNotificationsRead}>
                                                    Mark all read
                                                </button>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            className="notification-permission-btn"
                                            onClick={requestDesktopNotifications}
                                            disabled={['granted', 'denied', 'unsupported'].includes(desktopNotificationPermission)}
                                        >
                                            <i className={`fas ${desktopNotificationPermission === 'granted' ? 'fa-check' : 'fa-bell'}`} />
                                            {desktopNotificationPermission === 'granted'
                                                ? 'Device notifications enabled'
                                                : desktopNotificationPermission === 'unsupported'
                                                    ? 'Device notifications unavailable'
                                                    : desktopNotificationPermission === 'denied'
                                                        ? 'Allow notifications in browser settings'
                                                        : 'Enable device notifications'}
                                        </button>
                                        {appNotifications.length === 0 ? (
                                            <p className="notification-empty">You&apos;re all caught up.</p>
                                        ) : (
                                            <div className="notification-list">
                                                {appNotifications.map((item) => (
                                                    <article
                                                        key={item.id}
                                                        className={`notification-item${item.read ? '' : ' unread'}`}
                                                    >
                                                        <div className="notification-item-copy">
                                                            <strong>{item.title}</strong>
                                                            {item.message && <p>{item.message}</p>}
                                                            <small>
                                                                {new Date(item.createdAt).toLocaleString()}
                                                            </small>
                                                        </div>
                                                        {!item.read && (
                                                            <button
                                                                type="button"
                                                                className="notification-mark-read"
                                                                onClick={() => markNotificationRead(item.id)}
                                                            >
                                                                Mark read
                                                            </button>
                                                        )}
                                                    </article>
                                                ))}
                                            </div>
                                        )}
                                    </div>,
                                    document.body
                                )}
                            </div>
                            <button
                                id="save-all-settings"
                                className="save-settings-btn"
                                type="button"
                                onClick={saveAllSettings}
                                title="Save workspace settings"
                            >
                                <i className="fas fa-save" />
                                <span className="toggle-label"> save</span>
                            </button>
                            <div className="user-section" ref={userMenuRef}>
                                {!user ? (
                                    <button
                                        id="login-btn"
                                        className="login-btn"
                                        type="button"
                                        onClick={() => navigate('/login')}
                                    >
                                        <i className="fas fa-user-circle" /> login
                                    </button>
                                ) : (
                                    <div id="user-menu" className="user-menu">
                                        <div
                                            className="user-menu-trigger"
                                            onClick={() => setUserMenuOpen((prev) => !prev)}
                                        >
                                            <img
                                                id="user-avatar"
                                                className="user-avatar"
                                                src={avatarUrl}
                                                alt="avatar"
                                            />
                                            <span id="user-name">{displayName || 'Student'}</span>
                                            <i className="fas fa-chevron-down" />
                                        </div>
                                        <div
                                            id="user-dropdown"
                                            className={`user-dropdown${userMenuOpen ? ' show' : ''}`}
                                        >
                                            <div
                                                className="dropdown-item"
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    navigate('/profile-settings');
                                                }}
                                            >
                                                <i className="fas fa-user" /> profile
                                            </div>
                                            <div className="dropdown-divider" />
                                            <div className="dropdown-item logout" onClick={handleLogout}>
                                                <i className="fas fa-sign-out-alt" /> logout
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        </div>
                    </div>

                    <div className="cafe-ambience-bottom">
                        <div className="greeting-section">
                            <p className="greeting-line">
                                <span id="greeting-text">
                                    {displayName ? `${clockInfo.greeting} ${displayName}` : clockInfo.greeting}
                                </span>
                                {themeMeta.greetingImg ? (
                                    <img
                                        src={themeMeta.greetingImg}
                                        alt=""
                                        aria-hidden="true"
                                        className="sl-greeting-emblem-img"
                                    />
                                ) : (
                                    <span className="sl-greeting-emblem" aria-hidden="true">
                                        <CafeIcon name={themeMeta.greetingIcon || 'sparkles'} />
                                    </span>
                                )}
                            </p>
                            <p className="autumn-greeting-sub">Keep going, you&apos;re doing great. ♡</p>
                            <p className="date-line">
                                <i className="far fa-calendar-alt" />{' '}
                                <span id="current-date">{clockInfo.dateStr}</span>
                                {pageKicker ? (
                                    <span className="autumn-hero-page-pill">· {pageKicker}</span>
                                ) : null}
                            </p>
                            <blockquote className="autumn-hero-quote">
                                <span className="autumn-quote-mark" aria-hidden="true">“</span>
                                <div>
                                    <p>Small steps lead to big changes.</p>
                                    <cite>— Study Cafe</cite>
                                </div>
                            </blockquote>
                        </div>

                        {/* Persistent Discover card: stays mounted across tab navigation so YouTube NEVER restarts! */}
                        {showVideoRow && (
                            <>
                                {ytTheaterOpen && (
                                    <div
                                        className="yt-theater-backdrop"
                                        onClick={() => setYtTheaterOpen(false)}
                                        aria-hidden="true"
                                    />
                                )}
                                <div
                                    className={`autumn-discover-card${ytTheaterOpen ? ' is-yt-theater' : ''}`}
                                    style={{ display: videoExpanded || ytTheaterOpen ? undefined : 'none' }}
                                >
                                    <div className="autumn-discover-head">
                                        <div className="autumn-discover-title">
                                            <span className="autumn-discover-badge">
                                                <i className="fas fa-play" />
                                            </span>
                                            <strong>
                                                {ytTheaterOpen
                                                    ? customVideos.find((v) => v.videoId === youtubeVideoId)?.label ||
                                                      VIDEO_PRESETS.find((p) => p.id === youtubeVideoId)?.label ||
                                                      'Discover'
                                                    : 'Discover'}
                                            </strong>
                                        </div>
                                        <div className="autumn-discover-presets">
                                            {VIDEO_PRESETS.map((preset) => (
                                                <button
                                                    key={preset.id}
                                                    type="button"
                                                    className={`autumn-discover-chip${youtubeVideoId === preset.id ? ' active' : ''}`}
                                                    onClick={() => setYoutubeVideoId(preset.id)}
                                                >
                                                    <CafeIcon name={preset.icon || 'coffee'} />{' '}
                                                    {preset.label.replace(' deep focus', '')}
                                                </button>
                                            ))}
                                            <div className="sl-media-dropdown" ref={ytDropdownRef}>
                                                <button
                                                    type="button"
                                                    className={`autumn-discover-chip sl-media-dropdown-trigger${
                                                        ytDropdownOpen || customVideos.some((v) => v.videoId === youtubeVideoId)
                                                            ? ' active'
                                                            : ''
                                                    }`}
                                                    onClick={() => setYtDropdownOpen((prev) => !prev)}
                                                    aria-expanded={ytDropdownOpen}
                                                    title="Open your saved YouTube videos"
                                                >
                                                    <i className="fab fa-youtube" />{' '}
                                                    <span>
                                                        Your Videos{customVideos.length > 0 ? ` (${customVideos.length})` : ''}
                                                    </span>{' '}
                                                    <i
                                                        className={`fas fa-chevron-${ytDropdownOpen ? 'up' : 'down'}`}
                                                        style={{ fontSize: '0.58rem' }}
                                                    />
                                                </button>

                                                {ytDropdownOpen && (
                                                    <div className="sl-media-dropdown-menu sl-yt-col-menu" role="menu">
                                                        <div className="sl-yt-col-bar">
                                                            {['All', ...allVideoCollections].map((col) => (
                                                                <span
                                                                    key={col}
                                                                    className={`sl-yt-col-pill${selectedVideoCol === col ? ' active' : ''}`}
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        className="sl-yt-col-pill-btn"
                                                                        onClick={() => setSelectedVideoCol(col)}
                                                                    >
                                                                        {col}
                                                                    </button>
                                                                    {col !== 'All' && col !== 'General' && (
                                                                        <button
                                                                            type="button"
                                                                            className="sl-yt-col-pill-del"
                                                                            title={`Delete ${col} collection`}
                                                                            aria-label={`Delete ${col} collection`}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                if (selectedVideoCol === col) setSelectedVideoCol('All');
                                                                                removeVideoCollection(col);
                                                                            }}
                                                                        >
                                                                            ×
                                                                        </button>
                                                                    )}
                                                                </span>
                                                            ))}
                                                        </div>

                                                        <form
                                                            className="sl-yt-col-form"
                                                            onSubmit={(e) => {
                                                                e.preventDefault();
                                                                if (!newColInput.trim()) return;
                                                                const res = addVideoCollection(newColInput);
                                                                if (res?.ok) {
                                                                    setSelectedVideoCol(res.name);
                                                                    setCustomVideoCollection(res.name);
                                                                    setNewColInput('');
                                                                }
                                                            }}
                                                        >
                                                            <input
                                                                type="text"
                                                                className="sl-yt-col-input"
                                                                placeholder="New collection (e.g. Math)..."
                                                                maxLength={24}
                                                                value={newColInput}
                                                                onChange={(e) => setNewColInput(e.target.value)}
                                                            />
                                                            <button
                                                                type="submit"
                                                                className="sl-yt-col-add-btn"
                                                                disabled={!newColInput.trim()}
                                                            >
                                                                +
                                                            </button>
                                                        </form>

                                                        {filteredCustomVideos.length === 0 ? (
                                                            <div className="sl-media-dropdown-empty">
                                                                {selectedVideoCol === 'All' ? (
                                                                    <>No saved videos yet. Click <strong>+ Add</strong> to paste any YouTube link.</>
                                                                ) : (
                                                                    <>No videos in <strong>{selectedVideoCol}</strong> yet. Use <strong>+ Add</strong> to save one here.</>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            filteredCustomVideos.map((vid) => (
                                                                <div
                                                                    key={vid.videoId}
                                                                    className={`sl-media-dropdown-item${
                                                                        youtubeVideoId === vid.videoId ? ' active' : ''
                                                                    }`}
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        className="sl-media-dropdown-pick"
                                                                        onClick={() => {
                                                                            setYoutubeVideoId(vid.videoId);
                                                                            setYtDropdownOpen(false);
                                                                        }}
                                                                        title={`${vid.label} (${vid.collection || 'General'})`}
                                                                    >
                                                                        <i className={vid.type === 'video' || vid.url ? 'fas fa-film' : 'fab fa-youtube'} />
                                                                        <span className="sl-yt-vid-meta">
                                                                            <span className="sl-yt-vid-title">{vid.label}</span>
                                                                            <small className="sl-yt-col-badge">
                                                                                {vid.collection || 'General'}
                                                                            </small>
                                                                        </span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="sl-media-dropdown-del"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            removeCustomVideo(vid.videoId);
                                                                        }}
                                                                        title={`Remove ${vid.label}`}
                                                                        aria-label={`Remove ${vid.label}`}
                                                                    >
                                                                        <i className="fas fa-times" />
                                                                    </button>
                                                                </div>
                                                            ))
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                className={`autumn-discover-chip autumn-discover-add-btn${addVideoOpen ? ' active' : ''}`}
                                                onClick={() => {
                                                    setAddVideoOpen((prev) => !prev);
                                                    setYtDropdownOpen(false);
                                                }}
                                                title="Add your own YouTube video"
                                            >
                                                <i className={`fas ${addVideoOpen ? 'fa-times' : 'fa-plus'}`} />{' '}
                                                {addVideoOpen ? 'Close' : 'Add'}
                                            </button>
                                            <button
                                                type="button"
                                                className={`autumn-discover-icon-btn${youtubeLoop ? ' active' : ''}`}
                                                onClick={toggleYoutubeLoop}
                                                title={youtubeLoop ? 'Loop enabled (click to disable)' : 'Loop disabled (click to enable)'}
                                                aria-label="Toggle video loop"
                                            >
                                                <i className="fas fa-repeat" />
                                            </button>
                                            <button
                                                type="button"
                                                className={`autumn-discover-icon-btn${ytTheaterOpen ? ' active' : ''}`}
                                                onClick={() => setYtTheaterOpen((prev) => !prev)}
                                                title={ytTheaterOpen ? 'Shrink back to Discover' : 'Expand video without restarting'}
                                                aria-label={ytTheaterOpen ? 'Shrink video' : 'Expand video'}
                                            >
                                                <i className={`fas ${ytTheaterOpen ? 'fa-compress' : 'fa-expand'}`} />
                                            </button>
                                            <a
                                                href={
                                                    isUploadedVideoActive
                                                        ? activeCustomVideo.url
                                                        : `https://www.youtube.com/watch?v=${youtubeVideoId}`
                                                }
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="autumn-discover-icon-btn"
                                                title={
                                                    isUploadedVideoActive
                                                        ? 'Open uploaded video'
                                                        : 'Open current video on YouTube'
                                                }
                                                aria-label={
                                                    isUploadedVideoActive
                                                        ? 'Open uploaded video'
                                                        : 'Open current video on YouTube'
                                                }
                                            >
                                                <i className="fas fa-arrow-up-right-from-square" />
                                            </a>
                                        </div>
                                    </div>

                                    {addVideoOpen && (
                                        <form
                                            className="autumn-discover-add-form"
                                            style={{ flexWrap: 'wrap' }}
                                            onSubmit={async (e) => {
                                                e.preventDefault();
                                                if (addingVideo || !customVideoUrl.trim()) return;
                                                setAddingVideo(true);
                                                const res = await addCustomVideo(
                                                    customVideoUrl,
                                                    customVideoLabel,
                                                    customVideoCollection
                                                );
                                                setAddingVideo(false);
                                                if (res?.ok) {
                                                    setCustomVideoUrl('');
                                                    setCustomVideoLabel('');
                                                    setAddVideoOpen(false);
                                                }
                                            }}
                                        >
                                            <input
                                                type="text"
                                                className="autumn-discover-url-input"
                                                placeholder="Paste YouTube URL or video ID..."
                                                value={customVideoUrl}
                                                onChange={(e) => setCustomVideoUrl(e.target.value)}
                                                autoFocus
                                            />
                                            <input
                                                type="text"
                                                className="autumn-discover-title-input"
                                                placeholder="Title (optional)"
                                                maxLength={28}
                                                value={customVideoLabel}
                                                onChange={(e) => setCustomVideoLabel(e.target.value)}
                                            />
                                            <input
                                                type="text"
                                                list="sl-yt-collections-list"
                                                className="autumn-discover-title-input"
                                                placeholder="Collection (e.g. Math)"
                                                maxLength={24}
                                                value={customVideoCollection}
                                                onChange={(e) => setCustomVideoCollection(e.target.value)}
                                            />
                                            <datalist id="sl-yt-collections-list">
                                                {allVideoCollections.map((c) => (
                                                    <option key={c} value={c} />
                                                ))}
                                            </datalist>
                                            <button
                                                type="submit"
                                                className="autumn-discover-submit-btn"
                                                disabled={addingVideo || !customVideoUrl.trim()}
                                            >
                                                {addingVideo ? '...' : 'Watch'}
                                            </button>
                                            <input
                                                ref={localVideoInputRef}
                                                type="file"
                                                accept="video/*"
                                                style={{ display: 'none' }}
                                                onChange={handleUploadLocalVideo}
                                            />
                                            <button
                                                type="button"
                                                className="autumn-discover-submit-btn"
                                                disabled={addingVideo}
                                                onClick={() => localVideoInputRef.current?.click()}
                                                title="Upload a downloaded video from your folder (Cloudinary)"
                                            >
                                                <i className="fas fa-folder-open" />{' '}
                                                {addingVideo ? 'Uploading...' : 'From Folder'}
                                            </button>
                                        </form>
                                    )}

                                    <div className="autumn-discover-media">
                                        <div className="autumn-discover-yt">
                                            {/* SINGLE persistent player — never remounted when expanding/shrinking so playback continues seamlessly! */}
                                            {isUploadedVideoActive ? (
                                                <video
                                                    id="youtube-player-large"
                                                    src={activeCustomVideo.url}
                                                    controls
                                                    autoPlay
                                                    loop={youtubeLoop}
                                                    playsInline
                                                    style={{ width: '100%', height: '100%', objectFit: 'cover', background: '#000' }}
                                                />
                                            ) : (
                                                <iframe
                                                    id="youtube-player-large"
                                                    title="Study Cafe Visuals"
                                                    src={
                                                        youtubeLoop
                                                            ? `https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1&loop=1&playlist=${youtubeVideoId}`
                                                            : `https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1`
                                                    }
                                                    allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                                                    allowFullScreen
                                                />
                                            )}
                                        </div>
                                        {!ytTheaterOpen && (
                                            <div className="autumn-discover-mood">
                                                {moodVideoSrc ? (
                                                    <video
                                                        key={moodVideoSrc}
                                                        id="theme-video"
                                                        src={moodVideoSrc}
                                                        autoPlay
                                                        loop
                                                        muted
                                                        playsInline
                                                    />
                                                ) : (
                                                    <img src={themeMeta.vibesArt} alt={themeMeta.vibesTitle} />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* Progressive non-blocking onboarding questionnaire */}
                <ProgressiveQuestionnaire />

                {/* Page Content (mounted via React Router <Outlet /> so CafeLayout never remounts!) */}
                {children ?? <Outlet />}

                {/* Single Persistent Spotify Embed Player: replaces Home's Vibes card in-place, floats on other pages */}
                <SpotifyEmbedDock isHome={location.pathname === '/'} />
            </div>

            {/* Session Continuity Mini Timer */}
            {showMiniTimer && (
                <div className="mini-study-timer" role="status">
                    <i className="fas fa-clock" style={{ color: 'var(--accent-dark)' }} />
                    <div>
                        <small>{activeTimer.type || 'focus timer'}</small>
                        <span>{formatClockTime(activeTimer.seconds || 0)}</span>
                    </div>
                    <button type="button" onClick={() => navigate('/')}>
                        open
                    </button>
                </div>
            )}

            {/* Global Confirm Modal */}
            {confirmModal && (
                <div
                    id="custom-confirm-modal"
                    className="confirm-modal"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) closeConfirm();
                    }}
                >
                    <div className="confirm-modal-content">
                        <div className="confirm-modal-header">
                            <i
                                className="fas fa-exclamation-triangle"
                                style={{ color: '#ff6b6b', fontSize: '1.8rem' }}
                            />
                            <h3 id="confirm-modal-title">{confirmModal.title}</h3>
                        </div>
                        <div className="confirm-modal-body">
                            <p id="confirm-modal-message">{confirmModal.message}</p>
                        </div>
                        <div className="confirm-modal-actions">
                            <button
                                id="confirm-modal-cancel"
                                className="confirm-modal-btn cancel-btn"
                                type="button"
                                onClick={closeConfirm}
                            >
                                <i className="fas fa-times" /> {confirmModal.cancelText}
                            </button>
                            <button
                                id="confirm-modal-ok"
                                className={`confirm-modal-btn ${confirmModal.danger ? 'danger-btn' : 'ok-btn'}`}
                                type="button"
                                onClick={() => {
                                    const cb = confirmModal.onConfirm;
                                    closeConfirm();
                                    if (cb) cb();
                                }}
                            >
                                <i className={`fas ${confirmModal.danger ? 'fa-trash' : 'fa-check'}`} />{' '}
                                {confirmModal.confirmText}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Global Toast Root */}
            <div id="global-toast-root">
                {toasts.map((toast) => {
                    const iconMap = {
                        success: 'fa-check-circle',
                        warning: 'fa-exclamation-triangle',
                        error: 'fa-times-circle',
                        info: 'fa-info-circle',
                    };
                    const colorMap = {
                        success: '#4CAF50',
                        warning: '#ff9800',
                        error: '#ff4444',
                        info: '#2196F3',
                    };
                    return (
                        <div key={toast.id} className={`global-toast ${toast.type}`}>
                            <i
                                className={`fas ${iconMap[toast.type] || iconMap.info}`}
                                style={{ color: colorMap[toast.type] || colorMap.info }}
                            />
                            <div>
                                <p style={{ fontWeight: 600, margin: 0 }}>{toast.title}</p>
                                {toast.message && (
                                    <p
                                        style={{
                                            fontSize: '0.84rem',
                                            margin: '0.15rem 0 0',
                                            color: 'var(--text-secondary)',
                                        }}
                                    >
                                        {toast.message}
                                    </p>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </>
    );
}
