import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CafeIcon from './CafeIcons';
import { useCafe } from '../context/useCafe';
import { apiRequest, uploadFileToCloud, uploadImageToCloud } from '../config/api';
import { safeReadJson, safeWriteJson } from '../context/cafeConstants';
import {
    parseAnyDocument,
    splitHtmlIntoNotepadPages,
    SUPPORTED_DOC_ACCEPT,
} from '../utils/documentParser';
import {
    FONT_OPTIONS,
    FONT_SIZES,
    HIGHLIGHTER_PRESETS,
    PAPER_STYLES,
    createBlankPage,
    getTemplateDecor,
    getTemplateHtml,
    getTemplateName,
} from './notes/notesConstants';
import NotesGraphPaper from './notes/NotesGraphPaper';
import NotesCalculator from './notes/NotesCalculator';
import NotesLinksPanel from './notes/NotesLinksPanel';
import NotesFlashcardsPanel from './notes/NotesFlashcardsPanel';
import NotesDecorModals from './notes/NotesDecorModals';
import NotesAiPanel from './notes/NotesBookshelfPanel';
import NotesLibraryPanel from './notes/NotesLibraryPanel';
import PdfAnnotatorPanel from './notes/PdfAnnotatorPanel';
import CanvaElementToolbar from './notes/CanvaElementToolbar';
import { recognizeHandwritingInk } from '../utils/handwritingRecognition';
import './Notes.css';

const PAGES_KEY = 'studyCafeNotesPages';
const BOOKSHELF_KEY = 'studyCafeBookshelf';
const RECYCLE_KEY = 'studyCafeRecycleBin';
const FLASHCARDS_KEY = 'studyCafeFlashcards';
const ACTIVE_BOOK_KEY = 'studyCafeActiveBookId';
const CUSTOM_STICKERS_KEY = 'studyCafeCustomStickers';
const CUSTOM_FOLDERS_KEY = 'studyCafeCustomBookFolders';
const CUSTOM_FONTS_KEY = 'studyCafeCustomFonts';
const CUSTOM_FONT_SIZES_KEY = 'studyCafeCustomFontSizes';

const EQUATION_SYMBOLS = ['π', '∑', '√', '∞', '±', '≤', '≥', '≠', '°', 'α', 'β', 'θ', '→', '×', '÷'];

const PAGE_BORDER_STYLES = [
    { value: 'none', label: 'No Border' },
    { value: 'thin', label: 'Clean Thin' },
    { value: 'double', label: 'Double Frame' },
    { value: 'dashed', label: 'Dashed' },
    { value: 'notebook', label: 'Left Margin Accent' },
];

const DOODLE_BRUSHES = [
    { value: 'ballpoint', label: 'Ballpoint Pen' },
    { value: 'fountain', label: 'Fountain Pen' },
    { value: 'marker', label: 'Marker Brush' },
    { value: 'highlighter', label: 'Highlighter' },
    { value: 'pencil', label: 'Soft Pencil' },
];

async function removePlainStickerBackground(file) {
    const source = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = source;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { data, width, height } = pixels;
    const index = (x, y) => (y * width + x) * 4;
    const cornerIndexes = [index(0, 0), index(width - 1, 0), index(0, height - 1), index(width - 1, height - 1)];
    const bg = cornerIndexes.reduce((sum, i) => [sum[0] + data[i], sum[1] + data[i + 1], sum[2] + data[i + 2]], [0, 0, 0]).map((v) => v / 4);
    const seen = new Uint8Array(width * height);
    const queue = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
        const [x, y] = queue[cursor];
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const cell = y * width + x;
        if (seen[cell]) continue;
        seen[cell] = 1;
        const i = index(x, y);
        if (Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]) > 72) continue;
        data[i + 3] = 0;
        queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    ctx.putImageData(pixels, 0, 0);
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob || file), 'image/png'));
}

