import { useState } from 'react';

const STROKE_STYLES = [
    { value: 'none', label: 'None' },
    { value: 'solid', label: 'Solid' },
    { value: 'dashed', label: 'Dashed' },
    { value: 'dotted', label: 'Dotted' },
];

export default function CanvaElementToolbar({
    element, // decor item or sticky note
    kind, // 'decor' | 'sticky'
    canPaste,
    hasCopiedStyle,
    onCopy,
    onCopyStyle,
    onPaste,
    onDuplicate,
    onDelete,
    onMoveLayer,
    onAlignToPage,
    onUpdate,
    onClose,
}) {
    const [activeSub, setActiveSub] = useState(''); // '' | 'more' | 'stroke' | 'comment' | 'link' | 'opacity'
    const [commentDraft, setCommentDraft] = useState(element?.comment || '');
    const [linkDraft, setLinkDraft] = useState(element?.linkUrl || '');

    if (!element) return null;

    const isImage = kind === 'decor' && element.type === 'image';
    const locked = Boolean(element.locked);
    const strokeStyle = element.outlineStyle || (element.outlineWidth ? 'solid' : 'none');
    const strokeWeight = Number(element.outlineWidth ?? (strokeStyle === 'none' ? 0 : 2));
    const strokeColor = element.outlineColor || '#7c4f35';
    const borderRadius = Number(element.borderRadius ?? 8);
    const opacity = Number(element.opacity ?? 100);

    return (
        <div
            className="canva-el-toolbar-wrap"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
        >
            <div className="canva-el-pill">
                <button
                    type="button"
                    className={`canva-el-btn${activeSub === 'stroke' ? ' active' : ''}`}
                    onClick={() => setActiveSub((s) => (s === 'stroke' ? '' : 'stroke'))}
                    title="Border & Stroke weight"
                >
                    <i className="fas fa-bars" />
                </button>
                <button
                    type="button"
                    className={`canva-el-btn${activeSub === 'opacity' ? ' active' : ''}`}
                    onClick={() => setActiveSub((s) => (s === 'opacity' ? '' : 'opacity'))}
                    title="Transparency"
                >
                    <i className="fas fa-circle-half-stroke" />
                </button>
                {isImage && (
                    <>
                        <button
                            type="button"
                            className="canva-el-btn"
                            onClick={() => onUpdate({ flipX: !element.flipX })}
                            title="Flip Horizontal"
                        >
                            ↔
                        </button>
                        <button
                            type="button"
                            className="canva-el-btn"
                            onClick={() => onUpdate({ flipY: !element.flipY })}
                            title="Flip Vertical"
                        >
                            ↕
                        </button>
                    </>
                )}
                <button
                    type="button"
                    className={`canva-el-btn${activeSub === 'comment' ? ' active' : ''}`}
                    onClick={() => {
                        setCommentDraft(element.comment || '');
                        setActiveSub((s) => (s === 'comment' ? '' : 'comment'));
                    }}
                    title="Add / View Comment"
                >
                    <i className="fas fa-comment-medical" />
                </button>
                <button
                    type="button"
                    className={`canva-el-btn${locked ? ' active' : ''}`}
                    onClick={() => onUpdate({ locked: !locked })}
                    title={locked ? 'Unlock' : 'Lock'}
                >
                    <i className={`fas ${locked ? 'fa-lock' : 'fa-lock-open'}`} />
                </button>
                <button
                    type="button"
                    className="canva-el-btn"
                    onClick={onDuplicate}
                    title="Duplicate (Ctrl+D)"
                >
                    <i className="fas fa-clone" />
                </button>
                <button
                    type="button"
                    className="canva-el-btn danger"
                    onClick={onDelete}
                    title="Delete"
                >
                    <i className="fas fa-trash" />
                </button>
                <button
                    type="button"
                    className={`canva-el-btn${activeSub === 'more' ? ' active' : ''}`}
                    onClick={() => setActiveSub((s) => (s === 'more' ? '' : 'more'))}
                    title="More actions"
                >
                    <i className="fas fa-ellipsis" />
                </button>
            </div>

            {/* Stroke & Border Weight Popover (Image 2) */}
            {activeSub === 'stroke' && (
                <div className="canva-el-popover">
                    <div className="canva-stroke-styles">
                        {STROKE_STYLES.map((st) => (
                            <button
                                key={st.value}
                                type="button"
                                className={`canva-stroke-opt${strokeStyle === st.value ? ' active' : ''}`}
                                onClick={() =>
                                    onUpdate({
                                        outlineStyle: st.value,
                                        outlineWidth:
                                            st.value === 'none'
                                                ? 0
                                                : Math.max(2, strokeWeight || 2),
                                    })
                                }
                                title={st.label}
                            >
                                {st.value === 'none' ? '⊘' : st.label}
                            </button>
                        ))}
                    </div>
                    <label className="canva-slider-row">
                        <span>Stroke weight</span>
                        <input
                            type="range"
                            min="0"
                            max="16"
                            value={strokeWeight}
                            onChange={(e) => {
                                const w = Number(e.target.value);
                                onUpdate({
                                    outlineWidth: w,
                                    outlineStyle: w === 0 ? 'none' : strokeStyle === 'none' ? 'solid' : strokeStyle,
                                });
                            }}
                        />
                        <strong>{strokeWeight}px</strong>
                    </label>
                    <label className="canva-slider-row">
                        <span>Corner rounding</span>
                        <input
                            type="range"
                            min="0"
                            max="36"
                            value={borderRadius}
                            onChange={(e) => onUpdate({ borderRadius: Number(e.target.value) })}
                        />
                        <strong>{borderRadius}px</strong>
                    </label>
                    <label className="canva-slider-row">
                        <span>Border color</span>
                        <input
                            type="color"
                            value={strokeColor}
                            onChange={(e) => onUpdate({ outlineColor: e.target.value })}
                        />
                    </label>
                </div>
            )}

            {/* Transparency Popover */}
            {activeSub === 'opacity' && (
                <div className="canva-el-popover">
                    <label className="canva-slider-row">
                        <span>Transparency</span>
                        <input
                            type="range"
                            min="15"
                            max="100"
                            value={opacity}
                            onChange={(e) => onUpdate({ opacity: Number(e.target.value) })}
                        />
                        <strong>{opacity}%</strong>
                    </label>
                </div>
            )}

            {/* Comment Popover */}
            {activeSub === 'comment' && (
                <div className="canva-el-popover">
                    <span className="canva-pop-title">Element Comment</span>
                    <div className="canva-inline-input">
                        <input
                            type="text"
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            placeholder="Add a note on this item..."
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    onUpdate({ comment: commentDraft.trim() });
                                    setActiveSub('');
                                }
                            }}
                        />
                        <button
                            type="button"
                            className="page-btn primary"
                            onClick={() => {
                                onUpdate({ comment: commentDraft.trim() });
                                setActiveSub('');
                            }}
                        >
                            Save
                        </button>
                    </div>
                </div>
            )}

            {/* Link Popover */}
            {activeSub === 'link' && (
                <div className="canva-el-popover">
                    <span className="canva-pop-title">Attach Link</span>
                    <div className="canva-inline-input">
                        <input
                            type="url"
                            value={linkDraft}
                            onChange={(e) => setLinkDraft(e.target.value)}
                            placeholder="https://..."
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    onUpdate({ linkUrl: linkDraft.trim() });
                                    setActiveSub('');
                                }
                            }}
                        />
                        <button
                            type="button"
                            className="page-btn primary"
                            onClick={() => {
                                onUpdate({ linkUrl: linkDraft.trim() });
                                setActiveSub('');
                            }}
                        >
                            Save
                        </button>
                    </div>
                </div>
            )}

            {/* Canva `•••` Context Menu (Image 1) */}
            {activeSub === 'more' && (
                <div className="canva-more-menu">
                    <button type="button" onClick={() => { onCopy(); setActiveSub(''); }}>
                        <span><i className="fas fa-copy" /> Copy</span>
                        <kbd>Ctrl+C</kbd>
                    </button>
                    <button type="button" onClick={() => { onCopyStyle(); setActiveSub(''); }}>
                        <span><i className="fas fa-paint-roller" /> Copy style</span>
                        <small>{hasCopiedStyle ? 'Ready' : ''}</small>
                    </button>
                    {canPaste && (
                        <button type="button" onClick={() => { onPaste(); setActiveSub(''); }}>
                            <span><i className="fas fa-paste" /> Paste</span>
                            <kbd>Ctrl+V</kbd>
                        </button>
                    )}
                    <button type="button" onClick={() => { onDuplicate(); setActiveSub(''); }}>
                        <span><i className="fas fa-clone" /> Duplicate</span>
                        <kbd>Ctrl+D</kbd>
                    </button>
                    <button type="button" onClick={() => { onDelete(); onClose?.(); }}>
                        <span><i className="fas fa-trash" /> Delete</span>
                        <kbd>DEL</kbd>
                    </button>

                    <div className="canva-menu-divider" />
                    <div className="canva-menu-subrow">
                        <span><i className="fas fa-layer-group" /> Layer</span>
                        <div className="canva-mini-btns">
                            <button type="button" onClick={() => onMoveLayer('front')} title="Bring to front">Front</button>
                            <button type="button" onClick={() => onMoveLayer('forward')} title="Bring forward">↑</button>
                            <button type="button" onClick={() => onMoveLayer('backward')} title="Send backward">↓</button>
                            <button type="button" onClick={() => onMoveLayer('back')} title="Send to back">Back</button>
                        </div>
                    </div>
                    <div className="canva-menu-subrow">
                        <span><i className="fas fa-align-center" /> Align to page</span>
                        <div className="canva-mini-btns">
                            <button type="button" onClick={() => onAlignToPage('left')} title="Left">L</button>
                            <button type="button" onClick={() => onAlignToPage('center')} title="Center">C</button>
                            <button type="button" onClick={() => onAlignToPage('right')} title="Right">R</button>
                            <button type="button" onClick={() => onAlignToPage('top')} title="Top">T</button>
                            <button type="button" onClick={() => onAlignToPage('middle')} title="Middle">M</button>
                            <button type="button" onClick={() => onAlignToPage('bottom')} title="Bottom">B</button>
                        </div>
                    </div>

                    <div className="canva-menu-divider" />
                    <button
                        type="button"
                        onClick={() => {
                            setCommentDraft(element.comment || '');
                            setActiveSub('comment');
                        }}
                    >
                        <span><i className="fas fa-comment-medical" /> Comment</span>
                        <kbd>Note</kbd>
                    </button>
                    <button
                        type="button"
                        onClick={() => onUpdate({ locked: !locked })}
                    >
                        <span><i className={`fas ${locked ? 'fa-lock' : 'fa-lock-open'}`} /> {locked ? 'Unlock' : 'Lock'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setLinkDraft(element.linkUrl || '');
                            setActiveSub('link');
                        }}
                    >
                        <span><i className="fas fa-link" /> Link</span>
                        <kbd>Ctrl+K</kbd>
                    </button>
                </div>
            )}
        </div>
    );
}
