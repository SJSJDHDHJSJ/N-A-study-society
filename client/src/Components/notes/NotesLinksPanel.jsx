import { useEffect, useMemo, useRef, useState } from 'react';
import { useCafe } from '../../context/useCafe';
import { apiRequest } from '../../config/api';
import { safeReadJson, safeWriteJson } from '../../context/cafeConstants';

const LINKS_STORAGE_KEY = 'studyCafeResourceLinks';

function normalizeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const parsed = new URL(withProto);
        if (!['http:', 'https:'].includes(parsed.protocol)) return null;
        return {
            href: parsed.href,
            hostname: parsed.hostname.replace(/^www\./i, ''),
        };
    } catch {
        return null;
    }
}

export default function NotesLinksPanel({ onInsertLink }) {
    const { isAuthenticated, showToast, openConfirm } = useCafe();
    const hydratedLinksRef = useRef(false);
    const [links, setLinks] = useState(() => {
        const saved = safeReadJson(LINKS_STORAGE_KEY, []);
        return Array.isArray(saved) ? saved : [];
    });

    const [urlInput, setUrlInput] = useState('');
    const [titleInput, setTitleInput] = useState('');
    const [categoryInput, setCategoryInput] = useState('');
    const [noteInput, setNoteInput] = useState('');
    const [activeFilter, setActiveFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [aiSummarizing, setAiSummarizing] = useState(false);

    useEffect(() => {
        safeWriteJson(LINKS_STORAGE_KEY, links);
    }, [links]);

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let active = true;
        apiRequest('/notes/sync').then((res) => {
            if (!active || !res.ok) return;
            if (Array.isArray(res.data?.resourceLinks)) {
                setLinks(res.data.resourceLinks);
            }
            hydratedLinksRef.current = true;
        });
        return () => {
            active = false;
        };
    }, [isAuthenticated]);

    useEffect(() => {
        if (!isAuthenticated || !hydratedLinksRef.current) return undefined;
        const timer = window.setTimeout(() => {
            apiRequest('/notes/resources', {
                method: 'PUT',
                body: { resourceLinks: links },
            });
        }, 600);
        return () => window.clearTimeout(timer);
    }, [isAuthenticated, links]);

    const categoryCounts = useMemo(() => {
        const counts = new Map([['All', links.length]]);
        for (const item of links) {
            counts.set(item.category, (counts.get(item.category) || 0) + 1);
        }
        return counts;
    }, [links]);
    const collectionNames = useMemo(
        () =>
            [...new Set(links.map((item) => String(item.category || '').trim()).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b)),
        [links]
    );

    const visibleLinks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return [...links]
            .filter((item) => {
                if (activeFilter !== 'All' && item.category !== activeFilter) return false;
                if (!q) return true;
                return (
                    item.title.toLowerCase().includes(q) ||
                    item.hostname.toLowerCase().includes(q) ||
                    (item.note || '').toLowerCase().includes(q) ||
                    item.category.toLowerCase().includes(q)
                );
            })
            .sort((a, b) => {
                if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
                return (b.createdAt || '').localeCompare(a.createdAt || '');
            });
    }, [links, activeFilter, searchQuery]);

    const handleAddLink = (e) => {
        e.preventDefault();
        const parsed = normalizeUrl(urlInput);
        if (!parsed) {
            showToast('Invalid URL', 'Paste a valid website link like https://example.com', 'warning');
            return;
        }

        const collection = categoryInput.trim();
        if (!collection) {
            showToast('Collection required', 'Enter a collection name before saving this link.', 'warning');
            return;
        }
        const cleanTitle = titleInput.trim() || parsed.hostname;
        const nextLink = {
            id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            url: parsed.href,
            hostname: parsed.hostname,
            title: cleanTitle,
            category: collection,
            note: noteInput.trim(),
            pinned: false,
            createdAt: new Date().toISOString(),
        };

        setLinks((prev) => [nextLink, ...prev]);
        setUrlInput('');
        setTitleInput('');
        setNoteInput('');
        setCategoryInput('');
        showToast('Link saved', `${cleanTitle} added to ${collection}`, 'success');
    };

    const handleAiSummarizeUrl = async () => {
        const parsed = normalizeUrl(urlInput);
        if (!parsed) {
            showToast('Paste a URL first', 'Enter a valid website link for Gemini to summarize.', 'warning');
            return;
        }
        setAiSummarizing(true);
        const res = await apiRequest('/ai/summarize-link', {
            method: 'POST',
            body: { url: parsed.href },
        });
        setAiSummarizing(false);
        if (!res.ok) {
            showToast('Summary unavailable', res.error || 'Could not summarize this link.', 'warning');
            return;
        }
        if (res.data?.title) setTitleInput(res.data.title);
        if (res.data?.category) setCategoryInput(String(res.data.category));
        if (res.data?.summary) setNoteInput(res.data.summary);
        showToast('Link auto-filled!', 'Gemini filled the title, category, and takeaway.', 'success');
    };

    const handleCopy = async (url, title) => {
        try {
            await navigator.clipboard.writeText(url);
            showToast('Link copied', title, 'info');
        } catch {
            showToast('Copy failed', url, 'warning');
        }
    };

    const handleTogglePin = (id) => {
        setLinks((prev) =>
            prev.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
        );
    };

    const handleDelete = (item) => {
        openConfirm({
            title: 'Remove Study Link',
            message: `Remove "${item.title}" from your saved resources?`,
            confirmText: 'Remove',
            onConfirm: () => {
                setLinks((prev) => prev.filter((l) => l.id !== item.id));
                showToast('Link removed', item.title, 'info');
            },
        });
    };

    return (
        <div className="notes-card links-hub-card">
            <div className="workbench-card-head">
                <h2>
                    <i className="fas fa-bookmark" /> Study Links &amp; Resources
                </h2>
                <span className="workbench-pill">{links.length} saved</span>
            </div>

            {/* Quick Add Link Form */}
            <form className="links-add-form" onSubmit={handleAddLink}>
                <div className="links-input-row">
                    <input
                        type="text"
                        className="links-input"
                        placeholder="Paste website URL (e.g., khanacademy.org, youtube.com/...)"
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                    />
                    <button
                        type="button"
                        className="toolbar-btn"
                        disabled={aiSummarizing || !urlInput.trim()}
                        onClick={handleAiSummarizeUrl}
                        title="Let Gemini auto-fill title, category & takeaway from this URL"
                    >
                        <i className={`fas ${aiSummarizing ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                        {aiSummarizing ? 'Reading...' : 'AI Fill'}
                    </button>
                    <button type="submit" className="links-save-btn">
                        <i className="fas fa-plus" /> Save Link
                    </button>
                </div>
                <div className="links-meta-row">
                    <input
                        type="text"
                        className="links-input"
                        placeholder="Label / title (optional)"
                        maxLength={70}
                        value={titleInput}
                        onChange={(e) => setTitleInput(e.target.value)}
                    />
                    <input
                        type="text"
                        className="links-select"
                        value={categoryInput}
                        onChange={(e) => setCategoryInput(e.target.value)}
                        placeholder="Collection name"
                        aria-label="Collection name"
                        maxLength={40}
                        required
                    />
                    <input
                        type="text"
                        className="links-input"
                        placeholder="Short note / subject..."
                        maxLength={80}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                    />
                </div>
            </form>

            {/* Search & Category Pills */}
            <div className="links-filter-bar">
                <input
                    type="text"
                    className="bookshelf-search"
                    placeholder="Search saved websites, subjects, or notes..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                />
                <div className="bookshelf-folder-pills">
                    {[{ id: 'All', label: 'All' }, ...collectionNames.map((name) => ({ id: name, label: name }))].map((cat) => (
                        <button
                            key={cat.id}
                            type="button"
                            className={`folder-pill${activeFilter === cat.id ? ' active' : ''}`}
                            onClick={() => setActiveFilter(cat.id)}
                        >
                            {cat.label}
                            {categoryCounts.get(cat.id) ? ` (${categoryCounts.get(cat.id)})` : ''}
                        </button>
                    ))}
                </div>
            </div>

            {/* Saved Links Grid */}
            <div className="links-list">
                {visibleLinks.length === 0 ? (
                    <div className="bookshelf-empty">
                        <i className="fas fa-globe" style={{ fontSize: '1.5rem', color: 'var(--accent-dark)' }} />
                        <span>
                            {links.length === 0
                                ? 'Paste lecture portals, YouTube playlists, papers, or docs above for 1-click access.'
                                : 'No links match this category or search.'}
                        </span>
                    </div>
                ) : (
                    visibleLinks.map((item) => (
                        <div key={item.id} className={`link-resource-item${item.pinned ? ' pinned' : ''}`}>
                            <div className="link-favicon-box">
                                <img
                                    src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(item.hostname)}&sz=32`}
                                    alt=""
                                    onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                    }}
                                />
                                <i className="fas fa-link" />
                            </div>
                            <div className="link-resource-main">
                                <div className="link-resource-top">
                                    <a
                                        href={item.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="link-resource-title"
                                        title={item.url}
                                    >
                                        {item.pinned && <i className="fas fa-thumbtack link-pin-icon" />}
                                        {item.title}
                                    </a>
                                    <span className="link-cat-badge">{item.category}</span>
                                </div>
                                <div className="link-resource-sub">
                                    <span>{item.hostname}</span>
                                    {item.note && <span>· {item.note}</span>}
                                </div>
                            </div>
                            <div className="link-resource-actions">
                                <a
                                    href={item.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="link-icon-btn"
                                    title="Open in new tab"
                                >
                                    <i className="fas fa-external-link-alt" />
                                </a>
                                {onInsertLink && (
                                    <button
                                        type="button"
                                        className="link-icon-btn"
                                        title="Insert link into Notepad"
                                        onClick={() => onInsertLink(item)}
                                    >
                                        <i className="fas fa-file-import" />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="link-icon-btn"
                                    title="Copy URL"
                                    onClick={() => handleCopy(item.url, item.title)}
                                >
                                    <i className="fas fa-copy" />
                                </button>
                                <button
                                    type="button"
                                    className={`link-icon-btn${item.pinned ? ' active' : ''}`}
                                    title={item.pinned ? 'Unpin' : 'Pin to top'}
                                    onClick={() => handleTogglePin(item.id)}
                                >
                                    <i className="fas fa-thumbtack" />
                                </button>
                                <button
                                    type="button"
                                    className="link-icon-btn danger"
                                    title="Delete link"
                                    onClick={() => handleDelete(item)}
                                >
                                    <i className="fas fa-trash" />
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