const NotesChart = memo(function NotesChart({ chart }) {
    const width = 640;
    const height = 360;
    const padding = { top: 24, right: 24, bottom: 68, left: 62 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const labels = chart.labels || [];
    const series = chart.series || [];
    const flatValues = series.flatMap((item) => item.values || []);
    const minValue = chart.axisMin !== '' && chart.axisMin !== null && chart.axisMin !== undefined && Number.isFinite(Number(chart.axisMin))
        ? Number(chart.axisMin)
        : Math.min(0, ...flatValues);
    const maxValue = chart.axisMax !== '' && chart.axisMax !== null && chart.axisMax !== undefined && Number.isFinite(Number(chart.axisMax))
        ? Number(chart.axisMax)
        : Math.max(1, ...flatValues);
    const range = Math.max(1, maxValue - minValue);
    const yForValue = (value) => padding.top + ((maxValue - value) / range) * plotHeight;
    const xForIndex = (index) =>
        padding.left + (plotWidth * (index + 0.5)) / Math.max(1, labels.length);
    const zeroY = yForValue(Math.max(minValue, Math.min(maxValue, 0)));
    const palette = ['#4472c4', '#ed7d31', '#70ad47', '#a5a5a5', '#ffc000', '#5b9bd5'];
    const colorFor = (index) => series[index]?.color || palette[index % palette.length];
    const gridLines = chart.showGrid
        ? Array.from({ length: 5 }, (_, i) => {
              const value = minValue + (range * i) / 4;
              const y = yForValue(value);
              return (
                  <g key={`grid-${i}`}>
                      <line
                          x1={padding.left}
                          y1={y}
                          x2={width - padding.right}
                          y2={y}
                          stroke={chart.gridColor || '#d9d9d9'}
                          strokeWidth="1"
                      />
                      <text
                          x={padding.left - 8}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="11"
                          fill={chart.axisColor || '#666'}
                      >
                          {Number(value.toFixed(2))}
                      </text>
                  </g>
              );
          })
        : null;

    let marks = [];
    if (['pie', 'doughnut'].includes(chart.type)) {
        const values = (series[0]?.values || []).map((value) => Math.max(0, value));
        const total = values.reduce((sum, value) => sum + value, 0);
        let angle = -Math.PI / 2;
        const cx = width / 2;
        const cy = 162;
        const radius = 108;
        marks = values.map((value, index) => {
            const nextAngle = angle + (total ? (value / total) * Math.PI * 2 : 0);
            const x1 = cx + radius * Math.cos(angle);
            const y1 = cy + radius * Math.sin(angle);
            const x2 = cx + radius * Math.cos(nextAngle);
            const y2 = cy + radius * Math.sin(nextAngle);
            const largeArc = nextAngle - angle > Math.PI ? 1 : 0;
            const path = total
                ? `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`
                : '';
            const currentAngle = (angle + nextAngle) / 2;
            angle = nextAngle;
            return (
                <g key={`slice-${index}`}>
                    <path
                        d={path}
                        fill={index === 0 ? (series[0]?.color || palette[0]) : palette[index % palette.length]}
                        stroke="#fff"
                        strokeWidth="1.5"
                    />
                    {chart.showValues && value > 0 && (
                        <text
                            x={cx + radius * 0.64 * Math.cos(currentAngle)}
                            y={cy + radius * 0.64 * Math.sin(currentAngle)}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize="11"
                            fill="#fff"
                            fontWeight="700"
                        >
                            {chart.showPercent ? `${Math.round((value / total) * 100)}%` : value}
                        </text>
                    )}
                </g>
            );
        });
        if (chart.type === 'doughnut') {
            marks.push(
                <circle key="doughnut-hole" cx={cx} cy={cy} r="52" fill={chart.backgroundColor || '#fff'} />
            );
        }
    } else {
        const categoryCount = Math.max(1, labels.length);
        const categoryStep = plotWidth / categoryCount;
        if (chart.type === 'bar') {
            const rowStep = plotHeight / categoryCount;
            marks = labels.flatMap((label, categoryIndex) =>
                series.map((item, seriesIndex) => {
                    const value = Number(item.values?.[categoryIndex]) || 0;
                    const y = padding.top + rowStep * categoryIndex + (rowStep * seriesIndex) / series.length;
                    const barHeight = (rowStep * 0.72) / Math.max(1, series.length);
                    const xValue = padding.left + ((value - minValue) / range) * plotWidth;
                    const xZero = padding.left + ((0 - minValue) / range) * plotWidth;
                    return (
                        <g key={`bar-${seriesIndex}-${categoryIndex}`}>
                            <rect
                                x={Math.min(xValue, xZero)}
                                y={y}
                                width={Math.max(1, Math.abs(xValue - xZero))}
                                height={barHeight}
                                fill={colorFor(seriesIndex)}
                            />
                            {chart.showValues && (
                                <text
                                    x={value >= 0 ? xValue + 4 : xValue - 4}
                                    y={y + barHeight * 0.78}
                                    textAnchor={value >= 0 ? 'start' : 'end'}
                                    fontSize="10"
                                    fill={chart.axisColor || '#555'}
                                >
                                    {value}
                                </text>
                            )}
                        </g>
                    );
                })
            );
        } else if (['line', 'area', 'scatter'].includes(chart.type)) {
            marks = series.flatMap((item, seriesIndex) => {
                const points = labels.map((_, index) => ({
                    x: xForIndex(index),
                    y: yForValue(Number(item.values?.[index]) || 0),
                    value: Number(item.values?.[index]) || 0,
                }));
                const pointString = points.map((point) => `${point.x},${point.y}`).join(' ');
                const lineMarks =
                    chart.type === 'line' || chart.type === 'area'
                        ? [
                              chart.type === 'area' && (
                                  <polygon
                                      key={`area-${seriesIndex}`}
                                      points={`${points[0]?.x || padding.left},${zeroY} ${pointString} ${points.at(-1)?.x || padding.left},${zeroY}`}
                                      fill={colorFor(seriesIndex)}
                                      fillOpacity="0.22"
                                  />
                              ),
                              <polyline
                                  key={`line-${seriesIndex}`}
                                  points={pointString}
                                  fill="none"
                                  stroke={colorFor(seriesIndex)}
                                  strokeWidth="3"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                              />,
                          ]
                        : [];
                return [
                    ...lineMarks,
                    ...points.map((point, index) => (
                        <g key={`point-${seriesIndex}-${index}`}>
                            <circle
                                cx={point.x}
                                cy={point.y}
                                r={chart.type === 'scatter' ? 5 : 4}
                                fill={colorFor(seriesIndex)}
                            />
                            {chart.showValues && (
                                <text
                                    x={point.x}
                                    y={point.y - 9}
                                    textAnchor="middle"
                                    fontSize="10"
                                    fill={chart.axisColor || '#555'}
                                >
                                    {point.value}
                                </text>
                            )}
                        </g>
                    )),
                ];
            });
        } else {
            marks = labels.flatMap((_, categoryIndex) =>
                series.map((item, seriesIndex) => {
                    const value = Number(item.values?.[categoryIndex]) || 0;
                    const groupWidth = categoryStep / Math.max(1, series.length);
                    const barWidth = groupWidth * 0.72;
                    const x = padding.left + categoryStep * categoryIndex + groupWidth * seriesIndex + (groupWidth - barWidth) / 2;
                    const y = yForValue(value);
                    return (
                        <g key={`column-${seriesIndex}-${categoryIndex}`}>
                            <rect
                                x={x}
                                y={Math.min(y, zeroY)}
                                width={barWidth}
                                height={Math.max(1, Math.abs(zeroY - y))}
                                fill={colorFor(seriesIndex)}
                            />
                            {chart.showValues && (
                                <text
                                    x={x + barWidth / 2}
                                    y={y - 5}
                                    textAnchor="middle"
                                    fontSize="10"
                                    fill={chart.axisColor || '#555'}
                                >
                                    {value}
                                </text>
                            )}
                        </g>
                    );
                })
            );
        }
    }

    return (
        <div
            className="notes-chart-graphic"
            style={{
                backgroundColor: chart.backgroundColor || '#ffffff',
                color: chart.axisColor || '#555555',
            }}
        >
            {chart.title && <strong className="notes-chart-title">{chart.title}</strong>}
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={chart.title || 'Editable chart'}>
                {!['pie', 'doughnut'].includes(chart.type) && (
                    <>
                        {gridLines}
                        <line
                            x1={padding.left}
                            y1={padding.top}
                            x2={padding.left}
                            y2={padding.top + plotHeight}
                            stroke={chart.axisColor || '#666'}
                        />
                        <line
                            x1={padding.left}
                            y1={zeroY}
                            x2={width - padding.right}
                            y2={zeroY}
                            stroke={chart.axisColor || '#666'}
                        />
                        {labels.map((label, index) => (
                            <text
                                key={`label-${index}`}
                                x={xForIndex(index)}
                                y={height - 42}
                                textAnchor="middle"
                                fontSize="11"
                                fill={chart.axisColor || '#666'}
                            >
                                {label.length > 14 ? `${label.slice(0, 12)}…` : label}
                            </text>
                        ))}
                        {chart.xAxisTitle && (
                            <text x={padding.left + plotWidth / 2} y={height - 8} textAnchor="middle" fontSize="12" fill={chart.axisColor || '#666'}>
                                {chart.xAxisTitle}
                            </text>
                        )}
                        {chart.yAxisTitle && (
                            <text
                                transform={`translate(16 ${padding.top + plotHeight / 2}) rotate(-90)`}
                                textAnchor="middle"
                                fontSize="12"
                                fill={chart.axisColor || '#666'}
                            >
                                {chart.yAxisTitle}
                            </text>
                        )}
                    </>
                )}
                {marks}
                {chart.showLegend && series.length > 0 && (
                    <g transform={`translate(${padding.left}, ${height - 26})`}>
                        {(chart.type === 'pie' || chart.type === 'doughnut'
                            ? labels.map((label, index) => ({
                                  name: label,
                                  color: index === 0 ? (series[0]?.color || palette[0]) : palette[index % palette.length],
                              }))
                            : series.map((item, index) => ({ name: item.name || `Series ${index + 1}`, color: colorFor(index) }))
                        ).map((item, index) => (
                            <g key={`legend-${index}`} transform={`translate(${index * 150}, 0)`}>
                                <rect width="10" height="10" y="-8" fill={item.color} />
                                <text x="15" y="0" fontSize="11" fill={chart.axisColor || '#666'}>
                                    {item.name}
                                </text>
                            </g>
                        ))}
                    </g>
                )}
            </svg>
        </div>
    );
});

export default function Notes() {
    const { isAuthenticated, showToast, openConfirm } = useCafe();
    const isAutumnTheme = true;
    const [autumnToolTab, setAutumnToolTab] = useState('ai');
    const [notesSidebarOpen, setNotesSidebarOpen] = useState(() => window.innerWidth > 1024);
    const [notesWorkbenchOpen, setNotesWorkbenchOpen] = useState(false);
    const [toolbarExpanded, setToolbarExpanded] = useState(false);
    const [headerMenu, setHeaderMenu] = useState(''); // '' | 'import' | 'export' | 'studioMore'
    const hydratedNotesRef = useRef(false);

    // Multi-page notebook state
    const [pages, setPages] = useState(() => {
        const stored = safeReadJson(PAGES_KEY, null);
        return Array.isArray(stored) && stored.length > 0 ? stored : [createBlankPage(1)];
    });
    const [currentPageIndex, setCurrentPageIndex] = useState(0);
    const [editorSyncNonce, setEditorSyncNonce] = useState(0);
    const [, setActiveTableNonce] = useState(0);
    const [activeTableBounds, setActiveTableBounds] = useState(null);
    const [activeBookId, setActiveBookId] = useState(() => localStorage.getItem(ACTIVE_BOOK_KEY) || null);
    const [aiResetNonce, setAiResetNonce] = useState(0);

    // Bookshelf, Recycle Bin & Active-Recall Flashcards
    const [bookshelf, setBookshelf] = useState(() => safeReadJson(BOOKSHELF_KEY, []));
    const [recycleBin, setRecycleBin] = useState(() => safeReadJson(RECYCLE_KEY, []));
    const [flashcards, setFlashcards] = useState(() => {
        const saved = safeReadJson(FLASHCARDS_KEY, []);
        return Array.isArray(saved) ? saved : [];
    });
    const [customStickers, setCustomStickers] = useState(() => {
        const saved = safeReadJson(CUSTOM_STICKERS_KEY, []);
        return Array.isArray(saved) ? saved : [];
    });

    // Paper & typography state
    const [toolbarTab, setToolbarTab] = useState('format'); // 'format' | 'draw' | 'decor'
    const [paperStyle, setPaperStyle] = useState(
        () => localStorage.getItem('notesPaperStyle') || 'blank'
    );
    const [pageColor, setPageColor] = useState(
        () => localStorage.getItem('notesPageColor') || '#fffcf7'
    );
    const [lineColor, setLineColor] = useState(
        () => localStorage.getItem('notesLineColor') || '#ede0d4'
    );
    const [fontFamily, setFontFamily] = useState('font-inter');
    const [fontSize, setFontSize] = useState('16');
    const [textColor, setTextColor] = useState('#5e4b3c');
    const [highlightColor, setHighlightColor] = useState('#fff9c4');
    const [textHighlightMode, setTextHighlightMode] = useState(false);

    // Layer tools state
    const [doodleMode, setDoodleMode] = useState('off');
    const [doodleBrush, setDoodleBrush] = useState('ballpoint');
    const [doodleColor, setDoodleColor] = useState('#5e4b3c');
    const [doodleSize, setDoodleSize] = useState(4);
    const [doodleHistory, setDoodleHistory] = useState({});
    const [stylusOnly, setStylusOnly] = useState(
        () => localStorage.getItem('notesStylusOnly') === 'true'
    );
    const [customFolders, setCustomFolders] = useState(() => {
        const saved = safeReadJson(CUSTOM_FOLDERS_KEY, []);
        return Array.isArray(saved) ? saved : [];
    });
    const [expandedFolders, setExpandedFolders] = useState({ General: true });
    const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [tableGraphModal, setTableGraphModal] = useState(''); // '' | 'table' | 'graph'
    const [tableRowsDraft, setTableRowsDraft] = useState(3);
    const [tableColsDraft, setTableColsDraft] = useState(3);
    const [tableHeaderColor, setTableHeaderColor] = useState('#dceaf5');
    const [tableBodyColor, setTableBodyColor] = useState('#ffffff');
    const [tableCellFillColor, setTableCellFillColor] = useState('#fff2cc');
    const [tableBorderColor, setTableBorderColor] = useState('#aab8c5');
    const [tableBorderWidth, setTableBorderWidth] = useState(1);
    const [graphTitleDraft, setGraphTitleDraft] = useState('Study Progress');
    const [graphTypeDraft, setGraphTypeDraft] = useState('column');
    const [graphLabelsDraft, setGraphLabelsDraft] = useState('Mon, Tue, Wed, Thu, Fri');
    const [graphSeriesDrafts, setGraphSeriesDrafts] = useState([
        { id: 'series-1', name: 'Series 1', values: '25, 40, 35, 55, 50', color: '#4472c4' },
    ]);
    const [graphXAxisTitleDraft, setGraphXAxisTitleDraft] = useState('Category');
    const [graphYAxisTitleDraft, setGraphYAxisTitleDraft] = useState('Value');
    const [graphAxisMinDraft, setGraphAxisMinDraft] = useState('');
    const [graphAxisMaxDraft, setGraphAxisMaxDraft] = useState('');
    const [graphAxisColorDraft, setGraphAxisColorDraft] = useState('#666666');
    const [graphGridColorDraft, setGraphGridColorDraft] = useState('#d9d9d9');
    const [graphBackgroundDraft, setGraphBackgroundDraft] = useState('#ffffff');
    const [graphShowGridDraft, setGraphShowGridDraft] = useState(true);
    const [graphShowLegendDraft, setGraphShowLegendDraft] = useState(true);
    const [graphShowValuesDraft, setGraphShowValuesDraft] = useState(true);
    const [graphShowPercentDraft, setGraphShowPercentDraft] = useState(false);
    const [editingChartId, setEditingChartId] = useState(null);
    const [pendingStickerFile, setPendingStickerFile] = useState(null);
    const [renamingSticker, setRenamingSticker] = useState(null);
    const [stickerRenameDraft, setStickerRenameDraft] = useState('');
    const [decorMode, setDecorMode] = useState(false);
    const [selectedDecorId, setSelectedDecorId] = useState(null);
    const [selectedStickyId, setSelectedStickyId] = useState(null);
    const [copiedElement, setCopiedElement] = useState(null);
    const [copiedElementStyle, setCopiedElementStyle] = useState(null);
    const [rotatingDecorInfo, setRotatingDecorInfo] = useState(null); // { id, angle }
    const [customFonts, setCustomFonts] = useState(() => {
        const saved = safeReadJson(CUSTOM_FONTS_KEY, []);
        return Array.isArray(saved) ? saved : [];
    });
    const [customFontSizes, setCustomFontSizes] = useState(() => {
        const saved = safeReadJson(CUSTOM_FONT_SIZES_KEY, []);
        return Array.isArray(saved) ? saved : [];
    });
    const [fontModalOpen, setFontModalOpen] = useState(''); // '' | 'font' | 'size'
    const [customFontDraft, setCustomFontDraft] = useState('');
    const [customSizeDraft, setCustomSizeDraft] = useState('');
    const [findReplaceOpen, setFindReplaceOpen] = useState(false);
    const [findDraft, setFindDraft] = useState('');
    const [replaceDraft, setReplaceDraft] = useState('');
    const [formatPainterStyle, setFormatPainterStyle] = useState(null);
    const [showLineNumbers, setShowLineNumbers] = useState(false);
    const [showLayersPanel, setShowLayersPanel] = useState(false);
    const [decorContextMenu, setDecorContextMenu] = useState(null);
    const [showRuler, setShowRuler] = useState(false);
    const [showProtractor, setShowProtractor] = useState(false);
    const [rulerPos, setRulerPos] = useState({ x: 40, y: 70 });
    const [protractorPos, setProtractorPos] = useState({ x: 160, y: 170 });

    // Modals & speech state
    const [drawerType, setDrawerType] = useState('');
    const [templatesOpen, setTemplatesOpen] = useState(false);
    const [handwritingToFontOpen, setHandwritingToFontOpen] = useState(false);
    const [handwritingRecognitionLoading, setHandwritingRecognitionLoading] = useState(false);
    const [handwritingRecognitionProgress, setHandwritingRecognitionProgress] = useState(null);
    const [renameModalOpen, setRenameModalOpen] = useState(false);
    const [renameDraft, setRenameDraft] = useState('');
    const [bookshelfModalOpen, setBookshelfModalOpen] = useState(false);
    const [bookTitleDraft, setBookTitleDraft] = useState('');
    const [bookFolderDraft, setBookFolderDraft] = useState('General');
    const [listeningSpeech, setListeningSpeech] = useState(false);
    const [loadedPdf, setLoadedPdf] = useState(null); // { name, url, file }

    // Refs
    const editorContainerRef = useRef(null);
    const editorRef = useRef(null);
    const activeTextEditorRef = useRef(null);
    const savedTextRangeRef = useRef(null);
    const textHighlightDragRef = useRef(null);
    const activeTableCellRef = useRef(null);
    const doodleCanvasRef = useRef(null);
    const imageInputRef = useRef(null);
    const customStickerInputRef = useRef(null);
    const docImportInputRef = useRef(null);
    const pdfViewerInputRef = useRef(null);

    useEffect(() => {
        return () => {
            if (loadedPdf?.url) URL.revokeObjectURL(loadedPdf.url);
        };
    }, [loadedPdf]);
    const doodleDrawingRef = useRef(false);
    const activeDoodleModeRef = useRef('off');
    const lastDoodlePtRef = useRef(null);
    const lastMidPtRef = useRef(null);
    const activePointerIdRef = useRef(null);
    const speechRef = useRef(null);
    const dragStateRef = useRef(null);
    const stickyUpdateHandlerRef = useRef(null);
    const editorCaptureTimerRef = useRef(null);
    const stickyContentDraftsRef = useRef(new Map());
    const stickyContentTimersRef = useRef(new Map());

    useEffect(() => () => {
        if (editorCaptureTimerRef.current) clearTimeout(editorCaptureTimerRef.current);
        stickyContentTimersRef.current.forEach((timer) => clearTimeout(timer));
        stickyContentTimersRef.current.clear();
    }, []);

    const safeIndex = Math.min(currentPageIndex, Math.max(0, pages.length - 1));
    const currentPage = pages[safeIndex] || pages[0];
    const sidebarFolders = [
        ...new Set([
            ...customFolders,
            ...bookshelf.map((book) => book.folder || 'General'),
        ].filter(Boolean)),
    ];

    useEffect(() => {
        safeWriteJson(CUSTOM_FOLDERS_KEY, customFolders);
    }, [customFolders]);

    useEffect(() => {
        safeWriteJson(CUSTOM_FONTS_KEY, customFonts);
        customFonts.forEach((f) => {
            const clean = String(f.name || '').trim();
            if (!clean) return;
            const id = `custom-gfont-${clean.toLowerCase().replace(/\s+/g, '-')}`;
            if (document.getElementById(id)) return;
            const link = document.createElement('link');
            link.id = id;
            link.rel = 'stylesheet';
            link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(clean).replace(/%20/g, '+')}:wght@400;600;700&display=swap`;
            document.head.appendChild(link);
        });
    }, [customFonts]);

    useEffect(() => {
        safeWriteJson(CUSTOM_FONT_SIZES_KEY, customFontSizes);
    }, [customFontSizes]);

    // Persist state
    useEffect(() => {
        safeWriteJson(PAGES_KEY, pages);
    }, [pages]);

    useEffect(() => {
        safeWriteJson(BOOKSHELF_KEY, bookshelf);
    }, [bookshelf]);

    useEffect(() => {
        safeWriteJson(RECYCLE_KEY, recycleBin);
    }, [recycleBin]);

    useEffect(() => {
        safeWriteJson(FLASHCARDS_KEY, flashcards);
    }, [flashcards]);

    useEffect(() => {
        safeWriteJson(CUSTOM_STICKERS_KEY, customStickers);
    }, [customStickers]);

    useEffect(() => {
        if (activeBookId) {
            localStorage.setItem(ACTIVE_BOOK_KEY, activeBookId);
        } else {
            localStorage.removeItem(ACTIVE_BOOK_KEY);
        }
    }, [activeBookId]);

    // Hydrate active pages, bookshelf, recycle bin & flashcards from MongoDB when signed in
    useEffect(() => {
        if (!isAuthenticated) return undefined;
        let active = true;
        apiRequest('/notes/sync').then((res) => {
            if (!active || !res.ok || !res.data) return;
            if (Array.isArray(res.data.activePages)) {
                setPages(res.data.activePages.length > 0 ? res.data.activePages : [createBlankPage(1)]);
                setEditorSyncNonce((n) => n + 1);
            }
            if (Array.isArray(res.data.bookshelf)) {
                setBookshelf(res.data.bookshelf);
            }
            if (Array.isArray(res.data.recycleBin)) {
                setRecycleBin(res.data.recycleBin);
            }
            if (Array.isArray(res.data.flashcards)) {
                setFlashcards(res.data.flashcards);
            }
            hydratedNotesRef.current = true;
        });
        return () => {
            active = false;
        };
    }, [isAuthenticated]);

    // Debounced MongoDB sync for active pages & flashcards
    useEffect(() => {
        if (!isAuthenticated || !hydratedNotesRef.current) return undefined;
        const timer = window.setTimeout(() => {
            apiRequest('/notes/resources', {
                method: 'PUT',
                body: { activePages: pages, flashcards },
            });
        }, 900);
        return () => window.clearTimeout(timer);
    }, [isAuthenticated, pages, flashcards]);

    useEffect(() => {
        localStorage.setItem('notesPaperStyle', paperStyle);
    }, [paperStyle]);

    useEffect(() => {
        localStorage.setItem('notesPageColor', pageColor);
    }, [pageColor]);

    useEffect(() => {
        localStorage.setItem('notesLineColor', lineColor);
    }, [lineColor]);

    useEffect(() => {
        localStorage.setItem('notesStylusOnly', String(stylusOnly));
    }, [stylusOnly]);

    // Sync contentEditable DOM & doodle canvas ONLY when switching/loading pages
    useEffect(() => {
        if (editorRef.current && currentPage) {
            editorRef.current.innerHTML = currentPage.content || '';
        }
        const canvas = doodleCanvasRef.current;
        if (canvas && editorContainerRef.current) {
            const rect = editorContainerRef.current.getBoundingClientRect();
            canvas.width = Math.max(320, Math.floor(rect.width || 720));
            canvas.height = Math.max(520, Math.floor(rect.height || 520));
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, canvas.width, canvas.height);
            if (currentPage?.doodleDataUrl) {
                const img = new Image();
                img.onload = () => {
                    ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
                };
                img.src = currentPage.doodleDataUrl;
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [safeIndex, editorSyncNonce]);

    useEffect(() => {
        const container = editorContainerRef.current;
        const canvas = doodleCanvasRef.current;
        if (!container || !canvas) return undefined;
        let active = true;

        const resizeCanvas = () => {
            const rect = container.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const width = Math.max(320, Math.floor(rect.width));
            const height = Math.max(520, Math.floor(rect.height));
            if (canvas.width === width && canvas.height === height) return;

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, width, height);
            if (!ctx || !currentPage?.doodleDataUrl) return;

            const image = new Image();
            image.onload = () => {
                if (!active) return;
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            };
            image.src = currentPage.doodleDataUrl;
        };

        const observer = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(resizeCanvas);
        observer?.observe(container);
        window.addEventListener('resize', resizeCanvas);
        return () => {
            active = false;
            observer?.disconnect();
            window.removeEventListener('resize', resizeCanvas);
        };
    }, [currentPage?.doodleDataUrl, safeIndex, editorSyncNonce]);

    // Stop speech recognition on unmount
    useEffect(() => {
        return () => {
            try {
                speechRef.current?.stop();
            } catch {
                // Ignore
            }
        };
    }, []);

    const updateCurrentPage = useCallback(
        (updater) => {
            setPages((prev) =>
                prev.map((page, idx) =>
                    idx === safeIndex
                        ? typeof updater === 'function'
                            ? updater(page)
                            : { ...page, ...updater }
                        : page
                )
            );
        },
        [safeIndex]
    );

    const captureEditorHtml = useCallback(() => {
        if (!editorRef.current) return;
        if (editorCaptureTimerRef.current) {
            clearTimeout(editorCaptureTimerRef.current);
            editorCaptureTimerRef.current = null;
        }
        const snapshot = editorRef.current.cloneNode(true);
        snapshot.querySelectorAll('[data-active-table-cell]').forEach((cell) =>
            cell.removeAttribute('data-active-table-cell')
        );
        const html = snapshot.innerHTML;
        updateCurrentPage({ content: html });
    }, [updateCurrentPage]);

    const scheduleEditorCapture = useCallback(() => {
        if (editorCaptureTimerRef.current) clearTimeout(editorCaptureTimerRef.current);
        editorCaptureTimerRef.current = setTimeout(captureEditorHtml, 180);
    }, [captureEditorHtml]);

    const rememberTextSelection = (root = activeTextEditorRef.current) => {
        const selection = window.getSelection();
        if (
            root &&
            selection?.rangeCount &&
            root.contains(selection.anchorNode) &&
            root.contains(selection.focusNode)
        ) {
            savedTextRangeRef.current = { root, range: selection.getRangeAt(0).cloneRange() };
        }
    };

    const restoreTextSelection = (root = activeTextEditorRef.current) => {
        const saved = savedTextRangeRef.current;
        if (
            !root ||
            saved?.root !== root ||
            !saved.range.startContainer.isConnected ||
            !root.contains(saved.range.startContainer) ||
            !root.contains(saved.range.endContainer)
        ) {
            return false;
        }
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(saved.range);
        return true;
    };

    const persistTextEditor = useCallback((root) => {
        if (!root) return;
        if (root === editorRef.current) {
            captureEditorHtml();
            return;
        }
        const stickyId = root.dataset.stickyNoteId;
        if (!stickyId) return;
        const pendingTimer = stickyContentTimersRef.current.get(stickyId);
        if (pendingTimer) clearTimeout(pendingTimer);
        stickyContentTimersRef.current.delete(stickyId);
        stickyContentDraftsRef.current.delete(stickyId);
        const contentHtml = root.innerHTML;
        const content = root.innerText;
        updateCurrentPage((page) => ({
            ...page,
            stickyNotes: (page.stickyNotes || []).map((note) =>
                note.id === stickyId ? { ...note, content, contentHtml } : note
            ),
        }));
    }, [captureEditorHtml, updateCurrentPage]);

    // ===== FORMATTING COMMANDS =====
    const execFormat = (command, value = null) => {
        const root = activeTextEditorRef.current?.isConnected
            ? activeTextEditorRef.current
            : editorRef.current;
        if (!root) return;
        activeTextEditorRef.current = root;
        root.focus();
        restoreTextSelection(root);
        try {
            document.execCommand(command, false, value);
        } catch {
            // Fallback silently
        }
        rememberTextSelection(root);
        persistTextEditor(root);
    };

    const getCaretRangeFromPoint = (x, y) => {
        if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
        const position = document.caretPositionFromPoint?.(x, y);
        if (!position) return null;
        const range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        range.collapse(true);
        return range;
    };

    const beginTextHighlight = (event, root) => {
        if (!textHighlightMode) return false;
        const range = getCaretRangeFromPoint(event.clientX, event.clientY);
        if (!range || !root.contains(range.startContainer)) return false;
        event.preventDefault();
        event.stopPropagation();
        activeTextEditorRef.current = root;
        textHighlightDragRef.current = {
            root,
            pointerId: event.pointerId,
            startRange: range.cloneRange(),
        };
        savedTextRangeRef.current = { root, range: range.cloneRange() };
        return true;
    };

    const clearTextHighlight = () => {
        const root = activeTextEditorRef.current?.isConnected
            ? activeTextEditorRef.current
            : editorRef.current;
        if (!root) return;
        activeTextEditorRef.current = root;
        root.focus();
        restoreTextSelection(root);
        const selection = window.getSelection();
        if (!selection?.rangeCount || selection.isCollapsed) {
            showToast('Select text', 'Select highlighted text first to erase its highlight.', 'info');
            return;
        }
        const range = selection.getRangeAt(0);
        if (!root.contains(range.commonAncestorContainer)) return;
        const fragment = range.extractContents();
        fragment.querySelectorAll?.('mark, [style], [bgcolor]').forEach((element) => {
            element.style?.removeProperty('background-color');
            element.removeAttribute('bgcolor');
            if (element.tagName === 'MARK') {
                const span = document.createElement('span');
                for (const attribute of Array.from(element.attributes)) {
                    if (attribute.name !== 'style' || element.style.length > 0) {
                        span.setAttribute(attribute.name, element.getAttribute(attribute.name));
                    }
                }
                span.append(...Array.from(element.childNodes));
                element.replaceWith(span);
            } else if (!element.getAttribute('style')?.trim()) {
                element.removeAttribute('style');
            }
        });
        range.insertNode(fragment);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
        rememberTextSelection(root);
        persistTextEditor(root);
    };

    useEffect(() => {
        const handleMove = (event) => {
            const drag = textHighlightDragRef.current;
            if (!drag || event.pointerId !== drag.pointerId) return;
            const endRange = getCaretRangeFromPoint(event.clientX, event.clientY);
            if (!endRange || !drag.root.contains(endRange.startContainer)) return;
            const range = document.createRange();
            const order = drag.startRange.compareBoundaryPoints(
                window.Range.START_TO_START,
                endRange
            );
            if (order <= 0) {
                range.setStart(drag.startRange.startContainer, drag.startRange.startOffset);
                range.setEnd(endRange.startContainer, endRange.startOffset);
            } else {
                range.setStart(endRange.startContainer, endRange.startOffset);
                range.setEnd(drag.startRange.startContainer, drag.startRange.startOffset);
            }
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
            savedTextRangeRef.current = { root: drag.root, range: range.cloneRange() };
        };

        const handleUp = (event) => {
            const drag = textHighlightDragRef.current;
            if (!drag || event.pointerId !== drag.pointerId) return;
            textHighlightDragRef.current = null;
            const selection = window.getSelection();
            if (!selection?.rangeCount || selection.isCollapsed) return;
            drag.root.focus();
            document.execCommand('hiliteColor', false, highlightColor);
            rememberTextSelection(drag.root);
            persistTextEditor(drag.root);
        };

        window.addEventListener('pointermove', handleMove);
        window.addEventListener('pointerup', handleUp);
        window.addEventListener('pointercancel', handleUp);
        return () => {
            window.removeEventListener('pointermove', handleMove);
            window.removeEventListener('pointerup', handleUp);
            window.removeEventListener('pointercancel', handleUp);
        };
    }, [highlightColor, persistTextEditor]);

    const handleSaveCustomFont = () => {
        const clean = customFontDraft.trim().slice(0, 40);
        if (!clean) return;
        const val = `custom:${clean}`;
        if (!customFonts.some((f) => f.name.toLowerCase() === clean.toLowerCase())) {
            setCustomFonts((prev) => [...prev, { name: clean, value: val, label: clean }]);
        }
        handleSetTextFontFamily(val);
        setCustomFontDraft('');
        setFontModalOpen('');
        showToast('Font saved', `"${clean}" saved to your font list.`, 'success');
    };

    const handleSaveCustomFontSize = () => {
        const num = Math.max(8, Math.min(96, Math.round(Number(customSizeDraft))));
        if (!Number.isFinite(num)) return;
        const str = String(num);
        if (!FONT_SIZES.includes(str) && !customFontSizes.includes(str)) {
            setCustomFontSizes((prev) => [...prev, str].sort((a, b) => Number(a) - Number(b)));
        }
        handleSetTextFontSize(str);
        setCustomSizeDraft('');
        setFontModalOpen('');
        showToast('Font size saved', `${str}px added to font sizes.`, 'success');
    };

    const handleChangeSelectionCase = () => {
        const sel = window.getSelection();
        const text = sel?.toString() || '';
        if (!text) {
            showToast('Select text', 'Highlight text first to change its case.', 'info');
            return;
        }
        const isUpper = text === text.toUpperCase() && text !== text.toLowerCase();
        const isLower = text === text.toLowerCase();
        const next = isUpper
            ? text.toLowerCase()
            : isLower
              ? text.replace(/\b\w/g, (c) => c.toUpperCase())
              : text.toUpperCase();
        execFormat('insertText', next);
    };

    const handleFormatPainterClick = () => {
        if (formatPainterStyle) {
            setFormatPainterStyle(null);
            return;
        }
        try {
            const color = document.queryCommandValue('foreColor');
            const hilite = document.queryCommandValue('hiliteColor');
            const bold = document.queryCommandState('bold');
            const italic = document.queryCommandState('italic');
            const underline = document.queryCommandState('underline');
            setFormatPainterStyle({ color, hilite, bold, italic, underline });
            showToast('Format Painter ready', 'Select target text on the page to apply formatting.', 'info');
        } catch {
            // ignore
        }
    };

    const handleApplyFormatPainterOnSelection = () => {
        if (!formatPainterStyle) return;
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        if (formatPainterStyle.color) execFormat('foreColor', formatPainterStyle.color);
        if (formatPainterStyle.hilite) execFormat('hiliteColor', formatPainterStyle.hilite);
        if (formatPainterStyle.bold !== document.queryCommandState('bold')) execFormat('bold');
        if (formatPainterStyle.italic !== document.queryCommandState('italic')) execFormat('italic');
        if (formatPainterStyle.underline !== document.queryCommandState('underline')) execFormat('underline');
        setFormatPainterStyle(null);
    };

    const handleReplaceInEditor = (replaceAll = false) => {
        if (!editorRef.current || !findDraft) return;
        const esc = findDraft.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(esc, replaceAll ? 'gi' : 'i');
        const html = editorRef.current.innerHTML;
        const nextHtml = html.replace(re, (match) => (match ? replaceDraft : match));
        if (nextHtml === html) {
            showToast('Not found', `"${findDraft}" was not found on this page.`, 'info');
            return;
        }
        editorRef.current.innerHTML = nextHtml;
        captureEditorHtml();
        showToast(replaceAll ? 'Replaced all' : 'Replaced', `"${findDraft}" → "${replaceDraft}"`, 'success');
    };

    const selectedElementObj = selectedDecorId
        ? {
              kind: 'decor',
              item: (currentPage.decorItems || []).find((d) => d.id === selectedDecorId) || null,
          }
        : selectedStickyId
          ? {
                kind: 'sticky',
                item: (currentPage.stickyNotes || []).find((s) => s.id === selectedStickyId) || null,
            }
          : null;
    const activeStickyTextNote =
        (currentPage?.stickyNotes || []).find(
            (note) =>
                note.id ===
                (activeTextEditorRef.current?.isConnected
                    ? activeTextEditorRef.current.dataset.stickyNoteId || selectedStickyId
                    : selectedStickyId)
        ) || null;

    const handleElementAlignToPage = (align) => {
        if (!selectedElementObj?.item) return;
        const { kind, item } = selectedElementObj;
        const boxW = editorContainerRef.current?.clientWidth || 720;
        const boxH = editorContainerRef.current?.clientHeight || 960;
        const itemW = item.width || 190;
        const itemH = item.height || 140;
        const patch = {};
        if (align === 'left') patch.x = 18;
        if (align === 'center') patch.x = Math.max(12, Math.round((boxW - itemW) / 2));
        if (align === 'right') patch.x = Math.max(12, boxW - itemW - 18);
        if (align === 'top') patch.y = 18;
        if (align === 'middle') patch.y = Math.max(12, Math.round((boxH - itemH) / 2));
        if (align === 'bottom') patch.y = Math.max(12, boxH - itemH - 18);
        if (kind === 'decor') updateDecorItem(item.id, patch);
        else handleUpdateSticky(item.id, patch);
    };

    const handleDuplicateSelectedElement = () => {
        if (!selectedElementObj?.item) return;
        const { kind, item } = selectedElementObj;
        if (kind === 'decor') {
            const copy = {
                ...item,
                id: `decor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                x: item.x + 22,
                y: item.y + 22,
                zIndex: (item.zIndex || 20) + 1,
            };
            updateCurrentPage((p) => ({ ...p, decorItems: [...(p.decorItems || []), copy] }));
            setSelectedDecorId(copy.id);
        } else {
            const copy = {
                ...item,
                id: `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                x: item.x + 22,
                y: item.y + 22,
                zIndex: (item.zIndex || 18) + 1,
            };
            updateCurrentPage((p) => ({ ...p, stickyNotes: [...(p.stickyNotes || []), copy] }));
            setSelectedStickyId(copy.id);
        }
    };

    const handlePasteCopiedElement = () => {
        if (!copiedElement) return;
        if (copiedElement.kind === 'decor') {
            const copy = {
                ...copiedElement.item,
                id: `decor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                x: (copiedElement.item.x || 60) + 28,
                y: (copiedElement.item.y || 60) + 28,
            };
            updateCurrentPage((p) => ({ ...p, decorItems: [...(p.decorItems || []), copy] }));
            setSelectedDecorId(copy.id);
            setSelectedStickyId(null);
        } else {
            const copy = {
                ...copiedElement.item,
                id: `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                x: (copiedElement.item.x || 60) + 28,
                y: (copiedElement.item.y || 60) + 28,
            };
            updateCurrentPage((p) => ({ ...p, stickyNotes: [...(p.stickyNotes || []), copy] }));
            setSelectedStickyId(copy.id);
            setSelectedDecorId(null);
        }
    };

    const handleResetPaperColors = () => {
        setPageColor('#fffcf7');
        setLineColor('#ede0d4');
        showToast('Colors reset', 'Notepad page and line colors restored.', 'info');
    };

    // ===== DOODLE DRAWING (WITH STYLUS PRESSURE, SMOOTHING & PALM REJECTION) =====
    const getCanvasPoint = (e) => {
        const canvas = doodleCanvasRef.current;
        if (!canvas) return { x: 0, y: 0, pressure: 0.5 };
        const rect = canvas.getBoundingClientRect();
        const rawPressure =
            e.pointerType === 'pen' && Number.isFinite(e.pressure) && e.pressure > 0
                ? e.pressure
                : 0.5;
        return {
            x: ((e.clientX - rect.left) * canvas.width) / Math.max(1, rect.width),
            y: ((e.clientY - rect.top) * canvas.height) / Math.max(1, rect.height),
            pressure: rawPressure,
        };
    };

    const handleDoodleDown = (e, forcePen = false) => {
        const mode = forcePen ? 'pen' : doodleMode;
        if (mode === 'off') return;
        // Palm rejection: when Pencil Only is ON, ignore finger/palm touch while allowing pen & mouse
        if (stylusOnly && e.pointerType === 'touch') return;
        // Ignore secondary touches while already drawing with a pen/finger
        if (doodleDrawingRef.current && activePointerIdRef.current !== null) return;
        if (forcePen) {
            setDoodleMode('pen');
            setDecorMode(false);
        }
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        activePointerIdRef.current = e.pointerId;
        doodleDrawingRef.current = true;
        activeDoodleModeRef.current = mode;
        if (currentPage?.id) {
            setDoodleHistory((previous) => {
                const history = previous[currentPage.id] || { undo: [], redo: [] };
                return {
                    ...previous,
                    [currentPage.id]: {
                        undo: [
                            ...history.undo,
                            currentPage.doodleDataUrl || '',
                        ].slice(-30),
                        redo: [],
                    },
                };
            });
        }
        const pt = getCanvasPoint(e);
        lastDoodlePtRef.current = pt;
        lastMidPtRef.current = pt;

        // Draw crisp dot for taps/periods
        const ctx = doodleCanvasRef.current?.getContext('2d');
        if (ctx && mode === 'pen') {
            ctx.save();
            ctx.fillStyle = doodleColor;
            ctx.globalAlpha =
                doodleBrush === 'highlighter' ? 0.34 : doodleBrush === 'pencil' ? 0.68 : 1;
            const widthMult =
                doodleBrush === 'highlighter' ? 3.2 : doodleBrush === 'marker' ? 1.8 : 1;
            const r = Math.max(1, (doodleSize * widthMult * (0.55 + pt.pressure * 0.9)) / 2);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    };

    const handleDoodleMove = (e) => {
        if (!doodleDrawingRef.current || !doodleCanvasRef.current) return;
        if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
        if (stylusOnly && e.pointerType === 'touch') return;
        e.preventDefault();
        const ctx = doodleCanvasRef.current.getContext('2d');
        if (!ctx) return;

        // Support high-precision coalesced events on Apple Pencil / S-Pen when available
        const samples =
            typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
        const eventList = samples.length > 0 ? samples : [e];

        ctx.save();
        ctx.lineCap = doodleBrush === 'highlighter' ? 'square' : 'round';
        ctx.lineJoin = 'round';

        for (const ev of eventList) {
            const pt = getCanvasPoint(ev);
            const last = lastDoodlePtRef.current || pt;
            const prevMid = lastMidPtRef.current || last;
            const mid = { x: (last.x + pt.x) / 2, y: (last.y + pt.y) / 2 };

            if (activeDoodleModeRef.current === 'eraser') {
                ctx.globalCompositeOperation = 'destination-out';
                ctx.globalAlpha = 1;
                ctx.lineWidth = Math.max(12, doodleSize * 3);
            } else {
                ctx.globalCompositeOperation = 'source-over';
                ctx.strokeStyle = doodleColor;
                ctx.globalAlpha =
                    doodleBrush === 'highlighter'
                        ? 0.32
                        : doodleBrush === 'pencil'
                          ? 0.65
                          : 1;
                const brushMult =
                    doodleBrush === 'highlighter'
                        ? 3.4
                        : doodleBrush === 'marker'
                          ? 1.9
                          : doodleBrush === 'fountain'
                            ? 1.25
                            : 1;
                const pressureMult =
                    doodleBrush === 'fountain'
                        ? 0.3 + pt.pressure * 1.65
                        : ev.pointerType === 'pen'
                          ? 0.5 + pt.pressure * 1.2
                          : 1;
                ctx.lineWidth = Math.max(1, doodleSize * brushMult * pressureMult);
            }
            ctx.beginPath();
            ctx.moveTo(prevMid.x, prevMid.y);
            ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y);
            ctx.stroke();

            lastDoodlePtRef.current = pt;
            lastMidPtRef.current = mid;
        }
        ctx.restore();
    };

    const handleDoodleUp = (e) => {
        if (activePointerIdRef.current !== null && e?.pointerId !== undefined && e.pointerId !== activePointerIdRef.current) {
            return;
        }
        if (!doodleDrawingRef.current || !doodleCanvasRef.current) return;
        doodleDrawingRef.current = false;
        activePointerIdRef.current = null;
        activeDoodleModeRef.current = 'off';
        lastDoodlePtRef.current = null;
        lastMidPtRef.current = null;
        try {
            const url = doodleCanvasRef.current.toDataURL('image/png');
            updateCurrentPage({ doodleDataUrl: url });
        } catch (error) {
            showToast('Handwriting could not be saved', error.message || 'Try drawing again.', 'error');
        }
    };

    const handleClearDoodles = (notify = true) => {
        const canvas = doodleCanvasRef.current;
        if (!canvas || !currentPage?.id) return;
        setDoodleHistory((previous) => {
            const history = previous[currentPage.id] || { undo: [], redo: [] };
            return {
                ...previous,
                [currentPage.id]: {
                    undo: [...history.undo, currentPage.doodleDataUrl || ''].slice(-30),
                    redo: [],
                },
            };
        });
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        updateCurrentPage({ doodleDataUrl: '' });
        if (notify) showToast('Doodles cleared', 'Cleared drawings on this page.', 'info');
    };

    const applyDoodleHistory = (redo = false) => {
        if (!currentPage?.id || !doodleCanvasRef.current) return;
        const history = doodleHistory[currentPage.id] || { undo: [], redo: [] };
        const source = redo ? history.redo : history.undo;
        if (source.length === 0) return;
        const currentDataUrl = currentPage.doodleDataUrl || '';
        const dataUrl = source[source.length - 1];
        setDoodleHistory((previous) => ({
            ...previous,
            [currentPage.id]: {
                undo: redo
                    ? [...history.undo, currentDataUrl].slice(-30)
                    : history.undo.slice(0, -1),
                redo: redo
                    ? history.redo.slice(0, -1)
                    : [...history.redo, currentDataUrl].slice(-30),
            },
        }));

        const canvas = doodleCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            showToast('Undo unavailable', 'The handwriting layer could not be opened.', 'warning');
            return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!dataUrl) {
            updateCurrentPage({ doodleDataUrl: '' });
            return;
        }

        const image = new Image();
        image.onload = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            updateCurrentPage({ doodleDataUrl: dataUrl });
        };
        image.onerror = () => {
            showToast('Undo failed', 'The previous handwriting could not be restored.', 'warning');
        };
        image.src = dataUrl;
    };

    const handleBeautifyDoodles = () => {
        setHandwritingRecognitionProgress(null);
        setHandwritingToFontOpen(true);
    };

    const handleRecognizeHandwritingInk = async () => {
        setHandwritingRecognitionLoading(true);
        setHandwritingRecognitionProgress(null);
        try {
            return await recognizeHandwritingInk(
                doodleCanvasRef.current,
                setHandwritingRecognitionProgress
            );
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

    const handleApplyHandwritingBeautification = (fontClass, text) => {
        const safeFontClass = FONT_OPTIONS.some((font) => font.value === fontClass)
            ? fontClass
            : 'font-patrick';
        setFontFamily(safeFontClass);
        updateCurrentPage({ fontFamily: safeFontClass });
        if (!text.trim()) {
            showToast('Font applied', 'Existing note text now uses your selected handwritten font.', 'success');
            return;
        }
        if (!editorRef.current) return;
        const escaped = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        editorRef.current.innerHTML += `<p class="converted-handwriting ${safeFontClass}">${escaped}</p>`;
        captureEditorHtml();
        if (currentPage?.doodleDataUrl) handleClearDoodles(false);
        showToast(
            'Handwriting beautified',
            'Recognized words were added as editable text and the original ink can be restored with Undo.',
            'success'
        );
    };

    // ===== DECOR ITEMS =====
    const addDecorItem = (itemPatch) => {
        const nextZ =
            Math.max(20, ...(currentPage.decorItems || []).map((d) => Number(d.zIndex || 20))) + 1;
        const item = {
            id: `decor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x: 80 + ((currentPage.decorItems?.length || 0) % 5) * 32,
            y: 70 + ((currentPage.decorItems?.length || 0) % 4) * 34,
            width: 80,
            height: 80,
            rotation: 0,
            zIndex: nextZ,
            locked: false,
            ...itemPatch,
        };
        updateCurrentPage((page) => ({
            ...page,
            decorItems: [...(page.decorItems || []), item],
        }));
        setDecorMode(true);
        setDoodleMode('off');
        setSelectedDecorId(item.id);
    };

    const updateDecorItem = useCallback(
        (id, patch) => {
            updateCurrentPage((page) => ({
                ...page,
                decorItems: (page.decorItems || []).map((item) =>
                    item.id === id ? { ...item, ...patch } : item
                ),
            }));
        },
        [updateCurrentPage]
    );

    const removeDecorItem = (id) => {
        updateCurrentPage((page) => ({
            ...page,
            decorItems: (page.decorItems || []).filter((item) => item.id !== id),
        }));
        if (selectedDecorId === id) setSelectedDecorId(null);
    };

    const handleToggleSelectedLock = () => {
        if (!selectedDecorId) {
            showToast('Select decor', 'Click a sticker, image, or shape first.', 'info');
            return;
        }
        const target = (currentPage.decorItems || []).find((d) => d.id === selectedDecorId);
        if (!target) return;
        updateDecorItem(selectedDecorId, { locked: !target.locked });
    };

    const handleShiftSelectedZ = (delta) => {
        if (!selectedDecorId) {
            showToast('Select decor', 'Click a decor item first to change its layer order.', 'info');
            return;
        }
        handleMoveLayer(selectedDecorId, 'decor', delta > 0 ? 'forward' : 'backward');
    };

    const handleMoveLayer = (id, kind, placement) => {
        updateCurrentPage((page) => {
            const layers = [
                ...(page.decorItems || []).map((item) => ({ ...item, layerKind: 'decor' })),
                ...(page.stickyNotes || []).map((item) => ({ ...item, layerKind: 'sticky' })),
            ].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
            const index = layers.findIndex((item) => item.id === id && item.layerKind === kind);
            if (index < 0) return page;
            const [layer] = layers.splice(index, 1);
            const nextIndex =
                placement === 'front'
                    ? layers.length
                    : placement === 'back'
                      ? 0
                      : Math.max(0, Math.min(layers.length, index + (placement === 'forward' ? 1 : -1)));
            layers.splice(nextIndex, 0, layer);
            const ordered = layers.map(({ layerKind: _layerKind, ...item }, order) => ({
                ...item,
                zIndex: order + 10,
            }));
            return {
                ...page,
                decorItems: ordered.filter((item) => (page.decorItems || []).some((d) => d.id === item.id)),
                stickyNotes: ordered.filter((item) => (page.stickyNotes || []).some((s) => s.id === item.id)),
            };
        });
    };

    const openLayerContextMenu = (event, id, kind) => {
        event.preventDefault();
        event.stopPropagation();
        const bounds = editorContainerRef.current?.getBoundingClientRect();
        if (!bounds) return;
        if (kind === 'decor') setSelectedDecorId(id);
        setDecorContextMenu({
            id,
            kind,
            x: Math.max(0, Math.min(event.clientX - bounds.left, bounds.width - 190)),
            y: Math.max(0, Math.min(event.clientY - bounds.top, bounds.height - 180)),
        });
    };

    // Global pointer drag handler for decor, sticky notes, ruler & protractor
    useEffect(() => {
        const handleMove = (e) => {
            const drag = dragStateRef.current;
            if (!drag?.target) return;
            const dx = e.clientX - drag.startX;
            const dy = e.clientY - drag.startY;

            if (drag.kind === 'decor-move') {
                drag.patch = {
                    x: Math.max(0, drag.origX + dx),
                    y: Math.max(0, drag.origY + dy),
                };
                drag.target.style.left = `${drag.patch.x}px`;
                drag.target.style.top = `${drag.patch.y}px`;
            } else if (drag.kind === 'decor-resize') {
                const corner = drag.corner || 'se';
                let nextW = drag.origW;
                let nextH = drag.origH;
                let nextX = drag.origX;
                let nextY = drag.origY;

                if (corner.includes('e')) {
                    nextW = Math.max(36, drag.origW + dx);
                }
                if (corner.includes('w')) {
                    nextW = Math.max(36, drag.origW - dx);
                    nextX = drag.origX + (drag.origW - nextW);
                }
                if (corner.includes('s')) {
                    nextH = Math.max(12, drag.origH + dy);
                }
                if (corner.includes('n')) {
                    nextH = Math.max(12, drag.origH - dy);
                    nextY = drag.origY + (drag.origH - nextH);
                }
                drag.patch = {
                    x: Math.max(0, Math.round(nextX)),
                    y: Math.max(0, Math.round(nextY)),
                    width: Math.round(nextW),
                    height: Math.round(nextH),
                };
                drag.target.style.left = `${drag.patch.x}px`;
                drag.target.style.top = `${drag.patch.y}px`;
                drag.target.style.width = `${drag.patch.width}px`;
                drag.target.style.height = `${drag.patch.height}px`;
            } else if (drag.kind === 'decor-rotate') {
                const curAngle =
                    (Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX) * 180) / Math.PI;
                const nextRot = Math.round(drag.origRotate + (curAngle - drag.startAngle));
                drag.patch = { rotation: nextRot };
                drag.target.style.transform = `rotate(${nextRot}deg) scaleX(${drag.flipX ? -1 : 1}) scaleY(${drag.flipY ? -1 : 1})`;
                const badge = drag.target.querySelector('.notes-canva-angle-badge');
                if (badge) badge.textContent = `${((nextRot % 360) + 360) % 360}°`;
            } else if (drag.kind === 'sticky-rotate') {
                const curAngle =
                    (Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX) * 180) / Math.PI;
                const delta = ((curAngle - drag.startAngle + 540) % 360) - 180;
                const nextRotate = Math.round(drag.origRotate + delta);
                drag.patch = { rotation: nextRotate };
                drag.target.style.transform = `rotate(${nextRotate}deg)`;
                const badge = drag.target.querySelector('.notes-canva-angle-badge');
                if (badge) badge.textContent = `${((nextRotate % 360) + 360) % 360}°`;
            } else if (drag.kind === 'sticky-move') {
                drag.patch = {
                    x: Math.max(0, drag.origX + dx),
                    y: Math.max(0, drag.origY + dy),
                };
                drag.target.style.left = `${drag.patch.x}px`;
                drag.target.style.top = `${drag.patch.y}px`;
            } else if (drag.kind === 'table-move') {
                const left = Math.round(drag.origX + dx);
                const top = Math.round(drag.origY + dy);
                drag.target.style.left = `${left}px`;
                drag.target.style.top = `${top}px`;
                drag.patch = { left, top };
            } else if (drag.kind === 'sticky-resize') {
                drag.patch = {
                    width: Math.max(160, Math.round(drag.origW + dx)),
                    height: Math.max(54, Math.round(drag.origH + dy)),
                };
                drag.target.style.width = `${drag.patch.width}px`;
                drag.target.style.height = `${drag.patch.height}px`;
            } else if (drag.kind === 'ruler') {
                drag.patch = { x: Math.max(0, drag.origX + dx), y: Math.max(0, drag.origY + dy) };
                drag.target.style.left = `${drag.patch.x}px`;
                drag.target.style.top = `${drag.patch.y}px`;
            } else if (drag.kind === 'protractor') {
                drag.patch = { x: Math.max(0, drag.origX + dx), y: Math.max(0, drag.origY + dy) };
                drag.target.style.left = `${drag.patch.x}px`;
                drag.target.style.top = `${drag.patch.y}px`;
            }
        };

        const handleUp = () => {
            const drag = dragStateRef.current;
            if (drag?.patch) {
                if (drag.kind.startsWith('decor-')) {
                    updateDecorItem(drag.id, drag.patch);
                } else if (drag.kind.startsWith('sticky-')) {
                    stickyUpdateHandlerRef.current?.(drag.id, drag.patch);
                } else if (drag.kind === 'ruler') {
                    setRulerPos(drag.patch);
                } else if (drag.kind === 'protractor') {
                    setProtractorPos(drag.patch);
                }
            }
            if (drag?.kind === 'table-move') {
                captureEditorHtml();
                const containerRect = editorContainerRef.current?.getBoundingClientRect();
                const targetRect = drag.target.getBoundingClientRect();
                if (containerRect) {
                    setActiveTableBounds({
                        left: targetRect.left - containerRect.left,
                        top: targetRect.top - containerRect.top,
                    });
                }
            }
            dragStateRef.current = null;
            setRotatingDecorInfo(null);
        };

        window.addEventListener('pointermove', handleMove);
        window.addEventListener('pointerup', handleUp);
        window.addEventListener('pointercancel', handleUp);
        return () => {
            window.removeEventListener('pointermove', handleMove);
            window.removeEventListener('pointerup', handleUp);
            window.removeEventListener('pointercancel', handleUp);
        };
    }, [captureEditorHtml, updateDecorItem]);

    // ===== STICKY NOTES =====
    const handleAddStickyNote = () => {
        const stickyNotes = currentPage.stickyNotes || [];
        const note = {
            id: `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x: 28 + (stickyNotes.length % 5) * 24,
            y: 28 + (stickyNotes.length % 5) * 24,
            color: '#ffffff',
            width: 300,
            height: 88,
            rotation: -2,
            opacity: 58,
            content: '',
            zIndex:
                Math.max(
                    18,
                    ...stickyNotes.map((item) => item.zIndex || 18),
                    ...(currentPage.decorItems || []).map((item) => item.zIndex || 18)
                ) + 1,
        };
        updateCurrentPage((page) => ({
            ...page,
            stickyNotes: [...(page.stickyNotes || []), note],
        }));
        setSelectedStickyId(note.id);
        setSelectedDecorId(null);
        setDecorMode(false);
        setDoodleMode('off');
        showToast('Sticky note added', 'Write on it and use its color wheel to customize it.', 'success');
    };

    const handleUpdateSticky = useCallback((id, patch) => {
        updateCurrentPage((page) => ({
            ...page,
            stickyNotes: (page.stickyNotes || []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
        }));
    }, [updateCurrentPage]);
    stickyUpdateHandlerRef.current = handleUpdateSticky;

    const flushStickyContentSave = useCallback((stickyId) => {
        const timer = stickyContentTimersRef.current.get(stickyId);
        if (timer) clearTimeout(timer);
        stickyContentTimersRef.current.delete(stickyId);
        const draft = stickyContentDraftsRef.current.get(stickyId);
        stickyContentDraftsRef.current.delete(stickyId);
        if (draft) handleUpdateSticky(stickyId, draft);
    }, [handleUpdateSticky]);

    const scheduleStickyContentSave = useCallback((stickyId, draft) => {
        const existingTimer = stickyContentTimersRef.current.get(stickyId);
        if (existingTimer) clearTimeout(existingTimer);
        stickyContentDraftsRef.current.set(stickyId, draft);
        stickyContentTimersRef.current.set(
            stickyId,
            setTimeout(() => flushStickyContentSave(stickyId), 180)
        );
    }, [flushStickyContentSave]);

    const handleSetTextFontFamily = (value) => {
        const stickyId = activeStickyTextNote?.id;
        if (stickyId) {
            handleUpdateSticky(stickyId, { fontFamily: value });
            return;
        }
        setFontFamily(value);
        updateCurrentPage({ fontFamily: value });
    };

    const handleSetTextFontSize = (value) => {
        const stickyId = activeStickyTextNote?.id;
        if (stickyId) {
            handleUpdateSticky(stickyId, { fontSize: String(value) });
            return;
        }
        setFontSize(String(value));
    };

    const handleAdjustTextFontSize = (delta) => {
        const currentSize = Number(activeStickyTextNote?.fontSize || fontSize);
        handleSetTextFontSize(Math.max(10, Math.min(72, currentSize + delta)));
    };

    const handleDeleteSticky = (id) => {
        updateCurrentPage((page) => ({
            ...page,
            stickyNotes: (page.stickyNotes || []).filter((s) => s.id !== id),
        }));
    };

    // ===== TEMPLATES & SCRIBBLE =====
    const handleApplyTemplate = (templateId) => {
        captureEditorHtml();
        const plain = (editorRef.current?.textContent || '').trim();
        const hasRealContent =
            plain.length > 0 && !plain.includes('Start writing your notes here');

        const doApply = () => {
            const html = getTemplateHtml(templateId);
            const decor = getTemplateDecor(templateId);
            updateCurrentPage({
                name: getTemplateName(templateId),
                content: html,
                decorItems: decor,
            });
            setEditorSyncNonce((n) => n + 1);
            showToast('Template applied', 'Everything in this template is editable.', 'success');
        };

        if (hasRealContent) {
            openConfirm({
                title: 'Apply template?',
                message:
                    'This will replace the current page content. Your saved bookshelf notes will not be changed.',
                confirmText: 'Apply',
                danger: false,
                onConfirm: doApply,
            });
        } else {
            doApply();
        }
    };

    const handleInsertTextBlock = (text) => {
        if (!editorRef.current) return;
        const escaped = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\n/g, '<br>');
        editorRef.current.innerHTML += `<div style="margin:0.65rem 0;padding:0.6rem 0.75rem;border-left:3px solid var(--accent-dark);background:rgba(var(--accent-dark-rgb),0.08);border-radius:8px;">${escaped}</div>`;
        captureEditorHtml();
    };

    const handleInsertHtmlToEditor = (html) => {
        if (!editorRef.current || !html) return;
        editorRef.current.innerHTML += `<div style="margin:0.75rem 0;padding:0.75rem 0.9rem;border-left:3px solid var(--accent-dark);background:rgba(var(--accent-dark-rgb),0.06);border-radius:10px;">${html}</div>`;
        captureEditorHtml();
    };

    const handleInsertGraphImage = async (dataUrl) => {
        if (!dataUrl) return;
        let finalSrc = dataUrl;
        if (isAuthenticated) {
            try {
                const blob = await fetch(dataUrl).then((r) => r.blob());
                const uploaded = await uploadImageToCloud(blob, 'graph', 'graph-sketch.png');
                if (uploaded.ok && uploaded.url) finalSrc = uploaded.url;
            } catch {
                // Keep inline data URL fallback
            }
        }
        addDecorItem({
            type: 'image',
            src: finalSrc,
            alt: 'Graph sketch',
            width: 440,
            height: 253,
        });
        setSelectedStickyId(null);
        showToast(
            'Graph inserted',
            finalSrc.startsWith('http')
                ? 'Uploaded to Cloudinary as a movable image layer.'
                : 'Added as a movable image layer.',
            'success'
        );
    };

    const handleInsertLinkToEditor = (linkItem) => {
        if (!editorRef.current || !linkItem?.url) return;
        const esc = (s) =>
            String(s || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        const safeUrl = esc(linkItem.url);
        const safeTitle = esc(linkItem.title || linkItem.hostname);
        const safeCat = esc(linkItem.category || 'Link');
        editorRef.current.innerHTML += `<div style="margin:0.45rem 0;"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:rgba(150,120,90,0.14);color:inherit;text-decoration:underline;font-weight:600;">[${safeCat}] ${safeTitle}</a></div>`;
        captureEditorHtml();
        showToast('Link inserted', linkItem.title, 'success');
    };

    // ===== PAGE MANAGEMENT =====
    const switchPage = (targetIdx) => {
        const clamped = Math.max(0, Math.min(pages.length - 1, targetIdx));
        if (clamped === safeIndex) return;
        captureEditorHtml();
        setSelectedDecorId(null);
        setCurrentPageIndex(clamped);
    };

    const handleAddPage = () => {
        captureEditorHtml();
        const nextPage = createBlankPage(pages.length + 1);
        setPages((prev) => [...prev, nextPage]);
        setCurrentPageIndex(pages.length);
        showToast('Page added', nextPage.name, 'success');
    };

    const handleDuplicatePage = () => {
        captureEditorHtml();
        const copy = {
            ...currentPage,
            id: `page-${Date.now()}`,
            name: `${currentPage.name} (Copy)`,
            content: editorRef.current?.innerHTML || currentPage.content,
            decorItems: (currentPage.decorItems || []).map((d, i) => ({
                ...d,
                id: `decor-${Date.now()}-${i}`,
            })),
            stickyNotes: (currentPage.stickyNotes || []).map((s, i) => ({
                ...s,
                id: `sticky-${Date.now()}-${i}`,
            })),
        };
        const nextIndex = safeIndex + 1;
        setPages((prev) => [...prev.slice(0, nextIndex), copy, ...prev.slice(nextIndex)]);
        setCurrentPageIndex(nextIndex);
        showToast('Page duplicated', copy.name, 'success');
    };

    const handleOpenRename = () => {
        setRenameDraft(currentPage.name || `Page ${safeIndex + 1}`);
        setRenameModalOpen(true);
    };

    const handleConfirmRename = () => {
        const clean = renameDraft.trim();
        if (clean) {
            updateCurrentPage({ name: clean });
            showToast('Page renamed', clean, 'success');
        }
        setRenameModalOpen(false);
    };

    const handleClearPage = () => {
        openConfirm({
            title: 'Clear current page?',
            message: `Erase all text, drawings, stickers, and sticky notes on "${currentPage.name}"?`,
            confirmText: 'Clear page',
            danger: true,
            onConfirm: () => {
                if (editorRef.current) editorRef.current.innerHTML = '';
                const canvas = doodleCanvasRef.current;
                const ctx = canvas?.getContext('2d');
                if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                doodleDataUrlRef.current = '';
                updateCurrentPage({
                    content: '',
                    doodleDataUrl: '',
                    stickyNotes: [],
                    decorItems: [],
                });
                setSelectedDecorId(null);
                setEditorSyncNonce((n) => n + 1);
                showToast('Page cleared', `${currentPage.name} is blank again.`, 'info');
            },
        });
    };

    const handleDeletePage = () => {
        if (pages.length <= 1) {
            showToast('Cannot delete', 'Keep at least one page in your notebook.', 'warning');
            return;
        }
        openConfirm({
            title: 'Delete current page?',
            message: `Remove "${currentPage.name}" from this notebook?`,
            confirmText: 'Delete page',
            danger: true,
            onConfirm: () => {
                if (editorRef.current) editorRef.current.innerHTML = '';
                setPages((prev) => prev.filter((_, idx) => idx !== safeIndex));
                setCurrentPageIndex(Math.max(0, safeIndex - 1));
                setEditorSyncNonce((n) => n + 1);
                showToast('Page deleted', '', 'info');
            },
        });
    };

    // ===== IMPORT & EXPORT (WITH CLOUDINARY UPLOAD + LOCAL FALLBACK) =====
    const insertMovableImage = (src, label = 'Image') => {
        const probe = new Image();
        const place = (natW, natH) => {
            const editorW = editorContainerRef.current?.clientWidth || 680;
            const maxW = Math.min(360, Math.max(180, editorW - 80));
            const ratio = natW > 0 && natH > 0 ? natH / natW : 0.72;
            const width = Math.round(natW > 0 ? Math.min(maxW, Math.max(120, natW)) : maxW);
            const height = Math.round(Math.max(80, Math.min(440, width * ratio)));
            addDecorItem({
                type: 'image',
                src,
                alt: label,
                width,
                height,
                frameStyle: 'rounded',
                x: Math.max(16, Math.round((editorW - width) / 2)),
                y: 90 + ((currentPage.decorItems?.length || 0) % 4) * 28,
            });
        };
        probe.onload = () => place(probe.naturalWidth, probe.naturalHeight);
        probe.onerror = () => place(280, 200);
        probe.src = src;
    };

    const handleNotepadImageUpload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        if (isAuthenticated) {
            const uploaded = await uploadImageToCloud(file, 'note-image');
            if (uploaded.ok && uploaded.url) {
                insertMovableImage(uploaded.url, file.name);
                showToast(
                    'Image inserted',
                    `${file.name} added — drag, resize, align, or style it anytime.`,
                    'success'
                );
                return;
            }
        }

        const reader = new FileReader();
        reader.onload = () => {
            const src = String(reader.result || '');
            insertMovableImage(src, file.name);
            showToast(
                'Image added',
                'Click it to move, resize, align, add a frame, or delete.',
                'success'
            );
        };
        reader.readAsDataURL(file);
    };

    const finalizeCustomStickerUpload = async (file, stripBg) => {
        if (!file) return;
        setPendingStickerFile(null);
        let uploadFile = file;
        if (stripBg) {
            try {
                uploadFile = await removePlainStickerBackground(file);
            } catch {
                showToast('Background kept', 'Could not process this image locally, so the original was uploaded.', 'info');
            }
        }
        const uploaded = await uploadImageToCloud(uploadFile, 'study-cafe/notepad-stickers');
        if (!uploaded?.ok || !uploaded?.url) {
            showToast('Sticker upload failed', 'Image stickers are saved through Cloudinary only. Please try again.', 'warning');
            return;
        }
        const savedSticker = { id: `custom-sticker-${Date.now()}`, src: uploaded.url, label: file.name.replace(/\.[^.]+$/, '') || 'My sticker' };
        setCustomStickers((items) => [savedSticker, ...items]);
        addDecorItem({ type: 'image', src: savedSticker.src, alt: savedSticker.label, width: 140, height: 140 });
        showToast('Sticker saved', 'Saved to your Cloudinary sticker library and placed on this page.', 'success');
    };

    const handleCustomStickerUpload = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setPendingStickerFile(file);
    };

    const placeSavedSticker = (sticker) => {
        addDecorItem({ type: 'image', src: sticker.src, alt: sticker.label, width: 140, height: 140 });
        setDrawerType('');
    };

    const handleRenameSavedSticker = (sticker) => {
        setRenamingSticker(sticker);
        setStickerRenameDraft(sticker.label || 'Sticker');
    };

    const handleConfirmRenameSticker = () => {
        if (!renamingSticker) return;
        const clean = stickerRenameDraft.trim().slice(0, 28);
        if (!clean) return;
        setCustomStickers((prev) =>
            prev.map((s) => (s.id === renamingSticker.id ? { ...s, label: clean } : s))
        );
        setRenamingSticker(null);
        setStickerRenameDraft('');
        showToast('Sticker renamed', clean, 'success');
    };

    const getActiveTableCell = () => {
        const cell = activeTableCellRef.current;
        if (!cell?.isConnected || !editorRef.current?.contains(cell)) {
            activeTableCellRef.current = null;
            return null;
        }
        return cell;
    };

    const finishTableEdit = () => {
        captureEditorHtml();
        setActiveTableNonce((nonce) => nonce + 1);
    };

    const ensureTableResizableWrapper = (table) => {
        let wrapper = table?.closest('.notes-table-resizable');
        if (wrapper || !table?.parentElement) return wrapper;
        wrapper = document.createElement('div');
        wrapper.className = 'notes-table-resizable';
        wrapper.style.cssText =
            'position:relative;width:72%;height:230px;min-width:220px;min-height:110px;max-width:100%;overflow:auto;resize:both;box-sizing:border-box;margin:0.65rem 0;';
        table.parentElement.insertBefore(wrapper, table);
        wrapper.appendChild(table);
        table.style.width = '100%';
        table.style.height = '100%';
        return wrapper;
    };

    const removeTableInsertionDecoration = (table) => {
        const wrapper = table?.closest('div[style*="border-left"]');
        if (!wrapper) return false;
        ['border-left', 'background', 'padding', 'border-radius'].forEach((property) =>
            wrapper.style.removeProperty(property)
        );
        return true;
    };

    const handleTableCellFill = (color) => {
        const cell = getActiveTableCell();
        if (!cell) return;
        cell.style.backgroundColor = color;
        finishTableEdit();
    };

    const handleTableHeaderFill = (color) => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        if (!table) return;
        table.querySelectorAll('th').forEach((header) => {
            header.style.backgroundColor = color;
        });
        finishTableEdit();
    };

    const handleTableBorders = (color = tableBorderColor, width = tableBorderWidth) => {
        const table = getActiveTableCell()?.closest('table.notes-editable-table');
        if (!table) return;
        table.querySelectorAll('th, td').forEach((cell) => {
            cell.style.border = `${width}px solid ${color}`;
        });
        table.style.borderCollapse = 'collapse';
        finishTableEdit();
    };

    const handleApplyTableStyle = (style) => {
        const table = getActiveTableCell()?.closest('table.notes-editable-table');
        if (!table) return;
        const presets = {
            grid: { header: tableHeaderColor, body: tableBodyColor, stripe: '', border: tableBorderColor, width: tableBorderWidth },
            'light-blue': { header: '#dceaf5', body: '#ffffff', stripe: '#f1f6fb', border: '#aab8c5', width: 1 },
            'light-teal': { header: '#d9eee9', body: '#ffffff', stripe: '#eff8f5', border: '#9abcb3', width: 1 },
            'medium-blue': { header: '#5b9bd5', body: '#ffffff', stripe: '#d9eaf7', border: '#4472c4', width: 1 },
            'orange-accent': { header: '#ed7d31', body: '#ffffff', stripe: '#fce4d6', border: '#c65911', width: 1 },
            'green-banded': { header: '#70ad47', body: '#ffffff', stripe: '#e2f0d9', border: '#548235', width: 1 },
            'purple-accent': { header: '#8064a2', body: '#ffffff', stripe: '#e4dfec', border: '#60497a', width: 1 },
            'dark-header': { header: '#404040', body: '#ffffff', stripe: '#f2f2f2', border: '#7f7f7f', width: 1 },
            'teal-accent': { header: '#31869b', body: '#ffffff', stripe: '#dbeef3', border: '#246273', width: 1 },
            'rose-accent': { header: '#c0504d', body: '#ffffff', stripe: '#f2dcdb', border: '#943634', width: 1 },
            'gold-accent': { header: '#bf9000', body: '#ffffff', stripe: '#fff2cc', border: '#9c7400', width: 1 },
            'slate-banded': { header: '#44546a', body: '#ffffff', stripe: '#e9edf2', border: '#8497b0', width: 1 },
            'list-banded': { header: '#ffffff', body: '#ffffff', stripe: '#f2f2f2', border: '#d9d9d9', width: 1, minimal: true },
            'plain-table': { header: '#ffffff', body: '#ffffff', stripe: '', border: 'transparent', width: 0 },
            minimal: { header: '#ffffff', body: '#ffffff', stripe: '', border: '#aab8c5', width: 1, minimal: true },
            'no-borders': { header: '#ffffff', body: '#ffffff', stripe: '', border: 'transparent', width: 0 },
        };
        const preset = presets[style] || presets.grid;
        Array.from(table.rows).forEach((row, rowIndex) => {
            const isHeader = row.parentElement.tagName === 'THEAD';
            const bodyIndex = isHeader ? -1 : rowIndex;
            Array.from(row.cells).forEach((cell) => {
                cell.style.backgroundColor = isHeader
                    ? preset.header
                    : preset.stripe && bodyIndex % 2 === 1
                      ? preset.stripe
                      : preset.body;
                cell.style.border = preset.minimal
                    ? 'none'
                    : `${preset.width}px solid ${preset.border}`;
                cell.style.borderBottom = preset.minimal
                    ? `${preset.width}px solid ${preset.border}`
                    : '';
                if (['medium-blue', 'orange-accent', 'green-banded', 'purple-accent', 'dark-header', 'teal-accent', 'rose-accent', 'gold-accent', 'slate-banded'].includes(style)) {
                    if (isHeader) {
                        cell.style.color = '#ffffff';
                        cell.style.fontWeight = '700';
                    } else {
                        cell.style.color = '';
                        cell.style.fontWeight = '';
                    }
                } else {
                    cell.style.color = '';
                    cell.style.fontWeight = '';
                }
            });
        });
        table.style.borderCollapse = 'collapse';
        table.dataset.tableStyle = style;
        finishTableEdit();
    };

    const handleAddTableRow = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        if (!table) return;
        const body = table.tBodies[0] || table.createTBody();
        const activeRow = cell.parentElement;
        const rowIndex = activeRow.parentElement === body
            ? Array.from(body.rows).indexOf(activeRow) + 1
            : 0;
        const row = body.insertRow(rowIndex);
        const columnCount = Math.max(1, table.rows[0]?.cells.length || 1);
        for (let i = 0; i < columnCount; i += 1) {
            const addedCell = row.insertCell();
            addedCell.textContent = 'Cell';
            addedCell.style.backgroundColor = tableBodyColor;
            addedCell.style.border = `${tableBorderWidth}px solid ${tableBorderColor}`;
        }
        activeTableCellRef.current = row.cells[0];
        finishTableEdit();
    };

    const handleDeleteTableRow = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        if (!table || table.rows.length <= 1) return;
        const row = cell.parentElement;
        const nextCell = row.nextElementSibling?.cells?.[0] || row.previousElementSibling?.cells?.[0] || null;
        row.remove();
        activeTableCellRef.current = nextCell;
        finishTableEdit();
    };

    const handleAddTableColumn = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        if (!table) return;
        const columnIndex = Array.from(cell.parentElement.cells).indexOf(cell) + 1;
        table.querySelectorAll('tr').forEach((row) => {
            const reference = row.cells[columnIndex] || null;
            const newCell = document.createElement(row.parentElement.tagName === 'THEAD' ? 'th' : 'td');
            newCell.textContent = row.parentElement.tagName === 'THEAD' ? 'Header' : 'Cell';
            newCell.style.backgroundColor =
                row.parentElement.tagName === 'THEAD' ? tableHeaderColor : tableBodyColor;
            newCell.style.border = `${tableBorderWidth}px solid ${tableBorderColor}`;
            row.insertBefore(newCell, reference);
        });
        activeTableCellRef.current = cell.parentElement.cells[columnIndex];
        finishTableEdit();
    };

    const handleDeleteTableColumn = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        if (!table || !table.rows[0] || table.rows[0].cells.length <= 1) return;
        const columnIndex = Array.from(cell.parentElement.cells).indexOf(cell);
        table.querySelectorAll('tr').forEach((row) => row.cells[columnIndex]?.remove());
        activeTableCellRef.current = table.rows[0]?.cells[Math.min(columnIndex, table.rows[0].cells.length - 1)] || null;
        finishTableEdit();
    };

    const handleDeleteTable = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        if (!table) return;
        const resizableWrapper = table.closest('.notes-table-resizable');
        const insertionWrapper = resizableWrapper?.parentElement;
        (resizableWrapper || table).remove();
        if (
            insertionWrapper &&
            insertionWrapper !== editorRef.current &&
            !insertionWrapper.querySelector('table, img, canvas, video, audio') &&
            !insertionWrapper.textContent.trim() &&
            insertionWrapper.children.length <= 1
        ) {
            insertionWrapper.remove();
        }
        activeTableCellRef.current = null;
        setActiveTableBounds(null);
        setActiveTableNonce((nonce) => nonce + 1);
        captureEditorHtml();
        showToast('Table deleted', 'The selected table was removed from the page.', 'success');
    };

    const handleMergeTableCells = () => {
        const selection = window.getSelection();
        if (!selection?.rangeCount) return;
        const range = selection.getRangeAt(0);
        const getCell = (node) => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest('td, th');
        const firstCell = getCell(range.startContainer);
        const lastCell = getCell(range.endContainer);
        if (!firstCell || !lastCell || firstCell.parentElement !== lastCell.parentElement) {
            showToast('Select cells in one row', 'Drag across adjacent table cells, then choose Merge.', 'info');
            return;
        }
        const row = firstCell.parentElement;
        const cells = Array.from(row.cells);
        const start = cells.indexOf(firstCell);
        const end = cells.indexOf(lastCell);
        const left = Math.min(start, end);
        const right = Math.max(start, end);
        if (right === left) return;
        const merged = cells[left];
        for (let i = left + 1; i <= right; i += 1) {
            if (cells[i].innerHTML.trim()) {
                merged.insertAdjacentHTML('beforeend', `<br>${cells[i].innerHTML}`);
            }
            cells[i].remove();
        }
        merged.colSpan = right - left + 1;
        activeTableCellRef.current = merged;
        finishTableEdit();
    };

    const handleSplitTableCell = () => {
        const cell = getActiveTableCell();
        if (!cell || cell.colSpan <= 1) return;
        const extraCells = cell.colSpan - 1;
        cell.colSpan = 1;
        for (let i = 0; i < extraCells; i += 1) {
            const nextCell = document.createElement(cell.tagName.toLowerCase());
            nextCell.style.border = `${tableBorderWidth}px solid ${tableBorderColor}`;
            cell.after(nextCell);
        }
        finishTableEdit();
    };

    const handleSortTableColumn = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        const body = table?.tBodies[0];
        if (!cell || !body || body.rows.length < 2) return;
        const columnIndex = Array.from(cell.parentElement.cells).indexOf(cell);
        const rows = Array.from(body.rows).sort((a, b) => {
            const aValue = a.cells[columnIndex]?.textContent.trim() || '';
            const bValue = b.cells[columnIndex]?.textContent.trim() || '';
            const aNumber = Number(aValue);
            const bNumber = Number(bValue);
            return Number.isFinite(aNumber) && Number.isFinite(bNumber)
                ? aNumber - bNumber
                : aValue.localeCompare(bValue);
        });
        rows.forEach((row) => body.appendChild(row));
        finishTableEdit();
    };

    const updateGraphSeriesDraft = (id, patch) => {
        setGraphSeriesDrafts((series) =>
            series.map((item) => (item.id === id ? { ...item, ...patch } : item))
        );
    };

    const handleAddGraphSeriesDraft = () => {
        setGraphSeriesDrafts((series) => [
            ...series,
            {
                id: `series-${Date.now()}`,
                name: `Series ${series.length + 1}`,
                values: '',
                color: ['#4472c4', '#ed7d31', '#70ad47', '#a5a5a5'][series.length % 4],
            },
        ]);
    };

    const handleRemoveGraphSeriesDraft = (id) => {
        setGraphSeriesDrafts((series) => series.filter((item) => item.id !== id));
    };

    const openNewChartEditor = () => {
        setEditingChartId(null);
        setGraphTitleDraft('Study Progress');
        setGraphTypeDraft('column');
        setGraphLabelsDraft('Mon, Tue, Wed, Thu, Fri');
        setGraphSeriesDrafts([
            { id: `series-${Date.now()}`, name: 'Series 1', values: '25, 40, 35, 55, 50', color: '#4472c4' },
        ]);
        setGraphXAxisTitleDraft('Category');
        setGraphYAxisTitleDraft('Value');
        setGraphAxisMinDraft('');
        setGraphAxisMaxDraft('');
        setGraphAxisColorDraft('#666666');
        setGraphGridColorDraft('#d9d9d9');
        setGraphBackgroundDraft('#ffffff');
        setGraphShowGridDraft(true);
        setGraphShowLegendDraft(true);
        setGraphShowValuesDraft(true);
        setGraphShowPercentDraft(false);
        setTableGraphModal('graph');
    };

    const handleLoadChartFromTable = () => {
        const selectedCell = getActiveTableCell();
        const table = selectedCell?.closest('table.notes-editable-table');
        const rows = table ? Array.from(table.rows) : [];
        if (rows.length < 2 || rows[0].cells.length < 2) {
            showToast('Table data needed', 'Select a table with a header row, category column, and numeric data.', 'info');
            return;
        }

        const columnCount = Math.min(...rows.map((row) => row.cells.length));
        if (columnCount < 2) {
            showToast('Table data needed', 'The table needs a category column and at least one numeric series column.', 'info');
            return;
        }
        const dataRows = rows.slice(1);
        const labels = dataRows.map((row, index) => row.cells[0].textContent.trim() || `Row ${index + 1}`);
        const colors = ['#4472c4', '#ed7d31', '#70ad47', '#a5a5a5', '#ffc000', '#5b9bd5'];
        const series = Array.from({ length: columnCount - 1 }, (_, index) => {
            const columnIndex = index + 1;
            return {
                id: `table-series-${Date.now()}-${index}`,
                name: rows[0].cells[columnIndex].textContent.trim() || `Series ${index + 1}`,
                color: colors[index % colors.length],
                values: dataRows.map((row) => row.cells[columnIndex].textContent.trim()),
            };
        });
        const invalidSeries = series.find((item) =>
            item.values.some((value) => value === '' || !Number.isFinite(Number(value.replace(/,/g, ''))))
        );
        if (invalidSeries) {
            showToast('Table data must be numeric', `Check the values in "${invalidSeries.name}" and try again.`, 'warning');
            return;
        }

        setGraphLabelsDraft(labels.join(', '));
        setGraphSeriesDrafts(
            series.map((item) => ({
                ...item,
                values: item.values.map((value) => Number(value.replace(/,/g, ''))).join(', '),
            }))
        );
        setGraphAxisMinDraft('');
        setGraphAxisMaxDraft('');
        showToast('Table data loaded', `${labels.length} categories and ${series.length} data series are ready for the chart.`, 'success');
    };

    const handleSumTableColumn = () => {
        const cell = getActiveTableCell();
        const table = cell?.closest('table.notes-editable-table');
        const body = table?.tBodies[0];
        if (!cell || !body) return;
        const columnIndex = Array.from(cell.parentElement.cells).indexOf(cell);
        const values = Array.from(body.rows)
            .map((row) => Number(row.cells[columnIndex]?.textContent.trim()))
            .filter(Number.isFinite);
        if (values.length === 0) {
            showToast('No numbers in column', 'Add numeric values before using Sum.', 'info');
            return;
        }
        cell.textContent = String(values.reduce((sum, value) => sum + value, 0));
        finishTableEdit();
    };

    const handleInsertEditableTable = () => {
        const rowCount = Math.max(1, Math.min(12, Number(tableRowsDraft) || 3));
        const columnCount = Math.max(1, Math.min(8, Number(tableColsDraft) || 3));
        const border = `${tableBorderWidth}px solid ${tableBorderColor}`;
        const headerCells = Array.from(
            { length: columnCount },
            (_, index) =>
                `<th style="background-color:${tableHeaderColor};border:${border};padding:8px;text-align:left;">Header ${index + 1}</th>`
        ).join('');
        const bodyRows = Array.from({ length: Math.max(1, rowCount - 1) }, () => {
            const cells = Array.from(
                { length: columnCount },
                () =>
                    `<td style="background-color:${tableBodyColor};border:${border};padding:8px;">Cell</td>`
            ).join('');
            return `<tr>${cells}</tr>`;
        }).join('');
        const html = `<div class="notes-table-resizable" style="position:relative;width:72%;height:230px;min-width:220px;min-height:110px;max-width:100%;overflow:auto;resize:both;box-sizing:border-box;margin:0.65rem 0;"><table class="notes-editable-table" style="width:100%;height:100%;border-collapse:collapse;table-layout:fixed;"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div><p></p>`;
        if (!editorRef.current) return;
        editorRef.current.innerHTML += html;
        captureEditorHtml();
        const tables = editorRef.current?.querySelectorAll('table.notes-editable-table');
        const insertedTable = tables?.[tables.length - 1] || null;
        getActiveTableCell()?.removeAttribute('data-active-table-cell');
        activeTableCellRef.current = insertedTable?.rows?.[0]?.cells?.[0] || null;
        if (insertedTable) {
            insertedTable.rows[0].cells[0].setAttribute('data-active-table-cell', 'true');
            const containerRect = editorContainerRef.current?.getBoundingClientRect();
            const tableRect = insertedTable.parentElement.getBoundingClientRect();
            if (containerRect) {
                setActiveTableBounds({
                    left: tableRect.left - containerRect.left,
                    top: tableRect.top - containerRect.top,
                });
            }
        }
        setActiveTableNonce((nonce) => nonce + 1);
        setTableGraphModal('');
        showToast('Table inserted', `${rowCount}×${columnCount} formatted table added to your page.`, 'success');
    };

    const openChartEditor = (item) => {
        const chart = item.chart;
        setEditingChartId(item.id);
        setGraphTitleDraft(chart.title || '');
        setGraphTypeDraft(chart.type || 'column');
        setGraphLabelsDraft((chart.labels || []).join(', '));
        setGraphSeriesDrafts(
            (chart.series || []).map((series, index) => ({
                id: `edit-${item.id}-${index}`,
                name: series.name || `Series ${index + 1}`,
                values: (series.values || []).join(', '),
                color: series.color || '#4472c4',
            }))
        );
        setGraphXAxisTitleDraft(chart.xAxisTitle || '');
        setGraphYAxisTitleDraft(chart.yAxisTitle || '');
        setGraphAxisMinDraft(Number.isFinite(Number(chart.axisMin)) ? String(chart.axisMin) : '');
        setGraphAxisMaxDraft(Number.isFinite(Number(chart.axisMax)) ? String(chart.axisMax) : '');
        setGraphAxisColorDraft(chart.axisColor || '#666666');
        setGraphGridColorDraft(chart.gridColor || '#d9d9d9');
        setGraphBackgroundDraft(chart.backgroundColor || '#ffffff');
        setGraphShowGridDraft(chart.showGrid !== false);
        setGraphShowLegendDraft(chart.showLegend !== false);
        setGraphShowValuesDraft(Boolean(chart.showValues));
        setGraphShowPercentDraft(Boolean(chart.showPercent));
        setTableGraphModal('graph');
    };

    const handleInsertEditableGraph = () => {
        const labels = graphLabelsDraft.split(',').map((label) => label.trim()).filter(Boolean);
        const series = graphSeriesDrafts.map((draft, index) => ({
            name: draft.name.trim() || `Series ${index + 1}`,
            color: draft.color,
            values: draft.values.split(',').map((value) => value.trim()).filter(Boolean).map(Number),
        }));
        if (labels.length === 0 || series.length === 0 || series.some((item) => (
            item.values.length !== labels.length || item.values.some((value) => !Number.isFinite(value))
        ))) {
            showToast('Invalid chart data', 'Each series needs one valid number for every category.', 'warning');
            return;
        }
        if (['pie', 'doughnut'].includes(graphTypeDraft) && series[0].values.some((value) => value < 0)) {
            showToast('Invalid chart data', 'Pie and doughnut charts require non-negative values.', 'warning');
            return;
        }
        if (['pie', 'doughnut'].includes(graphTypeDraft) && series[0].values.every((value) => value === 0)) {
            showToast('Invalid chart data', 'Pie and doughnut charts need at least one value greater than zero.', 'warning');
            return;
        }
        const allValues = series.flatMap((item) => item.values);
        const minValue = graphAxisMinDraft.trim() === '' ? Math.min(0, ...allValues) : Number(graphAxisMinDraft);
        const maxValue = graphAxisMaxDraft.trim() === '' ? Math.max(1, ...allValues) : Number(graphAxisMaxDraft);
        if (!Number.isFinite(minValue) || !Number.isFinite(maxValue) || maxValue <= minValue) {
            showToast('Invalid axis range', 'The maximum axis value must be greater than the minimum.', 'warning');
            return;
        }
        const chart = {
            title: graphTitleDraft.trim(),
            type: graphTypeDraft,
            labels,
            series,
            xAxisTitle: graphXAxisTitleDraft.trim(),
            yAxisTitle: graphYAxisTitleDraft.trim(),
            axisMin: minValue,
            axisMax: maxValue,
            axisColor: graphAxisColorDraft,
            gridColor: graphGridColorDraft,
            backgroundColor: graphBackgroundDraft,
            showGrid: graphShowGridDraft,
            showLegend: graphShowLegendDraft,
            showValues: graphShowValuesDraft,
            showPercent: graphShowPercentDraft,
        };
        if (editingChartId) {
            updateDecorItem(editingChartId, { chart });
            setSelectedDecorId(editingChartId);
            showToast('Chart updated', `${chart.title || 'Chart'} settings saved.`, 'success');
        } else {
            addDecorItem({ type: 'chart', chart, width: 640, height: 360 });
            setSelectedStickyId(null);
            showToast('Chart inserted', `${chart.title || 'Chart'} added as an editable object.`, 'success');
        }
        setEditingChartId(null);
        setTableGraphModal('');
    };

    const handleCreateBookFolder = () => {
        const clean = newFolderName.trim().slice(0, 28);
        if (!clean) return;
        if (!customFolders.some((f) => f.toLowerCase() === clean.toLowerCase())) {
            setCustomFolders((prev) => [...prev, clean]);
        }
        setExpandedFolders((prev) => ({ ...prev, [clean]: true }));
        setBookFolderDraft(clean);
        setNewFolderName('');
        setNewFolderModalOpen(false);
        showToast('Folder created', `"${clean}" is ready in your library.`, 'success');
    };

    const deleteSavedSticker = (id) => {
        setCustomStickers((items) => items.filter((sticker) => sticker.id !== id));
        showToast('Sticker removed', 'Removed from your personal sticker library.', 'info');
    };

    const applyImportedDocToPages = (parsed) => {
        const baseTitle = String(parsed?.name || 'Imported Document').replace(/\.[^.]+$/, '');
        let chunkHtmls = [];
        if (Array.isArray(parsed?.pageHtmls) && parsed.pageHtmls.length > 0) {
            chunkHtmls = parsed.pageHtmls.flatMap((h) => splitHtmlIntoNotepadPages(h, 1650));
        } else {
            chunkHtmls = splitHtmlIntoNotepadPages(parsed?.html || '', 1650);
        }
        if (chunkHtmls.length === 0) {
            showToast('Nothing to import', 'No readable text was found in that document.', 'warning');
            return;
        }

        const currentPlain = (editorRef.current?.innerText || '').trim();
        const isCurrentEmpty =
            !currentPlain || /^start writing your notes here\.{0,3}$/i.test(currentPlain);

        const ts = Date.now();
        const newPages = chunkHtmls.map((content, idx) => ({
            id: `page-${ts}-${idx}`,
            name: chunkHtmls.length > 1 ? `${baseTitle} (${idx + 1})` : baseTitle,
            content,
            doodleDataUrl: '',
            decorItems: [],
            stickyNotes: [],
        }));

        if (isCurrentEmpty && pages.length === 1) {
            setPages(newPages);
            setCurrentPageIndex(0);
        } else {
            const startIdx = pages.length;
            setPages((prev) => [...prev, ...newPages]);
            setCurrentPageIndex(startIdx);
        }
        setEditorSyncNonce((n) => n + 1);
        showToast(
            `${String(parsed?.kind || 'DOC').toUpperCase()} imported`,
            `Split cleanly into ${newPages.length} Notepad page${newPages.length === 1 ? '' : 's'}.`,
            'success'
        );
    };

    const handleOpenPdfFile = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            showToast('PDF required', 'Please select a .pdf file to open in the PDF Viewer.', 'warning');
            return;
        }
        setLoadedPdf((prev) => {
            if (prev?.url) URL.revokeObjectURL(prev.url);
            return { name: file.name, url: URL.createObjectURL(file), file };
        });
        setAutumnToolTab('pdf');
        setNotesWorkbenchOpen(true);
        showToast('PDF opened', `${file.name} is ready in the PDF Viewer.`, 'success');
        uploadFileToCloud(file, 'document').then((uploaded) => {
            if (uploaded?.ok && uploaded.url) {
                setLoadedPdf((prev) =>
                    prev && prev.file === file ? { ...prev, cloudUrl: uploaded.url } : prev
                );
            }
        });
    };

    const handleExtractLoadedPdfToPages = async () => {
        if (!loadedPdf?.file) return;
        try {
            const parsed = await parseAnyDocument(loadedPdf.file);
            applyImportedDocToPages(parsed);
        } catch (err) {
            showToast('Extract failed', err?.message || 'Could not extract text from that PDF.', 'warning');
        }
    };

    const handleImportDocument = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.name.toLowerCase().endsWith('.pdf')) {
            setLoadedPdf((prev) => {
                if (prev?.url) URL.revokeObjectURL(prev.url);
                return { name: file.name, url: URL.createObjectURL(file), file };
            });
            setAutumnToolTab('pdf');
            setNotesWorkbenchOpen(true);
        }
        try {
            const parsed = await parseAnyDocument(file);
            applyImportedDocToPages(parsed);
            uploadFileToCloud(file, 'document').then((uploaded) => {
                if (uploaded?.ok && uploaded.url) {
                    showToast('Saved to Cloudinary', `${file.name} backed up to your cloud uploads.`, 'info');
                }
            });
        } catch (err) {
            showToast(
                'Import failed',
                err?.message || 'Could not read that file.',
                'warning'
            );
        }
    };

    const handleExportDocx = async () => {
        captureEditorHtml();
        const title = currentPage.name || 'study-cafe-notes';
        const plainText = editorRef.current?.innerText || '';

        if (window.docx?.Document && window.docx?.Packer && window.docx?.Paragraph) {
            try {
                const paragraphs = plainText.split(/\r?\n/).map(
                    (line) =>
                        new window.docx.Paragraph({
                            children: [new window.docx.TextRun(line)],
                        })
                );
                const doc = new window.docx.Document({ sections: [{ children: paragraphs }] });
                const blob = await window.docx.Packer.toBlob(doc);
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${title.replace(/\s+/g, '-').toLowerCase()}.docx`;
                a.click();
                URL.revokeObjectURL(url);
                showToast('Exported DOCX', `${title}.docx downloaded.`, 'success');
                return;
            } catch {
                // Fall back to .doc HTML download
            }
        }

        const htmlDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${editorRef.current?.innerHTML || ''}</body></html>`;
        const blob = new Blob([htmlDoc], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title.replace(/\s+/g, '-').toLowerCase()}.doc`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Exported document', `${title}.doc downloaded.`, 'success');
    };

    const handleExportPng = async () => {
        captureEditorHtml();
        if (!window.html2canvas || !editorContainerRef.current) {
            showToast('Export loading', 'html2canvas is not ready yet. Try again shortly.', 'warning');
            return;
        }
        const prevDecor = decorMode;
        setDecorMode(false);
        setSelectedDecorId(null);
        await new Promise((r) => window.setTimeout(r, 60));
        const canvas = await window.html2canvas(editorContainerRef.current, {
            backgroundColor: pageColor,
            scale: 2,
            useCORS: true,
        });
        setDecorMode(prevDecor);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${(currentPage.name || 'notes').replace(/\s+/g, '-').toLowerCase()}.png`;
        a.click();
        showToast('PNG exported', 'Current page saved as image.', 'success');
    };

    const handleExportPdf = async (allPages = false) => {
        captureEditorHtml();
        if (!window.jspdf?.jsPDF || !window.html2canvas || !editorContainerRef.current) {
            showToast('Export loading', 'PDF export libraries are still loading.', 'warning');
            return;
        }
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();

        if (!allPages) {
            const canvas = await window.html2canvas(editorContainerRef.current, {
                backgroundColor: pageColor,
                scale: 2,
                useCORS: true,
            });
            const ratio = Math.min((pageW - 40) / canvas.width, (pageH - 40) / canvas.height);
            pdf.addImage(
                canvas.toDataURL('image/png'),
                'PNG',
                20,
                20,
                canvas.width * ratio,
                canvas.height * ratio
            );
            pdf.save(`${(currentPage.name || 'notes').replace(/\s+/g, '-').toLowerCase()}.pdf`);
            showToast('PDF exported', 'Current page exported as PDF.', 'success');
            return;
        }

        // Multi-page text PDF export
        pages.forEach((p, idx) => {
            if (idx > 0) pdf.addPage();
            pdf.setFontSize(16);
            pdf.text(p.name || `Page ${idx + 1}`, 36, 44);
            pdf.setFontSize(11);
            const tmp = document.createElement('div');
            tmp.innerHTML = idx === safeIndex ? editorRef.current?.innerHTML || p.content : p.content;
            const lines = pdf.splitTextToSize(tmp.innerText || '', pageW - 72);
            pdf.text(lines, 36, 72);
        });
        pdf.save('study-cafe-notebook.pdf');
        showToast('All pages exported', `Exported ${pages.length} page(s) to PDF.`, 'success');
    };

    // ===== SPEECH TO NOTES =====
    const handleToggleSpeech = () => {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
            showToast('Unsupported', 'Speech recognition is not supported in this browser.', 'warning');
            return;
        }
        if (listeningSpeech) {
            try {
                speechRef.current?.stop();
            } catch {
                // Ignore
            }
            setListeningSpeech(false);
            return;
        }

        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = false;
        rec.lang = 'en-US';
        rec.onresult = (event) => {
            const transcript = Array.from(event.results)
                .slice(event.resultIndex)
                .map((r) => r[0]?.transcript || '')
                .join(' ')
                .trim();
            if (transcript && editorRef.current) {
                editorRef.current.innerHTML += ` ${transcript}`;
                captureEditorHtml();
            }
        };
        rec.onerror = () => setListeningSpeech(false);
        rec.onend = () => setListeningSpeech(false);
        speechRef.current = rec;
        rec.start();
        setListeningSpeech(true);
        showToast('Listening', 'Speak clearly to dictate into your notes.', 'info');
    };

    // ===== BOOKSHELF & RECYCLE BIN =====
    const handleOpenBookshelfModal = () => {
        captureEditorHtml();
        setBookTitleDraft(currentPage.name || 'Study Notebook');
        setBookFolderDraft('General');
        setBookshelfModalOpen(true);
    };

    const handleConfirmSaveBookshelf = () => {
        const title = bookTitleDraft.trim() || 'Untitled Notebook';
        const snapshotPages = pages.map((p, idx) =>
            idx === safeIndex ? { ...p, content: editorRef.current?.innerHTML || p.content } : p
        );
        const entry = {
            id: `book-${Date.now()}`,
            title,
            folder: bookFolderDraft,
            pinned: false,
            savedAt: new Date().toISOString(),
            pages: snapshotPages,
        };
        setBookshelf((prev) => [entry, ...prev]);
        setActiveBookId(entry.id);
        setBookshelfModalOpen(false);
        if (isAuthenticated) {
            apiRequest('/notes/notebooks', { method: 'POST', body: entry });
        }
        showToast('Saved to Bookshelf', `"${title}" added to ${bookFolderDraft}.`, 'success');
    };

    const handleLoadFromBookshelf = (id) => {
        const found = bookshelf.find((b) => b.id === id);
        if (!found || !Array.isArray(found.pages) || found.pages.length === 0) return;
        setActiveBookId(found.id);
        setPages(found.pages);
        setCurrentPageIndex(0);
        setEditorSyncNonce((n) => n + 1);
        showToast('Loaded from Bookshelf', found.title, 'success');
    };

    const purgeDeletedNoteMemory = (titles = []) => {
        const normalized = titles
            .map((t) => String(t || '').trim().toLowerCase())
            .filter((t) => t.length >= 2);
        if (normalized.length === 0) return;

        // Clear stale focusSubject if it matches a deleted notebook title
        try {
            const currentFocus = (localStorage.getItem('cafeFocusSubject') || '').trim().toLowerCase();
            if (currentFocus && normalized.some((t) => currentFocus.includes(t) || t.includes(currentFocus))) {
                localStorage.setItem('cafeFocusSubject', '');
            }
        } catch {
            // Ignore
        }

        // Remove saved AI chat threads referencing the deleted notebook title so memory never leaks them back
        try {
            const raw = JSON.parse(localStorage.getItem('studyCafeAiChatHistory') || '[]');
            if (Array.isArray(raw)) {
                const filtered = raw.filter((chat) => {
                    const titleLower = String(chat?.title || '').toLowerCase();
                    const mentionsDeletedTitle = normalized.some((t) => titleLower.includes(t));
                    const mentionsInMessages = (chat?.messages || []).some((m) => {
                        const textLower = String(m?.text || '').toLowerCase();
                        return normalized.some((t) => textLower.includes(t));
                    });
                    return !mentionsDeletedTitle && !mentionsInMessages;
                });
                localStorage.setItem('studyCafeAiChatHistory', JSON.stringify(filtered));
            }
        } catch {
            // Ignore
        }
    };

    const handleDeleteToBin = (id) => {
        const target = bookshelf.find((b) => b.id === id);
        if (!target) return;
        const wasOpen = activeBookId === id;
        setBookshelf((prev) => prev.filter((b) => b.id !== id));
        setRecycleBin((prev) => [{ ...target, deletedAt: new Date().toISOString() }, ...prev]);
        purgeDeletedNoteMemory([target.title]);
        if (wasOpen) {
            setActiveBookId(null);
            setPages([createBlankPage(1)]);
            setCurrentPageIndex(0);
            if (editorRef.current) editorRef.current.innerHTML = '';
            setEditorSyncNonce((n) => n + 1);
            setAiResetNonce((n) => n + 1);
        } else {
            setAiResetNonce((n) => n + 1);
        }
        if (isAuthenticated) {
            apiRequest(`/notes/notebooks/${encodeURIComponent(id)}`, {
                method: 'PUT',
                body: { inRecycleBin: true },
            });
        }
        showToast(
            'Moved to Recycle Bin',
            `${target.title} — removed from AI memory${wasOpen ? ' & editor cleared' : ''}.`,
            'info'
        );
    };

    const handleTogglePinBook = (id) => {
        const target = bookshelf.find((b) => b.id === id);
        const nextPinned = !target?.pinned;
        setBookshelf((prev) =>
            prev.map((b) => (b.id === id ? { ...b, pinned: nextPinned } : b))
        );
        if (isAuthenticated) {
            apiRequest(`/notes/notebooks/${encodeURIComponent(id)}`, {
                method: 'PUT',
                body: { pinned: nextPinned },
            });
        }
    };

    const handleDuplicateBook = (id) => {
        const target = bookshelf.find((b) => b.id === id);
        if (!target) return;
        const copy = {
            ...target,
            id: `book-${Date.now()}`,
            title: `${target.title} (Copy)`,
            pinned: false,
            savedAt: new Date().toISOString(),
        };
        setBookshelf((prev) => [copy, ...prev]);
        if (isAuthenticated) {
            apiRequest('/notes/notebooks', { method: 'POST', body: copy });
        }
        showToast('Duplicated', copy.title, 'success');
    };

    const handleRestoreFromBin = (id) => {
        const target = recycleBin.find((b) => b.id === id);
        if (!target) return;
        setRecycleBin((prev) => prev.filter((b) => b.id !== id));
        setBookshelf((prev) => [target, ...prev]);
        if (isAuthenticated) {
            apiRequest(`/notes/notebooks/${encodeURIComponent(id)}`, {
                method: 'PUT',
                body: { inRecycleBin: false },
            });
        }
        showToast('Restored', target.title, 'success');
    };

    const handlePermanentDelete = (id) => {
        const target = recycleBin.find((b) => b.id === id);
        setRecycleBin((prev) => prev.filter((b) => b.id !== id));
        if (target?.title) purgeDeletedNoteMemory([target.title]);
        setAiResetNonce((n) => n + 1);
        if (isAuthenticated) {
            apiRequest(`/notes/notebooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
        }
        showToast('Deleted permanently', '', 'info');
    };

    const handlePermanentDeleteBook = (id) => {
        const target = bookshelf.find((b) => b.id === id);
        if (!target) return;
        openConfirm({
            title: 'Delete notebook permanently?',
            message: `Permanently delete "${target.title}"? This cannot be undone (unlike Recycle Bin).`,
            confirmText: 'Delete permanently',
            danger: true,
            onConfirm: () => {
                const wasOpen = activeBookId === id;
                setBookshelf((prev) => prev.filter((b) => b.id !== id));
                purgeDeletedNoteMemory([target.title]);
                if (wasOpen) {
                    setActiveBookId(null);
                    setPages([createBlankPage(1)]);
                    setCurrentPageIndex(0);
                    if (editorRef.current) editorRef.current.innerHTML = '';
                    setEditorSyncNonce((n) => n + 1);
                }
                setAiResetNonce((n) => n + 1);
                if (isAuthenticated) {
                    apiRequest(`/notes/notebooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
                }
                showToast('Deleted permanently', target.title, 'info');
            },
        });
    };

    const handleEmptyBin = () => {
        purgeDeletedNoteMemory(recycleBin.map((b) => b.title));
        setRecycleBin([]);
        setAiResetNonce((n) => n + 1);
        if (isAuthenticated) {
            apiRequest('/notes/recycle-bin', { method: 'DELETE' });
        }
        showToast('Recycle Bin emptied', '', 'info');
    };

    const selectedShape = (currentPage?.decorItems || []).find(
        (item) => item.id === selectedDecorId && item.type === 'shape'
    );
    const selectedChart = (currentPage?.decorItems || []).find(
        (item) => item.id === selectedDecorId && item.type === 'chart'
    );
    const activeTableCell = getActiveTableCell();
    const pageLayers = [
        ...(currentPage?.decorItems || []).map((item) => ({ ...item, layerKind: 'decor' })),
        ...(currentPage?.stickyNotes || []).map((item) => ({ ...item, layerKind: 'sticky' })),
    ].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));

    return (
        <>
            <main className={`notes-page${isAutumnTheme ? ' autumn-notes-bento' : ''}`}>
                {isAutumnTheme && (
                    <div className="autumn-tab-ribbon autumn-notes-ribbon kilo-top-header" role="toolbar" aria-label="Notes quick actions">
                        <div className="autumn-ribbon-group">
                            {!notesSidebarOpen && (
                                <button
                                    type="button"
                                    className="autumn-ribbon-pill"
                                    onClick={() => setNotesSidebarOpen(true)}
                                    title="Open notebook library"
                                    aria-label="Open notebook library"
                                >
                                    <i className="fas fa-bars" />
                                </button>
                            )}
                            <button
                                type="button"
                                className="kilo-title-btn"
                                onClick={handleOpenRename}
                                title="Click to rename page"
                            >
                                <strong>{currentPage.name || 'Untitled Notes'}</strong>
                                <i className="fas fa-pen" />
                            </button>
                            <span className="autumn-ribbon-stat">
                                Page {safeIndex + 1} / {pages.length}
                            </span>
                        </div>

                        <div className="autumn-ribbon-group">
                            <button
                                type="button"
                                className="autumn-ribbon-pill"
                                onClick={() => setTemplatesOpen(true)}
                                title="Cornell, Grid & Study Templates"
                            >
                                <i className="fas fa-layer-group" /> Templates
                            </button>

                            <div className="kilo-dropdown-wrap">
                                <button
                                    type="button"
                                    className={`autumn-ribbon-pill${headerMenu === 'import' ? ' active' : ''}`}
                                    onClick={() => setHeaderMenu((m) => (m === 'import' ? '' : 'import'))}
                                >
                                    <i className="fas fa-file-import" /> Import <i className="fas fa-chevron-down" />
                                </button>
                                {headerMenu === 'import' && (
                                    <div className="kilo-dropdown-menu" onClick={() => setHeaderMenu('')}>
                                        <button type="button" onClick={() => docImportInputRef.current?.click()}>
                                            <i className="fas fa-file-word" /> Import Doc (PDF / DOCX / PPTX)
                                        </button>
                                        <button type="button" onClick={() => pdfViewerInputRef.current?.click()}>
                                            <i className="fas fa-file-pdf" /> Open PDF Viewer
                                        </button>
                                        <button type="button" onClick={() => imageInputRef.current?.click()}>
                                            <i className="fas fa-image" /> Insert Image
                                        </button>
                                        <button type="button" onClick={handleToggleSpeech}>
                                            <i className="fas fa-microphone" />{' '}
                                            {listeningSpeech ? 'Stop Dictation' : 'Speech-to-Notes'}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {listeningSpeech && (
                                <button
                                    type="button"
                                    className="autumn-ribbon-pill active"
                                    onClick={handleToggleSpeech}
                                    title="Stop voice dictation"
                                >
                                    <i className="fas fa-microphone-slash" /> Listening
                                </button>
                            )}

                            <button
                                type="button"
                                className="autumn-ribbon-pill"
                                onClick={() => {
                                    captureEditorHtml();
                                    showToast('Notes saved', 'All pages saved locally.', 'success');
                                }}
                                title="Save notes"
                            >
                                <i className="fas fa-save" /> Save
                            </button>

                            <div className="kilo-dropdown-wrap">
                                <button
                                    type="button"
                                    className={`autumn-ribbon-pill${headerMenu === 'export' ? ' active' : ''}`}
                                    onClick={() => setHeaderMenu((m) => (m === 'export' ? '' : 'export'))}
                                >
                                    <i className="fas fa-download" /> Export <i className="fas fa-chevron-down" />
                                </button>
                                {headerMenu === 'export' && (
                                    <div className="kilo-dropdown-menu" onClick={() => setHeaderMenu('')}>
                                        <button type="button" onClick={handleOpenBookshelfModal}>
                                            <i className="fas fa-book" /> Save to Bookshelf
                                        </button>
                                        <button type="button" onClick={() => handleExportPdf(false)}>
                                            <i className="fas fa-file-pdf" /> Export Page (PDF)
                                        </button>
                                        <button type="button" onClick={() => handleExportPdf(true)}>
                                            <i className="fas fa-file-pdf" /> Export All Pages (PDF)
                                        </button>
                                        <button type="button" onClick={handleExportDocx}>
                                            <i className="fas fa-file-word" /> Export DOCX
                                        </button>
                                        <button type="button" onClick={handleExportPng}>
                                            <i className="fas fa-file-image" /> Export PNG
                                        </button>
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                className={`autumn-ribbon-pill notes-tools-toggle${notesWorkbenchOpen ? ' active' : ''}`}
                                onClick={() => {
                                    setHeaderMenu('');
                                    setNotesWorkbenchOpen((open) => !open);
                                }}
                                title={notesWorkbenchOpen ? 'Close Studio' : 'Open Studio'}
                                aria-expanded={notesWorkbenchOpen}
                            >
                                <i className="fas fa-sparkles" /> Studio
                            </button>
                        </div>
                    </div>
                )}

                <div
                    className={`notes-container notes-studio-grid${notesSidebarOpen ? '' : ' sidebar-collapsed'}${notesWorkbenchOpen ? '' : ' tools-collapsed'}`}
                >
                    <aside className="notes-studio-sidebar" aria-label="Notebook library">
                        <div className="notes-studio-sidebar-head">
                            <span className="notes-studio-sidebar-mark">
                                <i className="fas fa-book-open" />
                            </span>
                            <div className="notes-studio-sidebar-title">
                                <strong>Study Cafe</strong>
                                <span>NOTES STUDIO</span>
                            </div>
                            <button
                                type="button"
                                className="notes-layout-toggle notes-sidebar-collapse"
                                onClick={() => setNotesSidebarOpen(false)}
                                title="Close notebook library"
                                aria-label="Close notebook library"
                                aria-expanded={notesSidebarOpen}
                            >
                                <i className="fas fa-chevron-left" />
                            </button>
                        </div>
                        <div className="notes-sidebar-actions-row">
                            <button
                                type="button"
                                className="notes-sidebar-add"
                                onClick={handleOpenBookshelfModal}
                                title="Save the current notebook to your library"
                            >
                                <i className="fas fa-plus" />
                                <span>Save notebook</span>
                            </button>
                            <button
                                type="button"
                                className="notes-sidebar-folder-btn"
                                onClick={() => setNewFolderModalOpen(true)}
                                title="Create new book folder"
                                aria-label="Create new book folder"
                            >
                                <i className="fas fa-folder-plus" />
                            </button>
                        </div>
                        <div className="notes-sidebar-library-list">
                            {sidebarFolders.map((folder) => {
                                const folderBooks = bookshelf.filter(
                                    (book) => (book.folder || 'General') === folder
                                );
                                const isFolderOpen = Boolean(expandedFolders[folder]);
                                return (
                                    <section className="notes-sidebar-folder" key={folder}>
                                        <button
                                            type="button"
                                            className="notes-sidebar-folder-head"
                                            onClick={() =>
                                                setExpandedFolders((prev) => ({
                                                    ...prev,
                                                    [folder]: !prev[folder],
                                                }))
                                            }
                                            aria-expanded={isFolderOpen}
                                        >
                                            <i
                                                className={`fas ${
                                                    isFolderOpen ? 'fa-chevron-down' : 'fa-chevron-right'
                                                } notes-folder-chevron`}
                                            />
                                            <i className="fas fa-folder" />
                                            <span>{folder}</span>
                                            <small>{folderBooks.length}</small>
                                        </button>
                                        {isFolderOpen && folderBooks.map((book) => (
                                            <div key={book.id} className="notes-sidebar-book-row">
                                                <button
                                                    type="button"
                                                    className="notes-sidebar-book"
                                                    onClick={() => handleLoadFromBookshelf(book.id)}
                                                    title={`Open ${book.title}`}
                                                >
                                                    <span className="notes-sidebar-book-cover">
                                                        <i className="fas fa-book-open" />
                                                    </span>
                                                    <span className="notes-sidebar-book-meta">
                                                        <strong>{book.title}</strong>
                                                        <small>
                                                            {(book.pages || []).length} page
                                                            {(book.pages || []).length === 1 ? '' : 's'}
                                                            {book.pinned ? ' · Pinned' : ''}
                                                        </small>
                                                    </span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className="notes-sidebar-book-del"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDeleteToBin(book.id);
                                                    }}
                                                    title={`Move ${book.title} to Recycle Bin (30-day restore)`}
                                                    aria-label={`Delete ${book.title}`}
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </div>
                                        ))}
                                        {isFolderOpen && folderBooks.length === 0 && (
                                            <small className="notes-folder-empty-hint">No notebooks yet</small>
                                        )}
                                    </section>
                                );
                            })}
                            {sidebarFolders.length === 0 && (
                                <p className="notes-sidebar-empty">
                                    No folders yet. Click the folder icon above to create one.
                                </p>
                            )}
                        </div>
                        <button
                            type="button"
                            className="notes-sidebar-library"
                            onClick={() => {
                                setAutumnToolTab('ai');
                                setNotesWorkbenchOpen(true);
                            }}
                            title="Open Notes Studio tools"
                        >
                            <i className="fas fa-layer-group" />
                            <span>Open Studio</span>
                        </button>
                    </aside>

                    {notesSidebarOpen && (
                        <button
                            type="button"
                            className="notes-sidebar-backdrop"
                            onClick={() => setNotesSidebarOpen(false)}
                            aria-label="Close notebook library"
                            tabIndex={-1}
                        />
                    )}
                    {notesWorkbenchOpen && (
                        <button
                            type="button"
                            className="notes-panel-backdrop"
                            onClick={() => setNotesWorkbenchOpen(false)}
                            aria-label="Close study tools panel"
                            tabIndex={-1}
                        />
                    )}
                    {/* LEFT COLUMN: Notepad + Graph Paper */}
                    <div className="notes-column notes-studio-main">
                        <div className="notes-card notepad-card">
                            {/* Hidden file inputs */}
                            <input
                                ref={imageInputRef}
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                onChange={handleNotepadImageUpload}
                            />
                            <input
                                ref={customStickerInputRef}
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                onChange={handleCustomStickerUpload}
                            />
                            <input
                                ref={docImportInputRef}
                                type="file"
                                accept={SUPPORTED_DOC_ACCEPT}
                                style={{ display: 'none' }}
                                onChange={handleImportDocument}
                            />
                            <input
                                ref={pdfViewerInputRef}
                                type="file"
                                accept=".pdf,application/pdf"
                                style={{ display: 'none' }}
                                onChange={handleOpenPdfFile}
                            />

                            {/* Sleek Floating Pill Toolbar (expands on click) */}
                            <div className={`notes-toolbar-shell${toolbarExpanded ? ' expanded' : ' collapsed'}`}>
                                <div className="toolbar-tabs-bar" role="tablist" aria-label="Notepad tools">
                                    <div className="toolbar-tabs-group">
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={toolbarExpanded && toolbarTab === 'format'}
                                            className={`toolbar-tab-btn${toolbarExpanded && toolbarTab === 'format' ? ' active' : ''}`}
                                            onClick={() => {
                                                setDoodleMode('off');
                                                setDecorMode(false);
                                                if (toolbarExpanded && toolbarTab === 'format') {
                                                    setToolbarExpanded(false);
                                                } else {
                                                    setToolbarTab('format');
                                                    setToolbarExpanded(true);
                                                }
                                                window.setTimeout(() => editorRef.current?.focus(), 0);
                                            }}
                                        >
                                            <i className="fas fa-font" /> Format
                                        </button>
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={toolbarExpanded && toolbarTab === 'layout'}
                                            className={`toolbar-tab-btn${toolbarExpanded && toolbarTab === 'layout' ? ' active' : ''}`}
                                            onClick={() => {
                                                setDoodleMode('off');
                                                setDecorMode(false);
                                                if (toolbarExpanded && toolbarTab === 'layout') {
                                                    setToolbarExpanded(false);
                                                } else {
                                                    setToolbarTab('layout');
                                                    setToolbarExpanded(true);
                                                }
                                            }}
                                        >
                                            <i className="fas fa-table-columns" /> Layout
                                        </button>
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={toolbarExpanded && toolbarTab === 'insert'}
                                            className={`toolbar-tab-btn${toolbarExpanded && toolbarTab === 'insert' ? ' active' : ''}`}
                                            onClick={() => {
                                                setDoodleMode('off');
                                                setDecorMode(false);
                                                if (toolbarExpanded && toolbarTab === 'insert') {
                                                    setToolbarExpanded(false);
                                                } else {
                                                    setToolbarTab('insert');
                                                    setToolbarExpanded(true);
                                                }
                                            }}
                                        >
                                            <i className="fas fa-square-plus" /> Insert
                                        </button>
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={toolbarExpanded && toolbarTab === 'draw'}
                                            className={`toolbar-tab-btn${toolbarExpanded && toolbarTab === 'draw' ? ' active' : ''}`}
                                            onClick={() => {
                                                if (toolbarExpanded && toolbarTab === 'draw') {
                                                    setToolbarExpanded(false);
                                                } else {
                                                    setToolbarTab('draw');
                                                    setToolbarExpanded(true);
                                                }
                                            }}
                                        >
                                            <i className="fas fa-pen-nib" /> Draw
                                            {(doodleMode !== 'off' || showRuler || showProtractor) && (
                                                <span className="toolbar-active-dot" />
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={toolbarExpanded && toolbarTab === 'decor'}
                                            className={`toolbar-tab-btn${toolbarExpanded && toolbarTab === 'decor' ? ' active' : ''}`}
                                            onClick={() => {
                                                if (toolbarExpanded && toolbarTab === 'decor') {
                                                    setToolbarExpanded(false);
                                                } else {
                                                    setToolbarTab('decor');
                                                    setToolbarExpanded(true);
                                                }
                                            }}
                                        >
                                            <i className="fas fa-icons" /> Decor
                                            {decorMode && <span className="toolbar-active-dot" />}
                                        </button>
                                    </div>

                                    <div className="toolbar-persistent-actions">
                                        <button
                                            type="button"
                                            className="toolbar-btn"
                                            onClick={() => execFormat('undo')}
                                            title="Undo"
                                        >
                                            <i className="fas fa-undo" />
                                        </button>
                                        <button
                                            type="button"
                                            className="toolbar-btn"
                                            onClick={() => execFormat('redo')}
                                            title="Redo"
                                        >
                                            <i className="fas fa-redo" />
                                        </button>
                                        <button
                                            type="button"
                                            className="toolbar-btn"
                                            onClick={handleClearPage}
                                            title="Clear current page"
                                        >
                                            <i className="fas fa-eraser" />
                                        </button>
                                        <button
                                            type="button"
                                            className="toolbar-btn"
                                            onClick={handleDeletePage}
                                            title="Delete page"
                                        >
                                            <i className="fas fa-trash" />
                                        </button>
                                    </div>
                                </div>

                                {toolbarExpanded && (
                                <div className="notes-toolbar">
                                    {toolbarTab === 'format' && (
                                        <div className="msword-ribbon">
                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('cut')} title="Cut">
                                                        <i className="fas fa-scissors" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('copy')} title="Copy">
                                                        <i className="fas fa-copy" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`toolbar-btn${formatPainterStyle ? ' active' : ''}`}
                                                        onClick={handleFormatPainterClick}
                                                        title="Format Painter"
                                                    >
                                                        <i className="fas fa-paint-roller" /> Painter
                                                    </button>
                                                </div>
                                                <span className="msword-section-label">Clipboard</span>
                                            </div>

                                            {activeTableCell && (
                                                <div className="msword-section table-editing-section">
                                                    <div className="msword-row">
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleAddTableRow} title="Insert row below">+ Row</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleDeleteTableRow} title="Delete selected row">− Row</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleAddTableColumn} title="Insert column to the right">+ Column</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleDeleteTableColumn} title="Delete selected column">− Column</button>
                                                        <button type="button" className="toolbar-btn danger" onMouseDown={(e) => e.preventDefault()} onClick={handleDeleteTable} title="Delete selected table">Delete Table</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleMergeTableCells} title="Merge selected cells">Merge</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleSplitTableCell} title="Split selected cell">Split</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleSortTableColumn} title="Sort rows by this column">Sort</button>
                                                        <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={handleSumTableColumn} title="Sum numeric cells in this column">Σ</button>
                                                        <select className="toolbar-select" defaultValue="grid" onChange={(e) => handleApplyTableStyle(e.target.value)} title="Table style">
                                                            <option value="grid">Current colors grid</option>
                                                            <option value="light-blue">Light Blue Grid</option>
                                                            <option value="light-teal">Light Teal Banded</option>
                                                            <option value="medium-blue">Medium Blue Accent</option>
                                                            <option value="orange-accent">Orange Accent</option>
                                                            <option value="green-banded">Green Banded</option>
                                                            <option value="purple-accent">Purple Accent</option>
                                                            <option value="dark-header">Dark Header</option>
                                                            <option value="teal-accent">Teal Accent</option>
                                                            <option value="rose-accent">Rose Accent</option>
                                                            <option value="gold-accent">Gold Accent</option>
                                                            <option value="slate-banded">Slate Banded</option>
                                                            <option value="list-banded">List Table</option>
                                                            <option value="plain-table">Plain Table</option>
                                                            <option value="minimal">Minimal</option>
                                                            <option value="no-borders">No Borders</option>
                                                        </select>
                                                    </div>
                                                    <div className="msword-row">
                                                        <label className="table-tool-color">
                                                            Cell
                                                            <input type="color" value={tableCellFillColor} onChange={(e) => { setTableCellFillColor(e.target.value); handleTableCellFill(e.target.value); }} />
                                                        </label>
                                                        <label className="table-tool-color">
                                                            Header
                                                            <input type="color" value={tableHeaderColor} onChange={(e) => { setTableHeaderColor(e.target.value); handleTableHeaderFill(e.target.value); }} />
                                                        </label>
                                                        <label className="table-tool-color">
                                                            Border
                                                            <input type="color" value={tableBorderColor} onChange={(e) => { setTableBorderColor(e.target.value); handleTableBorders(e.target.value); }} />
                                                        </label>
                                                        <label className="table-tool-range">
                                                            Border width
                                                            <input type="range" min="0" max="6" value={tableBorderWidth} onChange={(e) => { const width = Number(e.target.value); setTableBorderWidth(width); handleTableBorders(tableBorderColor, width); }} />
                                                        </label>
                                                        {[
                                                            ['left', 'Align left'],
                                                            ['center', 'Center'],
                                                            ['right', 'Align right'],
                                                        ].map(([align, title]) => (
                                                            <button
                                                                key={align}
                                                                type="button"
                                                                className="toolbar-btn"
                                                                title={title}
                                                                onMouseDown={(e) => e.preventDefault()}
                                                                onClick={() => {
                                                                    const cell = getActiveTableCell();
                                                                    if (cell) {
                                                                        cell.style.textAlign = align;
                                                                        finishTableEdit();
                                                                    }
                                                                }}
                                                            >
                                                                {align === 'left' ? 'L' : align === 'center' ? 'C' : 'R'}
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <span className="msword-section-label">Table Design &amp; Layout</span>
                                                </div>
                                            )}

                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <select
                                                        className="toolbar-select"
                                                        value={activeStickyTextNote?.fontFamily || currentPage?.fontFamily || fontFamily}
                                                        onChange={(e) => handleSetTextFontFamily(e.target.value)}
                                                        title="Font family"
                                                    >
                                                        {FONT_OPTIONS.map((f) => (
                                                            <option key={f.value} value={f.value}>
                                                                {f.label}
                                                            </option>
                                                        ))}
                                                        {customFonts.map((f) => (
                                                            <option key={f.value} value={f.value}>
                                                                {f.label} ★
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() => setFontModalOpen('font')}
                                                        title="Add & save custom font"
                                                    >
                                                        + Font
                                                    </button>
                                                    <select
                                                        className="toolbar-select"
                                                        value={activeStickyTextNote?.fontSize || fontSize}
                                                        onChange={(e) => handleSetTextFontSize(e.target.value)}
                                                        title="Font size"
                                                    >
                                                        {[...new Set([...FONT_SIZES, ...customFontSizes])]
                                                            .sort((a, b) => Number(a) - Number(b))
                                                            .map((sz) => (
                                                                <option key={sz} value={sz}>
                                                                    {sz}px
                                                                </option>
                                                            ))}
                                                    </select>
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() => setFontModalOpen('size')}
                                                        title="Add & save custom font size"
                                                    >
                                                        + Size
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => handleAdjustTextFontSize(2)} title="Increase font size">
                                                        A^
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => handleAdjustTextFontSize(-2)} title="Decrease font size">
                                                        Av
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={handleChangeSelectionCase} title="Change Case">
                                                        Aa
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('removeFormat')} title="Clear formatting">
                                                        <i className="fas fa-eraser" />
                                                    </button>
                                                </div>
                                                <div className="msword-row">
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('bold')} title="Bold">
                                                        <i className="fas fa-bold" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('italic')} title="Italic">
                                                        <i className="fas fa-italic" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('underline')} title="Underline">
                                                        <i className="fas fa-underline" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('strikeThrough')} title="Strikethrough">
                                                        <i className="fas fa-strikethrough" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('subscript')} title="Subscript">
                                                        x₂
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('superscript')} title="Superscript">
                                                        x²
                                                    </button>
                                                    <div className="color-picker-wrapper" title="Text color">
                                                        <input
                                                            type="color"
                                                            value={textColor}
                                                            aria-label="Text color"
                                                            onPointerDown={() => rememberTextSelection()}
                                                            onChange={(e) => {
                                                                setTextColor(e.target.value);
                                                                execFormat('foreColor', e.target.value);
                                                            }}
                                                        />
                                                    </div>
                                                    <div className="highlighter-colors">
                                                        <button
                                                            type="button"
                                                            className={`toolbar-btn text-highlight-tool-btn${textHighlightMode ? ' active' : ''}`}
                                                            onMouseDown={(e) => {
                                                                e.preventDefault();
                                                                rememberTextSelection();
                                                            }}
                                                            onClick={() => setTextHighlightMode((enabled) => !enabled)}
                                                            title="Toggle drag-to-highlight text"
                                                        >
                                                            <i className="fas fa-highlighter" /> Highlight
                                                        </button>
                                                        {HIGHLIGHTER_PRESETS.slice(0, 5).map((hl) => (
                                                            <button
                                                                key={hl.label}
                                                                type="button"
                                                                className="highlighter-btn"
                                                                style={{ backgroundColor: hl.color }}
                                                                title={hl.label}
                                                                onMouseDown={(e) => {
                                                                    e.preventDefault();
                                                                    rememberTextSelection();
                                                                }}
                                                                onClick={() => {
                                                                    setHighlightColor(hl.color);
                                                                    setTextHighlightMode(true);
                                                                    execFormat('hiliteColor', hl.color);
                                                                }}
                                                            />
                                                        ))}
                                                        <div className="color-picker-wrapper" title="Custom highlight">
                                                            <input
                                                                type="color"
                                                                value={highlightColor}
                                                                aria-label="Custom highlight color"
                                                                onPointerDown={() => rememberTextSelection()}
                                                                onChange={(e) => {
                                                                    setHighlightColor(e.target.value);
                                                                    setTextHighlightMode(true);
                                                                    execFormat('hiliteColor', e.target.value);
                                                                }}
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="toolbar-btn"
                                                            onMouseDown={(e) => {
                                                                e.preventDefault();
                                                                rememberTextSelection();
                                                            }}
                                                            onClick={clearTextHighlight}
                                                            title="Erase highlight only"
                                                        >
                                                            <i className="fas fa-eraser" /> Erase highlight
                                                        </button>
                                                    </div>
                                                </div>
                                                <span className="msword-section-label">Font</span>
                                            </div>

                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('insertUnorderedList')} title="Bullets">
                                                        <i className="fas fa-list-ul" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('insertOrderedList')} title="Numbering">
                                                        <i className="fas fa-list-ol" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('outdent')} title="Decrease indent">
                                                        <i className="fas fa-outdent" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('indent')} title="Increase indent">
                                                        <i className="fas fa-indent" />
                                                    </button>
                                                </div>
                                                <div className="msword-row">
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('justifyLeft')} title="Align Left">
                                                        <i className="fas fa-align-left" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('justifyCenter')} title="Align Center">
                                                        <i className="fas fa-align-center" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('justifyRight')} title="Align Right">
                                                        <i className="fas fa-align-right" />
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('justifyFull')} title="Justify">
                                                        <i className="fas fa-align-justify" />
                                                    </button>
                                                    <select
                                                        className="toolbar-select"
                                                        value={currentPage?.lineSpacing || '1.75'}
                                                        onChange={(e) => updateCurrentPage({ lineSpacing: e.target.value })}
                                                        title="Line spacing"
                                                    >
                                                        <option value="1.2">1.0×</option>
                                                        <option value="1.5">1.15×</option>
                                                        <option value="1.75">1.5×</option>
                                                        <option value="2.2">2.0×</option>
                                                    </select>
                                                </div>
                                                <span className="msword-section-label">Paragraph</span>
                                            </div>

                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <button
                                                        type="button"
                                                        className={`toolbar-btn${findReplaceOpen ? ' active' : ''}`}
                                                        onClick={() => setFindReplaceOpen((o) => !o)}
                                                        title="Find & Replace"
                                                    >
                                                        <i className="fas fa-magnifying-glass" /> Find / Replace
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => execFormat('selectAll')} title="Select All">
                                                        <i className="fas fa-object-group" /> Select All
                                                    </button>
                                                </div>
                                                <span className="msword-section-label">Editing</span>
                                            </div>
                                        </div>
                                    )}

                                    {toolbarTab === 'layout' && (
                                        <div className="msword-ribbon">
                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <select className="toolbar-select" value={paperStyle} onChange={(e) => setPaperStyle(e.target.value)} title="Paper style">
                                                        {PAPER_STYLES.map((p) => (
                                                            <option key={p.value} value={p.value}>
                                                                {p.label}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <span className="toolbar-label">Page:</span>
                                                    <div className="color-picker-wrapper">
                                                        <input type="color" value={pageColor} onChange={(e) => setPageColor(e.target.value)} title="Page color" />
                                                    </div>
                                                    <span className="toolbar-label">Lines:</span>
                                                    <div className="color-picker-wrapper">
                                                        <input type="color" value={lineColor} onChange={(e) => setLineColor(e.target.value)} title="Line color" />
                                                    </div>
                                                    <button type="button" className="toolbar-btn mini-reset" onClick={handleResetPaperColors}>
                                                        Reset
                                                    </button>
                                                </div>
                                                <div className="msword-row">
                                                    <select
                                                        className="toolbar-select"
                                                        value={currentPage?.borderStyle || 'none'}
                                                        onChange={(e) => updateCurrentPage({ borderStyle: e.target.value })}
                                                        title="Page border style"
                                                    >
                                                        {PAGE_BORDER_STYLES.map((b) => (
                                                            <option key={b.value} value={b.value}>
                                                                {b.label}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <div className="color-picker-wrapper" title="Border color">
                                                        <input
                                                            type="color"
                                                            value={currentPage?.borderColor || '#c89b6e'}
                                                            onChange={(e) => updateCurrentPage({ borderColor: e.target.value })}
                                                        />
                                                    </div>
                                                    <span className="toolbar-label">Thickness:</span>
                                                    <input
                                                        type="range"
                                                        min="1"
                                                        max="16"
                                                        value={currentPage?.borderWidth || 2}
                                                        onChange={(e) => updateCurrentPage({ borderWidth: Number(e.target.value) })}
                                                        style={{ width: 70 }}
                                                        title="Border thickness meter"
                                                    />
                                                    <span className="toolbar-label">{currentPage?.borderWidth || 2}px</span>
                                                </div>
                                                <span className="msword-section-label">Page &amp; Border</span>
                                            </div>

                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <select
                                                        className="toolbar-select"
                                                        value={currentPage?.marginPreset || 'normal'}
                                                        onChange={(e) => updateCurrentPage({ marginPreset: e.target.value })}
                                                        title="Margins"
                                                    >
                                                        <option value="narrow">Margins: Narrow</option>
                                                        <option value="normal">Margins: Normal</option>
                                                        <option value="wide">Margins: Wide</option>
                                                    </select>
                                                    <select
                                                        className="toolbar-select"
                                                        value={currentPage?.orientation || 'portrait'}
                                                        onChange={(e) => updateCurrentPage({ orientation: e.target.value })}
                                                        title="Orientation"
                                                    >
                                                        <option value="portrait">Portrait (A4)</option>
                                                        <option value="landscape">Landscape</option>
                                                    </select>
                                                    <select
                                                        className="toolbar-select"
                                                        value={currentPage?.columns || '1'}
                                                        onChange={(e) => updateCurrentPage({ columns: e.target.value })}
                                                        title="Columns"
                                                    >
                                                        <option value="1">1 Column</option>
                                                        <option value="2">2 Columns</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        className={`toolbar-btn${showLineNumbers ? ' active' : ''}`}
                                                        onClick={() => setShowLineNumbers((v) => !v)}
                                                        title="Line Numbers"
                                                    >
                                                        # Lines
                                                    </button>
                                                </div>
                                                <span className="msword-section-label">Page Setup</span>
                                            </div>
                                        </div>
                                    )}

                                    {toolbarTab === 'insert' && (
                                        <div className="msword-ribbon">
                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <button type="button" className="toolbar-btn" onClick={handleAddPage}>
                                                        <i className="fas fa-file" /> Blank Page
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() => handleInsertHtmlToEditor('<hr style="border:0;border-top:2px dashed #c89b6e;margin:1rem 0;" /><p></p>')}
                                                    >
                                                        <i className="fas fa-grip-lines" /> Break
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => setTableGraphModal('table')}>
                                                        <i className="fas fa-table" /> Table
                                                    </button>
                                                </div>
                                                <span className="msword-section-label">Pages &amp; Tables</span>
                                            </div>

                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <button type="button" className="toolbar-btn" onClick={() => imageInputRef.current?.click()}>
                                                        <i className="fas fa-image" /> Picture
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => setDrawerType('shapes')}>
                                                        <i className="fas fa-shapes" /> Shapes
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={() => setDrawerType('stickers')}>
                                                        <i className="fas fa-icons" /> Stickers
                                                    </button>
                                                    <button type="button" className="toolbar-btn" onClick={openNewChartEditor}>
                                                        <i className="fas fa-chart-column" /> Chart
                                                    </button>
                                                    {selectedChart && (
                                                        <button
                                                            type="button"
                                                            className="toolbar-btn"
                                                            onClick={() => openChartEditor(selectedChart)}
                                                            title="Edit chart data, axes, and style"
                                                        >
                                                            Edit selected chart
                                                        </button>
                                                    )}
                                                </div>
                                                <span className="msword-section-label">Illustrations</span>
                                            </div>

                                            <div className="msword-section">
                                                <div className="msword-row">
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() =>
                                                            handleInsertHtmlToEditor(
                                                                `<div style="border-bottom:1.5px solid #d9c7b5;padding-bottom:6px;margin-bottom:10px;color:#7a6552;font-size:0.85em;">Header · ${currentPage.name}</div><p></p>`
                                                            )
                                                        }
                                                    >
                                                        Header
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() =>
                                                            handleInsertHtmlToEditor(
                                                                `<div style="border-top:1.5px solid #d9c7b5;padding-top:6px;margin-top:14px;color:#7a6552;font-size:0.85em;">Page ${safeIndex + 1} of ${pages.length}</div>`
                                                            )
                                                        }
                                                    >
                                                        Footer / Page #
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() =>
                                                            handleInsertHtmlToEditor(
                                                                '<div style="border:1.5px solid #9c7b5c;border-radius:8px;padding:10px 12px;margin:0.6rem 0;background:rgba(255,250,240,0.8);">Text Box: Type here...</div><p></p>'
                                                            )
                                                        }
                                                    >
                                                        Text Box
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="toolbar-btn"
                                                        onClick={() =>
                                                            handleInsertTextBlock(
                                                                new Date().toLocaleDateString(undefined, {
                                                                    weekday: 'short',
                                                                    month: 'short',
                                                                    day: 'numeric',
                                                                    year: 'numeric',
                                                                })
                                                            )
                                                        }
                                                    >
                                                        Date &amp; Time
                                                    </button>
                                                </div>
                                                <div className="msword-row">
                                                    {EQUATION_SYMBOLS.map((sym) => (
                                                        <button
                                                            key={sym}
                                                            type="button"
                                                            className="toolbar-btn"
                                                            onClick={() => handleInsertTextBlock(sym)}
                                                            title={`Insert ${sym}`}
                                                        >
                                                            {sym}
                                                        </button>
                                                    ))}
                                                </div>
                                                <span className="msword-section-label">Header, Text &amp; Symbols</span>
                                            </div>
                                        </div>
                                    )}

                                    {toolbarTab === 'draw' && (
                                        <>
                                            <div className="toolbar-group">
                                                <select
                                                    className="toolbar-select"
                                                    value={doodleBrush}
                                                    onChange={(e) => {
                                                        const next = e.target.value;
                                                        setDoodleBrush(next);
                                                        if (next === 'highlighter') {
                                                            setDoodleColor('#ffe066');
                                                        }
                                                        setDoodleMode('pen');
                                                        setDecorMode(false);
                                                    }}
                                                    title="Pen / Brush / Highlighter type"
                                                >
                                                    {DOODLE_BRUSHES.map((b) => (
                                                        <option key={b.value} value={b.value}>
                                                            {b.label}
                                                        </option>
                                                    ))}
                                                </select>
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${doodleMode === 'pen' ? ' active' : ''}`}
                                                    onClick={() => {
                                                        const next = doodleMode === 'pen' ? 'off' : 'pen';
                                                        setDoodleMode(next);
                                                        if (next !== 'off') {
                                                            setDecorMode(false);
                                                        }
                                                    }}
                                                    title="Doodle pen / brush"
                                                >
                                                    <i className="fas fa-pen-nib" /> {doodleBrush === 'highlighter' ? 'Highlight' : 'Pen'}
                                                </button>
                                                {['#ffe066', '#ff99c8', '#a0f0a8', '#8ad8ff'].map((hc) => (
                                                    <button
                                                        key={hc}
                                                        type="button"
                                                        className="highlight-dot"
                                                        style={{ backgroundColor: hc }}
                                                        title="Choose highlight color, then drag across text with a mouse or stylus"
                                                        onClick={() => {
                                                            setDoodleBrush('highlighter');
                                                            setDoodleColor(hc);
                                                            setDoodleMode('pen');
                                                            setDecorMode(false);
                                                        }}
                                                    />
                                                ))}
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${doodleMode === 'eraser' ? ' active' : ''}`}
                                                    onClick={() => {
                                                        const next = doodleMode === 'eraser' ? 'off' : 'eraser';
                                                        setDoodleMode(next);
                                                        if (next !== 'off') {
                                                            setDecorMode(false);
                                                        }
                                                    }}
                                                    title="Doodle eraser"
                                                >
                                                    <i className="fas fa-eraser" /> Eraser
                                                </button>
                                                <div className="color-picker-wrapper">
                                                    <input
                                                        type="color"
                                                        value={doodleColor}
                                                        onChange={(e) => setDoodleColor(e.target.value)}
                                                        title={doodleBrush === 'highlighter' ? 'Custom highlight color' : 'Doodle color'}
                                                    />
                                                </div>
                                                {doodleBrush === 'highlighter' && (
                                                    <span className="highlighter-draw-hint">Choose color, then drag over text</span>
                                                )}
                                                <input
                                                    className="doodle-size"
                                                    type="range"
                                                    min="1"
                                                    max="18"
                                                    value={doodleSize}
                                                    onChange={(e) => setDoodleSize(Number(e.target.value))}
                                                    title="Doodle brush size"
                                                />
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${stylusOnly ? ' active' : ''}`}
                                                    onClick={() => {
                                                        const next = !stylusOnly;
                                                        setStylusOnly(next);
                                                        showToast(
                                                            next ? 'Palm rejection ON' : 'Palm rejection OFF',
                                                            next
                                                                ? 'Only stylus/Apple Pencil & mouse draw — rest your hand safely on your tablet.'
                                                                : 'Finger touch drawing enabled again.',
                                                            'info'
                                                        );
                                                    }}
                                                    title="Palm rejection (only Apple Pencil / S-Pen / mouse can draw)"
                                                >
                                                    <i className="fas fa-hand" /> {stylusOnly ? 'Pencil Only' : 'Touch + Pen'}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => applyDoodleHistory()}
                                                    disabled={!doodleHistory[currentPage?.id]?.undo?.length}
                                                    title="Undo handwriting"
                                                >
                                                    <i className="fas fa-undo" /> Undo
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => applyDoodleHistory(true)}
                                                    disabled={!doodleHistory[currentPage?.id]?.redo?.length}
                                                    title="Redo handwriting"
                                                >
                                                    <i className="fas fa-redo" /> Redo
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={handleClearDoodles}
                                                    disabled={!currentPage?.doodleDataUrl}
                                                    title="Clear doodles"
                                                >
                                                    <i className="fas fa-broom" /> Clear
                                                </button>
                                            </div>

                                            <div className="toolbar-group">
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${showRuler ? ' active' : ''}`}
                                                    onClick={() => setShowRuler((v) => !v)}
                                                    title="Toggle ruler overlay"
                                                >
                                                    <i className="fas fa-ruler-horizontal" /> Ruler
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${showProtractor ? ' active' : ''}`}
                                                    onClick={() => setShowProtractor((v) => !v)}
                                                    title="Toggle protractor overlay"
                                                >
                                                    <i className="fas fa-drafting-compass" /> Protractor
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={handleBeautifyDoodles}
                                                    title="Recognize this page's handwriting and apply a handwritten font"
                                                >
                                                    <i className="fas fa-wand-magic-sparkles" /> Beautify
                                                </button>
                                            </div>
                                        </>
                                    )}

                                    {toolbarTab === 'decor' && (
                                        <>
                                            <div className="toolbar-group">
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${decorMode ? ' active' : ''}`}
                                                    onClick={() => {
                                                        const next = !decorMode;
                                                        setDecorMode(next);
                                                        if (next) {
                                                            setDoodleMode('off');
                                                        } else {
                                                            setSelectedDecorId(null);
                                                        }
                                                    }}
                                                    title="Move, resize, rotate stickers and shapes"
                                                >
                                                    <i className="fas fa-hand-pointer" /> Arrange Mode
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => setDrawerType('stickers')}
                                                >
                                                    <i className="fas fa-icons" /> Stickers
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={handleAddStickyNote}
                                                    title="Add a white writable sticky note"
                                                >
                                                    <i className="fas fa-note-sticky" /> Sticky Notes
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => setDrawerType('shapes')}
                                                >
                                                    <i className="fas fa-shapes" /> Shapes
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => customStickerInputRef.current?.click()}
                                                >
                                                    <i className="fas fa-upload" /> Custom Sticker
                                                </button>
                                            </div>

                                            <div className="toolbar-group">
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => setTemplatesOpen(true)}
                                                >
                                                    <i className="fas fa-layer-group" /> Page Templates
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={handleToggleSelectedLock}
                                                    title="Lock/unlock selected decor"
                                                >
                                                    <i className="fas fa-lock" /> Lock
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => handleShiftSelectedZ(2)}
                                                    title="Bring forward"
                                                >
                                                    <i className="fas fa-arrow-up" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="toolbar-btn"
                                                    onClick={() => handleShiftSelectedZ(-2)}
                                                    title="Send backward"
                                                >
                                                    <i className="fas fa-arrow-down" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`toolbar-btn${showLayersPanel ? ' active' : ''}`}
                                                    onClick={() => setShowLayersPanel((visible) => !visible)}
                                                    aria-expanded={showLayersPanel}
                                                >
                                                    <i className="fas fa-layer-group" /> Layers
                                                </button>
                                            </div>

                                            {selectedShape && (
                                                <div className="toolbar-group shape-style-controls">
                                                    <span className="toolbar-label">Selected shape:</span>
                                                    <label className="shape-style-option">
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedShape.fillEnabled === false}
                                                            onChange={(e) =>
                                                                updateDecorItem(selectedShape.id, {
                                                                    fillEnabled: !e.target.checked,
                                                                })
                                                            }
                                                        />
                                                        No fill
                                                    </label>
                                                    <label className="shape-style-option">
                                                        Outline
                                                        <input
                                                            type="color"
                                                            value={selectedShape.outlineColor || '#8aa8b8'}
                                                            onChange={(e) =>
                                                                updateDecorItem(selectedShape.id, {
                                                                    outlineColor: e.target.value,
                                                                })
                                                            }
                                                            aria-label="Shape outline color"
                                                        />
                                                    </label>
                                                    <label className="shape-style-option">
                                                        Thickness
                                                        <input
                                                            type="range"
                                                            min="1"
                                                            max="10"
                                                            value={selectedShape.outlineWidth || 2}
                                                            onChange={(e) =>
                                                                updateDecorItem(selectedShape.id, {
                                                                    outlineWidth: Number(e.target.value),
                                                                })
                                                            }
                                                            aria-label="Shape outline thickness"
                                                        />
                                                    </label>
                                                </div>
                                            )}

                                            {showLayersPanel && (
                                                <div className="notes-layers-panel" aria-label="Page layers">
                                                    <strong>Page layers</strong>
                                                    {pageLayers.length === 0 ? (
                                                        <span className="notes-modal-footnote">Add a sticker, sticky note, or shape to see it here.</span>
                                                    ) : pageLayers.map((layer) => {
                                                        const isSticky = layer.layerKind === 'sticky';
                                                        const label = isSticky
                                                            ? (layer.content || '').trim().slice(0, 24) || 'Sticky note'
                                                            : layer.type === 'shape'
                                                              ? `${layer.shapeId || 'Shape'}`
                                                              : layer.type === 'image'
                                                                ? layer.alt || 'Image sticker'
                                                                : layer.text || layer.content || (layer.type === 'sticker' ? 'Sticker' : layer.type);
                                                        return (
                                                            <div
                                                                className={`notes-layer-row${selectedDecorId === layer.id ? ' active' : ''}`}
                                                                key={`${layer.layerKind}-${layer.id}`}
                                                            >
                                                                <button
                                                                    type="button"
                                                                    className="notes-layer-name"
                                                                    onClick={() => {
                                                                        if (!isSticky) {
                                                                            setSelectedDecorId(layer.id);
                                                                            setDecorMode(true);
                                                                            setDoodleMode('off');
                                                                        }
                                                                    }}
                                                                >
                                                                    <i className={`fas ${isSticky ? 'fa-note-sticky' : layer.type === 'shape' ? 'fa-shapes' : 'fa-icons'}`} />
                                                                    <span>{label}</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    title="Bring to front"
                                                                    aria-label={`Bring ${label} to front`}
                                                                    onClick={() => handleMoveLayer(layer.id, layer.layerKind, 'front')}
                                                                >↑</button>
                                                                <button
                                                                    type="button"
                                                                    title="Send to back"
                                                                    aria-label={`Send ${label} to back`}
                                                                    onClick={() => handleMoveLayer(layer.id, layer.layerKind, 'back')}
                                                                >↓</button>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                                )}

                                {findReplaceOpen && (
                                    <div className="msword-find-bar">
                                        <input
                                            type="text"
                                            value={findDraft}
                                            onChange={(e) => setFindDraft(e.target.value)}
                                            placeholder="Find..."
                                        />
                                        <input
                                            type="text"
                                            value={replaceDraft}
                                            onChange={(e) => setReplaceDraft(e.target.value)}
                                            placeholder="Replace with..."
                                        />
                                        <button type="button" className="toolbar-btn" onClick={() => handleReplaceInEditor(false)}>
                                            Replace
                                        </button>
                                        <button type="button" className="toolbar-btn" onClick={() => handleReplaceInEditor(true)}>
                                            Replace All
                                        </button>
                                        <button type="button" className="toolbar-btn" onClick={() => setFindReplaceOpen(false)}>
                                            ✕
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Multi-layer Editor Canvas */}
                            <div
                                ref={editorContainerRef}
                                className={`notes-editor-container paper-${paperStyle} border-${currentPage?.borderStyle || 'none'} margin-${currentPage?.marginPreset || 'normal'}${currentPage?.orientation === 'landscape' ? ' is-landscape' : ''}${showLineNumbers ? ' show-line-numbers' : ''}`}
                                style={{
                                    '--note-page-bg': pageColor,
                                    '--note-line-color': lineColor,
                                    '--note-border-color': currentPage?.borderColor || '#c89b6e',
                                    '--note-border-width': `${currentPage?.borderWidth || 2}px`,
                                }}
                                onPointerDown={(e) => {
                                    if (!e.target.closest('.notes-layer-context-menu')) {
                                        setDecorContextMenu(null);
                                    }
                                }}
                                onClick={(e) => {
                                    if (e.target === editorContainerRef.current) {
                                        setSelectedDecorId(null);
                                        setSelectedStickyId(null);
                                        if (doodleMode === 'off' && !decorMode) {
                                            editorRef.current?.focus();
                                        }
                                    }
                                }}
                            >
                                {selectedElementObj?.item && (
                                    <CanvaElementToolbar
                                        key={`${selectedElementObj.kind}-${selectedElementObj.item.id}`}
                                        element={selectedElementObj.item}
                                        kind={selectedElementObj.kind}
                                        canPaste={Boolean(copiedElement)}
                                        hasCopiedStyle={Boolean(copiedElementStyle)}
                                        onCopy={() => {
                                            setCopiedElement(selectedElementObj);
                                            showToast('Copied', 'Element copied.', 'info');
                                        }}
                                        onCopyStyle={() => {
                                            const it = selectedElementObj.item;
                                            setCopiedElementStyle({
                                                outlineStyle: it.outlineStyle,
                                                outlineWidth: it.outlineWidth,
                                                outlineColor: it.outlineColor,
                                                borderRadius: it.borderRadius,
                                                opacity: it.opacity,
                                            });
                                            showToast('Style copied', 'Click Paste or Apply on another element.', 'info');
                                        }}
                                        onPaste={handlePasteCopiedElement}
                                        onDuplicate={handleDuplicateSelectedElement}
                                        onDelete={() => {
                                            if (selectedElementObj.kind === 'decor') {
                                                removeDecorItem(selectedElementObj.item.id);
                                            } else {
                                                handleDeleteSticky(selectedElementObj.item.id);
                                                setSelectedStickyId(null);
                                            }
                                        }}
                                        onMoveLayer={(placement) =>
                                            handleMoveLayer(selectedElementObj.item.id, selectedElementObj.kind, placement)
                                        }
                                        onAlignToPage={handleElementAlignToPage}
                                        onUpdate={(patch) => {
                                            if (selectedElementObj.kind === 'decor') {
                                                updateDecorItem(selectedElementObj.item.id, patch);
                                            } else {
                                                handleUpdateSticky(selectedElementObj.item.id, patch);
                                            }
                                        }}
                                        onClose={() => {
                                            setSelectedDecorId(null);
                                            setSelectedStickyId(null);
                                        }}
                                    />
                                )}
                                <div
                                    ref={editorRef}
                                    className={`notes-editor ${(currentPage?.fontFamily || fontFamily).startsWith('custom:') ? '' : currentPage?.fontFamily || fontFamily}`}
                                    style={{
                                        fontSize: `${fontSize}px`,
                                        lineHeight: currentPage?.lineSpacing || '1.75',
                                        columnCount: currentPage?.columns === '2' ? 2 : 1,
                                        columnGap: currentPage?.columns === '2' ? '2rem' : undefined,
                                        fontFamily: (currentPage?.fontFamily || fontFamily).startsWith('custom:')
                                            ? `'${(currentPage?.fontFamily || fontFamily).slice(7)}', sans-serif`
                                            : undefined,
                                    }}
                                    contentEditable
                                    suppressContentEditableWarning
                                    onInput={scheduleEditorCapture}
                                    onBlur={captureEditorHtml}
                                    onFocus={(e) => {
                                        activeTextEditorRef.current = e.currentTarget;
                                    }}
                                    onMouseUp={(e) => {
                                        activeTextEditorRef.current = e.currentTarget;
                                        rememberTextSelection(e.currentTarget);
                                        handleApplyFormatPainterOnSelection();
                                    }}
                                    onClick={(e) => {
                                        setSelectedDecorId(null);
                                        setSelectedStickyId(null);
                                        activeTextEditorRef.current = e.currentTarget;
                                        rememberTextSelection(e.currentTarget);
                                        const cell = e.target.closest('td, th');
                                        const table = cell?.closest('table.notes-editable-table');
                                        const previousCell = getActiveTableCell();
                                        previousCell?.removeAttribute('data-active-table-cell');
                                        activeTableCellRef.current = table ? cell : null;
                                        if (cell) {
                                            cell.setAttribute('data-active-table-cell', 'true');
                                            const hadInsertionDecoration = removeTableInsertionDecoration(table);
                                            const wasWrapped = table.parentElement?.classList.contains('notes-table-resizable');
                                            const wrapper = ensureTableResizableWrapper(table);
                                            if (!wasWrapped || hadInsertionDecoration) {
                                                captureEditorHtml();
                                            }
                                            const containerRect = editorContainerRef.current?.getBoundingClientRect();
                                            const wrapperRect = wrapper?.getBoundingClientRect();
                                            if (containerRect && wrapperRect) {
                                                setActiveTableBounds({
                                                    left: wrapperRect.left - containerRect.left,
                                                    top: wrapperRect.top - containerRect.top,
                                                });
                                            }
                                        } else {
                                            setActiveTableBounds(null);
                                        }
                                        setActiveTableNonce((nonce) => nonce + 1);
                                    }}
                                    onPointerDown={(e) => {
                                        if (beginTextHighlight(e, e.currentTarget)) return;
                                        activeTextEditorRef.current = e.currentTarget;
                                        if (e.pointerType === 'pen' && doodleMode === 'off') {
                                            handleDoodleDown(e, true);
                                        }
                                    }}
                                    onPointerMove={handleDoodleMove}
                                    onPointerUp={(e) => {
                                        handleDoodleUp(e);
                                        const wrapper = e.target.closest('.notes-table-resizable');
                                        if (wrapper) {
                                            captureEditorHtml();
                                            const containerRect = editorContainerRef.current?.getBoundingClientRect();
                                            const wrapperRect = wrapper.getBoundingClientRect();
                                            if (containerRect) {
                                                setActiveTableBounds({
                                                    left: wrapperRect.left - containerRect.left,
                                                    top: wrapperRect.top - containerRect.top,
                                                });
                                            }
                                        }
                                    }}
                                    onPointerCancel={handleDoodleUp}
                                />

                                {/* Doodle Canvas */}
                                <canvas
                                    ref={doodleCanvasRef}
                                    className={`doodle-canvas${doodleMode !== 'off' ? ' active' : ''}`}
                                    aria-label="Doodle layer"
                                    onPointerDown={handleDoodleDown}
                                    onPointerMove={handleDoodleMove}
                                    onPointerUp={handleDoodleUp}
                                    onPointerCancel={handleDoodleUp}
                                    onPointerLeave={handleDoodleUp}
                                />

                                {/* Decor Layer */}
                                <div
                                    className={`notes-decor-layer${decorMode ? ' active' : ''}`}
                                    onClick={(e) => {
                                        if (e.target === e.currentTarget) setSelectedDecorId(null);
                                    }}
                                >
                                    {(currentPage.decorItems || []).map((item) => {
                                        const isImage = item.type === 'image';
                                        const isSelected = selectedDecorId === item.id;
                                        const currentFrame = item.frameStyle || 'rounded';
                                        return (
                                            <div
                                                key={item.id}
                                                className={`decor-item${isSelected ? ' selected' : ''}${
                                                    item.locked ? ' locked' : ''
                                                }${isImage ? ' is-image-item' : ''}`}
                                                style={{
                                                    left: `${item.x}px`,
                                                    top: `${item.y}px`,
                                                    width: `${item.width}px`,
                                                    height: `${item.height}px`,
                                                    transform: `rotate(${item.rotation || 0}deg) scaleX(${item.flipX ? -1 : 1}) scaleY(${item.flipY ? -1 : 1})`,
                                                    zIndex: item.zIndex || 20,
                                                    opacity: (item.opacity ?? 100) / 100,
                                                    borderRadius: `${item.borderRadius ?? 8}px`,
                                                    borderStyle:
                                                        item.type !== 'shape' && item.outlineStyle && item.outlineStyle !== 'none'
                                                            ? item.outlineStyle
                                                            : undefined,
                                                    borderWidth:
                                                        item.type !== 'shape' && item.outlineStyle && item.outlineStyle !== 'none'
                                                            ? `${item.outlineWidth || 2}px`
                                                            : undefined,
                                                    borderColor:
                                                        item.type !== 'shape' && item.outlineStyle && item.outlineStyle !== 'none'
                                                            ? item.outlineColor || '#7c4f35'
                                                            : undefined,
                                                }}
                                                onPointerDown={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedDecorId(item.id);
                                                    setSelectedStickyId(null);
                                                    if (e.button === 2) return;
                                                    if (item.locked) return;
                                                    e.preventDefault();
                                                    e.currentTarget.setPointerCapture?.(e.pointerId);
                                                    dragStateRef.current = {
                                                        kind: 'decor-move',
                                                        id: item.id,
                                                        target: e.currentTarget,
                                                        startX: e.clientX,
                                                        startY: e.clientY,
                                                        origX: item.x,
                                                        origY: item.y,
                                                    };
                                                }}
                                                onContextMenu={(e) => openLayerContextMenu(e, item.id, 'decor')}
                                            >
                                                {item.type === 'sticker' && (
                                                    <span className="decor-sticker-content">
                                                        {item.content}
                                                    </span>
                                                )}
                                                {item.type === 'tape' && (
                                                    <div
                                                        className="decor-tape-content"
                                                        style={{ backgroundColor: item.color }}
                                                    />
                                                )}
                                                {item.type === 'banner' && (
                                                    <div
                                                        className="decor-banner-content"
                                                        style={{ backgroundColor: item.color }}
                                                    >
                                                        {item.text}
                                                    </div>
                                                )}
                                                {item.type === 'divider' && (
                                                    <div
                                                        className="decor-divider-content"
                                                        style={{ backgroundColor: item.color }}
                                                    />
                                                )}
                                                {item.type === 'shape' && (
                                                    <div
                                                        className={`decor-shape-content ${item.shapeId}`}
                                                        style={{
                                                            backgroundColor: item.fillEnabled === false
                                                                ? 'transparent'
                                                                : item.color,
                                                            border: `${Math.max(1, Number(item.outlineWidth) || 2)}px solid ${item.outlineColor || '#8aa8b8'}`,
                                                            color: item.outlineColor || '#3d3126',
                                                        }}
                                                    >
                                                        {item.shapeId === 'arrow'
                                                            ? '➜'
                                                            : item.shapeId === 'bracket'
                                                              ? '{'
                                                              : item.text}
                                                    </div>
                                                )}
                                                {item.type === 'image' && (
                                                    <img
                                                        className={`decor-image-content frame-${currentFrame}`}
                                                        src={item.src}
                                                        alt={item.alt || 'Notepad image'}
                                                        draggable={false}
                                                    />
                                                )}
                                                {item.type === 'chart' && (
                                                    <NotesChart chart={item.chart} />
                                                )}

                                                {item.comment && (
                                                    <span className="canva-el-badge comment" title={item.comment}>
                                                        <i className="fas fa-comment" />
                                                    </span>
                                                )}
                                                {item.linkUrl && (
                                                    <a
                                                        className="canva-el-badge link"
                                                        href={item.linkUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title={item.linkUrl}
                                                        onPointerDown={(e) => e.stopPropagation()}
                                                    >
                                                        <i className="fas fa-link" />
                                                    </a>
                                                )}
                                                {isSelected && (
                                                    <>
                                                        {!item.locked && (
                                                            <>
                                                                <span className="notes-canva-stem" />
                                                                <button
                                                                    type="button"
                                                                    className="notes-canva-rotate"
                                                                    title="Drag to rotate"
                                                                    onPointerDown={(e) => {
                                                                        e.stopPropagation();
                                                                        e.preventDefault();
                                                                        e.currentTarget.setPointerCapture?.(e.pointerId);
                                                                        const containerRect =
                                                                            editorContainerRef.current?.getBoundingClientRect();
                                                                        if (!containerRect) return;
                                                                        const centerX =
                                                                            containerRect.left +
                                                                            item.x +
                                                                            item.width / 2;
                                                                        const centerY =
                                                                            containerRect.top +
                                                                            item.y +
                                                                            item.height / 2;
                                                                        const startAngle =
                                                                            (Math.atan2(
                                                                                e.clientY - centerY,
                                                                                e.clientX - centerX
                                                                            ) *
                                                                                180) /
                                                                            Math.PI;
                                                                        dragStateRef.current = {
                                                                            kind: 'decor-rotate',
                                                                            id: item.id,
                                                                            target: e.currentTarget.closest('.decor-item'),
                                                                            centerX,
                                                                            centerY,
                                                                            startAngle,
                                                                            origRotate:
                                                                                item.rotation || 0,
                                                                            flipX: item.flipX,
                                                                            flipY: item.flipY,
                                                                        };
                                                                        setRotatingDecorInfo({
                                                                            id: item.id,
                                                                            angle: ((Math.round(item.rotation || 0) % 360) + 360) % 360,
                                                                        });
                                                                    }}
                                                                >
                                                                    <i className="fas fa-rotate-right" />
                                                                </button>
                                                                {rotatingDecorInfo?.id === item.id && (
                                                                    <span className="notes-canva-angle-badge">
                                                                        {rotatingDecorInfo.angle}°
                                                                    </span>
                                                                )}
                                                                {['nw', 'ne', 'sw', 'se'].map((corner) => (
                                                                    <div
                                                                        key={corner}
                                                                        className={`notes-canva-handle ${corner}`}
                                                                        title="Drag to resize"
                                                                        onPointerDown={(e) => {
                                                                            e.stopPropagation();
                                                                            e.preventDefault();
                                                                            e.currentTarget.setPointerCapture?.(e.pointerId);
                                                                            dragStateRef.current = {
                                                                                kind: 'decor-resize',
                                                                                corner,
                                                                                id: item.id,
                                                                                target: e.currentTarget.closest('.decor-item'),
                                                                                startX: e.clientX,
                                                                                startY: e.clientY,
                                                                                origX: item.x,
                                                                                origY: item.y,
                                                                                origW: item.width,
                                                                                origH: item.height,
                                                                            };
                                                                        }}
                                                                    />
                                                                ))}
                                                            </>
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Sticky Notes Layer */}
                                <div
                                    className="sticky-notes-layer"
                                >
                                    {(currentPage.stickyNotes || []).map((note) => (
                                        <div
                                            key={note.id}
                                            className={`sticky-note-card${selectedStickyId === note.id ? ' selected' : ''}`}
                                            style={{
                                                left: `${note.x}px`,
                                                top: `${note.y}px`,
                                                width: `${note.width || 300}px`,
                                                height: `${note.height || 88}px`,
                                                '--sticky-color': `${note.color || '#ffffff'}${Math.round(255 * (note.opacity ?? 58) / 100).toString(16).padStart(2, '0')}`,
                                                transform: `rotate(${note.rotation ?? -2}deg)`,
                                                zIndex: note.zIndex || 18,
                                            }}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedStickyId(note.id);
                                                setSelectedDecorId(null);
                                            }}
                                            onContextMenu={(e) => openLayerContextMenu(e, note.id, 'sticky')}
                                        >
                                            <div
                                                className="sticky-note-header"
                                                onPointerDown={(e) => {
                                                    if (e.button === 2) return;
                                                    e.preventDefault();
                                                    e.currentTarget.setPointerCapture?.(e.pointerId);
                                                    dragStateRef.current = {
                                                        kind: 'sticky-move',
                                                        id: note.id,
                                                        target: e.currentTarget.closest('.sticky-note-card'),
                                                        startX: e.clientX,
                                                        startY: e.clientY,
                                                        origX: note.x,
                                                        origY: note.y,
                                                    };
                                                }}
                                            >
                                                <span><CafeIcon name="pin" /> Tape note</span>
                                                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                                    <input
                                                        type="color"
                                                        value={note.color || '#ffffff'}
                                                        onPointerDown={(e) => e.stopPropagation()}
                                                        onChange={(e) =>
                                                            handleUpdateSticky(note.id, { color: e.target.value })
                                                        }
                                                        title="Change sticky note color"
                                                        aria-label="Change sticky note color"
                                                    />
                                                    <input
                                                        className="sticky-opacity-control"
                                                        type="range"
                                                        min="15"
                                                        max="100"
                                                        value={note.opacity ?? 58}
                                                        onPointerDown={(e) => e.stopPropagation()}
                                                        onChange={(e) => handleUpdateSticky(note.id, { opacity: Number(e.target.value) })}
                                                        title="Tape transparency"
                                                        aria-label="Tape transparency"
                                                    />
                                                    <button
                                                        type="button"
                                                        onPointerDown={(e) => e.stopPropagation()}
                                                        onClick={() =>
                                                            handleUpdateSticky(note.id, {
                                                                zIndex: (note.zIndex || 18) + 4,
                                                            })
                                                        }
                                                        title="Bring sticky forward"
                                                    >
                                                        ↑
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onPointerDown={(e) => e.stopPropagation()}
                                                        onClick={() =>
                                                            handleUpdateSticky(note.id, {
                                                                zIndex: Math.max(4, (note.zIndex || 18) - 4),
                                                            })
                                                        }
                                                        title="Send sticky backward"
                                                    >
                                                        ↓
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onPointerDown={(e) => e.stopPropagation()}
                                                        onClick={() => handleDeleteSticky(note.id)}
                                                        title="Remove sticky"
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                            </div>
                                            <div
                                                className={`sticky-note-textarea${note.fontFamily && !note.fontFamily.startsWith('custom:') ? ` ${note.fontFamily}` : ''}`}
                                                style={{
                                                    fontSize: note.fontSize ? `${note.fontSize}px` : undefined,
                                                    fontFamily: note.fontFamily?.startsWith('custom:')
                                                        ? `'${note.fontFamily.slice(7)}', sans-serif`
                                                        : undefined,
                                                }}
                                                contentEditable
                                                suppressContentEditableWarning
                                                data-sticky-note-id={note.id}
                                                data-placeholder="Quick note..."
                                                ref={(element) => {
                                                    if (!element || element.dataset.stickyInitialized === note.id) return;
                                                    if (note.contentHtml !== undefined) {
                                                        element.innerHTML = note.contentHtml;
                                                    } else {
                                                        element.textContent = note.content || '';
                                                    }
                                                    element.dataset.stickyInitialized = note.id;
                                                }}
                                                onFocus={(e) => {
                                                    activeTextEditorRef.current = e.currentTarget;
                                                    rememberTextSelection(e.currentTarget);
                                                }}
                                                onMouseUp={(e) => {
                                                    activeTextEditorRef.current = e.currentTarget;
                                                    rememberTextSelection(e.currentTarget);
                                                }}
                                                onPointerDown={(e) => {
                                                    if (beginTextHighlight(e, e.currentTarget)) return;
                                                    activeTextEditorRef.current = e.currentTarget;
                                                }}
                                                onInput={(e) => {
                                                    const contentHtml = e.currentTarget.innerHTML;
                                                    const content = e.currentTarget.innerText;
                                                    scheduleStickyContentSave(note.id, { content, contentHtml });
                                                    rememberTextSelection(e.currentTarget);
                                                }}
                                                onBlur={() => flushStickyContentSave(note.id)}
                                                onKeyUp={(e) => {
                                                    rememberTextSelection(e.currentTarget);
                                                }}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedStickyId(note.id);
                                                    setSelectedDecorId(null);
                                                    activeTextEditorRef.current = e.currentTarget;
                                                    rememberTextSelection(e.currentTarget);
                                                }}
                                            />
                                            {selectedStickyId === note.id && (
                                                <>
                                                    <span className="notes-canva-stem sticky-canva-stem" />
                                                    <button
                                                        type="button"
                                                        className="notes-canva-rotate sticky-canva-rotate"
                                                        title="Drag to rotate like Canva"
                                                        aria-label="Drag to rotate tape note"
                                                        onPointerDown={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            e.currentTarget.setPointerCapture?.(e.pointerId);
                                                            const card = e.currentTarget.closest('.sticky-note-card');
                                                            const rect = card?.getBoundingClientRect();
                                                            if (!rect) return;
                                                            dragStateRef.current = {
                                                                kind: 'sticky-rotate',
                                                                id: note.id,
                                                                target: card,
                                                                centerX: rect.left + rect.width / 2,
                                                                centerY: rect.top + rect.height / 2,
                                                                startAngle: (Math.atan2(
                                                                    e.clientY - (rect.top + rect.height / 2),
                                                                    e.clientX - (rect.left + rect.width / 2)
                                                                ) * 180) / Math.PI,
                                                                origRotate: note.rotation ?? -2,
                                                            };
                                                            setRotatingDecorInfo({
                                                                id: note.id,
                                                                angle: ((Math.round(note.rotation ?? -2) % 360) + 360) % 360,
                                                            });
                                                        }}
                                                    >
                                                        <i className="fas fa-rotate-right" />
                                                    </button>
                                                    {rotatingDecorInfo?.id === note.id && (
                                                        <span className="notes-canva-angle-badge sticky-canva-angle">
                                                            {rotatingDecorInfo.angle}°
                                                        </span>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className="sticky-note-resize-handle"
                                                        aria-label="Resize tape note"
                                                        title="Drag to resize"
                                                        onPointerDown={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            e.currentTarget.setPointerCapture?.(e.pointerId);
                                                            dragStateRef.current = {
                                                                kind: 'sticky-resize',
                                                                id: note.id,
                                                                target: e.currentTarget.closest('.sticky-note-card'),
                                                                startX: e.clientX,
                                                                startY: e.clientY,
                                                                origW: note.width || 300,
                                                                origH: note.height || 88,
                                                            };
                                                        }}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                {activeTableBounds && activeTableCellRef.current?.isConnected && (
                                    <div
                                        className="notes-table-floating-controls"
                                        style={{
                                            left: `${activeTableBounds.left}px`,
                                            top: `${Math.max(4, activeTableBounds.top - 36)}px`,
                                        }}
                                    >
                                        <button
                                            type="button"
                                            className="notes-table-move-handle"
                                            title="Drag to move the selected table"
                                            aria-label="Drag to move the selected table"
                                            onPointerDown={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                e.currentTarget.setPointerCapture?.(e.pointerId);
                                                const cell = getActiveTableCell();
                                                const wrapper = cell?.closest('.notes-table-resizable');
                                                if (!wrapper) return;
                                                dragStateRef.current = {
                                                    kind: 'table-move',
                                                    target: wrapper,
                                                    startX: e.clientX,
                                                    startY: e.clientY,
                                                    origX: Number.parseFloat(wrapper.style.left) || 0,
                                                    origY: Number.parseFloat(wrapper.style.top) || 0,
                                                };
                                            }}
                                        >
                                            <i className="fas fa-up-down-left-right" /> Move table
                                        </button>
                                        <button type="button" className="notes-table-action" onPointerDown={(e) => e.preventDefault()} onClick={handleAddTableRow}>+ Row</button>
                                        <button type="button" className="notes-table-action" onPointerDown={(e) => e.preventDefault()} onClick={handleAddTableColumn}>+ Column</button>
                                        <button type="button" className="notes-table-action notes-table-delete" onPointerDown={(e) => e.preventDefault()} onClick={handleDeleteTable}>Delete table</button>
                                        <span>Resize from corner</span>
                                    </div>
                                )}

                                {decorContextMenu && (
                                    <div
                                        className="notes-layer-context-menu"
                                        style={{ left: decorContextMenu.x, top: decorContextMenu.y }}
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onContextMenu={(e) => e.preventDefault()}
                                    >
                                        {[
                                            ['front', 'Bring to front'],
                                            ['forward', 'Bring forward'],
                                            ['backward', 'Send backward'],
                                            ['back', 'Send to back'],
                                        ].map(([placement, label]) => (
                                            <button
                                                key={placement}
                                                type="button"
                                                onClick={() => {
                                                    handleMoveLayer(decorContextMenu.id, decorContextMenu.kind, placement);
                                                    setDecorContextMenu(null);
                                                }}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                        {decorContextMenu.kind === 'decor' && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const target = (currentPage.decorItems || []).find(
                                                        (item) => item.id === decorContextMenu.id
                                                    );
                                                    if (target) {
                                                        updateDecorItem(target.id, { locked: !target.locked });
                                                    }
                                                    setDecorContextMenu(null);
                                                }}
                                            >
                                                {(currentPage.decorItems || []).find((item) => item.id === decorContextMenu.id)?.locked
                                                    ? 'Unlock'
                                                    : 'Lock'}
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="delete"
                                            onClick={() => {
                                                if (decorContextMenu.kind === 'sticky') {
                                                    handleDeleteSticky(decorContextMenu.id);
                                                } else {
                                                    removeDecorItem(decorContextMenu.id);
                                                }
                                                setDecorContextMenu(null);
                                            }}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                )}

                                {/* Ruler & Protractor Overlays */}
                                {showRuler && (
                                    <div
                                        className="note-tool-overlay ruler-overlay"
                                        style={{ left: `${rulerPos.x}px`, top: `${rulerPos.y}px` }}
                                        onPointerDown={(e) => {
                                            e.preventDefault();
                                            e.currentTarget.setPointerCapture?.(e.pointerId);
                                            dragStateRef.current = {
                                                kind: 'ruler',
                                                target: e.currentTarget,
                                                startX: e.clientX,
                                                startY: e.clientY,
                                                origX: rulerPos.x,
                                                origY: rulerPos.y,
                                            };
                                        }}
                                    >
                                        <span>ruler (drag me)</span>
                                    </div>
                                )}

                                {showProtractor && (
                                    <div
                                        className="note-tool-overlay protractor-overlay"
                                        style={{
                                            left: `${protractorPos.x}px`,
                                            top: `${protractorPos.y}px`,
                                        }}
                                        onPointerDown={(e) => {
                                            e.preventDefault();
                                            e.currentTarget.setPointerCapture?.(e.pointerId);
                                            dragStateRef.current = {
                                                kind: 'protractor',
                                                target: e.currentTarget,
                                                startX: e.clientX,
                                                startY: e.clientY,
                                                origX: protractorPos.x,
                                                origY: protractorPos.y,
                                            };
                                        }}
                                    >
                                        <span>180° protractor</span>
                                    </div>
                                )}

                                {decorMode && (
                                    <div className="decor-mode-hint">
                                        <CafeIcon name="sparkles" /> Decor mode: click an item to drag, resize, rotate, or lock
                                        layers
                                    </div>
                                )}
                            </div>

                            {/* Minimal Floating Bottom Page Pill */}
                            <div className="page-controls kilo-page-pill">
                                <button
                                    type="button"
                                    className="page-btn"
                                    disabled={safeIndex === 0}
                                    onClick={() => switchPage(safeIndex - 1)}
                                    title="Previous page"
                                >
                                    <i className="fas fa-chevron-left" />
                                </button>
                                <span className="page-indicator">
                                    Page {safeIndex + 1} of {pages.length}
                                </span>
                                <button
                                    type="button"
                                    className="page-btn"
                                    disabled={safeIndex >= pages.length - 1}
                                    onClick={() => switchPage(safeIndex + 1)}
                                    title="Next page"
                                >
                                    <i className="fas fa-chevron-right" />
                                </button>
                                <span className="kilo-pill-sep" />
                                <button
                                    type="button"
                                    className="page-btn primary"
                                    onClick={handleAddPage}
                                    title="New page"
                                >
                                    <i className="fas fa-plus" />
                                </button>
                                <button
                                    type="button"
                                    className="page-btn"
                                    onClick={handleDuplicatePage}
                                    title="Duplicate page"
                                >
                                    <i className="fas fa-copy" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Optional Notes Studio panel */}
                    <div
                        className={`notes-column notes-tools-column${notesWorkbenchOpen ? '' : ' is-collapsed'}`}
                        aria-hidden={!notesWorkbenchOpen}
                    >
                        {isAutumnTheme ? (
                            <div className="autumn-card autumn-notes-workbench-card autumn-leaf-corner-br">
                                <div className="autumn-pill-tabs autumn-workbench-tabs kilo-studio-tabs" role="tablist">
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={autumnToolTab === 'ai'}
                                        title="AI assistant"
                                        className={autumnToolTab === 'ai' ? 'active' : ''}
                                        onClick={() => { setHeaderMenu(''); setAutumnToolTab('ai'); }}
                                    >
                                        <i className="fas fa-sparkles" /> AI
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={autumnToolTab === 'flashcards'}
                                        title="Flashcards"
                                        className={autumnToolTab === 'flashcards' ? 'active' : ''}
                                        onClick={() => { setHeaderMenu(''); setAutumnToolTab('flashcards'); }}
                                    >
                                        <i className="fas fa-layer-group" /> Cards
                                        {flashcards.length > 0 && <span>{flashcards.length}</span>}
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={autumnToolTab === 'pdf'}
                                        title="PDF viewer"
                                        className={autumnToolTab === 'pdf' ? 'active' : ''}
                                        onClick={() => { setHeaderMenu(''); setAutumnToolTab('pdf'); }}
                                    >
                                        <i className="fas fa-file-pdf" /> PDF
                                        {loadedPdf && <span className="notes-pdf-attached-dot" />}
                                    </button>
                                    <div className="kilo-dropdown-wrap">
                                        <button
                                            type="button"
                                            className={['bookshelf', 'calculator', 'links', 'graph'].includes(autumnToolTab) ? 'active' : ''}
                                            onClick={() => setHeaderMenu((m) => (m === 'studioMore' ? '' : 'studioMore'))}
                                            title="More Studio Tools"
                                        >
                                            <i className="fas fa-ellipsis" /> Tools
                                        </button>
                                        {headerMenu === 'studioMore' && (
                                            <div className="kilo-dropdown-menu" onClick={() => setHeaderMenu('')}>
                                                <button type="button" onClick={() => setAutumnToolTab('bookshelf')}>
                                                    <i className="fas fa-book-open" /> Bookshelf &amp; Bin
                                                </button>
                                                <button type="button" onClick={() => setAutumnToolTab('graph')}>
                                                    <i className="fas fa-chart-line" /> Graph Paper
                                                </button>
                                                <button type="button" onClick={() => setAutumnToolTab('calculator')}>
                                                    <i className="fas fa-calculator" /> Calculator
                                                </button>
                                                <button type="button" onClick={() => setAutumnToolTab('links')}>
                                                    <i className="fas fa-link" /> Links Hub
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        className="notes-panel-close"
                                        onClick={() => setNotesWorkbenchOpen(false)}
                                        title="Close study tools panel"
                                        aria-label="Close study tools panel"
                                    >
                                        <i className="fas fa-xmark" />
                                    </button>
                                </div>

                                <div className="autumn-workbench-slot">
                                    {autumnToolTab === 'ai' && (
                                        <NotesAiPanel
                                            getCurrentPlainText={() => editorRef.current?.innerText || ''}
                                            onPasteTextToEditor={handleInsertTextBlock}
                                            onInsertHtmlToEditor={handleInsertHtmlToEditor}
                                            onAddFlashcards={(newCards) =>
                                                setFlashcards((prev) => [...newCards, ...prev])
                                            }
                                            onImportDocToPages={applyImportedDocToPages}
                                            resetChatNonce={aiResetNonce}
                                        />
                                    )}
                                    {autumnToolTab === 'bookshelf' && (
                                        <NotesLibraryPanel
                                            bookshelf={bookshelf}
                                            recycleBin={recycleBin}
                                            folders={sidebarFolders}
                                            onSaveNotebook={handleOpenBookshelfModal}
                                            onLoadFromBookshelf={handleLoadFromBookshelf}
                                            onDeleteToBin={handleDeleteToBin}
                                            onPermanentDeleteBook={handlePermanentDeleteBook}
                                            onTogglePinBook={handleTogglePinBook}
                                            onDuplicateBook={handleDuplicateBook}
                                            onRestoreFromBin={handleRestoreFromBin}
                                            onPermanentDelete={handlePermanentDelete}
                                            onEmptyBin={handleEmptyBin}
                                        />
                                    )}
                                    {autumnToolTab === 'calculator' && (
                                        <NotesCalculator onInsertResult={handleInsertTextBlock} />
                                    )}
                                    {autumnToolTab === 'flashcards' && (
                                        <NotesFlashcardsPanel
                                            cards={flashcards}
                                            setCards={setFlashcards}
                                            getCurrentPlainText={() => editorRef.current?.innerText || ''}
                                        />
                                    )}
                                    {autumnToolTab === 'links' && (
                                        <NotesLinksPanel onInsertLink={handleInsertLinkToEditor} />
                                    )}
                                    {autumnToolTab === 'graph' && (
                                        <NotesGraphPaper onInsertImage={handleInsertGraphImage} />
                                    )}
                                    <div
                                        className="pdf-workbench-tab"
                                        style={{ display: autumnToolTab === 'pdf' ? undefined : 'none' }}
                                        aria-hidden={autumnToolTab !== 'pdf'}
                                    >
                                        <PdfAnnotatorPanel
                                            loadedPdf={loadedPdf}
                                            onOpenPdfPicker={() => pdfViewerInputRef.current?.click()}
                                            onExtractTextToNotes={handleExtractLoadedPdfToPages}
                                            showToast={showToast}
                                        />
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <NotesAiPanel
                                getCurrentPlainText={() => editorRef.current?.innerText || ''}
                                onPasteTextToEditor={handleInsertTextBlock}
                                onInsertHtmlToEditor={handleInsertHtmlToEditor}
                                onAddFlashcards={(newCards) =>
                                    setFlashcards((prev) => [...newCards, ...prev])
                                }
                                onImportDocToPages={applyImportedDocToPages}
                                resetChatNonce={aiResetNonce}
                            />
                        )}
                    </div>
                </div>

                {/* Study Workbench Rows (non-Autumn themes; in Autumn these live in the tabbed right desk!) */}
                {!isAutumnTheme && (
                    <>
                        <div className="notes-workbench-band">
                            <NotesGraphPaper onInsertImage={handleInsertGraphImage} />
                            <NotesCalculator onInsertResult={handleInsertTextBlock} />
                        </div>

                        <div className="notes-workbench-band">
                            <NotesLinksPanel onInsertLink={handleInsertLinkToEditor} />
                            <NotesFlashcardsPanel
                                cards={flashcards}
                                setCards={setFlashcards}
                                getCurrentPlainText={() => editorRef.current?.innerText || ''}
                            />
                        </div>
                    </>
                )}
            </main>

            {/* Decor / Templates / Scribble Modals */}
            <NotesDecorModals
                drawerType={drawerType}
                onCloseDrawer={() => setDrawerType('')}
                customStickers={customStickers}
                onPlaceCustomSticker={placeSavedSticker}
                onRenameCustomSticker={handleRenameSavedSticker}
                onDeleteCustomSticker={deleteSavedSticker}
                onAddShape={(shape) =>
                    addDecorItem({
                        type: 'shape',
                        shapeId: shape.id,
                        color: shape.color,
                        fillEnabled: shape.fillEnabled,
                        outlineColor: shape.outlineColor,
                        outlineWidth: shape.outlineWidth,
                        text: shape.text,
                        width: shape.width,
                        height: shape.height,
                    })
                }
                onTriggerCustomUpload={() => customStickerInputRef.current?.click()}
                templatesOpen={templatesOpen}
                onCloseTemplates={() => setTemplatesOpen(false)}
                onApplyTemplate={handleApplyTemplate}
                handwritingToFontOpen={handwritingToFontOpen}
                onCloseHandwritingToFont={() => {
                    setHandwritingToFontOpen(false);
                    setHandwritingRecognitionProgress(null);
                }}
                hasHandwritingInk={Boolean(currentPage?.doodleDataUrl)}
                handwritingRecognitionLoading={handwritingRecognitionLoading}
                handwritingRecognitionProgress={handwritingRecognitionProgress}
                onRecognizeHandwritingInk={handleRecognizeHandwritingInk}
                onApplyHandwritingBeautification={handleApplyHandwritingBeautification}
            />

            {/* Rename Page Modal */}
            {renameModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setRenameModalOpen(false)}>
                        <div className={`notes-modal-card ${tableGraphModal === 'graph' ? 'chart-builder-modal' : 'small'}`} onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-pencil-alt" /> Rename Page
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setRenameModalOpen(false)}
                                    aria-label="Close Rename Page"
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="notes-inline-form">
                                <label>
                                    Page title
                                    <input
                                        className="notes-modal-input"
                                        value={renameDraft}
                                        onChange={(e) => setRenameDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') handleConfirmRename();
                                        }}
                                    />
                                </label>
                            </div>
                            <div className="notes-modal-actions">
                                <button
                                    type="button"
                                    className="page-btn"
                                    onClick={() => setRenameModalOpen(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="page-btn primary"
                                    onClick={handleConfirmRename}
                                >
                                    Save name
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* Save to Bookshelf Modal */}
            {bookshelfModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setBookshelfModalOpen(false)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-book" /> Save to Bookshelf
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setBookshelfModalOpen(false)}
                                    aria-label="Close Save to Bookshelf"
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="notes-inline-form">
                                <label>
                                    Notebook title
                                    <input
                                        className="notes-modal-input"
                                        value={bookTitleDraft}
                                        onChange={(e) => setBookTitleDraft(e.target.value)}
                                        placeholder="e.g. Organic Chemistry Ch. 3"
                                    />
                                </label>
                                <label>
                                    Folder
                                    <select
                                        className="notes-modal-input"
                                        value={bookFolderDraft}
                                        onChange={(e) => setBookFolderDraft(e.target.value)}
                                    >
                                        {(sidebarFolders.length > 0 ? sidebarFolders : ['General']).map((folder) => (
                                            <option key={folder} value={folder}>
                                                {folder}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            <div className="notes-modal-actions">
                                <button
                                    type="button"
                                    className="page-btn"
                                    onClick={() => setBookshelfModalOpen(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="page-btn primary"
                                    onClick={handleConfirmSaveBookshelf}
                                >
                                    <i className="fas fa-save" /> Save notebook
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* Create Book Folder Modal */}
            {newFolderModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setNewFolderModalOpen(false)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-folder-plus" /> Create Book Folder
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setNewFolderModalOpen(false)}
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="notes-inline-form">
                                <label>
                                    Folder name
                                    <input
                                        className="notes-modal-input"
                                        value={newFolderName}
                                        onChange={(e) => setNewFolderName(e.target.value)}
                                        placeholder="e.g. Biology, Math, Journal..."
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') handleCreateBookFolder();
                                        }}
                                        autoFocus
                                    />
                                </label>
                            </div>
                            <div className="notes-modal-actions">
                                <button type="button" className="page-btn" onClick={() => setNewFolderModalOpen(false)}>
                                    Cancel
                                </button>
                                <button type="button" className="page-btn primary" onClick={handleCreateBookFolder}>
                                    Create Folder
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* Editable Table / Graph Modal */}
            {tableGraphModal &&
                createPortal(
                    <div
                        className="notes-modal-overlay"
                        onClick={() => {
                            setTableGraphModal('');
                            setEditingChartId(null);
                        }}
                    >
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className={`fas ${tableGraphModal === 'table' ? 'fa-table' : 'fa-chart-column'}`} />{' '}
                                    {tableGraphModal === 'table' ? 'Insert Editable Table' : editingChartId ? 'Edit Chart' : 'Insert Chart'}
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => {
                                        setTableGraphModal('');
                                        setEditingChartId(null);
                                    }}
                                >
                                    &times;
                                </button>
                            </div>
                            {tableGraphModal === 'table' ? (
                                <div className="notes-inline-form">
                                    <label>
                                        Rows
                                        <input
                                            type="number"
                                            min="1"
                                            max="12"
                                            className="notes-modal-input"
                                            value={tableRowsDraft}
                                            onChange={(e) => setTableRowsDraft(e.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Columns
                                        <input
                                            type="number"
                                            min="1"
                                            max="8"
                                            className="notes-modal-input"
                                            value={tableColsDraft}
                                            onChange={(e) => setTableColsDraft(e.target.value)}
                                        />
                                    </label>
                                    <div className="table-builder-options">
                                        <label className="table-tool-color">
                                            Header fill
                                            <input
                                                type="color"
                                                value={tableHeaderColor}
                                                onChange={(e) => setTableHeaderColor(e.target.value)}
                                            />
                                        </label>
                                        <label className="table-tool-color">
                                            Cell fill
                                            <input
                                                type="color"
                                                value={tableBodyColor}
                                                onChange={(e) => setTableBodyColor(e.target.value)}
                                            />
                                        </label>
                                        <label className="table-tool-color">
                                            Border
                                            <input
                                                type="color"
                                                value={tableBorderColor}
                                                onChange={(e) => setTableBorderColor(e.target.value)}
                                            />
                                        </label>
                                        <label className="table-tool-range">
                                            Border width
                                            <input
                                                type="range"
                                                min="0"
                                                max="6"
                                                value={tableBorderWidth}
                                                onChange={(e) => setTableBorderWidth(Number(e.target.value))}
                                            />
                                            {tableBorderWidth}px
                                        </label>
                                    </div>
                                    <div className="notes-modal-actions">
                                        <button type="button" className="page-btn" onClick={() => setTableGraphModal('')}>
                                            Cancel
                                        </button>
                                        <button type="button" className="page-btn primary" onClick={handleInsertEditableTable}>
                                            Insert Table
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="notes-inline-form notes-chart-builder">
                                    <label>
                                        Graph title
                                        <input
                                            className="notes-modal-input"
                                            value={graphTitleDraft}
                                            onChange={(e) => setGraphTitleDraft(e.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Chart style
                                        <select
                                            className="notes-modal-input"
                                            value={graphTypeDraft}
                                            onChange={(e) => setGraphTypeDraft(e.target.value)}
                                        >
                                            <option value="column">Column</option>
                                            <option value="bar">Bar</option>
                                            <option value="line">Line</option>
                                            <option value="area">Area</option>
                                            <option value="scatter">Scatter</option>
                                            <option value="pie">Pie</option>
                                            <option value="doughnut">Doughnut</option>
                                        </select>
                                    </label>
                                    {activeTableCell && (
                                        <button
                                            type="button"
                                            className="page-btn"
                                            onClick={handleLoadChartFromTable}
                                        >
                                            <i className="fas fa-table" /> Use selected table data
                                        </button>
                                    )}
                                    <label>
                                        Categories / axis points (comma separated)
                                        <input
                                            className="notes-modal-input"
                                            value={graphLabelsDraft}
                                            onChange={(e) => setGraphLabelsDraft(e.target.value)}
                                        />
                                    </label>
                                    <div className="chart-series-list">
                                        <strong>Data series</strong>
                                        {graphSeriesDrafts.map((series) => (
                                            <div className="chart-series-editor" key={series.id}>
                                                <label>
                                                    Series name
                                                    <input
                                                        className="notes-modal-input"
                                                        value={series.name}
                                                        onChange={(e) => updateGraphSeriesDraft(series.id, { name: e.target.value })}
                                                    />
                                                </label>
                                                <label>
                                                    Values, in category order
                                                    <input
                                                        className="notes-modal-input"
                                                        value={series.values}
                                                        onChange={(e) => updateGraphSeriesDraft(series.id, { values: e.target.value })}
                                                        placeholder="25, 40, 35, 55, 50"
                                                    />
                                                </label>
                                                <label className="table-tool-color">
                                                    Series color
                                                    <input
                                                        type="color"
                                                        value={series.color}
                                                        onChange={(e) => updateGraphSeriesDraft(series.id, { color: e.target.value })}
                                                    />
                                                </label>
                                                {graphSeriesDrafts.length > 1 && (
                                                    <button
                                                        type="button"
                                                        className="page-btn"
                                                        onClick={() => handleRemoveGraphSeriesDraft(series.id)}
                                                    >
                                                        Remove series
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                        <button type="button" className="page-btn" onClick={handleAddGraphSeriesDraft}>
                                            <i className="fas fa-plus" /> Add series
                                        </button>
                                    </div>
                                    <div className="chart-builder-grid">
                                        <label>
                                            Horizontal axis title
                                            <input className="notes-modal-input" value={graphXAxisTitleDraft} onChange={(e) => setGraphXAxisTitleDraft(e.target.value)} />
                                        </label>
                                        <label>
                                            Vertical axis title
                                            <input className="notes-modal-input" value={graphYAxisTitleDraft} onChange={(e) => setGraphYAxisTitleDraft(e.target.value)} />
                                        </label>
                                        <label>
                                            Axis minimum (blank = auto)
                                            <input type="number" className="notes-modal-input" value={graphAxisMinDraft} onChange={(e) => setGraphAxisMinDraft(e.target.value)} />
                                        </label>
                                        <label>
                                            Axis maximum (blank = auto)
                                            <input type="number" className="notes-modal-input" value={graphAxisMaxDraft} onChange={(e) => setGraphAxisMaxDraft(e.target.value)} />
                                        </label>
                                    </div>
                                    <div className="chart-builder-options">
                                        <label className="table-tool-color">
                                            Chart background
                                            <input type="color" value={graphBackgroundDraft} onChange={(e) => setGraphBackgroundDraft(e.target.value)} />
                                        </label>
                                        <label className="table-tool-color">
                                            Axis / text
                                            <input type="color" value={graphAxisColorDraft} onChange={(e) => setGraphAxisColorDraft(e.target.value)} />
                                        </label>
                                        <label className="table-tool-color">
                                            Gridlines
                                            <input type="color" value={graphGridColorDraft} onChange={(e) => setGraphGridColorDraft(e.target.value)} />
                                        </label>
                                        <label><input type="checkbox" checked={graphShowGridDraft} onChange={(e) => setGraphShowGridDraft(e.target.checked)} /> Gridlines</label>
                                        <label><input type="checkbox" checked={graphShowLegendDraft} onChange={(e) => setGraphShowLegendDraft(e.target.checked)} /> Legend</label>
                                        <label><input type="checkbox" checked={graphShowValuesDraft} onChange={(e) => setGraphShowValuesDraft(e.target.checked)} /> Data labels</label>
                                        {['pie', 'doughnut'].includes(graphTypeDraft) && (
                                            <label><input type="checkbox" checked={graphShowPercentDraft} onChange={(e) => setGraphShowPercentDraft(e.target.checked)} /> Show percentages</label>
                                        )}
                                    </div>
                                    <div className="notes-modal-actions">
                                        <button
                                            type="button"
                                            className="page-btn"
                                            onClick={() => {
                                                setTableGraphModal('');
                                                setEditingChartId(null);
                                            }}
                                        >
                                            Cancel
                                        </button>
                                        <button type="button" className="page-btn primary" onClick={handleInsertEditableGraph}>
                                            {editingChartId ? 'Save Chart' : 'Insert Chart'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>,
                    document.body
                )}

            {/* Themed Sticker Background Removal Prompt */}
            {pendingStickerFile &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setPendingStickerFile(null)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-wand-magic-sparkles" /> Sticker Background
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setPendingStickerFile(null)}
                                >
                                    &times;
                                </button>
                            </div>
                            <p className="notes-modal-footnote" style={{ marginBottom: '0.85rem' }}>
                                Remove a plain background before saving <strong>{pendingStickerFile.name}</strong> to your sticker library?
                            </p>
                            <div className="notes-modal-actions">
                                <button
                                    type="button"
                                    className="page-btn"
                                    onClick={() => finalizeCustomStickerUpload(pendingStickerFile, false)}
                                >
                                    Keep Original
                                </button>
                                <button
                                    type="button"
                                    className="page-btn primary"
                                    onClick={() => finalizeCustomStickerUpload(pendingStickerFile, true)}
                                >
                                    Remove Background
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* Themed Rename Sticker Modal */}
            {renamingSticker &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setRenamingSticker(null)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-pen" /> Rename Sticker
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setRenamingSticker(null)}
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="notes-inline-form">
                                <label>
                                    Sticker name
                                    <input
                                        className="notes-modal-input"
                                        value={stickerRenameDraft}
                                        onChange={(e) => setStickerRenameDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') handleConfirmRenameSticker();
                                        }}
                                        autoFocus
                                    />
                                </label>
                            </div>
                            <div className="notes-modal-actions">
                                <button type="button" className="page-btn" onClick={() => setRenamingSticker(null)}>
                                    Cancel
                                </button>
                                <button type="button" className="page-btn primary" onClick={handleConfirmRenameSticker}>
                                    Save Name
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* Add Custom Font / Size Modal */}
            {fontModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setFontModalOpen('')}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-font" />{' '}
                                    {fontModalOpen === 'font' ? 'Add & Save Custom Font' : 'Add & Save Font Size'}
                                </h3>
                                <button type="button" className="notes-modal-close" onClick={() => setFontModalOpen('')}>
                                    &times;
                                </button>
                            </div>
                            {fontModalOpen === 'font' ? (
                                <div className="notes-inline-form">
                                    <label>
                                        Font name (Google Fonts or system font)
                                        <input
                                            className="notes-modal-input"
                                            value={customFontDraft}
                                            onChange={(e) => setCustomFontDraft(e.target.value)}
                                            placeholder="e.g. Merriweather, Pacifico, Lora..."
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') handleSaveCustomFont();
                                            }}
                                            autoFocus
                                        />
                                    </label>
                                    <div className="notes-modal-actions">
                                        <button type="button" className="page-btn" onClick={() => setFontModalOpen('')}>
                                            Cancel
                                        </button>
                                        <button type="button" className="page-btn primary" onClick={handleSaveCustomFont}>
                                            Save Font
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="notes-inline-form">
                                    <label>
                                        Font size (px)
                                        <input
                                            type="number"
                                            min="8"
                                            max="96"
                                            className="notes-modal-input"
                                            value={customSizeDraft}
                                            onChange={(e) => setCustomSizeDraft(e.target.value)}
                                            placeholder="e.g. 15, 22, 36"
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') handleSaveCustomFontSize();
                                            }}
                                            autoFocus
                                        />
                                    </label>
                                    <div className="notes-modal-actions">
                                        <button type="button" className="page-btn" onClick={() => setFontModalOpen('')}>
                                            Cancel
                                        </button>
                                        <button type="button" className="page-btn primary" onClick={handleSaveCustomFontSize}>
                                            Save Size
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
