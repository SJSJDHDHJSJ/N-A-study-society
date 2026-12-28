import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CafeIcon from '../CafeIcons';
import {
    FONT_OPTIONS,
    NOTE_TEMPLATES,
    SHAPE_PRESETS,
} from './notesConstants';

export default function NotesDecorModals({
    drawerType,
    onCloseDrawer,
    customStickers,
    onPlaceCustomSticker,
    onRenameCustomSticker,
    onDeleteCustomSticker,
    onAddShape,
    onTriggerCustomUpload,
    templatesOpen,
    onCloseTemplates,
    onApplyTemplate,
    handwritingToFontOpen,
    onCloseHandwritingToFont,
    hasHandwritingInk,
    handwritingRecognitionLoading,
    handwritingRecognitionProgress,
    onRecognizeHandwritingInk,
    onApplyHandwritingBeautification,
}) {
    const [shapeColor, setShapeColor] = useState('#dff3ff');
    const [shapeFillEnabled, setShapeFillEnabled] = useState(true);
    const [shapeOutlineColor, setShapeOutlineColor] = useState('#8aa8b8');
    const [shapeOutlineWidth, setShapeOutlineWidth] = useState(2);
    const [handwritingText, setHandwritingText] = useState('');
    const [handwritingFont, setHandwritingFont] = useState('font-patrick');
    const recognitionGenerationRef = useRef(0);
    const closeHandwritingModal = () => {
        recognitionGenerationRef.current += 1;
        setHandwritingText('');
        onCloseHandwritingToFont();
    };

    return createPortal(
        <>
            {/* Stickers / Shapes Drawer Modal */}
            {drawerType && (
                <div className="notes-modal-overlay" onClick={onCloseDrawer}>
                    <div className="notes-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="notes-modal-header">
                            <h3>
                                <i
                                    className={`fas ${
                                        drawerType === 'stickers'
                                            ? 'fa-icons'
                                            : 'fa-shapes'
                                    }`}
                                />{' '}
                                {drawerType === 'stickers'
                                    ? 'My Stickers'
                                    : 'Shapes & Callouts'}
                            </h3>
                            <button
                                type="button"
                                className="notes-modal-close"
                                onClick={onCloseDrawer}
                            >
                                &times;
                            </button>
                        </div>

                        {drawerType === 'stickers' && (
                            <>
                                <div className="notes-modal-toolbar">
                                    <span className="notes-modal-footnote">Your uploaded image stickers are saved here.</span>
                                    <button
                                        type="button"
                                        className="toolbar-btn"
                                        onClick={() => {
                                            onCloseDrawer();
                                            onTriggerCustomUpload();
                                        }}
                                    >
                                        <i className="fas fa-upload" /> Add Image Sticker
                                    </button>
                                </div>
                                <div className="sticker-grid">
                                    {(customStickers || []).length === 0 ? (
                                        <p className="notes-modal-footnote">No saved stickers yet. Add an image and it will be stored in your personal library.</p>
                                    ) : customStickers.map((item) => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            className="sticker-pick"
                                            onClick={() => {
                                                onPlaceCustomSticker(item);
                                            }}
                                        >
                                            <img className="sticker-library-image" src={item.src} alt={item.label} />
                                            <span className="sticker-label">{item.label}</span>
                                            {onRenameCustomSticker && (
                                                <span
                                                    role="button"
                                                    tabIndex={0}
                                                    className="sticker-library-rename"
                                                    title="Rename sticker"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onRenameCustomSticker(item);
                                                    }}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.stopPropagation();
                                                            onRenameCustomSticker(item);
                                                        }
                                                    }}
                                                >
                                                    <i className="fas fa-pen" />
                                                </span>
                                            )}
                                            <span
                                                role="button"
                                                tabIndex={0}
                                                className="sticker-library-delete"
                                                title="Delete from sticker library"
                                                onClick={(e) => { e.stopPropagation(); onDeleteCustomSticker(item.id); }}
                                                onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onDeleteCustomSticker(item.id); } }}
                                            >×</span>
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}

                        {drawerType === 'shapes' && (
                            <>
                                <div className="notes-modal-toolbar">
                                    <label className="shape-color-row">
                                        <span>Fill colour:</span>
                                        <input
                                            type="color"
                                            value={shapeColor}
                                            onChange={(e) => setShapeColor(e.target.value)}
                                            disabled={!shapeFillEnabled}
                                        />
                                    </label>
                                    <label className="shape-color-row">
                                        <input
                                            type="checkbox"
                                            checked={!shapeFillEnabled}
                                            onChange={(e) => setShapeFillEnabled(!e.target.checked)}
                                        />
                                        <span>No fill (outline only)</span>
                                    </label>
                                    <label className="shape-color-row">
                                        <span>Outline:</span>
                                        <input
                                            type="color"
                                            value={shapeOutlineColor}
                                            onChange={(e) => setShapeOutlineColor(e.target.value)}
                                        />
                                    </label>
                                    <label className="shape-color-row">
                                        <span>Thickness:</span>
                                        <input
                                            type="range"
                                            min="1"
                                            max="10"
                                            value={shapeOutlineWidth}
                                            onChange={(e) => setShapeOutlineWidth(Number(e.target.value))}
                                        />
                                    </label>
                                </div>
                                <div className="sticker-grid">
                                    {SHAPE_PRESETS.map((shape) => (
                                        <button
                                            key={shape.id}
                                            type="button"
                                            className="sticker-pick"
                                            onClick={() => {
                                                onAddShape({
                                                    ...shape,
                                                    color: shapeColor,
                                                    fillEnabled: shapeFillEnabled,
                                                    outlineColor: shapeOutlineColor,
                                                    outlineWidth: shapeOutlineWidth,
                                                });
                                                onCloseDrawer();
                                            }}
                                        >
                                            <span
                                                className="shape-icon-badge"
                                                style={{ backgroundColor: shapeColor }}
                                            >
                                                {shape.icon}
                                            </span>
                                            <span className="sticker-label">{shape.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* Editable Templates Modal */}
            {templatesOpen && (
                <div className="notes-modal-overlay" onClick={onCloseTemplates}>
                    <div className="notes-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="notes-modal-header">
                            <h3>
                                <i className="fas fa-layer-group" /> Editable Note Templates
                            </h3>
                            <button
                                type="button"
                                className="notes-modal-close"
                                onClick={onCloseTemplates}
                            >
                                &times;
                            </button>
                        </div>

                        <div className="template-grid">
                            {NOTE_TEMPLATES.map((tpl) => (
                                <button
                                    key={tpl.id}
                                    type="button"
                                    className="template-pick"
                                    onClick={() => {
                                        onApplyTemplate(tpl.id);
                                        onCloseTemplates();
                                    }}
                                >
                                    <span className="template-mini">
                                        <span className="tpl-icon">
                                            {tpl.iconKey ? <CafeIcon name={tpl.iconKey} /> : tpl.icon}
                                        </span>
                                        <span className="tpl-lines">
                                            <i />
                                            <i />
                                        </span>
                                    </span>
                                    <span className="sticker-label">{tpl.label}</span>
                                </button>
                            ))}
                        </div>
                        <p className="notes-modal-footnote">
                            Every template is fully editable: change titles, text, images, colours,
                            and decor after applying.
                        </p>
                    </div>
                </div>
            )}

            {handwritingToFontOpen && (
                <div className="notes-modal-overlay" onClick={closeHandwritingModal}>
                    <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                        <div className="notes-modal-header">
                            <h3>
                                <i className="fas fa-wand-magic-sparkles" /> Beautify handwriting
                            </h3>
                            <button
                                type="button"
                                className="notes-modal-close"
                                onClick={closeHandwritingModal}
                                aria-label="Close handwriting conversion"
                            >
                                &times;
                            </button>
                        </div>
                        <p className="notes-modal-footnote">
                            {hasHandwritingInk
                                ? 'Recognize the handwriting already on this page, review the result, and choose a handwritten font. Recognition runs on this device; your note is not uploaded.'
                                : 'Choose a handwritten font to restyle the editable text already on this page.'}
                        </p>
                        {hasHandwritingInk && (
                            <p className="notes-modal-footnote">
                                First use downloads about 64 MB of model weights plus browser
                                runtime assets. Recognition may take a while and need corrections.
                            </p>
                        )}
                        <select
                            className="toolbar-select handwriting-font-select"
                            value={handwritingFont}
                            onChange={(e) => setHandwritingFont(e.target.value)}
                            aria-label="Handwriting font"
                        >
                            {FONT_OPTIONS.filter((font) =>
                                ['font-caveat', 'font-dancing', 'font-kalam', 'font-patrick', 'font-schoolbell', 'font-gaegu', 'font-gloria', 'font-shantell'].includes(font.value)
                            ).map((font) => (
                                <option key={font.value} value={font.value}>
                                    {font.label}
                                </option>
                            ))}
                        </select>
                        {hasHandwritingInk && (
                            <>
                                <button
                                    type="button"
                                    className="page-btn"
                                    disabled={handwritingRecognitionLoading}
                                    onClick={async () => {
                                        const generation = recognitionGenerationRef.current;
                                        const text = await onRecognizeHandwritingInk();
                                        if (
                                            generation === recognitionGenerationRef.current &&
                                            typeof text === 'string'
                                        ) {
                                            setHandwritingText(text);
                                        }
                                    }}
                                >
                                    <i className={`fas ${handwritingRecognitionLoading ? 'fa-spinner fa-spin' : 'fa-eye'}`} />
                                    {' '}{handwritingRecognitionLoading ? 'Recognizing handwriting…' : 'Recognize existing ink'}
                                </button>
                            </>
                        )}
                        {handwritingRecognitionLoading && (
                            <p className="notes-modal-footnote" role="status" aria-live="polite">
                                {handwritingRecognitionProgress?.status || 'Preparing on-device model'}
                                {Number.isFinite(handwritingRecognitionProgress?.progress)
                                    ? ` · ${Math.round(handwritingRecognitionProgress.progress)}%`
                                    : ''}
                                {handwritingRecognitionProgress?.lineCount > 1
                                    ? ` · line ${handwritingRecognitionProgress.line}/${handwritingRecognitionProgress.lineCount}`
                                    : ''}
                            </p>
                        )}
                        {hasHandwritingInk && handwritingText && (
                            <>
                                <label className="notes-modal-footnote" htmlFor="notes-handwriting-preview">
                                    Review and correct recognized text before applying.
                                </label>
                                <textarea
                                    id="notes-handwriting-preview"
                                    className={`handwriting-font-input ${handwritingFont}`}
                                    value={handwritingText}
                                    onChange={(e) => setHandwritingText(e.target.value)}
                                    aria-label="Recognized handwriting preview"
                                    spellCheck
                                />
                                <p className={`handwriting-font-preview ${handwritingFont}`}>
                                    {handwritingText}
                                </p>
                            </>
                        )}
                        <div className="notes-modal-actions">
                            <button
                                type="button"
                                className="page-btn"
                                onClick={closeHandwritingModal}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="page-btn primary"
                                disabled={handwritingRecognitionLoading || (hasHandwritingInk && !handwritingText.trim())}
                                onClick={() => {
                                    onApplyHandwritingBeautification(handwritingFont, handwritingText.trim());
                                    closeHandwritingModal();
                                }}
                            >
                                <i className="fas fa-wand-magic-sparkles" />
                                {' '}{hasHandwritingInk ? 'Apply recognized handwriting' : 'Apply font to note'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>,
        document.body
    );
}
