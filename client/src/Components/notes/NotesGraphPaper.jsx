import { useCallback, useEffect, useRef, useState } from 'react';
import { useCafe } from '../../context/useCafe';

const GRAPH_STORAGE_KEY = 'studyCafeGraphPaper';

export default function NotesGraphPaper({ onInsertImage }) {
    const { showToast } = useCafe();
    const canvasRef = useRef(null);
    const fileInputRef = useRef(null);
    const drawingRef = useRef(false);
    const lastPtRef = useRef(null);

    const [mode, setMode] = useState('pen');
    const [color, setColor] = useState('#5e4b3c');
    const [size, setSize] = useState(3);

    const persistCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        try {
            localStorage.setItem(GRAPH_STORAGE_KEY, canvas.toDataURL('image/png'));
        } catch {
            // Ignore storage quota errors
        }
    }, []);

    // Initialize & restore graph canvas
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(320, Math.floor(rect.width || 680));
        const height = Math.max(360, Math.floor(rect.height || 390));
        canvas.width = width;
        canvas.height = height;

        const saved = localStorage.getItem(GRAPH_STORAGE_KEY);
        if (saved) {
            const img = new Image();
            img.onload = () => {
                const ctx = canvas.getContext('2d');
                ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
            };
            img.src = saved;
        }
    }, []);

    const getPoint = (e) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / Math.max(1, rect.width);
        const scaleY = canvas.height / Math.max(1, rect.height);
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY,
        };
    };

    const handlePointerDown = (e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drawingRef.current = true;
        lastPtRef.current = getPoint(e);
    };

    const handlePointerMove = (e) => {
        if (!drawingRef.current || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;
        const pt = getPoint(e);
        const last = lastPtRef.current || pt;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (mode === 'eraser') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.lineWidth = Math.max(10, size * 3);
        } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = color;
            ctx.lineWidth = size;
        }
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        ctx.restore();

        lastPtRef.current = pt;
    };

    const handlePointerUp = () => {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        lastPtRef.current = null;
        persistCanvas();
    };

    const handleClear = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
        localStorage.removeItem(GRAPH_STORAGE_KEY);
        showToast('Graph cleared', 'Your graph paper canvas is clean.', 'info');
    };

    const handleInsertToNotepad = () => {
        const canvas = canvasRef.current;
        if (!canvas || !onInsertImage) return;
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = canvas.width;
        exportCanvas.height = canvas.height;
        const ectx = exportCanvas.getContext('2d');
        if (!ectx) return;

        // Draw crisp graph grid behind strokes so inserted figure reads cleanly on any page color
        ectx.fillStyle = '#fffcf7';
        ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
        ectx.strokeStyle = 'rgba(180, 165, 148, 0.35)';
        ectx.lineWidth = 1;
        for (let x = 0; x <= exportCanvas.width; x += 16) {
            ectx.beginPath();
            ectx.moveTo(x, 0);
            ectx.lineTo(x, exportCanvas.height);
            ectx.stroke();
        }
        for (let y = 0; y <= exportCanvas.height; y += 16) {
            ectx.beginPath();
            ectx.moveTo(0, y);
            ectx.lineTo(exportCanvas.width, y);
            ectx.stroke();
        }
        ectx.drawImage(canvas, 0, 0);
        onInsertImage(exportCanvas.toDataURL('image/png'));
    };

    const handleImportImage = (e) => {
        const file = e.target.files?.[0];
        if (!file || !canvasRef.current) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const canvas = canvasRef.current;
                if (!canvas) return;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                const scale = Math.min(canvas.width / img.width, canvas.height / img.height, 1);
                const w = img.width * scale;
                const h = img.height * scale;
                ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
                persistCanvas();
                showToast('Graph imported', file.name, 'success');
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    return (
        <div className="notes-card graph-card">
            <h2>
                <i className="fas fa-chart-line" /> Graph Paper
            </h2>
            <div className="graph-controls">
                <button
                    type="button"
                    className={`toolbar-btn${mode === 'pen' ? ' active' : ''}`}
                    onClick={() => setMode('pen')}
                    title="Draw graph"
                >
                    <i className="fas fa-pen" /> Draw
                </button>
                <button
                    type="button"
                    className={`toolbar-btn${mode === 'eraser' ? ' active' : ''}`}
                    onClick={() => setMode('eraser')}
                    title="Erase graph"
                >
                    <i className="fas fa-eraser" /> Erase
                </button>
                <div className="color-picker-wrapper">
                    <input
                        type="color"
                        value={color}
                        onChange={(e) => setColor(e.target.value)}
                        title="Graph color"
                    />
                </div>
                <input
                    className="doodle-size"
                    type="range"
                    min="1"
                    max="16"
                    value={size}
                    onChange={(e) => setSize(Number(e.target.value))}
                    title="Graph pen size"
                />
                <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => fileInputRef.current?.click()}
                    title="Import graph image"
                >
                    <i className="fas fa-image" /> Import
                </button>
                <button
                    type="button"
                    className="toolbar-btn"
                    onClick={handleClear}
                    title="Clear graph paper"
                >
                    <i className="fas fa-broom" /> Clear
                </button>
                {onInsertImage && (
                    <button
                        type="button"
                        className="toolbar-btn active"
                        onClick={handleInsertToNotepad}
                        title="Stamp this graph directly into your active Notepad page"
                    >
                        <i className="fas fa-file-import" /> Insert to Notepad
                    </button>
                )}
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleImportImage}
                />
            </div>

            <div className="graph-paper-panel">
                <canvas
                    ref={canvasRef}
                    className="graph-canvas"
                    aria-label="Graph paper drawing canvas"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={handlePointerUp}
                />
            </div>
            <p className="graph-hint">
                Use this for plotted points, diagrams, curves, or imported graph screenshots.
            </p>
        </div>
    );
}
