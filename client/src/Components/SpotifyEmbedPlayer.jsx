import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCafe } from '../context/useCafe';
import {
    DEFAULT_SPOTIFY_EMBEDS,
    getStudyLeafThemeMeta,
} from '../context/cafeConstants';
import './SpotifyEmbedPlayer.css';

export default function SpotifyEmbedDock({ isHome = false }) {
    const {
        theme,
        settings,
        rainActive,
        toggleRain,
        soundActive,
        toggleSound,
        ambientVolume,
        setAmbientVolume,
        spotifyEmbeds,
        activeSpotifyEmbed,
        selectSpotifyEmbed,
        addSpotifyEmbed,
        removeSpotifyEmbed,
    } = useCafe();

    const [addOpen, setAddOpen] = useState(false);
    const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
    const [tallMode, setTallMode] = useState(false);
    const [urlInput, setUrlInput] = useState('');
    const [labelInput, setLabelInput] = useState('');
    const [inlineRect, setInlineRect] = useState(null);

    const innerContentRef = useRef(null);
    const playlistMenuRef = useRef(null);
    const themeMeta = getStudyLeafThemeMeta(theme);
    const allowDisplay = settings?.activityPresence?.spotifyOnDashboard !== false;

    const current = activeSpotifyEmbed || DEFAULT_SPOTIFY_EMBEDS[0];
    const embedSrc = themeMeta.isDark
        ? `${current.embedUrl}${current.embedUrl.includes('?') ? '&' : '?'}theme=0`
        : current.embedUrl;

    // Close "Your Playlists" dropdown on outside click or Escape
    useEffect(() => {
        if (!playlistMenuOpen) return undefined;
        const onClick = (e) => {
            if (playlistMenuRef.current && !playlistMenuRef.current.contains(e.target)) {
                setPlaylistMenuOpen(false);
            }
        };
        const onKey = (e) => {
            if (e.key === 'Escape') setPlaylistMenuOpen(false);
        };
        document.addEventListener('click', onClick);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('click', onClick);
            document.removeEventListener('keydown', onKey);
        };
    }, [playlistMenuOpen]);

    // Position the single persistent Spotify iframe directly inside Home's #sl-spotify-home-slot.
    // On non-Home pages it stays mounted off-screen so audio keeps playing with ZERO reload & ZERO visual popup.
    const syncSlotGeometry = useCallback(() => {
        if (!isHome) {
            setInlineRect(null);
            return;
        }
        const slot = document.getElementById('sl-spotify-home-slot');
        const container = document.querySelector('.container');
        if (!slot || !container) return;

        const innerEl = innerContentRef.current;
        if (innerEl) {
            const desiredHeight = Math.max(226, Math.ceil(innerEl.offsetHeight + 28));
            const nextMin = `${desiredHeight}px`;
            if (slot.style.minHeight !== nextMin) {
                slot.style.minHeight = nextMin;
            }
        }

        const slotBox = slot.getBoundingClientRect();
        const containerBox = container.getBoundingClientRect();
        const top = Math.round(slotBox.top - containerBox.top);
        const left = Math.round(slotBox.left - containerBox.left);
        const width = Math.round(slotBox.width);
        const height = Math.round(slotBox.height);

        setInlineRect((prev) => {
            if (
                prev &&
                prev.top === top &&
                prev.left === left &&
                prev.width === width &&
                prev.height === height
            ) {
                return prev;
            }
            return { top, left, width, height };
        });
    }, [isHome]);

    useLayoutEffect(() => {
        if (!isHome) return undefined;
        let rafId = window.requestAnimationFrame(syncSlotGeometry);
        const retryId = window.setTimeout(syncSlotGeometry, 120);
        const retryId2 = window.setTimeout(syncSlotGeometry, 340);

        const slot = document.getElementById('sl-spotify-home-slot');
        const container = document.querySelector('.container');
        const ro =
            typeof ResizeObserver !== 'undefined'
                ? new ResizeObserver(() => {
                      window.cancelAnimationFrame(rafId);
                      rafId = window.requestAnimationFrame(syncSlotGeometry);
                  })
                : null;

        if (ro) {
            if (slot) ro.observe(slot);
            if (container) ro.observe(container);
            if (innerContentRef.current) ro.observe(innerContentRef.current);
        }

        const onResize = () => {
            window.cancelAnimationFrame(rafId);
            rafId = window.requestAnimationFrame(syncSlotGeometry);
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('transitionend', onResize);

        return () => {
            window.cancelAnimationFrame(rafId);
            window.clearTimeout(retryId);
            window.clearTimeout(retryId2);
            if (ro) ro.disconnect();
            window.removeEventListener('resize', onResize);
            window.removeEventListener('transitionend', onResize);
        };
    }, [isHome, syncSlotGeometry, addOpen, tallMode, spotifyEmbeds.length, theme]);

    useEffect(() => {
        if (!isHome) return undefined;
        const slot = document.getElementById('sl-spotify-home-slot');
        const parentRow = slot?.parentElement;
        if (!parentRow || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(syncSlotGeometry);
        ro.observe(parentRow);
        return () => ro.disconnect();
    }, [isHome, syncSlotGeometry]);

    if (!allowDisplay) return null;

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!urlInput.trim()) return;
        const res = addSpotifyEmbed(urlInput, labelInput);
        if (res?.ok) {
            setUrlInput('');
            setLabelInput('');
            setAddOpen(false);
            setPlaylistMenuOpen(false);
        }
    };

    const isCustomActive = spotifyEmbeds.some((item) => item.id === current.id);
    const inlineActive = isHome && Boolean(inlineRect);

    return (
        <div
            className={`sl-spotify-host ${inlineActive ? 'is-inline' : 'is-hidden-keepalive'}`}
            style={
                inlineActive
                    ? {
                          top: `${inlineRect.top}px`,
                          left: `${inlineRect.left}px`,
                          width: `${inlineRect.width}px`,
                          height: `${inlineRect.height}px`,
                      }
                    : undefined
            }
            role={inlineActive ? 'region' : undefined}
            aria-label={inlineActive ? 'Spotify embedded player' : undefined}
            aria-hidden={!inlineActive}
        >
            <div className="autumn-card sl-spotify-embed-card">
                <div ref={innerContentRef} className="sl-spotify-inner-content">
                    <div className="sl-spotify-embed-head">
                        <div className="sl-spotify-embed-title">
                            <i className="fab fa-spotify sl-spotify-brand-icon" aria-hidden="true" />
                            <strong>Spotify</strong>
                            <span className="sl-spotify-embed-active" title={current.label}>
                                {current.label}
                            </span>
                        </div>
                        <div className="sl-spotify-embed-actions">
                            <button
                                type="button"
                                className={`sl-sp-icon-btn${tallMode ? ' active' : ''}`}
                                onClick={() => setTallMode((prev) => !prev)}
                                title={tallMode ? 'Compact player' : 'Expand tracklist view'}
                                aria-label="Toggle player size"
                            >
                                <i className={`fas ${tallMode ? 'fa-compress-alt' : 'fa-expand-alt'}`} />
                            </button>
                            <button
                                type="button"
                                className={`sl-sp-icon-btn${rainActive ? ' active' : ''}`}
                                onClick={toggleRain}
                                title="Layer cozy rain"
                                aria-label="Toggle rain"
                            >
                                <i className="fas fa-cloud-rain" />
                            </button>
                            <button
                                type="button"
                                className={`sl-sp-icon-btn${soundActive ? ' active' : ''}`}
                                onClick={toggleSound}
                                title={soundActive ? 'Pause cafe audio' : 'Layer cafe audio'}
                                aria-label="Toggle cafe ambient sound"
                            >
                                <i className={`fas ${soundActive ? 'fa-volume-up' : 'fa-volume-mute'}`} />
                            </button>
                        </div>
                    </div>

                    <div className="sl-spotify-toolbar">
                        <div className="sl-media-dropdown" ref={playlistMenuRef}>
                            <button
                                type="button"
                                className={`sl-spotify-chip sl-media-dropdown-trigger${
                                    playlistMenuOpen || isCustomActive ? ' active' : ''
                                }`}
                                onClick={() => setPlaylistMenuOpen((prev) => !prev)}
                                aria-expanded={playlistMenuOpen}
                                title="Open your saved Spotify playlists"
                            >
                                <i className="fas fa-list-ul" />
                                <span>
                                    Your Playlists{spotifyEmbeds.length > 0 ? ` (${spotifyEmbeds.length})` : ''}
                                </span>
                                <i
                                    className={`fas fa-chevron-${playlistMenuOpen ? 'up' : 'down'}`}
                                    style={{ fontSize: '0.54rem' }}
                                />
                            </button>

                            {playlistMenuOpen && (
                                <div className="sl-media-dropdown-menu" role="menu">
                                    {spotifyEmbeds.length === 0 ? (
                                        <div className="sl-media-dropdown-empty">
                                            No saved playlists yet. Click <strong>+ Add</strong> to paste any Spotify link.
                                        </div>
                                    ) : (
                                        spotifyEmbeds.map((item) => (
                                            <div
                                                key={item.id}
                                                className={`sl-media-dropdown-item${
                                                    current.id === item.id ? ' active' : ''
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    className="sl-media-dropdown-pick"
                                                    onClick={() => {
                                                        selectSpotifyEmbed(item);
                                                        setPlaylistMenuOpen(false);
                                                    }}
                                                    title={item.label}
                                                >
                                                    <i className="fab fa-spotify" style={{ color: '#1db954' }} />
                                                    <span>{item.label}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className="sl-media-dropdown-del"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        removeSpotifyEmbed(item.id);
                                                    }}
                                                    title={`Remove ${item.label}`}
                                                    aria-label={`Remove ${item.label}`}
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
                            className={`sl-spotify-chip sl-spotify-add-trigger${addOpen ? ' active' : ''}`}
                            onClick={() => {
                                setAddOpen((prev) => !prev);
                                setPlaylistMenuOpen(false);
                            }}
                            title="Add a Spotify playlist, album, song, or podcast link"
                        >
                            <i className={`fas ${addOpen ? 'fa-times' : 'fa-plus'}`} />
                            <span>{addOpen ? 'Close' : 'Add'}</span>
                        </button>

                        {DEFAULT_SPOTIFY_EMBEDS.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                className={`sl-spotify-chip${current.id === item.id ? ' active' : ''}`}
                                onClick={() => {
                                    selectSpotifyEmbed(item);
                                    setPlaylistMenuOpen(false);
                                }}
                                title={item.label}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>

                    {addOpen && (
                        <form className="sl-spotify-add-form" onSubmit={handleSubmit}>
                            <input
                                type="text"
                                className="sl-sp-input"
                                placeholder="Paste Spotify playlist, album, or song link..."
                                value={urlInput}
                                onChange={(e) => setUrlInput(e.target.value)}
                                autoFocus
                            />
                            <input
                                type="text"
                                className="sl-sp-input"
                                placeholder="Name (optional)"
                                maxLength={24}
                                value={labelInput}
                                onChange={(e) => setLabelInput(e.target.value)}
                            />
                            <button
                                type="submit"
                                className="sl-spotify-add-submit"
                                disabled={!urlInput.trim()}
                            >
                                Save
                            </button>
                        </form>
                    )}

                    <div className="sl-spotify-iframe-wrap">
                        <iframe
                            title="Spotify Embedded Player"
                            src={embedSrc}
                            width="100%"
                            height={tallMode ? '352' : '152'}
                            frameBorder="0"
                            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                            loading="lazy"
                        />
                    </div>

                    <div className="sl-spotify-vol-row">
                        <i
                            className={`fas ${ambientVolume === 0 ? 'fa-volume-xmark' : ambientVolume < 0.5 ? 'fa-volume-low' : 'fa-volume-high'}`}
                            aria-hidden="true"
                        />
                        <span className="sl-spotify-vol-label">Ambience</span>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.02"
                            value={ambientVolume}
                            onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                setAmbientVolume(val);
                                if (val > 0 && !soundActive) toggleSound();
                            }}
                            className="sl-spotify-vol-slider"
                            aria-label="Ambient rain and cafe audio volume"
                        />
                        <span className="sl-spotify-vol-pct">{Math.round(ambientVolume * 100)}%</span>
                    </div>
                    <small className="sl-spotify-vol-note">
                        Spotify track volume is controlled via your device/browser mixer (Spotify blocks embed volume JS).
                    </small>
                </div>
            </div>
        </div>
    );
}
