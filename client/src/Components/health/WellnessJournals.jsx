import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCafe } from '../../context/useCafe';
import { uploadImageToCloud } from '../../config/api';
import { recognizeHandwritingInk } from '../../utils/handwritingRecognition';
import './WellnessJournals.css';

const JOURNAL_COVERS = [
    {
        id: 'manifestation-default',
        label: 'Manifestation',
        subtitle: 'Dream · Visualize · Achieve in Harmony',
        src: '/media/journals/covers/manifestation.jpg',
        accent: '#7c4f35',
    },
];

const MENTAL_WELLNESS_COVERS = [
    {
        id: 'mental-wellness-default',
        label: 'Mental Wellness',
        subtitle: 'Reflect · Release · Heal',
        src: '/media/journals/covers/mental-wellness.jpg',
        accent: '#5e3a24',
    },
];

const JOURNAL_FONTS = [
    { id: 'Caveat', label: 'Caveat (Handwritten)', family: "'Caveat', cursive" },
    { id: 'Dancing Script', label: 'Dancing Script (Calligraphy)', family: "'Dancing Script', cursive" },
    { id: 'Playfair Display', label: 'Playfair Display (Editorial)', family: "'Playfair Display', Georgia, serif" },
    { id: 'Shantell Sans', label: 'Shantell Sans (Scrapbook)', family: "'Shantell Sans', cursive" },
    { id: 'Kalam', label: 'Kalam (Journal Pen)', family: "'Kalam', cursive" },
    { id: 'Patrick Hand', label: 'Patrick Hand (Neat)', family: "'Patrick Hand', cursive" },
    { id: 'Gaegu', label: 'Gaegu (Cozy Soft)', family: "'Gaegu', cursive" },
    { id: 'Gloria Hallelujah', label: 'Gloria Hallelujah (Playful)', family: "'Gloria Hallelujah', cursive" },
    { id: 'Inter', label: 'Inter (Clean)', family: "'Inter', sans-serif" },
];

const PAPER_STYLES = [
    { id: 'lined', label: 'Lined' },
    { id: 'dotted', label: 'Dotted' },
    { id: 'blank', label: 'Cream' },
];

const INK_COLORS = ['#2b1e16', '#5e3a24', '#7a2e46', '#25436b', '#275943', '#4b367c'];

const JOURNAL_PROMPTS = {
    manifestation: [
        'Three things I am calling into my life right now, written as if they are already mine:',
        'What aligned step can I take today toward my biggest vision?',
        'I am deeply grateful for...',
        'Describe your ideal calm, abundant study & life day in vivid detail:',
    ],
    'mental-wellness': [
        'How does my mind and body feel right now, without judgment?',
        'What weight or worry am I ready to gently set down today?',
        'Three small moments that brought me peace recently:',
        'One compassionate promise I am making to myself this week:',
    ],
};

async function hashJournalPassword(journalId, password) {
    const raw = `studycafe:${journalId}:${password}`;
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
        const bytes = new TextEncoder().encode(raw);
        const digest = await window.crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }
    let h = 2166136261;
    for (let i = 0; i < raw.length; i += 1) {
        h ^= raw.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return `fallback-${(h >>> 0).toString(16)}`;
}

function createBlankPage(journalId, index = 1) {
    return {
        id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title:
            journalId === 'manifestation'
                ? `Manifestation Entry #${index}`
                : `Mind Reflection #${index}`,
        date: new Date().toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        }),
        content: '',
        fontFamily: 'Caveat',
        fontSize: 20,
        inkColor: '#2b1e16',
        paperStyle: 'lined',
        stickers: [],
        inkDataUrl: '',
    };
}

function createPlacedSticker(stickerDef, existingCount = 0) {
    const offset = (existingCount * 13) % 48;
    return {
        instanceId: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...stickerDef,
        x: 20 + offset,
        y: 24 + ((existingCount * 17) % 44),
        scale: 1,
        rotate: ((existingCount % 5) - 2) * 3,
        zIndex: 5 + existingCount,
        flipX: false,
        flipY: false,
    };
}

function readImageAsCompressedDataUrl(file, maxDim = 720) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * scale));
                const h = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/png', 0.9));
            };
            img.onerror = reject;
            img.src = reader.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// Removes a plain background connected to the image edges. This is intentionally
// conservative so it works well for sticker scans without damaging the subject.
function removePlainImageBackground(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.drawImage(img, 0, 0);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const { data, width, height } = imageData;
                const at = (x, y) => (y * width + x) * 4;
                const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
                const base = corners.reduce((sum, idx) => [sum[0] + data[idx], sum[1] + data[idx + 1], sum[2] + data[idx + 2]], [0, 0, 0]).map((v) => v / corners.length);
                const closeToBase = (idx) => Math.hypot(data[idx] - base[0], data[idx + 1] - base[1], data[idx + 2] - base[2]) < 72;
                const visited = new Uint8Array(width * height);
                const queue = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
                for (let cursor = 0; cursor < queue.length; cursor += 1) {
                    const [x, y] = queue[cursor];
                    if (x < 0 || y < 0 || x >= width || y >= height) continue;
                    const cell = y * width + x;
                    if (visited[cell]) continue;
                    visited[cell] = 1;
                    const idx = at(x, y);
                    if (!closeToBase(idx)) continue;
                    data[idx + 3] = 0;
                    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
                }
                ctx.putImageData(imageData, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            } catch (error) {
                reject(error);
            }
        };
        img.onerror = reject;
        img.src = src;
    });
}

