import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const HIGHLIGHT_COLORS = ['#ffe066', '#ff99c8', '#a0f0a8', '#8ad8ff', '#ffbe7b'];
const PEN_COLORS = ['#1d2939', '#c92a2a', '#1864ab', '#2b8a3e', '#6741d9'];
const HIGHLIGHT_OPACITY = 0.2;
const EMPTY_ANNOTATIONS = [];
const TABLET_MEDIA_QUERY = '(max-width: 1024px), (pointer: coarse)';

function pointSegmentDistance(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function segmentsIntersect(a, b, c, d) {
    const cross = (p1, p2, p3) =>
        (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
    const onSegment = (p1, p2, p) =>
        p.x >= Math.min(p1.x, p2.x) && p.x <= Math.max(p1.x, p2.x) &&
        p.y >= Math.min(p1.y, p2.y) && p.y <= Math.max(p1.y, p2.y);
    const abC = cross(a, b, c);
    const abD = cross(a, b, d);
    const cdA = cross(c, d, a);
    const cdB = cross(c, d, b);
    if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
        ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
    return (abC === 0 && onSegment(a, b, c)) ||
        (abD === 0 && onSegment(a, b, d)) ||
        (cdA === 0 && onSegment(c, d, a)) ||
        (cdB === 0 && onSegment(c, d, b));
}

function annotationStrokeWidth(stroke) {
    if (stroke.tool === 'highlight') return Math.max(14, stroke.size * 4);
    if (stroke.tool === 'pixel-eraser') return Math.max(8, stroke.size * 4);
    return stroke.size;
}

function drawAnnotationStrokes(ctx, width, height, annotationStrokes) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const erasedStrokeIds = new Set(
        (annotationStrokes || [])
            .filter((stroke) => stroke.tool === 'stroke-eraser')
            .flatMap((stroke) => stroke.eraseIds || [])
    );
    for (const stroke of annotationStrokes || []) {
        if (stroke.tool === 'stroke-eraser' || erasedStrokeIds.has(stroke.id)) continue;
        if (!stroke.pts || stroke.pts.length === 0) continue;
        ctx.save();
        ctx.globalCompositeOperation = stroke.tool === 'pixel-eraser' ? 'destination-out' : 'source-over';
        ctx.lineCap = stroke.tool === 'highlight' ? 'square' : 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = stroke.tool === 'pixel-eraser' ? '#000' : stroke.color;
        ctx.globalAlpha = stroke.tool === 'highlight' ? HIGHLIGHT_OPACITY : 1;
        ctx.lineWidth = annotationStrokeWidth(stroke);
        ctx.beginPath();
        ctx.moveTo(stroke.pts[0].x * width, stroke.pts[0].y * height);
        for (let i = 1; i < stroke.pts.length; i += 1) {
            ctx.lineTo(stroke.pts[i].x * width, stroke.pts[i].y * height);
        }
        ctx.stroke();
        ctx.restore();
    }
}

function strokeTouchesEraser(stroke, eraserPoints, canvasWidth, canvasHeight, eraserWidth) {
    const points = (stroke.pts || []).map((point) => ({
        x: point.x * canvasWidth,
        y: point.y * canvasHeight,
    }));
    if (points.length === 0 || eraserPoints.length === 0) return false;
    const path = eraserPoints.map((point) => ({
        x: point.x * canvasWidth,
        y: point.y * canvasHeight,
    }));
    const radius = (annotationStrokeWidth(stroke) + eraserWidth) / 2;
    const bounds = (items) => items.reduce(
        (result, point) => ({
            left: Math.min(result.left, point.x),
            right: Math.max(result.right, point.x),
            top: Math.min(result.top, point.y),
            bottom: Math.max(result.bottom, point.y),
        }),
        { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
    );
    const strokeBounds = bounds(points);
    const eraserBounds = bounds(path);
    if (
        strokeBounds.right + radius < eraserBounds.left ||
        eraserBounds.right + radius < strokeBounds.left ||
        strokeBounds.bottom + radius < eraserBounds.top ||
        eraserBounds.bottom + radius < strokeBounds.top
    ) return false;

    const strokeSegments = points.length === 1 ? [[points[0], points[0]]] : points.slice(1).map((point, index) => [points[index], point]);
    const eraserSegments = path.length === 1 ? [[path[0], path[0]]] : path.slice(1).map((point, index) => [path[index], point]);
    for (const [a, b] of strokeSegments) {
        for (const [c, d] of eraserSegments) {
            if (
                segmentsIntersect(a, b, c, d) ||
                pointSegmentDistance(a, c, d) <= radius ||
                pointSegmentDistance(b, c, d) <= radius ||
                pointSegmentDistance(c, a, b) <= radius ||
                pointSegmentDistance(d, a, b) <= radius
            ) return true;
        }
    }
    return false;
}

const PdfPageCanvas = memo(function PdfPageCanvas({
    pdfDoc,
    pageNumber,
    zoom,
    isTabletViewport,
    tool,
    color,
    strokeSize,
    strokes,
    textNotes,
    onAddStroke,
    onAddTextNote,
    onUpdateTextNote,
    onDeleteTextNote,
}) {
    const pageWrapRef = useRef(null);
    const bgCanvasRef = useRef(null);
    const drawCanvasRef = useRef(null);
    const drawingRef = useRef(false);
    const activePtsRef = useRef([]);
    const strokesRef = useRef(strokes);
    const renderedStrokesRef = useRef(strokes);
    const [dims, setDims] = useState({ width: 560, height: 792 });
    const [nearViewport, setNearViewport] = useState(() =>
        !('IntersectionObserver' in window)
    );

    useEffect(() => {
        const pageElement = pageWrapRef.current;
        if (!pageElement) return undefined;
        if (!('IntersectionObserver' in window)) return undefined;
        const observer = new IntersectionObserver(
            ([entry]) => setNearViewport(entry.isIntersecting),
            {
                root: pageElement.closest('.pdf-annot-modal-scroll'),
                rootMargin: '900px 0px',
            }
        );
        observer.observe(pageElement);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        let cancelled = false;
        let renderTask = null;
        async function renderPage() {
            if (!pdfDoc || !nearViewport || !bgCanvasRef.current) return;
            const page = await pdfDoc.getPage(pageNumber);
            if (cancelled) return;
            const viewport = page.getViewport({ scale: (isTabletViewport ? 1.15 : 1.45) * zoom });
            const outputScale = Math.min(window.devicePixelRatio || 1, isTabletViewport ? 1.25 : 2);
            const canvas = bgCanvasRef.current;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            const w = Math.max(1, Math.round(viewport.width));
            const h = Math.max(1, Math.round(viewport.height));
            canvas.width = Math.round(w * outputScale);
            canvas.height = Math.round(h * outputScale);
            setDims({ width: w, height: h });

            ctx.save();
            ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            renderTask = page.render({ canvasContext: ctx, viewport });
            await renderTask.promise;
            ctx.restore();
        }
        renderPage().catch(() => {});
        return () => {
            cancelled = true;
            try {
                renderTask?.cancel?.();
            } catch {
                // ignore
            }
        };
    }, [isTabletViewport, nearViewport, pdfDoc, pageNumber, zoom]);

    const redrawAnnotations = useCallback((annotationStrokes) => {
        const canvas = drawCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        drawAnnotationStrokes(ctx, canvas.width, canvas.height, annotationStrokes);
    }, []);

    useEffect(() => {
        strokesRef.current = strokes;
    }, [strokes]);

    useEffect(() => {
        const canvas = drawCanvasRef.current;
        if (!canvas) return;
        canvas.width = dims.width;
        canvas.height = dims.height;
        redrawAnnotations(strokesRef.current);
    }, [dims, redrawAnnotations]);

    useEffect(() => {
        const previousStrokes = renderedStrokesRef.current;
        renderedStrokesRef.current = strokes;
        const appendedStroke = strokes.length === previousStrokes.length + 1 &&
            previousStrokes.every((stroke, index) => stroke.id === strokes[index].id);
        if (appendedStroke && strokes[strokes.length - 1]?.tool !== 'stroke-eraser') return;
        redrawAnnotations(strokes);
    }, [redrawAnnotations, strokes]);

    const getRelPt = (e) => {
        const rect = drawCanvasRef.current.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) / Math.max(1, rect.width),
            y: (e.clientY - rect.top) / Math.max(1, rect.height),
        };
    };

    const handlePointerDown = (e) => {
        if (tool === 'scroll') return;
        if (e.pointerType === 'touch') return;
        if (tool === 'text') {
            const pt = getRelPt(e);
            onAddTextNote(pageNumber, {
                id: `pdf-txt-${Date.now()}`,
                x: Math.round(pt.x * 100),
                y: Math.round(pt.y * 100),
                text: 'Note...',
                color,
            });
            return;
        }
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drawingRef.current = true;
        activePtsRef.current = [getRelPt(e)];
    };

    const handlePointerMove = (e) => {
        if (!drawingRef.current || !drawCanvasRef.current) return;
        e.preventDefault();
        const pts = activePtsRef.current;
        // Use the stylus samples collected between browser events when available.
        // This keeps fast Pencil strokes continuous without waiting for another frame.
        const coalescedEvents = e.getCoalescedEvents?.() || [];
        const samples = coalescedEvents.length ? coalescedEvents : [e];

        if (tool === 'stroke-eraser') return;

        const canvas = drawCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const rect = canvas.getBoundingClientRect();
        ctx.save();
        const isPixelEraser = tool === 'pixel-eraser';
        ctx.globalCompositeOperation = isPixelEraser ? 'destination-out' : 'source-over';
        ctx.lineCap = tool === 'highlight' ? 'square' : 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = isPixelEraser ? '#000' : color;
        ctx.globalAlpha = tool === 'highlight' ? HIGHLIGHT_OPACITY : 1;
        ctx.lineWidth = tool === 'highlight'
            ? Math.max(14, strokeSize * 4)
            : isPixelEraser
                ? Math.max(8, strokeSize * 4)
                : strokeSize;
        for (const sample of samples) {
            const pt = {
                x: (sample.clientX - rect.left) / Math.max(1, rect.width),
                y: (sample.clientY - rect.top) / Math.max(1, rect.height),
            };
            const prev = pts[pts.length - 1] || pt;
            pts.push(pt);
            ctx.beginPath();
            ctx.moveTo(prev.x * canvas.width, prev.y * canvas.height);
            ctx.lineTo(pt.x * canvas.width, pt.y * canvas.height);
            ctx.stroke();
        }
        ctx.restore();
    };

    const handlePointerUp = () => {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        const pts = activePtsRef.current;
        activePtsRef.current = [];
        if (pts.length > 0 && tool === 'stroke-eraser') {
            const eraseWidth = Math.max(8, strokeSize * 4);
            const eraseIds = (strokes || [])
                .filter((stroke) =>
                    stroke.tool !== 'stroke-eraser' &&
                    stroke.tool !== 'pixel-eraser' &&
                    strokeTouchesEraser(stroke, pts, drawCanvasRef.current.width, drawCanvasRef.current.height, eraseWidth)
                )
                .map((stroke) => stroke.id);
            if (eraseIds.length > 0) {
                onAddStroke(pageNumber, {
                    id: `st-erase-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                    tool: 'stroke-eraser',
                    eraseIds,
                    size: strokeSize,
                    pts: [],
                });
            }
        } else if (pts.length > 0) {
            onAddStroke(pageNumber, {
                id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                tool,
                color,
                size: strokeSize,
                pts,
            });
        }
    };

    return (
        <div className="pdf-annot-page-wrap" ref={pageWrapRef}>
            <span className="pdf-annot-page-num">Page {pageNumber}</span>
            {nearViewport ? (
                <div
                    className="pdf-annot-stage"
                    style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: `${dims.width} / ${dims.height}`,
                    }}
                >
                    <canvas
                        ref={bgCanvasRef}
                        style={{ width: '100%', height: '100%', display: 'block', background: '#fff' }}
                    />
                    <canvas
                        ref={drawCanvasRef}
                        style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            touchAction: tool === 'scroll' ? 'pan-y' : 'none',
                            pointerEvents: tool === 'scroll' ? 'none' : 'auto',
                            cursor: tool === 'text'
                                ? 'text'
                                : tool === 'scroll'
                                    ? 'default'
                                    : tool.includes('eraser')
                                        ? 'cell'
                                        : 'crosshair',
                        }}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                    />
                    {(textNotes || []).map((note) => (
                        <div
                            key={note.id}
                            className="pdf-annot-text-box"
                            style={{ left: `${note.x}%`, top: `${note.y}%`, borderColor: note.color }}
                        >
                            <input
                                type="text"
                                value={note.text}
                                onChange={(e) => onUpdateTextNote(pageNumber, note.id, e.target.value)}
                                style={{ color: note.color }}
                            />
                            <button
                                type="button"
                                onClick={() => onDeleteTextNote(pageNumber, note.id)}
                                title="Delete note"
                            >
                                ×
                            </button>
                        </div>
                    ))}
                </div>
            ) : (
                <div
                    className="pdf-annot-stage"
                    style={{
                        display: 'grid',
                        placeItems: 'center',
                        width: '100%',
                        aspectRatio: `${dims.width} / ${dims.height}`,
                        color: 'var(--text-muted)',
                        fontSize: '0.85rem',
                    }}
                >
                    Page renders as you scroll
                </div>
            )}
        </div>
    );
});

export default function PdfAnnotatorPanel({
    loadedPdf,
    onOpenPdfPicker,
    onExtractTextToNotes,
    showToast,
}) {
    const [pdfDoc, setPdfDoc] = useState(null);
    const [numPages, setNumPages] = useState(0);
    const [zoom, setZoom] = useState(1);
    const [tool, setTool] = useState('highlight'); // scroll, highlight, pen, pixel/stroke eraser, or text
    const [color, setColor] = useState(HIGHLIGHT_COLORS[0]);
    const [strokeSize, setStrokeSize] = useState(4);
    const [strokesByPage, setStrokesByPage] = useState({});
    const [textNotesByPage, setTextNotesByPage] = useState({});
    const [loadingPdf, setLoadingPdf] = useState(false);
    const [pdfModalOpen, setPdfModalOpen] = useState(false);
    const [pdfLocked, setPdfLocked] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [isTabletViewport, setIsTabletViewport] = useState(() =>
        window.matchMedia(TABLET_MEDIA_QUERY).matches
    );
    const pdfScrollRef = useRef(null);
    const lockedScrollTopRef = useRef(0);

    useEffect(() => {
        const media = window.matchMedia(TABLET_MEDIA_QUERY);
        const updateViewport = (event) => setIsTabletViewport(event.matches);
        if (media.addEventListener) media.addEventListener('change', updateViewport);
        else media.addListener(updateViewport);
        return () => {
            if (media.removeEventListener) media.removeEventListener('change', updateViewport);
            else media.removeListener(updateViewport);
        };
    }, []);

    useEffect(() => {
        if (!pdfLocked && pdfScrollRef.current) {
            pdfScrollRef.current.scrollTop = lockedScrollTopRef.current;
        }
    }, [pdfLocked]);

    useEffect(() => {
        if (!loadedPdf?.url || !window.pdfjsLib) {
            return undefined;
        }
        let cancelled = false;
        Promise.resolve().then(() => {
            if (!cancelled) setLoadingPdf(true);
        });
        if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
        }
        window.pdfjsLib
            .getDocument(loadedPdf.url)
            .promise.then((doc) => {
                if (cancelled) return;
                setPdfDoc(doc);
                setNumPages(doc.numPages || 0);
                setStrokesByPage({});
                setTextNotesByPage({});
            })
            .catch(() => {
                if (!cancelled) {
                    setPdfDoc(null);
                    setNumPages(0);
                    showToast('PDF load issue', 'Falling back to standard PDF preview.', 'info');
                }
            })
            .finally(() => {
                if (!cancelled) setLoadingPdf(false);
            });
        return () => {
            cancelled = true;
        };
    }, [loadedPdf?.url, showToast]);

    const handleAddStroke = useCallback((pageNum, stroke) => {
        setStrokesByPage((prev) => ({
            ...prev,
            [pageNum]: [...(prev[pageNum] || []), stroke],
        }));
    }, []);

    const handleAddTextNote = useCallback((pageNum, note) => {
        setTextNotesByPage((prev) => ({
            ...prev,
            [pageNum]: [...(prev[pageNum] || []), note],
        }));
    }, []);

    const handleUpdateTextNote = useCallback((pageNum, id, text) => {
        setTextNotesByPage((prev) => ({
            ...prev,
            [pageNum]: (prev[pageNum] || []).map((n) => (n.id === id ? { ...n, text } : n)),
        }));
    }, []);

    const handleDeleteTextNote = useCallback((pageNum, id) => {
        setTextNotesByPage((prev) => ({
            ...prev,
            [pageNum]: (prev[pageNum] || []).filter((n) => n.id !== id),
        }));
    }, []);

    const handleUndoLast = () => {
        for (let p = numPages; p >= 1; p -= 1) {
            if ((strokesByPage[p] || []).length > 0) {
                setStrokesByPage((prev) => ({
                    ...prev,
                    [p]: prev[p].slice(0, -1),
                }));
                return;
            }
        }
    };

    const handleClearAnnotations = () => {
        setStrokesByPage({});
        setTextNotesByPage({});
        showToast('Cleared', 'PDF annotations cleared.', 'info');
    };

    const handleExportAnnotatedPdf = async () => {
        const jsPDFCtor = window.jspdf?.jsPDF;
        if (!jsPDFCtor || !pdfDoc || numPages === 0) {
            showToast('Export unavailable', 'PDF library is still loading.', 'warning');
            return;
        }
        setIsExportingPdf(true);
        try {
            let pdf = null;
            const outputScale = Math.min(window.devicePixelRatio || 1, 2);
            for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
                const page = await pdfDoc.getPage(pageNum);
                const viewport = page.getViewport({ scale: 1.45 * zoom });
                const width = Math.max(1, Math.round(viewport.width));
                const height = Math.max(1, Math.round(viewport.height));
                const merged = document.createElement('canvas');
                merged.width = Math.round(width * outputScale);
                merged.height = Math.round(height * outputScale);
                const mctx = merged.getContext('2d');
                if (!mctx) throw new Error(`Could not prepare PDF page ${pageNum} for export.`);
                mctx.save();
                mctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
                mctx.fillStyle = '#ffffff';
                mctx.fillRect(0, 0, width, height);
                await page.render({ canvasContext: mctx, viewport }).promise;
                mctx.restore();

                const annotationCanvas = document.createElement('canvas');
                annotationCanvas.width = merged.width;
                annotationCanvas.height = merged.height;
                const annotationContext = annotationCanvas.getContext('2d');
                if (!annotationContext) throw new Error(`Could not prepare annotations for PDF page ${pageNum}.`);
                annotationContext.setTransform(outputScale, 0, 0, outputScale, 0, 0);
                drawAnnotationStrokes(
                    annotationContext,
                    width,
                    height,
                    strokesByPage[pageNum] || EMPTY_ANNOTATIONS
                );
                mctx.drawImage(annotationCanvas, 0, 0);

                mctx.save();
                mctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
                for (const note of textNotesByPage[pageNum] || EMPTY_ANNOTATIONS) {
                    mctx.font = '600 16px Inter, sans-serif';
                    mctx.fillStyle = note.color || '#1d2939';
                    mctx.fillText(
                        note.text || '',
                        (note.x / 100) * width,
                        (note.y / 100) * height + 16
                    );
                }
                mctx.restore();

                const orientation = merged.width > merged.height ? 'l' : 'p';
                if (!pdf) {
                    pdf = new jsPDFCtor({
                        orientation,
                        unit: 'px',
                        format: [merged.width, merged.height],
                    });
                } else {
                    pdf.addPage([merged.width, merged.height], orientation);
                }
                pdf.addImage(merged.toDataURL('image/png'), 'PNG', 0, 0, merged.width, merged.height);
            }
            const cleanName = (loadedPdf?.name || 'annotated').replace(/\.pdf$/i, '');
            pdf.save(`${cleanName}-annotated.pdf`);
            showToast('Annotated PDF saved', `${cleanName}-annotated.pdf downloaded.`, 'success');
        } catch (error) {
            showToast(
                'PDF export failed',
                error instanceof Error ? error.message : 'Could not render the annotated PDF.',
                'error'
            );
        } finally {
            setIsExportingPdf(false);
        }
    };

    const togglePdfLock = () => {
        if (!pdfLocked) {
            lockedScrollTopRef.current = pdfScrollRef.current?.scrollTop || 0;
        }
        setPdfLocked((locked) => !locked);
    };

    const palette = tool === 'highlight' ? HIGHLIGHT_COLORS : tool === 'pixel-eraser' || tool === 'stroke-eraser' ? [] : PEN_COLORS;

    return (
        <>
            <div className="notes-card pdf-annot-card">
                <div className="workbench-card-head">
                    <h2>
                        <i className="fas fa-file-pdf" /> PDF Studio
                    </h2>
                    <button type="button" className="page-btn primary" onClick={onOpenPdfPicker}>
                        <i className="fas fa-upload" /> {loadedPdf ? 'Change PDF' : 'Import PDF'}
                    </button>
                </div>

                {loadedPdf ? (
                    <div className="pdf-studio-launcher">
                        <div className="ai-doc-badge ai-doc-badge-row">
                            <span className="ai-doc-badge-name" title={loadedPdf.name}>
                                <i className="fas fa-file-pdf" /> {loadedPdf.name}
                            </span>
                            {numPages > 0 && <small>{numPages} pages</small>}
                        </div>
                        <p className="notes-modal-footnote">
                            Click <strong>Open PDF</strong> to highlight, draw, erase annotation pixels or whole strokes, add text notes, and export.
                        </p>
                        <div className="pdf-studio-launcher-actions">
                            <button
                                type="button"
                                className="page-btn primary"
                                onClick={() => setPdfModalOpen(true)}
                            >
                                <i className="fas fa-up-right-from-square" /> Open PDF
                            </button>
                            <button type="button" className="page-btn" onClick={onExtractTextToNotes}>
                                <i className="fas fa-file-import" /> Extract to Notes
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="bookshelf-empty" style={{ minHeight: 260 }}>
                        <i className="fas fa-file-pdf" />
                        <span>
                            Import any PDF, then click <strong>Open PDF</strong> to highlight, draw, erase annotations, and add text notes.
                        </span>
                        <button
                            type="button"
                            className="page-btn primary"
                            onClick={onOpenPdfPicker}
                        >
                            <i className="fas fa-upload" /> Choose PDF File
                        </button>
                    </div>
                )}
            </div>

            {pdfModalOpen &&
                loadedPdf &&
                createPortal(
                    <div className="notes-modal-overlay">
                        <div
                            className="notes-modal-card pdf-annot-modal"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-file-pdf" /> {loadedPdf.name}
                                </h3>
                                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                                    <button type="button" className="page-btn" onClick={onExtractTextToNotes}>
                                        <i className="fas fa-file-import" /> Extract to Notes
                                    </button>
                                    <button
                                        type="button"
                                        className="page-btn primary"
                                        onClick={handleExportAnnotatedPdf}
                                        disabled={isExportingPdf}
                                    >
                                        <i className={`fas ${isExportingPdf ? 'fa-spinner fa-spin' : 'fa-download'}`} />
                                        {isExportingPdf ? 'Rendering PDF…' : 'Save Annotated PDF'}
                                    </button>
                                    <button
                                        type="button"
                                        className="notes-modal-close"
                                        onClick={() => setPdfModalOpen(false)}
                                        aria-label="Close PDF Annotator"
                                    >
                                        &times;
                                    </button>
                                </div>
                            </div>

                            <div className="pdf-annot-toolbar">
                                <button
                                    type="button"
                                    className={`toolbar-btn${tool === 'scroll' ? ' active' : ''}`}
                                    onClick={() => setTool('scroll')}
                                    title="Scroll / View"
                                >
                                    <i className="fas fa-hand" /> View
                                </button>
                                <button
                                    type="button"
                                                className={`toolbar-btn${tool === 'highlight' ? ' active' : ''}`}
                                                onClick={() => setTool((current) => current === 'highlight' ? 'scroll' : 'highlight')}
                                                title={tool === 'highlight' ? 'Stop highlighting and return to viewing' : 'Choose a color, then drag with a mouse or stylus to highlight'}
                                >
                                                <i className="fas fa-highlighter" /> {tool === 'highlight' ? 'Stop highlighting' : 'Highlight'}
                                </button>
                                <button
                                                type="button"
                                                className={`toolbar-btn${pdfLocked ? ' active' : ''}`}
                                                onClick={togglePdfLock}
                                                aria-pressed={pdfLocked}
                                                title={pdfLocked ? 'Unlock PDF scrolling' : 'Lock PDF at this scroll position'}
                                >
                                                <i className={`fas ${pdfLocked ? 'fa-lock' : 'fa-lock-open'}`} />
                                                {pdfLocked ? 'Position locked' : 'Lock position'}
                                </button>
                                <button
                                    type="button"
                                    className={`toolbar-btn${tool === 'pen' ? ' active' : ''}`}
                                    onClick={() => {
                                        setTool('pen');
                                        setColor(PEN_COLORS[0]);
                                    }}
                                    title="Draw on PDF"
                                >
                                    <i className="fas fa-pen" /> Pen
                                </button>
                                <button
                                    type="button"
                                    className={`toolbar-btn${tool === 'pixel-eraser' ? ' active' : ''}`}
                                    onClick={() => setTool('pixel-eraser')}
                                    title="Erase part of an annotation with a brush"
                                >
                                    <i className="fas fa-eraser" /> Pixel eraser
                                </button>
                                <button
                                    type="button"
                                    className={`toolbar-btn${tool === 'stroke-eraser' ? ' active' : ''}`}
                                    onClick={() => setTool('stroke-eraser')}
                                    title="Erase any whole annotation stroke you touch"
                                >
                                    <i className="fas fa-eraser" /> Stroke eraser
                                </button>
                                <button
                                    type="button"
                                    className={`toolbar-btn${tool === 'text' ? ' active' : ''}`}
                                    onClick={() => setTool('text')}
                                    title="Add text note on PDF"
                                >
                                    <i className="fas fa-font" /> Text
                                </button>
                                {palette.length > 0 && (
                                    <div className="pdf-annot-colors">
                                        {palette.map((c) => (
                                            <button
                                                key={c}
                                                type="button"
                                                className={`pdf-color-dot${color === c ? ' active' : ''}`}
                                                style={{ background: c }}
                                                onClick={() => setColor(c)}
                                                aria-label={`Choose ${c} annotation color`}
                                            />
                                        ))}
                                        <input
                                            type="color"
                                            value={color}
                                            onChange={(e) => setColor(e.target.value)}
                                            title="Custom annotation color"
                                            aria-label="Custom annotation color"
                                        />
                                    </div>
                                )}
                                {tool === 'highlight' && (
                                    <span className="pdf-highlight-help">Choose a color, then drag over text with a mouse or stylus.</span>
                                )}
                                {tool === 'pixel-eraser' && (
                                    <span className="pdf-highlight-help">Drag over annotations to erase only the covered pixels.</span>
                                )}
                                {tool === 'stroke-eraser' && (
                                    <span className="pdf-highlight-help">Touch a stroke to remove that whole annotation.</span>
                                )}
                                <input
                                    type="range"
                                    min="2"
                                    max="12"
                                    value={strokeSize}
                                    onChange={(e) => setStrokeSize(Number(e.target.value))}
                                    style={{ width: 68 }}
                                    title="Pen or eraser size"
                                    aria-label="Pen or eraser size"
                                />
                                <button type="button" className="toolbar-btn" onClick={handleUndoLast} title="Undo stroke or erasure">
                                    <i className="fas fa-undo" />
                                </button>
                                <button type="button" className="toolbar-btn" onClick={handleClearAnnotations} title="Clear annotations and erasures">
                                    <i className="fas fa-eraser" />
                                </button>
                                <button
                                    type="button"
                                    className="toolbar-btn"
                                    onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                                    title="Zoom out"
                                >
                                    −
                                </button>
                                <button
                                    type="button"
                                    className="toolbar-btn"
                                    onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                                    title="Zoom in"
                                >
                                    +
                                </button>
                            </div>

                            <div
                                ref={pdfScrollRef}
                                className="pdf-annot-scroll pdf-annot-modal-scroll"
                                style={{ overflowY: pdfLocked ? 'hidden' : 'auto', overscrollBehavior: 'contain' }}
                            >
                                {loadingPdf ? (
                                    <p className="notes-modal-footnote">Rendering PDF pages...</p>
                                ) : numPages > 0 ? (
                                    Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                                        <PdfPageCanvas
                                            key={pageNum}
                                            pdfDoc={pdfDoc}
                                            pageNumber={pageNum}
                                            zoom={zoom}
                                            isTabletViewport={isTabletViewport}
                                            tool={tool}
                                            color={color}
                                            strokeSize={strokeSize}
                                            strokes={strokesByPage[pageNum] || EMPTY_ANNOTATIONS}
                                            textNotes={textNotesByPage[pageNum] || EMPTY_ANNOTATIONS}
                                            onAddStroke={handleAddStroke}
                                            onAddTextNote={handleAddTextNote}
                                            onUpdateTextNote={handleUpdateTextNote}
                                            onDeleteTextNote={handleDeleteTextNote}
                                        />
                                    ))
                                ) : (
                                    <iframe
                                        src={loadedPdf.url}
                                        title={loadedPdf.name}
                                        style={{ width: '100%', height: '65vh', border: 0, borderRadius: 10 }}
                                    />
                                )}
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