function JournalBookModal({
    journalId,
    journalMeta,
    journalData,
    lockHash,
    customCovers,
    customStickers,
    onUpdateJournal,
    onUpdateLock,
    onAddCustomCover,
    onAddCustomSticker,
    onClose,
    showToast,
}) {
    const [unlocked, setUnlocked] = useState(() => !lockHash);
    const [unlockInput, setUnlockInput] = useState('');
    const [unlockError, setUnlockError] = useState('');

    // -1 = cover view, 0..pages.length-1 = open page
    const [pageIndex, setPageIndex] = useState(-1);
    const [activePageIndex, setActivePageIndex] = useState(0);
    const [activeDrawer, setActiveDrawer] = useState(''); // '' | 'covers' | 'stickers' | 'lock'
    const [selectedStickerId, setSelectedStickerId] = useState(null);
    const [inkMode, setInkMode] = useState('off');
    const [inkSize, setInkSize] = useState(3);
    const [inkHistory, setInkHistory] = useState({});
    const [handwritingCaptureText, setHandwritingCaptureText] = useState('');
    const [handwritingRecognizedPageId, setHandwritingRecognizedPageId] = useState(null);
    const [handwritingFont, setHandwritingFont] = useState('Patrick Hand');
    const [replaceInkAfterConversion, setReplaceInkAfterConversion] = useState(true);
    const [handwritingRecognitionLoading, setHandwritingRecognitionLoading] = useState(false);
    const [handwritingRecognitionProgress, setHandwritingRecognitionProgress] = useState(null);
    const [stylusOnly, setStylusOnly] = useState(
        () => localStorage.getItem('journalStylusOnly') !== 'false'
    );

    // Password lock form
    const [curPw, setCurPw] = useState('');
    const [newPw, setNewPw] = useState('');
    const [confirmPw, setConfirmPw] = useState('');
    const [lockMsg, setLockMsg] = useState('');

    const stageRef = useRef(null);
    const spreadRef = useRef(null);
    const pageRef = useRef(null);
    const pairedPageRef = useRef(null);
    const inkCanvasRef = useRef(null);
    const pairedInkCanvasRef = useRef(null);
    const activeInkPointerRef = useRef(null);
    const activeInkStrokeRef = useRef(null);
    const inkDataUrlByPageRef = useRef({});
    const inkCanvasSourceRef = useRef(new WeakMap());
    const justDraggedRef = useRef(false);
    const [rotatingAngle, setRotatingAngle] = useState(null);
    const coverInputRef = useRef(null);
    const stickerInputRef = useRef(null);
    const dragRef = useRef(null);

    const pages = useMemo(
        () =>
            Array.isArray(journalData?.pages) && journalData.pages.length > 0
                ? journalData.pages
                : [createBlankPage(journalId, 1)],
        [journalData, journalId]
    );

    const safePageIdx =
        pageIndex < 0 ? -1 : Math.floor(Math.min(pageIndex, pages.length - 1) / 2) * 2;
    const currentPage = safePageIdx >= 0 ? pages[safePageIdx] : null;
    const pairedPage = safePageIdx >= 0 ? pages[safePageIdx + 1] : null;
    const toolbarPage = activePageIndex === safePageIdx + 1 && pairedPage ? pairedPage : currentPage;
    const toolbarPageIndex =
        activePageIndex === safePageIdx + 1 && pairedPage ? safePageIdx + 1 : safePageIdx;
    const recognizedHandwritingText =
        handwritingRecognizedPageId === toolbarPage?.id ? handwritingCaptureText : '';
    const toolbarPageIdRef = useRef(toolbarPage?.id || null);
    useLayoutEffect(() => {
        toolbarPageIdRef.current = toolbarPage?.id || null;
    }, [toolbarPage?.id]);
    const toolbarInkHistory = inkHistory[toolbarPage?.id] || { undo: [], redo: [] };

    useEffect(() => {
        localStorage.setItem('journalStylusOnly', String(stylusOnly));
    }, [stylusOnly]);

    useEffect(() => {
        const restoreCanvas = (canvas, page) => {
            if (!canvas || !page) return;
            const rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
            const width = Math.max(1, Math.round(rect.width * pixelRatio));
            const height = Math.max(1, Math.round(rect.height * pixelRatio));
            const changed = canvas.width !== width || canvas.height !== height;
            if (changed) {
                canvas.width = width;
                canvas.height = height;
            }
            const dataUrl = inkDataUrlByPageRef.current[page.id] || page.inkDataUrl;
            inkDataUrlByPageRef.current[page.id] = dataUrl || '';
            const source = { pageId: page.id, dataUrl: dataUrl || '' };
            const previousSource = inkCanvasSourceRef.current.get(canvas);
            if (
                !changed &&
                previousSource?.pageId === source.pageId &&
                previousSource.dataUrl === source.dataUrl
            ) {
                return;
            }
            inkCanvasSourceRef.current.set(canvas, source);

            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (!dataUrl) return;

            const image = new Image();
            image.onload = () => {
                if (inkCanvasSourceRef.current.get(canvas) !== source) return;
                const currentCtx = canvas.getContext('2d');
                currentCtx?.clearRect(0, 0, canvas.width, canvas.height);
                currentCtx?.drawImage(image, 0, 0, canvas.width, canvas.height);
            };
            image.onerror = () => {
                showToast('Handwriting could not be loaded', 'The saved ink image may be damaged.', 'warning');
            };
            image.src = dataUrl;
        };

        const restoreSpread = () => {
            restoreCanvas(inkCanvasRef.current, currentPage);
            restoreCanvas(pairedInkCanvasRef.current, pairedPage);
        };

        const frame = window.requestAnimationFrame(restoreSpread);
        const observer = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(restoreSpread);
        if (pageRef.current) observer?.observe(pageRef.current);
        if (pairedPageRef.current) observer?.observe(pairedPageRef.current);

        return () => {
            window.cancelAnimationFrame(frame);
            observer?.disconnect();
        };
    }, [currentPage, pairedPage, showToast]);

    const updatePageAt = (pageIndexToUpdate, patch) => {
        if (pageIndexToUpdate < 0) return;
        const nextPages = [...pages];
        if (nextPages[pageIndexToUpdate]) {
            nextPages[pageIndexToUpdate] = {
                ...nextPages[pageIndexToUpdate],
                ...patch,
            };
        } else if (pageIndexToUpdate === nextPages.length) {
            nextPages.push({
                ...createBlankPage(journalId, pageIndexToUpdate + 1),
                ...patch,
            });
        } else {
            return;
        }
        onUpdateJournal({ ...journalData, pages: nextPages });
    };

    const getInkCanvas = (pageIndexToDraw) => {
        if (pageIndexToDraw === safePageIdx) return inkCanvasRef.current;
        if (pageIndexToDraw === safePageIdx + 1) return pairedInkCanvasRef.current;
        return null;
    };

    const getInkPoint = (canvas, event) => {
        const rect = canvas.getBoundingClientRect();
        return {
            x: ((event.clientX - rect.left) * canvas.width) / Math.max(1, rect.width),
            y: ((event.clientY - rect.top) * canvas.height) / Math.max(1, rect.height),
            pressure:
                event.pointerType === 'pen' && event.pressure > 0
                    ? event.pressure
                    : 0.5,
        };
    };

    const handleInkPointerDown = (event, pageIndexToDraw, forcePen = false) => {
        const mode = forcePen ? 'pen' : inkMode;
        if (mode === 'off' || (stylusOnly && event.pointerType === 'touch')) return;
        if (activeInkPointerRef.current !== null) return;
        const canvas = getInkCanvas(pageIndexToDraw);
        const page = pages[pageIndexToDraw];
        const ctx = canvas?.getContext('2d');
        if (!canvas || !page || !ctx) return;

        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        if (forcePen) setInkMode('pen');
        setActivePageIndex(pageIndexToDraw);
        activeInkPointerRef.current = event.pointerId;
        setInkHistory((previous) => {
            const history = previous[page.id] || { undo: [], redo: [] };
            return {
                ...previous,
                [page.id]: {
                    undo: [
                        ...history.undo,
                        inkDataUrlByPageRef.current[page.id] || page.inkDataUrl || '',
                    ].slice(-30),
                    redo: [],
                },
            };
        });

        const point = getInkPoint(canvas, event);
        activeInkStrokeRef.current = {
            canvas,
            pageId: page.id,
            pageIndex: pageIndexToDraw,
            mode,
            color: page.inkColor || '#2b1e16',
            size: inkSize,
            lastPoint: point,
        };

        if (mode === 'pen') {
            const scale = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
            ctx.fillStyle = page.inkColor || '#2b1e16';
            ctx.beginPath();
            ctx.arc(point.x, point.y, Math.max(1, inkSize * scale * (0.55 + point.pressure * 0.9) / 2), 0, Math.PI * 2);
            ctx.fill();
        }
    };

    const handleInkPointerMove = (event, pageIndexToDraw) => {
        const stroke = activeInkStrokeRef.current;
        if (!stroke || event.pointerId !== activeInkPointerRef.current) return;
        if (stylusOnly && event.pointerType === 'touch') return;
        event.preventDefault();
        const canvas = getInkCanvas(pageIndexToDraw);
        if (!canvas || canvas !== stroke.canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const samples =
            typeof event.getCoalescedEvents === 'function'
                ? event.getCoalescedEvents()
                : [event];
        const scale = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const sample of samples.length > 0 ? samples : [event]) {
            const point = getInkPoint(canvas, sample);
            const last = stroke.lastPoint;
            const mid = { x: (last.x + point.x) / 2, y: (last.y + point.y) / 2 };
            ctx.globalCompositeOperation =
                stroke.mode === 'eraser' ? 'destination-out' : 'source-over';
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth =
                stroke.mode === 'eraser'
                    ? Math.max(12, stroke.size * 4) * scale
                    : Math.max(
                          1,
                          stroke.size *
                              (sample.pointerType === 'pen' ? 0.45 + point.pressure * 1.35 : 1) *
                              scale
                      );
            ctx.beginPath();
            ctx.moveTo(last.x, last.y);
            ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y);
            ctx.stroke();
            stroke.lastPoint = point;
        }
        ctx.restore();
    };

    const handleInkPointerUp = (event) => {
        if (event.pointerId !== activeInkPointerRef.current) return;
        const stroke = activeInkStrokeRef.current;
        activeInkPointerRef.current = null;
        activeInkStrokeRef.current = null;
        if (!stroke) return;
        try {
            const dataUrl = stroke.canvas.toDataURL('image/png');
            inkDataUrlByPageRef.current[stroke.pageId] = dataUrl;
            updatePageAt(stroke.pageIndex, { inkDataUrl: dataUrl });
        } catch (error) {
            showToast('Handwriting could not be saved', error.message || 'Try drawing again.', 'error');
        }
    };

    const applyInkHistory = (redo = false) => {
        const page = pages[toolbarPageIndex];
        const canvas = getInkCanvas(toolbarPageIndex);
        if (!page || !canvas) return;
        const history = inkHistory[page.id] || { undo: [], redo: [] };
        const source = redo ? history.redo : history.undo;
        if (source.length === 0) return;
        const currentDataUrl =
            inkDataUrlByPageRef.current[page.id] || page.inkDataUrl || '';
        const dataUrl = source[source.length - 1];
        setInkHistory((previous) => ({
            ...previous,
            [page.id]: {
                undo: redo
                    ? [...history.undo, currentDataUrl].slice(-30)
                    : history.undo.slice(0, -1),
                redo: redo
                    ? history.redo.slice(0, -1)
                    : [...history.redo, currentDataUrl].slice(-30),
            },
        }));
        const finish = () => {
            inkDataUrlByPageRef.current[page.id] = dataUrl;
            updatePageAt(toolbarPageIndex, { inkDataUrl: dataUrl });
        };
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!dataUrl) {
            finish();
            return;
        }
        const image = new Image();
        image.onload = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            finish();
        };
        image.onerror = () => showToast('Undo failed', 'The previous handwriting could not be restored.', 'warning');
        image.src = dataUrl;
    };

    const clearPageInk = () => {
        const page = pages[toolbarPageIndex];
        const canvas = getInkCanvas(toolbarPageIndex);
        const ctx = canvas?.getContext('2d');
        if (!page || !canvas || !ctx) return;
        setInkHistory((previous) => {
            const history = previous[page.id] || { undo: [], redo: [] };
            return {
                ...previous,
                [page.id]: {
                    undo: [
                        ...history.undo,
                        inkDataUrlByPageRef.current[page.id] || page.inkDataUrl || '',
                    ].slice(-30),
                    redo: [],
                },
            };
        });
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        inkDataUrlByPageRef.current[page.id] = '';
        updatePageAt(toolbarPageIndex, { inkDataUrl: '' });
    };

    const recognizeJournalHandwriting = async () => {
        const canvas = getInkCanvas(toolbarPageIndex);
        const recognizedPageId = toolbarPage?.id;
        if (!canvas) {
            showToast('Handwriting unavailable', 'Open a journal page before recognizing handwriting.', 'warning');
            return null;
        }
        setHandwritingRecognitionLoading(true);
        setHandwritingRecognitionProgress(null);
        setHandwritingCaptureText('');
        setHandwritingRecognizedPageId(null);
        try {
            const text = await recognizeHandwritingInk(
                canvas,
                setHandwritingRecognitionProgress
            );
            if (toolbarPageIdRef.current !== recognizedPageId) {
                showToast('Page changed', 'Handwriting was not applied. Open Beautify on the original page to try again.', 'info');
                return null;
            }
            setHandwritingCaptureText(text);
            setHandwritingRecognizedPageId(recognizedPageId);
            return text;
        } catch (error) {
            showToast(
                'Handwriting recognition failed',
                error.message || 'Try again with clearer handwriting.',
                'error'
            );
            return null;
        } finally {
            setHandwritingRecognitionLoading(false);
        }
    };

    const addHandwritingAsFontText = () => {
        const page = pages[toolbarPageIndex];
        const text = handwritingRecognizedPageId === page?.id
            ? handwritingCaptureText.trim()
            : '';
        if (!page || (page.inkDataUrl && !text)) return;
        const font = JOURNAL_FONTS.find((item) => item.id === handwritingFont) || JOURNAL_FONTS[0];
        const nextContent = text
            ? [page.content?.trim(), text].filter(Boolean).join('\n\n')
            : page.content || '';
        const patch = { content: nextContent, fontFamily: font.id };

        if (text && replaceInkAfterConversion && page.inkDataUrl) {
            setInkHistory((previous) => {
                const history = previous[page.id] || { undo: [], redo: [] };
                return {
                    ...previous,
                    [page.id]: {
                        undo: [
                            ...history.undo,
                            inkDataUrlByPageRef.current[page.id] || page.inkDataUrl,
                        ].slice(-30),
                        redo: [],
                    },
                };
            });
            inkDataUrlByPageRef.current[page.id] = '';
            const canvas = getInkCanvas(toolbarPageIndex);
            const ctx = canvas?.getContext('2d');
            if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
            patch.inkDataUrl = '';
        }

        updatePageAt(toolbarPageIndex, patch);
        setHandwritingCaptureText('');
        setHandwritingRecognizedPageId(null);
        setReplaceInkAfterConversion(true);
        setHandwritingRecognitionProgress(null);
        setActiveDrawer('');
        showToast(
            text ? 'Handwriting beautified' : 'Font applied',
            text
                ? 'Recognized words were added as editable text in your selected font.'
                : 'Existing journal text now uses your selected font.',
            'success'
        );
    };

    const presetCovers = useMemo(
        () => (journalId === 'mental-wellness' ? MENTAL_WELLNESS_COVERS : JOURNAL_COVERS),
        [journalId]
    );
    const allCovers = useMemo(
        () => [...presetCovers, ...(customCovers || [])],
        [presetCovers, customCovers]
    );
    const activeCover =
        allCovers.find((c) => c.id === journalData?.coverId) || presetCovers[0];

    const showSpread = (targetIdx, spreadPages = pages) => {
        setSelectedStickerId(null);
        const spreadStart = targetIdx < 0 ? -1 : Math.floor(targetIdx / 2) * 2;
        if (
            spreadStart >= 0 &&
            spreadStart + 1 === spreadPages.length
        ) {
            const nextPages = [
                ...spreadPages,
                createBlankPage(journalId, spreadPages.length + 1),
            ];
            onUpdateJournal({ ...journalData, pages: nextPages });
        }
        setPageIndex(spreadStart);
        setActivePageIndex(Math.max(0, spreadStart));
    };

    const activatePage = (pageIndexToActivate) => {
        setActivePageIndex(pageIndexToActivate);
        setSelectedStickerId(null);
        if (pageIndexToActivate < 0 || pages[pageIndexToActivate]) return;
        updatePageAt(pageIndexToActivate, {});
    };

    const handleUnlock = async (e) => {
        e.preventDefault();
        if (!unlockInput.trim()) {
            setUnlockError('Enter your journal password.');
            return;
        }
        const hashed = await hashJournalPassword(journalId, unlockInput.trim());
        if (hashed !== lockHash) {
            setUnlockError('Incorrect password. Please try again.');
            return;
        }
        setUnlockError('');
        setUnlockInput('');
        setUnlocked(true);
    };

    const updateCurrentPage = (patch) => {
        updatePageAt(safePageIdx, patch);
    };

    const handleAddPage = () => {
        const nextPageIndex = pages.length;
        const nextPage = createBlankPage(journalId, nextPageIndex + 1);
        const appendedPages = [...pages, nextPage];
        const spreadStart = Math.floor(nextPageIndex / 2) * 2;
        const nextPages =
            spreadStart + 1 === appendedPages.length
                ? [
                    ...appendedPages,
                    createBlankPage(journalId, appendedPages.length + 1),
                ]
                : appendedPages;
        onUpdateJournal({ ...journalData, pages: nextPages });
        showSpread(nextPageIndex, nextPages);
        setActivePageIndex(nextPageIndex);
    };

    const handleDuplicatePage = () => {
        if (toolbarPageIndex < 0 || !pages[toolbarPageIndex]) return;
        const source = pages[toolbarPageIndex];
        const newId = createBlankPage(journalId, pages.length + 1).id;
        const duplicate = {
            ...source,
            id: newId,
            title: `${source.title || 'Journal page'} (copy)`,
            stickers: (source.stickers || []).map((sticker) => ({
                ...sticker,
                instanceId: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            })),
        };
        const nextPages = [...pages];
        const duplicateIndex = toolbarPageIndex + 1;
        nextPages.splice(duplicateIndex, 0, duplicate);
        const spreadStart = Math.floor(duplicateIndex / 2) * 2;
        const completeSpread =
            spreadStart + 1 === nextPages.length
                ? [
                    ...nextPages,
                    createBlankPage(journalId, nextPages.length + 1),
                ]
                : nextPages;
        onUpdateJournal({ ...journalData, pages: completeSpread });
        showSpread(duplicateIndex, completeSpread);
        setActivePageIndex(duplicateIndex);
        showToast('Page duplicated', 'The page contents, ink, and decorations were copied.', 'success');
    };

    const handleExportSpread = async () => {
        if (!spreadRef.current || !window.html2canvas || !window.jspdf?.jsPDF) {
            showToast('Export unavailable', 'The PDF export tools are still loading.', 'warning');
            return;
        }
        try {
            const canvas = await window.html2canvas(spreadRef.current, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#fdf8ee',
            });
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
            const pageWidth = pdf.internal.pageSize.getWidth();
            const pageHeight = pdf.internal.pageSize.getHeight();
            const ratio = Math.min((pageWidth - 40) / canvas.width, (pageHeight - 40) / canvas.height);
            pdf.addImage(
                canvas.toDataURL('image/png'),
                'PNG',
                20,
                20,
                canvas.width * ratio,
                canvas.height * ratio
            );
            const fileName = (journalMeta.title || 'journal')
                .replace(/[^\w-]+/g, '-')
                .replace(/^-|-$/g, '')
                .toLowerCase();
            pdf.save(`${fileName}-spread-${safePageIdx + 1}.pdf`);
            showToast('Spread exported', 'The visible journal spread was saved as a PDF.', 'success');
        } catch (error) {
            showToast('Export failed', error.message || 'Could not export this journal spread.', 'error');
        }
    };

    const handleDeleteCurrentPage = () => {
        const targetPageIndex = toolbarPageIndex;
        if (pages.length <= 1) {
            updatePageAt(targetPageIndex, {
                title: `${journalMeta.title} · Page 1`,
                content: '',
                stickers: [],
                inkDataUrl: '',
            });
            showToast('Page cleared', 'Kept your first page ready to write.', 'info');
            return;
        }
        const nextPages = pages.filter((_, idx) => idx !== targetPageIndex);
        onUpdateJournal({ ...journalData, pages: nextPages });
        setPageIndex(Math.max(0, targetPageIndex - 1));
        setActivePageIndex(Math.max(0, targetPageIndex - 1));
        setSelectedStickerId(null);
    };

    const handleInsertPrompt = () => {
        if (!toolbarPage) return;
        const pool = JOURNAL_PROMPTS[journalId] || JOURNAL_PROMPTS.manifestation;
        const prompt = pool[Math.floor(Math.random() * pool.length)];
        const prefix = toolbarPage.content?.trim() ? `${toolbarPage.content.trim()}\n\n` : '';
        updateToolbarPage({ content: `${prefix}${prompt}\n` });
    };

    const applySpreadTemplate = (template) => {
        if (safePageIdx < 0) return;
        const presets = {
            reflection: {
                left: { title: 'Today, I feel...', content: 'What is on my mind today?\n\n\nWhat do I need most right now?' },
                right: { title: 'A gentle reminder', content: 'I am allowed to take things one step at a time.\n\n\nSmall progress is still progress.' },
            },
            gratitude: {
                left: { title: 'Three good things', content: '1. \n\n2. \n\n3. ' },
                right: { title: 'Gratitude note', content: 'Today I appreciate...\n\n\nA small joy I noticed...' },
            },
            vision: {
                left: { title: 'My intention', content: 'I am calling in...\n\n\nI will show up by...' },
                right: { title: 'Future me', content: 'A note from the version of me who made it happen...' },
            },
        };
        const preset = presets[template];
        if (!preset) return;
        const nextPages = [...pages];
        nextPages[safePageIdx] = { ...nextPages[safePageIdx], ...preset.left };
        if (nextPages[safePageIdx + 1]) {
            nextPages[safePageIdx + 1] = { ...nextPages[safePageIdx + 1], ...preset.right };
        } else {
            nextPages.push({ ...createBlankPage(journalId, nextPages.length + 1), ...preset.right });
        }
        onUpdateJournal({ ...journalData, pages: nextPages });
        setActiveDrawer('');
        showToast('Spread template applied', 'Both pages are ready for you to personalize.', 'success');
    };

    const handlePlaceSticker = (stickerDef) => {
        if (safePageIdx < 0) {
            showSpread(0);
            showToast('Opened page 1', 'Click the sticker again to place it on your page.', 'info');
            return;
        }
        const targetPageIndex = toolbarPageIndex;
        const targetPage = pages[targetPageIndex];
        if (!targetPage) return;
        const newSticker = createPlacedSticker(
            stickerDef,
            targetPage.stickers?.length || 0
        );
        updatePageAt(targetPageIndex, {
            stickers: [...(targetPage.stickers || []), newSticker],
        });
        setSelectedStickerId(newSticker.instanceId);
    };

    const patchSticker = (instanceId, patch) => {
        const ownerPageIndex = pages.findIndex((page) =>
            page.stickers?.some((sticker) => sticker.instanceId === instanceId)
        );
        if (ownerPageIndex < 0) return;
        updatePageAt(ownerPageIndex, {
            stickers: (pages[ownerPageIndex].stickers || []).map((sticker) =>
                sticker.instanceId === instanceId ? { ...sticker, ...patch } : sticker
            ),
        });
    };

    const updatePairedPage = (patch) => {
        updatePageAt(safePageIdx + 1, patch);
    };

    const updateToolbarPage = (patch) => {
        updatePageAt(toolbarPageIndex, patch);
    };

    const handleRemoveStickerBackground = async (sticker) => {
        if (!sticker?.src) return;
        try {
            const transparentSrc = await removePlainImageBackground(sticker.src);
            patchSticker(sticker.instanceId, {
                src: transparentSrc,
                originalSrc: sticker.originalSrc || sticker.src,
                backgroundRemoved: true,
            });
            showToast('Background removed', 'Transparent edges were created from the image background.', 'success');
        } catch {
            showToast('Could not remove background', 'Try a locally uploaded image with a simple solid background.', 'info');
        }
    };

    const handleStickerPointerDown = (e, stk, pageIndexToEdit, mode = 'move') => {
        e.stopPropagation();
        e.preventDefault();
        justDraggedRef.current = false;
        setSelectedStickerId(stk.instanceId);
        setActivePageIndex(pageIndexToEdit);
        const pageElement =
            pageIndexToEdit === safePageIdx ? pageRef.current : pairedPageRef.current;
        const box = pageElement?.getBoundingClientRect();
        if (!box) return;
        const centerX = box.left + (stk.x / 100) * box.width;
        const centerY = box.top + (stk.y / 100) * box.height;
        const startDist = Math.hypot(e.clientX - centerX, e.clientY - centerY);
        const startAngle = (Math.atan2(e.clientY - centerY, e.clientX - centerX) * 180) / Math.PI;
        dragRef.current = {
            mode,
            instanceId: stk.instanceId,
            pageIndex: pageIndexToEdit,
            startX: e.clientX,
            startY: e.clientY,
            origX: stk.x,
            origY: stk.y,
            origScale: stk.scale || 1,
            origRotate: stk.rotate || 0,
            centerX,
            centerY,
            startDist: Math.max(12, startDist),
            startAngle,
            boxW: box.width,
            boxH: box.height,
        };
    };

    useEffect(() => {
        const onMove = (e) => {
            const drag = dragRef.current;
            const page = drag ? pages[drag.pageIndex] : null;
            if (!drag || !page) return;
            justDraggedRef.current = true;

            let patch = null;
            if (drag.mode === 'move') {
                const dxPct = ((e.clientX - drag.startX) / drag.boxW) * 100;
                const dyPct = ((e.clientY - drag.startY) / drag.boxH) * 100;
                patch = {
                    x: Math.max(4, Math.min(92, Number((drag.origX + dxPct).toFixed(1)))),
                    y: Math.max(4, Math.min(92, Number((drag.origY + dyPct).toFixed(1)))),
                };
            } else if (drag.mode === 'resize') {
                const dist = Math.hypot(e.clientX - drag.centerX, e.clientY - drag.centerY);
                const ratio = dist / drag.startDist;
                const nextScale = Math.max(
                    0.45,
                    Math.min(2.6, Number((drag.origScale * ratio).toFixed(2)))
                );
                patch = { scale: nextScale };
            } else if (drag.mode === 'rotate') {
                const curAngle =
                    (Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX) * 180) / Math.PI;
                const nextRot = Math.round(drag.origRotate + (curAngle - drag.startAngle));
                setRotatingAngle(((nextRot % 360) + 360) % 360);
                patch = { rotate: nextRot };
            }

            if (!patch) return;
            const nextStickers = (page.stickers || []).map((s) =>
                s.instanceId === drag.instanceId ? { ...s, ...patch } : s
            );
            onUpdateJournal({
                ...journalData,
                pages: pages.map((p, idx) =>
                    idx === drag.pageIndex ? { ...p, stickers: nextStickers } : p
                ),
            });
        };
        const onUp = () => {
            dragRef.current = null;
            setRotatingAngle(null);
            if (justDraggedRef.current) {
                window.setTimeout(() => {
                    justDraggedRef.current = false;
                }, 80);
            }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }, [journalData, onUpdateJournal, pages]);

    const selectedSticker =
        pages.flatMap((page) => page.stickers || [])
            .find((sticker) => sticker.instanceId === selectedStickerId) || null;

    const removeSelectedSticker = () => {
        if (!selectedSticker) return;
        const ownerPageIndex = pages.findIndex((page) =>
            page.stickers?.some((sticker) => sticker.instanceId === selectedSticker.instanceId)
        );
        if (ownerPageIndex < 0) return;
        updatePageAt(ownerPageIndex, {
            stickers: pages[ownerPageIndex].stickers.filter(
                (s) => s.instanceId !== selectedSticker.instanceId
            ),
        });
        setSelectedStickerId(null);
    };

    const renderStickerLayer = (page, pageIndex) =>
        (page?.stickers || [])
            .filter((sticker) => sticker.kind === 'image' && sticker.src)
            .map((sticker) => {
                const isSelected = sticker.instanceId === selectedStickerId;
                return (
                    <div
                        key={sticker.instanceId}
                        className={`wj-placed-sticker is-image${isSelected ? ' selected' : ''}`}
                        style={{
                            left: `${sticker.x}%`,
                            top: `${sticker.y}%`,
                            transform: `translate(-50%, -50%) rotate(${sticker.rotate || 0}deg) scale(${sticker.scale || 1}) scaleX(${sticker.flipX ? -1 : 1}) scaleY(${sticker.flipY ? -1 : 1})`,
                            opacity: sticker.opacity ?? 1,
                            zIndex: sticker.zIndex || 5,
                            filter: sticker.shadow ? 'drop-shadow(3px 5px 4px rgba(0, 0, 0, 0.28))' : 'none',
                        }}
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) =>
                            handleStickerPointerDown(event, sticker, pageIndex, 'move')
                        }
                    >
                        <img src={sticker.src} alt={sticker.text} draggable={false} />
                        {isSelected && (
                            <>
                                <span className="wj-canva-stem" />
                                <button
                                    type="button"
                                    className="wj-canva-rotate"
                                    title="Drag to rotate"
                                    onClick={(event) => event.stopPropagation()}
                                    onPointerDown={(event) =>
                                        handleStickerPointerDown(event, sticker, pageIndex, 'rotate')
                                    }
                                >
                                    <i className="fas fa-rotate-right" />
                                </button>
                                <button
                                    type="button"
                                    className="wj-canva-delete"
                                    title="Delete sticker"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        removeSelectedSticker();
                                    }}
                                    onPointerDown={(event) => event.stopPropagation()}
                                >
                                    <i className="fas fa-times" />
                                </button>
                                <div
                                    className="wj-sticker-flip-controls"
                                    onPointerDown={(event) => event.stopPropagation()}
                                >
                                    <button
                                        type="button"
                                        title="Flip sticker horizontally"
                                        onClick={() =>
                                            patchSticker(sticker.instanceId, { flipX: !sticker.flipX })
                                        }
                                    >
                                        ↔
                                    </button>
                                    <button
                                        type="button"
                                        title="Flip sticker vertically"
                                        onClick={() =>
                                            patchSticker(sticker.instanceId, { flipY: !sticker.flipY })
                                        }
                                    >
                                        ↕
                                    </button>
                                </div>
                                <div
                                    className="wj-sticker-style-controls"
                                    onPointerDown={(event) => event.stopPropagation()}
                                >
                                    <label title="Sticker opacity">
                                        <i className="fas fa-circle-half-stroke" />
                                        <input
                                            type="range"
                                            min="0.2"
                                            max="1"
                                            step="0.05"
                                            value={sticker.opacity ?? 1}
                                            onChange={(event) =>
                                                patchSticker(sticker.instanceId, {
                                                    opacity: Number(event.target.value),
                                                })
                                            }
                                        />
                                    </label>
                                    <button
                                        type="button"
                                        title="Toggle sticker shadow"
                                        onClick={() =>
                                            patchSticker(sticker.instanceId, { shadow: !sticker.shadow })
                                        }
                                    >
                                        <i className="fas fa-cloud" />
                                    </button>
                                    <button
                                        type="button"
                                        title="Bring sticker forward"
                                        onClick={() =>
                                            patchSticker(sticker.instanceId, {
                                                zIndex: (sticker.zIndex || 5) + 1,
                                            })
                                        }
                                    >
                                        <i className="fas fa-layer-group" />+
                                    </button>
                                    <button
                                        type="button"
                                        title="Send sticker backward"
                                        onClick={() =>
                                            patchSticker(sticker.instanceId, {
                                                zIndex: Math.max(1, (sticker.zIndex || 5) - 1),
                                            })
                                        }
                                    >
                                        <i className="fas fa-layer-group" />−
                                    </button>
                                    <button
                                        type="button"
                                        title="Remove a plain background"
                                        onClick={() => handleRemoveStickerBackground(sticker)}
                                    >
                                        <i className="fas fa-wand-magic-sparkles" />
                                    </button>
                                    {sticker.originalSrc && (
                                        <button
                                            type="button"
                                            title="Restore original sticker background"
                                            onClick={() =>
                                                patchSticker(sticker.instanceId, {
                                                    src: sticker.originalSrc,
                                                    backgroundRemoved: false,
                                                })
                                            }
                                        >
                                            <i className="fas fa-rotate-left" />
                                        </button>
                                    )}
                                </div>
                                {rotatingAngle !== null && (
                                    <span className="wj-canva-angle-badge">{rotatingAngle}°</span>
                                )}
                                {['nw', 'ne', 'sw', 'se'].map((corner) => (
                                    <span
                                        key={corner}
                                        className={`wj-canva-handle ${corner}`}
                                        title="Drag to resize"
                                        onClick={(event) => event.stopPropagation()}
                                        onPointerDown={(event) =>
                                            handleStickerPointerDown(event, sticker, pageIndex, 'resize')
                                        }
                                    />
                                ))}
                            </>
                        )}
                    </div>
                );
            });

    const handleUploadCustomCover = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            let url = '';
            try {
                const uploaded = await uploadImageToCloud(file, 'study-cafe/journal-covers');
                url = uploaded?.url || '';
            } catch {
                url = '';
            }
            if (!url) {
                url = await readImageAsCompressedDataUrl(file, 720);
            }
            const customCover = {
                id: `custom-cover-${Date.now()}`,
                label: file.name.replace(/\.[^.]+$/, '').slice(0, 20) || 'My Cover',
                subtitle: journalMeta.subtitle,
                src: url,
                custom: true,
            };
            onAddCustomCover(customCover);
            onUpdateJournal({ ...journalData, coverId: customCover.id });
            showToast('Custom cover added!', 'Applied to your journal.', 'success');
        } catch {
            showToast('Upload failed', 'Could not load that cover image.', 'warning');
        }
    };

    const handleUploadCustomSticker = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            let url = '';
            try {
                const uploaded = await uploadImageToCloud(file, 'study-cafe/journal-stickers');
                url = uploaded?.url || '';
            } catch {
                url = '';
            }
            if (!url) {
                url = await readImageAsCompressedDataUrl(file, 360);
            }
            const customStk = {
                id: `custom-stk-${Date.now()}`,
                kind: 'image',
                src: url,
                text: file.name.replace(/\.[^.]+$/, '').slice(0, 14) || 'Sticker',
            };
            onAddCustomSticker(customStk);
            showToast('Sticker added!', 'Tap your custom sticker to place it on a page.', 'success');
        } catch {
            showToast('Upload failed', 'Could not load that sticker image.', 'warning');
        }
    };

    const handleSavePassword = async (e) => {
        e.preventDefault();
        setLockMsg('');
        if (lockHash) {
            const curHashed = await hashJournalPassword(journalId, curPw.trim());
            if (curHashed !== lockHash) {
                setLockMsg('Current password is incorrect.');
                return;
            }
        }
        if (newPw.trim().length < 4) {
            setLockMsg('Password must be at least 4 characters.');
            return;
        }
        if (newPw !== confirmPw) {
            setLockMsg('Passwords do not match.');
            return;
        }
        const nextHash = await hashJournalPassword(journalId, newPw.trim());
        onUpdateLock(nextHash);
        setCurPw('');
        setNewPw('');
        setConfirmPw('');
        setActiveDrawer('');
        showToast('Journal locked', 'Password protection saved.', 'success');
    };

    const handleRemovePassword = async () => {
        if (lockHash) {
            const curHashed = await hashJournalPassword(journalId, curPw.trim());
            if (curHashed !== lockHash) {
                setLockMsg('Enter your current password to remove the lock.');
                return;
            }
        }
        onUpdateLock('');
        setCurPw('');
        setNewPw('');
        setConfirmPw('');
        setActiveDrawer('');
        showToast('Lock removed', 'This journal no longer requires a password.', 'info');
    };

    const activeFont =
        JOURNAL_FONTS.find((f) => f.id === (currentPage?.fontFamily || 'Caveat')) || JOURNAL_FONTS[0];

    return createPortal(
        <div
            className={`wj-modal-backdrop${safePageIdx >= 0 ? ' has-open-book' : ''}`}
            onClick={onClose}
        >
            <div className={`wj-book-shell${safePageIdx < 0 ? ' is-cover' : ''}`} onClick={(e) => e.stopPropagation()}>
                <header className="wj-topbar">
                    <div className="wj-topbar-title">
                        <i className={journalMeta.icon} />
                        <div>
                            <strong>{journalMeta.title}</strong>
                            <small>
                                {unlocked
                                    ? pageIndex < 0
                                        ? 'Cover Page'
                                        : `Page ${toolbarPageIndex + 1} of ${pages.length}`
                                    : 'Locked'}
                            </small>
                        </div>
                    </div>

                    {unlocked && (
                        <div className="wj-topbar-actions">
                            <button
                                type="button"
                                className={`wj-tool-btn${activeDrawer === 'covers' ? ' active' : ''}`}
                                onClick={() =>
                                    setActiveDrawer((d) => (d === 'covers' ? '' : 'covers'))
                                }
                            >
                                <i className="fas fa-book" /> Covers
                            </button>
                            <button
                                type="button"
                                className={`wj-tool-btn${activeDrawer === 'stickers' ? ' active' : ''}`}
                                onClick={() =>
                                    setActiveDrawer((d) => (d === 'stickers' ? '' : 'stickers'))
                                }
                            >
                                <i className="fas fa-icons" /> Stickers
                            </button>
                            <button
                                type="button"
                                className={`wj-tool-btn${activeDrawer === 'templates' ? ' active' : ''}`}
                                onClick={() => setActiveDrawer((d) => (d === 'templates' ? '' : 'templates'))}
                            >
                                <i className="fas fa-table-cells-large" /> Spreads
                            </button>
                            <button
                                type="button"
                                className={`wj-tool-btn${activeDrawer === 'handwriting' ? ' active' : ''}`}
                                onClick={() => {
                                    setHandwritingCaptureText('');
                                    setHandwritingRecognizedPageId(null);
                                    setHandwritingRecognitionProgress(null);
                                    setReplaceInkAfterConversion(true);
                                    setActiveDrawer((d) => (d === 'handwriting' ? '' : 'handwriting'));
                                }}
                                disabled={safePageIdx < 0}
                                title="Recognize this page's handwriting and apply a handwritten font"
                            >
                                <i className="fas fa-wand-magic-sparkles" /> Beautify
                            </button>
                            <button
                                type="button"
                                className={`wj-tool-btn${activeDrawer === 'lock' ? ' active' : ''}`}
                                onClick={() =>
                                    setActiveDrawer((d) => (d === 'lock' ? '' : 'lock'))
                                }
                            >
                                <i className={`fas ${lockHash ? 'fa-lock' : 'fa-lock-open'}`} /> Lock
                            </button>
                            {lockHash && (
                                <button
                                    type="button"
                                    className="wj-tool-btn"
                                    onClick={() => {
                                        setUnlocked(false);
                                        setActiveDrawer('');
                                    }}
                                    title="Lock journal now"
                                >
                                    <i className="fas fa-key" /> Lock Now
                                </button>
                            )}
                            <button
                                type="button"
                                className="wj-tool-btn"
                                onClick={handleExportSpread}
                                disabled={safePageIdx < 0}
                                title="Export the visible journal spread as a PDF"
                            >
                                <i className="fas fa-file-pdf" /> Export Spread
                            </button>
                            <button
                                type="button"
                                className="wj-close-btn"
                                onClick={onClose}
                                aria-label="Close journal"
                            >
                                <i className="fas fa-xmark" />
                            </button>
                        </div>
                    )}
                    {!unlocked && (
                        <button
                            type="button"
                            className="wj-close-btn"
                            onClick={onClose}
                            aria-label="Close journal"
                        >
                            <i className="fas fa-xmark" />
                        </button>
                    )}
                </header>

                {!unlocked ? (
                    <div className="wj-lock-screen">
                        <img src={activeCover.src} alt={activeCover.label} className="wj-lock-cover" />
                        <form className="wj-lock-form" onSubmit={handleUnlock}>
                            <div className="wj-lock-badge">
                                <i className="fas fa-lock" /> Private Journal
                            </div>
                            <h3>{journalMeta.title}</h3>
                            <p>Enter your password to unlock your pages and stickers.</p>
                            <input
                                type="password"
                                value={unlockInput}
                                onChange={(e) => setUnlockInput(e.target.value)}
                                placeholder="Enter password..."
                                autoFocus
                            />
                            {unlockError && <span className="wj-error">{unlockError}</span>}
                            <button type="submit" className="wj-primary-btn">
                                <i className="fas fa-unlock" /> Unlock Journal
                            </button>
                        </form>
                    </div>
                ) : (
                    <>
                        {activeDrawer === 'covers' && (
                            <div className="wj-drawer">
                                <div className="wj-drawer-head">
                                    <span>Theme-Inspired Covers &amp; Custom Upload</span>
                                    <div>
                                        <input
                                            ref={coverInputRef}
                                            type="file"
                                            accept="image/*"
                                            style={{ display: 'none' }}
                                            onChange={handleUploadCustomCover}
                                        />
                                        <button
                                            type="button"
                                            className="wj-tool-btn primary"
                                            onClick={() => coverInputRef.current?.click()}
                                        >
                                            <i className="fas fa-upload" /> Upload Own Cover
                                        </button>
                                    </div>
                                </div>
                                <div className="wj-cover-grid">
                                    {allCovers.map((c) => (
                                        <button
                                            key={c.id}
                                            type="button"
                                            className={`wj-cover-thumb${activeCover.id === c.id ? ' active' : ''}`}
                                            onClick={() => {
                                                onUpdateJournal({ ...journalData, coverId: c.id });
                                                setPageIndex(-1);
                                            }}
                                        >
                                            <img src={c.src} alt={c.label} />
                                            <span>{c.label}</span>
                                        </button>
                                    ))}
                                </div>
                                <div className="wj-cover-copy-controls">
                                    <input
                                        type="text"
                                        value={journalData.coverTitle || ''}
                                        onChange={(e) => onUpdateJournal({ ...journalData, coverTitle: e.target.value })}
                                        placeholder={`Cover title (${journalMeta.title})`}
                                    />
                                    <input
                                        type="text"
                                        value={journalData.coverSubtitle || ''}
                                        onChange={(e) => onUpdateJournal({ ...journalData, coverSubtitle: e.target.value })}
                                        placeholder="Cover subtitle (optional)"
                                    />
                                </div>
                            </div>
                        )}

                        {activeDrawer === 'stickers' && (
                            <div className="wj-drawer">
                                <div className="wj-drawer-head">
                                    <span>My Stickers ({(customStickers || []).length})</span>
                                    <div>
                                        <input
                                            ref={stickerInputRef}
                                            type="file"
                                            accept="image/*"
                                            style={{ display: 'none' }}
                                            onChange={handleUploadCustomSticker}
                                        />
                                        <button
                                            type="button"
                                            className="wj-tool-btn primary"
                                            onClick={() => stickerInputRef.current?.click()}
                                        >
                                            <i className="fas fa-plus" /> Add Own Sticker
                                        </button>
                                    </div>
                                </div>

                                <div className="wj-sticker-tray">
                                    {(customStickers || []).length === 0 ? (
                                        <small className="wj-empty-stickers">
                                            No stickers yet. Click <strong>Add Own Sticker</strong> to upload your own image sticker.
                                        </small>
                                    ) : (
                                        customStickers.map((stk) => (
                                            <button
                                                key={stk.id}
                                                type="button"
                                                className="wj-sticker-choice img"
                                                onClick={() => handlePlaceSticker(stk)}
                                            >
                                                <img src={stk.src} alt={stk.text} />
                                            </button>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}

                        {activeDrawer === 'templates' && (
                            <div className="wj-drawer">
                                <div className="wj-drawer-head"><span>Two-Page Spread Templates</span></div>
                                <div className="wj-template-grid">
                                    <button type="button" onClick={() => applySpreadTemplate('reflection')}><i className="fas fa-heart" /> Reflection</button>
                                    <button type="button" onClick={() => applySpreadTemplate('gratitude')}><i className="fas fa-sun" /> Gratitude</button>
                                    <button type="button" onClick={() => applySpreadTemplate('vision')}><i className="fas fa-star" /> Vision</button>
                                </div>
                            </div>
                        )}

                        {activeDrawer === 'lock' && (
                            <form className="wj-drawer wj-lock-drawer" onSubmit={handleSavePassword}>
                                <div className="wj-drawer-head">
                                    <span>
                                        {lockHash ? 'Change or Remove Password' : 'Protect This Journal with a Password'}
                                    </span>
                                </div>
                                <div className="wj-lock-fields">
                                    {lockHash && (
                                        <input
                                            type="password"
                                            value={curPw}
                                            onChange={(e) => setCurPw(e.target.value)}
                                            placeholder="Current password"
                                        />
                                    )}
                                    <input
                                        type="password"
                                        value={newPw}
                                        onChange={(e) => setNewPw(e.target.value)}
                                        placeholder="New password (min 4 chars)"
                                    />
                                    <input
                                        type="password"
                                        value={confirmPw}
                                        onChange={(e) => setConfirmPw(e.target.value)}
                                        placeholder="Confirm new password"
                                    />
                                    <button type="submit" className="wj-primary-btn">
                                        {lockHash ? 'Update Password' : 'Set Password'}
                                    </button>
                                    {lockHash && (
                                        <button
                                            type="button"
                                            className="wj-tool-btn danger"
                                            onClick={handleRemovePassword}
                                        >
                                            Remove Lock
                                        </button>
                                    )}
                                </div>
                                {lockMsg && <span className="wj-error">{lockMsg}</span>}
                            </form>
                        )}

                        {activeDrawer === 'handwriting' && (
                            <div className="wj-drawer wj-handwriting-drawer">
                                <p>
                                    {toolbarPage?.inkDataUrl
                                        ? 'Recognize the ink already on this page, review the result, then apply a handwritten font. Recognition runs on this device and your journal is not uploaded.'
                                        : 'Choose a handwritten font to restyle the editable text on this page.'}
                                </p>
                                {toolbarPage?.inkDataUrl && (
                                    <p>
                                        First use downloads about 64 MB of model weights plus browser
                                        runtime assets. Recognition may take a while and need corrections.
                                    </p>
                                )}
                                <div className="wj-handwriting-controls">
                                    <select
                                        value={handwritingFont}
                                        onChange={(e) => setHandwritingFont(e.target.value)}
                                        aria-label="Handwritten font"
                                    >
                                        {JOURNAL_FONTS.filter((font) =>
                                            ['Caveat', 'Dancing Script', 'Shantell Sans', 'Kalam', 'Patrick Hand', 'Gaegu', 'Gloria Hallelujah'].includes(font.id)
                                        ).map((font) => (
                                            <option key={font.id} value={font.id}>
                                                {font.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                {toolbarPage?.inkDataUrl && (
                                    <button
                                        type="button"
                                        className="wj-tool-btn"
                                        disabled={handwritingRecognitionLoading}
                                        onClick={recognizeJournalHandwriting}
                                    >
                                        <i className={`fas ${handwritingRecognitionLoading ? 'fa-spinner fa-spin' : 'fa-eye'}`} />
                                        {' '}{handwritingRecognitionLoading ? 'Recognizing handwriting…' : 'Recognize existing ink'}
                                    </button>
                                )}
                                {handwritingRecognitionLoading && (
                                    <p role="status" aria-live="polite">
                                        {handwritingRecognitionProgress?.status || 'Preparing on-device model'}
                                        {Number.isFinite(handwritingRecognitionProgress?.progress)
                                            ? ` · ${Math.round(handwritingRecognitionProgress.progress)}%`
                                            : ''}
                                        {handwritingRecognitionProgress?.lineCount > 1
                                            ? ` · line ${handwritingRecognitionProgress.line}/${handwritingRecognitionProgress.lineCount}`
                                            : ''}
                                    </p>
                                )}
                                {toolbarPage?.inkDataUrl && recognizedHandwritingText && (
                                    <div className="wj-handwriting-controls">
                                        <label htmlFor="journal-handwriting-preview">
                                            Review and correct recognized text before applying.
                                        </label>
                                        <textarea
                                            id="journal-handwriting-preview"
                                            value={recognizedHandwritingText}
                                            onChange={(e) => setHandwritingCaptureText(e.target.value)}
                                            aria-label="Recognized handwriting preview"
                                            style={{
                                                fontFamily:
                                                    JOURNAL_FONTS.find((font) => font.id === handwritingFont)?.family ||
                                                    'Patrick Hand, cursive',
                                            }}
                                        />
                                    </div>
                                )}
                                <div className="wj-handwriting-actions">
                                    {toolbarPage?.inkDataUrl && recognizedHandwritingText && (
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={replaceInkAfterConversion}
                                                onChange={(e) =>
                                                    setReplaceInkAfterConversion(e.target.checked)
                                                }
                                            />
                                            Replace this page's ink after adding text
                                        </label>
                                    )}
                                    <button
                                        type="button"
                                        className="wj-primary-btn"
                                        disabled={
                                            handwritingRecognitionLoading ||
                                            (Boolean(toolbarPage?.inkDataUrl) && !recognizedHandwritingText.trim())
                                        }
                                        onClick={addHandwritingAsFontText}
                                    >
                                        <i className="fas fa-wand-magic-sparkles" />
                                        {' '}{toolbarPage?.inkDataUrl ? 'Apply recognized handwriting' : 'Apply font to page'}
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="wj-stage" ref={stageRef}>
                            <div className="wj-book-spread" style={{ position: 'relative' }}>
                                {safePageIdx < 0 ? (
                                    <div
                                        className="wj-cover-view"
                                        onClick={() => showSpread(0)}
                                    >
                                        <div className="wj-cover-card">
                                            <img src={activeCover.src} alt={activeCover.label} />
                                            {(activeCover.custom || journalData.coverTitle || journalData.coverSubtitle) && (
                                                <div className="wj-cover-custom-caption">
                                                    <h3>{journalData.coverTitle || journalMeta.title}</h3>
                                                    <p>{journalData.coverSubtitle || journalMeta.subtitle}</p>
                                                </div>
                                            )}
                                            <button type="button" className="wj-open-book-btn">
                                                Open Journal <i className="fas fa-book-open" />
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="wj-page-editor-wrap">
                                        <div className="wj-format-bar">
                                            <select
                                                value={toolbarPage?.fontFamily || 'Caveat'}
                                                onChange={(e) =>
                                                    updateToolbarPage({ fontFamily: e.target.value })
                                                }
                                                aria-label="Journal font"
                                            >
                                                {JOURNAL_FONTS.map((f) => (
                                                    <option key={f.id} value={f.id}>
                                                        {f.label}
                                                    </option>
                                                ))}
                                            </select>
                                            <label className="wj-paper-color" title="Custom page color">
                                                <input
                                                    type="color"
                                                    value={toolbarPage?.paperColor || '#fdf8ee'}
                                                    onChange={(e) => updateToolbarPage({ paperColor: e.target.value })}
                                                    aria-label="Custom page color"
                                                />
                                                <i className="fas fa-fill-drip" />
                                            </label>

                                            <select
                                                value={toolbarPage?.paperStyle || 'lined'}
                                                onChange={(e) =>
                                                    updateToolbarPage({ paperStyle: e.target.value })
                                                }
                                                aria-label="Paper style"
                                            >
                                                {PAPER_STYLES.map((p) => (
                                                    <option key={p.id} value={p.id}>
                                                        {p.label} paper
                                                    </option>
                                                ))}
                                            </select>

                                            <div className="wj-ink-row" title="Ink color">
                                                {INK_COLORS.map((c) => (
                                                    <button
                                                        key={c}
                                                        type="button"
                                                        className={`wj-ink-dot${toolbarPage?.inkColor === c ? ' active' : ''}`}
                                                        style={{ background: c }}
                                                        onClick={() => updateToolbarPage({ inkColor: c })}
                                                    />
                                                ))}
                                                <label className="wj-custom-ink" title="Choose a custom ink color">
                                                    <input
                                                        type="color"
                                                        value={toolbarPage?.inkColor || '#2b1e16'}
                                                        onChange={(e) => updateToolbarPage({ inkColor: e.target.value })}
                                                        aria-label="Custom ink color"
                                                    />
                                                    <i className="fas fa-eye-dropper" />
                                                </label>
                                            </div>

                                            <button
                                                type="button"
                                                className="wj-tool-btn"
                                                onClick={() =>
                                                    updateToolbarPage({
                                                        fontSize: Math.max(
                                                            14,
                                                            (toolbarPage?.fontSize || 20) - 2
                                                        ),
                                                    })
                                                }
                                                title="Smaller text"
                                            >
                                                A−
                                            </button>
                                            <button
                                                type="button"
                                                className="wj-tool-btn"
                                                onClick={() =>
                                                    updateToolbarPage({
                                                        fontSize: Math.min(
                                                            32,
                                                            (toolbarPage?.fontSize || 20) + 2
                                                        ),
                                                    })
                                                }
                                                title="Larger text"
                                            >
                                                A+
                                            </button>

                                            <button
                                                type="button"
                                                className="wj-tool-btn"
                                                onClick={handleInsertPrompt}
                                                title="Insert a writing prompt"
                                            >
                                                <i className="fas fa-wand-magic-sparkles" /> Prompt
                                            </button>
                                            <button
                                                type="button"
                                                className={`wj-tool-btn${inkMode === 'pen' ? ' active' : ''}`}
                                                onClick={() =>
                                                    setInkMode((mode) => (mode === 'pen' ? 'off' : 'pen'))
                                                }
                                                title="Write on the page with a pen or stylus"
                                                aria-pressed={inkMode === 'pen'}
                                            >
                                                <i className="fas fa-pen-nib" /> Ink
                                            </button>
                                            <button
                                                type="button"
                                                className={`wj-tool-btn${inkMode === 'eraser' ? ' active' : ''}`}
                                                onClick={() =>
                                                    setInkMode((mode) => (mode === 'eraser' ? 'off' : 'eraser'))
                                                }
                                                title="Erase handwritten ink"
                                                aria-pressed={inkMode === 'eraser'}
                                            >
                                                <i className="fas fa-eraser" /> Eraser
                                            </button>
                                            <input
                                                type="range"
                                                min="1"
                                                max="12"
                                                value={inkSize}
                                                onChange={(e) => setInkSize(Number(e.target.value))}
                                                aria-label="Ink thickness"
                                                title="Ink thickness"
                                            />
                                            <button
                                                type="button"
                                                className={`wj-tool-btn${stylusOnly ? ' active' : ''}`}
                                                onClick={() => setStylusOnly((only) => !only)}
                                                title="Ignore finger touches while drawing"
                                                aria-pressed={stylusOnly}
                                            >
                                                <i className="fas fa-hand" /> {stylusOnly ? 'Pencil Only' : 'Touch + Pen'}
                                            </button>
                                            <button
                                                type="button"
                                                className="wj-tool-btn"
                                                onClick={() => applyInkHistory()}
                                                disabled={!toolbarInkHistory.undo.length}
                                                title="Undo handwriting"
                                            >
                                                <i className="fas fa-undo" />
                                            </button>
                                            <button
                                                type="button"
                                                className="wj-tool-btn"
                                                onClick={() => applyInkHistory(true)}
                                                disabled={!toolbarInkHistory.redo.length}
                                                title="Redo handwriting"
                                            >
                                                <i className="fas fa-redo" />
                                            </button>
                                            <button
                                                type="button"
                                                className="wj-tool-btn"
                                                onClick={clearPageInk}
                                                disabled={!toolbarPage?.inkDataUrl}
                                                title="Clear handwriting on this page"
                                            >
                                                <i className="fas fa-broom" />
                                            </button>
                                            <button
                                                type="button"
                                                className="wj-tool-btn danger"
                                                onClick={handleDeleteCurrentPage}
                                                title="Delete or clear page"
                                            >
                                                <i className="fas fa-trash" />
                                            </button>
                                        </div>

                                        <div className="wj-pages-spread" ref={spreadRef}>
                                        <div
                                            ref={pageRef}
                                            className={`wj-paper paper-${currentPage?.paperStyle || 'lined'}`}
                                            style={{ backgroundColor: currentPage?.paperColor || '#fdf8ee' }}
                                            onClick={() => {
                                                setActivePageIndex(safePageIdx);
                                                if (!justDraggedRef.current) {
                                                    setSelectedStickerId(null);
                                                }
                                            }}
                                        >
                                            <div className="wj-paper-spine" />
                                            <div className="wj-paper-head">
                                                <input
                                                    type="text"
                                                    className="wj-page-title-input"
                                                    value={currentPage?.title || ''}
                                                    onChange={(e) =>
                                                        updateCurrentPage({ title: e.target.value })
                                                    }
                                                    style={{
                                                        fontFamily: activeFont.family,
                                                        color: currentPage?.inkColor || '#2b1e16',
                                                    }}
                                                    placeholder="Entry title..."
                                                />
                                                <span className="wj-page-date">
                                                    {currentPage?.date}
                                                </span>
                                            </div>

                                            <textarea
                                                className="wj-page-textarea"
                                                value={currentPage?.content || ''}
                                                onChange={(e) =>
                                                    updateCurrentPage({ content: e.target.value })
                                                }
                                                style={{
                                                    fontFamily: activeFont.family,
                                                    fontSize: `${currentPage?.fontSize || 20}px`,
                                                    color: currentPage?.inkColor || '#2b1e16',
                                                }}
                                                placeholder="Write your affirmations, gratitude, or reflections here... (drag stickers anywhere on the page!)"
                                                onPointerDown={(e) => {
                                                    if (e.pointerType === 'pen' && inkMode === 'off') {
                                                        handleInkPointerDown(e, safePageIdx, true);
                                                    }
                                                }}
                                                onPointerMove={(e) => handleInkPointerMove(e, safePageIdx)}
                                                onPointerUp={handleInkPointerUp}
                                                onPointerCancel={handleInkPointerUp}
                                            />
                                            <canvas
                                                ref={inkCanvasRef}
                                                className={`wj-ink-canvas${inkMode !== 'off' ? ' active' : ''}`}
                                                aria-label="Journal handwriting layer"
                                                onPointerDown={(e) => handleInkPointerDown(e, safePageIdx)}
                                                onPointerMove={(e) => handleInkPointerMove(e, safePageIdx)}
                                                onPointerUp={handleInkPointerUp}
                                                onPointerCancel={handleInkPointerUp}
                                            />

                                            {renderStickerLayer(currentPage, safePageIdx)}
                                        </div>
                                        <div
                                            ref={pairedPageRef}
                                            className={`wj-paper wj-paper-preview paper-${pairedPage?.paperStyle || currentPage?.paperStyle || 'lined'}`}
                                            style={{ backgroundColor: pairedPage?.paperColor || '#fdf8ee' }}
                                            aria-label={pairedPage ? `Page ${safePageIdx + 2}` : 'Blank facing page'}
                                            onClick={() => activatePage(safePageIdx + 1)}
                                        >
                                            <div className="wj-paper-spine" />
                                            {pairedPage ? (
                                                <>
                                                    <div className="wj-paper-head">
                                                        <input
                                                            type="text"
                                                            className="wj-page-title-input"
                                                            value={pairedPage.title || ''}
                                                            onChange={(e) => updatePairedPage({ title: e.target.value })}
                                                            style={{
                                                                fontFamily:
                                                                    JOURNAL_FONTS.find((f) => f.id === pairedPage.fontFamily)?.family ||
                                                                    'Caveat, cursive',
                                                                color: pairedPage.inkColor || '#2b1e16',
                                                            }}
                                                            placeholder="Entry title..."
                                                        />
                                                        <span className="wj-page-date">{pairedPage.date}</span>
                                                    </div>
                                                    <div className="wj-facing-page-tools" onClick={(e) => e.stopPropagation()}>
                                                        <select value={pairedPage.fontFamily || 'Caveat'} onChange={(e) => updatePairedPage({ fontFamily: e.target.value })} aria-label="Facing-page font">
                                                            {JOURNAL_FONTS.map((font) => <option key={font.id} value={font.id}>{font.label}</option>)}
                                                        </select>
                                                        <input type="color" value={pairedPage.inkColor || '#2b1e16'} onChange={(e) => updatePairedPage({ inkColor: e.target.value })} aria-label="Facing-page ink color" />
                                                        <input type="color" value={pairedPage.paperColor || '#fdf8ee'} onChange={(e) => updatePairedPage({ paperColor: e.target.value })} aria-label="Facing-page paper color" />
                                                    </div>
                                                    <textarea
                                                        className="wj-page-textarea wj-page-preview-content"
                                                        value={pairedPage.content || ''}
                                                        onChange={(e) => updatePairedPage({ content: e.target.value })}
                                                        style={{
                                                            fontFamily:
                                                                JOURNAL_FONTS.find((f) => f.id === pairedPage.fontFamily)?.family ||
                                                                'Caveat, cursive',
                                                            fontSize: `${pairedPage.fontSize || 20}px`,
                                                            color: pairedPage.inkColor || '#2b1e16',
                                                        }}
                                                        placeholder="Write your next entry here..."
                                                        onPointerDown={(e) => {
                                                            if (e.pointerType === 'pen' && inkMode === 'off') {
                                                                handleInkPointerDown(e, safePageIdx + 1, true);
                                                            }
                                                        }}
                                                        onPointerMove={(e) => handleInkPointerMove(e, safePageIdx + 1)}
                                                        onPointerUp={handleInkPointerUp}
                                                        onPointerCancel={handleInkPointerUp}
                                                    />
                                                    <canvas
                                                        ref={pairedInkCanvasRef}
                                                        className={`wj-ink-canvas${inkMode !== 'off' ? ' active' : ''}`}
                                                        aria-label="Facing journal page handwriting layer"
                                                        onPointerDown={(e) => handleInkPointerDown(e, safePageIdx + 1)}
                                                        onPointerMove={(e) => handleInkPointerMove(e, safePageIdx + 1)}
                                                        onPointerUp={handleInkPointerUp}
                                                        onPointerCancel={handleInkPointerUp}
                                                    />
                                                    {renderStickerLayer(pairedPage, safePageIdx + 1)}
                                                </>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="wj-blank-facing-page"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        activatePage(safePageIdx + 1);
                                                    }}
                                                >
                                                    Start your next entry
                                                </button>
                                            )}
                                        </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <footer className="wj-footer">
                            <button
                                type="button"
                                className="wj-tool-btn"
                                disabled={pageIndex < 0}
                                onClick={() => showSpread(safePageIdx <= 1 ? -1 : safePageIdx - 2)}
                            >
                                <i className="fas fa-chevron-left" />{' '}
                                {pageIndex === 0 ? 'Cover' : 'Prev Page'}
                            </button>

                            <button
                                type="button"
                                className="wj-primary-btn"
                                onClick={handleAddPage}
                            >
                                <i className="fas fa-plus" /> New Page
                            </button>
                            <button
                                type="button"
                                className="wj-tool-btn"
                                disabled={safePageIdx < 0}
                                onClick={handleDuplicatePage}
                            >
                                <i className="fas fa-copy" /> Duplicate Page
                            </button>

                            <button
                                type="button"
                                className="wj-tool-btn"
                                disabled={safePageIdx < 0 || safePageIdx + 2 >= pages.length}
                                onClick={() => showSpread(safePageIdx + 2)}
                            >
                                Next Page <i className="fas fa-chevron-right" />
                            </button>
                        </footer>
                    </>
                )}
            </div>
        </div>,
        document.body
    );
}

export default function WellnessJournals() {
    const { profile, updateProfile, showToast } = useCafe();
    const [openJournalId, setOpenJournalId] = useState(null); // null | 'manifestation' | 'mental-wellness'
    const [editingChoice, setEditingChoice] = useState(false);
    const [createJournalOpen, setCreateJournalOpen] = useState(false);
    const [customJournalTitle, setCustomJournalTitle] = useState('');

    const selectedList = useMemo(() => {
        if (Array.isArray(profile.selectedWellnessJournals)) {
            return profile.selectedWellnessJournals;
        }
        if (profile.enableWellnessJournals === 'yes') {
            return ['manifestation', 'mental-wellness'];
        }
        if (profile.enableWellnessJournals === 'no') {
            return [];
        }
        return null; // Not answered yet
    }, [profile.selectedWellnessJournals, profile.enableWellnessJournals]);

    const journals = profile.wellnessJournals || {};
    const journalLocks = profile.journalLocks || {};
    const customCovers = profile.customJournalCovers || [];
    const customStickers = profile.customJournalStickers || [];
    const customJournals = Array.isArray(profile.customWellnessJournals)
        ? profile.customWellnessJournals
        : [];

    const chooseJournals = (list) => {
        updateProfile({
            selectedWellnessJournals: list,
            enableWellnessJournals: list.length > 0 ? 'yes' : 'no',
        });
        setEditingChoice(false);
    };

    const createCustomJournal = (event) => {
        event.preventDefault();
        const title = customJournalTitle.trim();
        if (!title) return;
        const id = `journal-${Date.now()}`;
        const customJournal = {
            id,
            title,
            subtitle: 'Your personal journal',
            icon: 'fas fa-book-open',
            defaultCover: JOURNAL_COVERS[0],
            folder: 'Personal',
        };
        const selectedJournals = [...new Set([...(selectedList || []), id])];
        updateProfile({
            customWellnessJournals: [
                ...customJournals,
                customJournal,
            ],
            selectedWellnessJournals: selectedJournals,
            enableWellnessJournals: 'yes',
        });
        setCustomJournalTitle('');
        setCreateJournalOpen(false);
        setOpenJournalId(id);
        showToast('Journal created', `${title} is ready for your entries.`, 'success');
    };

    if (
        (selectedList === null || selectedList.length === 0 || editingChoice) &&
        !createJournalOpen
    ) {
        return (
            <section className="wj-section shell-card">
                <div className="wj-optin-card">
                    <div>
                        <h2>
                            <i className="fas fa-book-open" /> Manifestation &amp; Mental Wellness Journals
                        </h2>
                        <p>
                            Would you like to add a private <strong>Manifestation Journal</strong>,{' '}
                            <strong>Mental Wellness Journal</strong>, or both (with password lock,
                            A4 pages, and realistic page-flip animation)?
                        </p>
                    </div>
                    <div className="wj-optin-actions">
                        <button
                            type="button"
                            className="wj-primary-btn"
                            onClick={() => chooseJournals(['manifestation', 'mental-wellness'])}
                        >
                            <i className="fas fa-check-double" /> Both Journals
                        </button>
                        <button
                            type="button"
                            className="wj-tool-btn"
                            onClick={() => chooseJournals(['manifestation'])}
                        >
                            Manifestation Only
                        </button>
                        <button
                            type="button"
                            className="wj-tool-btn"
                            onClick={() => chooseJournals(['mental-wellness'])}
                        >
                            Mental Wellness Only
                        </button>
                        <button
                            type="button"
                            className="wj-tool-btn"
                            onClick={() => chooseJournals([])}
                        >
                            {selectedList?.length === 0 ? 'Keep Hidden' : 'No thanks'}
                        </button>
                        <button
                            type="button"
                            className="wj-primary-btn"
                            onClick={() => setCreateJournalOpen(true)}
                        >
                            <i className="fas fa-plus" /> Create a personal journal
                        </button>
                    </div>
                </div>
            </section>
        );
    }

    const allCards = [
        {
            id: 'manifestation',
            title: 'Manifestation Journal',
            subtitle: 'Dream · Visualize · Achieve in Harmony',
            icon: 'fas fa-wand-magic-sparkles',
            defaultCover: JOURNAL_COVERS[0],
        },
        {
            id: 'mental-wellness',
            title: 'Mental Wellness Journal',
            subtitle: 'Reflect · Release · Heal',
            icon: 'fas fa-book-heart',
            defaultCover: MENTAL_WELLNESS_COVERS[0],
        },
        ...customJournals.map((journal) => ({
            ...journal,
            defaultCover: journal.defaultCover || JOURNAL_COVERS[0],
        })),
    ];
    const cards = allCards.filter((c) => (selectedList || []).includes(c.id));

    const activeCard = cards.find((c) => c.id === openJournalId) || null;

    const getCoverFor = (card) => {
        const coverId = journals[card.id]?.coverId;
        const pool =
            card.id === 'mental-wellness'
                ? MENTAL_WELLNESS_COVERS
                : [card.defaultCover || JOURNAL_COVERS[0]];
        return (
            [...pool, ...customCovers].find((c) => c.id === coverId) ||
            card.defaultCover
        );
    };

    return (
        <section className="wj-section shell-card">
            <div className="wj-section-head">
                <div className="wj-section-head-row">
                    <div>
                        <h2>
                            <i className="fas fa-book-open" />{' '}
                            {cards.length === 1 ? cards[0].title : 'Manifestation & Mental Wellness Journals'}
                        </h2>
                        <p>
                            Private password-lockable A4 journal{cards.length === 1 ? '' : 's'} with
                            realistic page-flip, fancy fonts, and custom stickers.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="wj-tool-btn"
                        onClick={() => setEditingChoice(true)}
                    >
                        <i className="fas fa-sliders" /> Customize
                    </button>
                    <button
                        type="button"
                        className="wj-primary-btn"
                        onClick={() => setCreateJournalOpen(true)}
                    >
                        <i className="fas fa-plus" /> New Journal
                    </button>
                </div>
            </div>

            <div className={`wj-cards-grid${cards.length === 1 ? ' single' : ''}`}>
                {cards.map((card) => {
                    const cover = getCoverFor(card);
                    const pageCount = journals[card.id]?.pages?.length || 1;
                    const isLocked = Boolean(journalLocks[card.id]);
                    return (
                        <div
                            key={card.id}
                            className="wj-journal-card"
                            onClick={() => setOpenJournalId(card.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setOpenJournalId(card.id);
                                }
                            }}
                        >
                            <div className="wj-journal-cover-mini">
                                <img src={cover.src} alt={card.title} />
                                {isLocked && (
                                    <span className="wj-card-lock-pill">
                                        <i className="fas fa-lock" /> Locked
                                    </span>
                                )}
                            </div>
                            <div className="wj-journal-card-info">
                                <h3>{card.title}</h3>
                                <p>{card.subtitle}</p>
                                <div className="wj-card-foot">
                                    <span>
                                        {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                                    </span>
                                    <span className="wj-open-pill">
                                        Open Book <i className="fas fa-arrow-right" />
                                    </span>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {createJournalOpen && (
                <div
                    className="wj-create-overlay"
                    onClick={() => setCreateJournalOpen(false)}
                >
                    <form
                        className="wj-create-card"
                        onClick={(event) => event.stopPropagation()}
                        onSubmit={createCustomJournal}
                    >
                        <h3>Create a personal journal</h3>
                        <label htmlFor="custom-journal-title">Journal name</label>
                        <input
                            id="custom-journal-title"
                            value={customJournalTitle}
                            onChange={(event) => setCustomJournalTitle(event.target.value)}
                            maxLength={60}
                            autoFocus
                            required
                        />
                        <div className="wj-create-actions">
                            <button
                                type="button"
                                className="wj-tool-btn"
                                onClick={() => setCreateJournalOpen(false)}
                            >
                                Cancel
                            </button>
                            <button type="submit" className="wj-primary-btn">
                                Create Journal
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {activeCard && (
                <JournalBookModal
                    journalId={activeCard.id}
                    journalMeta={activeCard}
                    journalData={journals[activeCard.id] || {}}
                    lockHash={journalLocks[activeCard.id] || ''}
                    customCovers={customCovers}
                    customStickers={customStickers}
                    onUpdateJournal={(nextData) =>
                        updateProfile({
                            wellnessJournals: {
                                ...journals,
                                [activeCard.id]: nextData,
                            },
                        })
                    }
                    onUpdateLock={(nextHash) =>
                        updateProfile({
                            journalLocks: {
                                ...journalLocks,
                                [activeCard.id]: nextHash,
                            },
                        })
                    }
                    onAddCustomCover={(cover) =>
                        updateProfile({ customJournalCovers: [...customCovers, cover].slice(-12) })
                    }
                    onAddCustomSticker={(stk) =>
                        updateProfile({
                            customJournalStickers: [...customStickers, stk].slice(-24),
                        })
                    }
                    onClose={() => setOpenJournalId(null)}
                    showToast={showToast}
                />
            )}
        </section>
    );
}
