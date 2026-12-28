import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CafeIcon from '../CafeIcons';
import { useCafe } from '../../context/useCafe';
import { apiRequest, streamSseRequest, uploadFileToCloud } from '../../config/api';
import { parseAnyDocument, SUPPORTED_DOC_ACCEPT } from '../../utils/documentParser';
import { cleanAiPlainText, renderCleanAiContent } from '../../utils/formatAiText';
import { generateLocalStudyReply } from './notesConstants';

const AI_CHATS_KEY = 'studyCafeAiChatHistory';
const AI_MEMORY_KEY = 'studyCafeAiMemorySettings';

const INITIAL_AI_MESSAGES = [
    {
        id: 'welcome',
        role: 'ai',
        text: "Hi! I'm Study Cafe AI powered by Gemini.\nI can stream explanations, summarize your active page, read PDFs/DOCX/PPTX, watch public YouTube videos, and scan handwritten note photos.",
    },
];

const DEFAULT_MEMORY_SETTINGS = {
    mode: 'current', // 'none' | 'current' | 'selected' | 'all'
    selectedIds: [],
};

function readStoredChats() {
    try {
        const parsed = JSON.parse(localStorage.getItem(AI_CHATS_KEY) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function readStoredMemory() {
    try {
        const parsed = JSON.parse(localStorage.getItem(AI_MEMORY_KEY) || 'null');
        if (!parsed || !['none', 'current', 'selected', 'all'].includes(parsed.mode)) {
            return DEFAULT_MEMORY_SETTINGS;
        }
        return {
            mode: parsed.mode,
            selectedIds: Array.isArray(parsed.selectedIds) ? parsed.selectedIds : [],
        };
    } catch {
        return DEFAULT_MEMORY_SETTINGS;
    }
}

function deriveChatTitle(msgs) {
    const firstUser = msgs.find((m) => m.role === 'user');
    if (!firstUser?.text) return 'New study chat';
    const clean = firstUser.text.replace(/^\[[^\]]+\]\s*/, '').trim();
    return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean || 'New study chat';
}

export default function NotesAiPanel({
    getCurrentPlainText,
    onPasteTextToEditor,
    onInsertHtmlToEditor,
    onAddFlashcards,
    onImportDocToPages,
    resetChatNonce = 0,
}) {
    const { isAuthenticated, showToast } = useCafe();
    const docInputRef = useRef(null);
    const scanInputRef = useRef(null);
    const chatContainerRef = useRef(null);

    const [aiSource, setAiSource] = useState('blank');
    const [sourceUrl, setSourceUrl] = useState('');
    const [watchVideo, setWatchVideo] = useState(false);
    const [aiPrompt, setAiPrompt] = useState('');
    const [chatHistory, setChatHistory] = useState(() => readStoredChats());
    const [activeChatId, setActiveChatId] = useState(() => `chat-${Date.now()}`);
    const [messages, setMessages] = useState(INITIAL_AI_MESSAGES);
    const [memorySettings, setMemorySettings] = useState(() => readStoredMemory());
    const [historyOpen, setHistoryOpen] = useState(false);
    const [memoryOpen, setMemoryOpen] = useState(false);
    const [editingChatId, setEditingChatId] = useState(null);
    const [editingChatTitle, setEditingChatTitle] = useState('');
    const [docText, setDocText] = useState('');
    const [loadedDoc, setLoadedDoc] = useState(null);
    const [docParsing, setDocParsing] = useState(false);
    const [docViewerOpen, setDocViewerOpen] = useState(false);
    const [aiStreaming, setAiStreaming] = useState(false);
    const [scanMode, setScanMode] = useState('transcribe'); // 'transcribe' | 'explain' | 'flashcards'
    const [scanningPhoto, setScanningPhoto] = useState(false);

    // Persist chat history & memory settings
    useEffect(() => {
        try {
            localStorage.setItem(AI_CHATS_KEY, JSON.stringify(chatHistory.slice(0, 40)));
        } catch {
            // Ignore storage quota errors
        }
    }, [chatHistory]);

    useEffect(() => {
        try {
            localStorage.setItem(AI_MEMORY_KEY, JSON.stringify(memorySettings));
        } catch {
            // Ignore
        }
    }, [memorySettings]);

    // Sync active chat messages into saved chat history whenever user has sent a message
    useEffect(() => {
        const hasRealTurn = messages.some((m) => m.role === 'user');
        if (!hasRealTurn) return undefined;
        const timer = window.setTimeout(() => {
            setChatHistory((prev) => {
                const existing = prev.find((c) => c.id === activeChatId);
                const nextEntry = {
                    id: activeChatId,
                    title: existing?.customTitle ? existing.title : deriveChatTitle(messages),
                    customTitle: Boolean(existing?.customTitle),
                    updatedAt: new Date().toISOString(),
                    messages,
                };
                return [nextEntry, ...prev.filter((c) => c.id !== activeChatId)].slice(0, 40);
            });
        }, 120);
        return () => window.clearTimeout(timer);
    }, [messages, activeChatId]);

    // Auto-scroll INSIDE the fixed-height chat box (never scrolls the outer page)
    useEffect(() => {
        const el = chatContainerRef.current;
        if (!el) return;
        el.scrollTop = el.scrollHeight;
    }, [messages, aiStreaming]);

    // Revoke blob URLs on unmount to avoid memory leaks
    useEffect(() => {
        return () => {
            if (loadedDoc?.objectUrl) URL.revokeObjectURL(loadedDoc.objectUrl);
        };
    }, [loadedDoc]);

    // Clear active chat when the currently open notebook is deleted (past saved history remains intact)
    useEffect(() => {
        if (!resetChatNonce) return undefined;
        const timer = window.setTimeout(() => {
            setActiveChatId(`chat-${Date.now()}`);
            setMessages(INITIAL_AI_MESSAGES);
            setAiPrompt('');
            setSourceUrl('');
            setDocText('');
            setLoadedDoc((prev) => {
                if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
                return null;
            });
            setDocViewerOpen(false);
        }, 0);
        return () => window.clearTimeout(timer);
    }, [resetChatNonce]);

    const getCleanActiveNoteText = () => {
        const raw = (getCurrentPlainText?.() || '').trim();
        return /^start writing your notes here\.{0,3}$/i.test(raw) ? '' : raw;
    };

    const buildMemoryContext = (currentMsgs) => {
        const mode = memorySettings.mode;
        if (mode === 'none') return [];

        if (mode === 'current') {
            return currentMsgs
                .filter((m) => m.id !== 'welcome' && m.text)
                .slice(-12)
                .map((m) => ({ role: m.role, text: cleanAiPlainText(m.text).slice(0, 600) }));
        }

        const otherChats = chatHistory.filter((c) => c.id !== activeChatId);
        const includedChats =
            mode === 'all'
                ? otherChats.slice(0, 8)
                : otherChats.filter((c) => memorySettings.selectedIds.includes(c.id)).slice(0, 8);

        const snippets = [];
        for (const chat of includedChats) {
            for (const m of (chat.messages || []).filter((x) => x.id !== 'welcome' && x.text).slice(-4)) {
                snippets.push({
                    chatTitle: chat.title,
                    role: m.role,
                    text: cleanAiPlainText(m.text).slice(0, 350),
                });
            }
        }
        // Also include recent turns of the active chat so follow-ups stay coherent
        for (const m of currentMsgs.filter((x) => x.id !== 'welcome' && x.text).slice(-6)) {
            snippets.push({
                chatTitle: 'Current chat',
                role: m.role,
                text: cleanAiPlainText(m.text).slice(0, 450),
            });
        }
        return snippets.slice(-24);
    };

    const runAI = async (customPrompt) => {
        const query = (customPrompt ?? aiPrompt).trim();
        if (!query || aiStreaming) {
            if (!query) showToast('Enter a prompt', 'Ask a question or click a quick study action.', 'warning');
            return;
        }

        const activeNoteText = getCleanActiveNoteText();
        const activeLabel =
            aiSource === 'document' && loadedDoc?.name
                ? `[document: ${loadedDoc.name}] `
                : (aiSource === 'youtube' || aiSource === 'website') && sourceUrl.trim()
                  ? `[${aiSource}: ${sourceUrl.trim()}] `
                  : '';

        const userMsg = {
            id: `u-${Date.now()}`,
            role: 'user',
            text: `${activeLabel}${query}`,
        };
        const memoryContext = buildMemoryContext(messages);
        const assistantId = `a-${Date.now() + 1}`;
        setMessages((prev) => [...prev, userMsg]);
        if (customPrompt === undefined) setAiPrompt('');

        // Guest / offline fallback when not signed in with a real JWT
        if (!isAuthenticated) {
            const replyText = generateLocalStudyReply(
                aiSource,
                query,
                activeNoteText,
                aiSource === 'document' ? docText : ''
            );
            setMessages((prev) => [
                ...prev,
                {
                    id: assistantId,
                    role: 'ai',
                    text: `${replyText}\n\n(Local guest preview — sign in to stream live Gemini AI responses.)`,
                },
            ]);
            return;
        }

        setAiStreaming(true);
        let assistantStarted = false;

        try {
            setMessages((prev) => [...prev, { id: assistantId, role: 'ai', text: '' }]);
            assistantStarted = true;

            await streamSseRequest(
                '/ai/study-chat',
                {
                    message: query,
                    sourceType: aiSource,
                    sourceUrl: aiSource === 'youtube' || aiSource === 'website' ? sourceUrl.trim() : '',
                    watchVideo: aiSource === 'youtube' && watchVideo,
                    noteText: activeNoteText,
                    documentText: aiSource === 'document' ? docText : '',
                    memoryMode: memorySettings.mode,
                    memoryContext,
                },
                {
                    onChunk: (chunkText) => {
                        setMessages((prev) =>
                            prev.map((m) =>
                                m.id === assistantId ? { ...m, text: m.text + chunkText } : m
                            )
                        );
                    },
                }
            );
        } catch (err) {
            const errMsg = err?.message || 'Live AI response failed. Please try again.';
            setMessages((prev) =>
                assistantStarted
                    ? prev.map((m) =>
                          m.id === assistantId
                              ? { ...m, text: m.text ? `${m.text}\n\nNote: ${errMsg}` : errMsg }
                              : m
                      )
                    : [...prev, { id: assistantId, role: 'ai', text: errMsg }]
            );
        } finally {
            setAiStreaming(false);
        }
    };

    const handleScanPhoto = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!isAuthenticated) {
            showToast('Sign in required', 'Sign in to scan handwritten notes or problems with live Gemini Vision.', 'warning');
            return;
        }

        setScanningPhoto(true);
        const userMsgId = `u-scan-${Date.now()}`;
        setMessages((prev) => [
            ...prev,
            { id: userMsgId, role: 'user', text: `Scanned photo (${scanMode}): ${file.name}` },
        ]);

        const formData = new FormData();
        formData.append('image', file);
        formData.append('mode', scanMode);

        const res = await apiRequest('/ai/scan-notes', {
            method: 'POST',
            formData,
        });
        setScanningPhoto(false);

        if (!res.ok || !res.data) {
            setMessages((prev) => [
                ...prev,
                {
                    id: `a-scan-err-${Date.now()}`,
                    role: 'ai',
                    text: res.error || 'Could not analyze that photo. Please try a clearer image.',
                },
            ]);
            return;
        }

        const { title, htmlContent, summary, flashcards } = res.data;
        if (htmlContent && scanMode !== 'flashcards' && onInsertHtmlToEditor) {
            onInsertHtmlToEditor(htmlContent);
        }
        if (Array.isArray(flashcards) && flashcards.length > 0 && onAddFlashcards) {
            onAddFlashcards(flashcards);
        }

        const extraNotes = [];
        if (htmlContent && scanMode !== 'flashcards') extraNotes.push('Inserted clean notes into Notepad');
        if (Array.isArray(flashcards) && flashcards.length > 0) {
            extraNotes.push(`Added ${flashcards.length} flashcard(s) to Active-Recall Deck`);
        }

        setMessages((prev) => [
            ...prev,
            {
                id: `a-scan-${Date.now()}`,
                role: 'ai',
                text: `${title}\n\n${summary}${extraNotes.length ? `\n\nDone: ${extraNotes.join(' · ')}` : ''}`,
            },
        ]);
        showToast('Photo scanned!', extraNotes.join(' · ') || title, 'success');
    };

    const handleStartNewChat = () => {
        setActiveChatId(`chat-${Date.now()}`);
        setMessages(INITIAL_AI_MESSAGES);
        setAiPrompt('');
        showToast('New chat started', 'Your previous conversation is saved in History.', 'info');
    };

    const handleLoadChat = (chat) => {
        if (!chat?.id) return;
        setActiveChatId(chat.id);
        setMessages(Array.isArray(chat.messages) && chat.messages.length ? chat.messages : INITIAL_AI_MESSAGES);
        setHistoryOpen(false);
    };

    const handleDeleteChat = (id) => {
        setChatHistory((prev) => prev.filter((c) => c.id !== id));
        setMemorySettings((prev) => ({
            ...prev,
            selectedIds: prev.selectedIds.filter((sid) => sid !== id),
        }));
        if (activeChatId === id) {
            setActiveChatId(`chat-${Date.now()}`);
            setMessages(INITIAL_AI_MESSAGES);
        }
    };

    const handleSaveChatRename = (id) => {
        const clean = editingChatTitle.trim();
        if (clean) {
            setChatHistory((prev) =>
                prev.map((c) => (c.id === id ? { ...c, title: clean, customTitle: true } : c))
            );
        }
        setEditingChatId(null);
        setEditingChatTitle('');
    };

    const handleClearAI = () => {
        setActiveChatId(`chat-${Date.now()}`);
        setMessages(INITIAL_AI_MESSAGES);
        setAiPrompt('');
        setSourceUrl('');
        setDocText('');
        if (loadedDoc?.objectUrl) URL.revokeObjectURL(loadedDoc.objectUrl);
        setLoadedDoc(null);
        setDocViewerOpen(false);
    };

    const handleRemoveDoc = () => {
        if (loadedDoc?.objectUrl) URL.revokeObjectURL(loadedDoc.objectUrl);
        setLoadedDoc(null);
        setDocText('');
        setDocViewerOpen(false);
    };

    const handlePasteLastAI = () => {
        const lastAi = [...messages].reverse().find((m) => m.role === 'ai' && m.id !== 'welcome');
        if (!lastAi) {
            showToast('Nothing to paste', 'Generate a study response first.', 'warning');
            return;
        }
        onPasteTextToEditor(cleanAiPlainText(lastAi.text));
        showToast('Pasted', 'AI study notes added to your current page.', 'success');
    };

    const handleDocUpload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setDocParsing(true);
        try {
            const parsed = await parseAnyDocument(file);
            if (!parsed.text && !parsed.html) {
                showToast('Empty document', 'No readable text was found in this file (scanned image PDFs need Scan Photo).', 'warning');
                return;
            }
            if (loadedDoc?.objectUrl) URL.revokeObjectURL(loadedDoc.objectUrl);
            const objectUrl = parsed.kind === 'pdf' ? URL.createObjectURL(file) : null;
            setLoadedDoc({ ...parsed, objectUrl });
            setDocText(parsed.text.slice(0, 14000));
            setAiSource('document');
            uploadFileToCloud(file, 'document').then((uploaded) => {
                if (uploaded?.ok && uploaded.url) {
                    setLoadedDoc((prev) => (prev ? { ...prev, cloudUrl: uploaded.url } : prev));
                }
            });
            showToast(
                'Document ready',
                `${file.name} loaded (${parsed.pageCount} page${parsed.pageCount === 1 ? '' : 's'}). Click View to read or ask Gemini.`,
                'success'
            );
        } catch (err) {
            showToast('Read failed', err?.message || 'Could not parse that document.', 'warning');
        } finally {
            setDocParsing(false);
        }
    };

    const memoryBadgeLabel =
        memorySettings.mode === 'none'
            ? 'Off'
            : memorySettings.mode === 'all'
              ? 'All chats'
              : memorySettings.mode === 'selected'
                ? `${memorySettings.selectedIds.length} chat${memorySettings.selectedIds.length === 1 ? '' : 's'}`
                : 'Current chat';

    return (
        <div className="notes-card ai-card">
            <div className="workbench-card-head">
                <h2>
                    <i className="fas fa-robot" /> AI Study Assistant
                </h2>
                <div className="ai-head-controls">
                    <button
                        type="button"
                        className="ai-head-icon-btn"
                        onClick={handleStartNewChat}
                        title="Start a new conversation"
                    >
                        <i className="fas fa-plus" /> New
                    </button>
                    <button
                        type="button"
                        className="ai-head-icon-btn"
                        onClick={() => setHistoryOpen(true)}
                        title="View saved chat history"
                    >
                        <i className="fas fa-clock-rotate-left" /> {chatHistory.length}
                    </button>
                    <button
                        type="button"
                        className={`ai-head-icon-btn${memorySettings.mode === 'none' ? '' : ' active'}`}
                        onClick={() => setMemoryOpen(true)}
                        title="Configure AI chat memory settings"
                    >
                        <i className="fas fa-sliders" /> Memory
                    </button>
                </div>
            </div>

            <div className="ai-memory-bar">
                <span>
                    {isAuthenticated ? (
                        <>
                            <CafeIcon name="sparkles" /> Live Gemini
                        </>
                    ) : (
                        'Guest preview'
                    )}
                </span>
                <button
                    type="button"
                    className="ai-memory-chip-btn"
                    onClick={() => setMemoryOpen(true)}
                >
                    <i className="fas fa-brain" /> Memory: {memoryBadgeLabel}
                </button>
            </div>

            <div className="ai-source-selector">
                {[
                    { id: 'blank', icon: 'fas fa-file-alt', label: 'Notes' },
                    { id: 'youtube', icon: 'fab fa-youtube', label: 'YouTube', color: '#FF0000' },
                    { id: 'website', icon: 'fas fa-globe', label: 'Website' },
                    { id: 'document', icon: 'fas fa-file-upload', label: 'Document' },
                ].map((src) => (
                    <button
                        key={src.id}
                        type="button"
                        className={`ai-source-btn${aiSource === src.id ? ' active' : ''}`}
                        onClick={() => {
                            setAiSource(src.id);
                            if (src.id === 'document' && !loadedDoc) {
                                docInputRef.current?.click();
                            }
                        }}
                    >
                        <i className={src.icon} style={src.color ? { color: src.color } : undefined} />{' '}
                        {src.label}
                        {src.id === 'document' && loadedDoc && (
                            <span className="ai-doc-attached-dot" title="Document attached" />
                        )}
                    </button>
                ))}
                <input
                    ref={docInputRef}
                    type="file"
                    accept={SUPPORTED_DOC_ACCEPT}
                    style={{ display: 'none' }}
                    onChange={handleDocUpload}
                />
                <input
                    ref={scanInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleScanPhoto}
                />
            </div>

            {/* Multimodal Vision Photo Scanner Bar */}
            <div className="ai-vision-bar">
                <select
                    className="toolbar-select"
                    value={scanMode}
                    onChange={(e) => setScanMode(e.target.value)}
                    aria-label="Photo scan mode"
                >
                    <option value="transcribe">Transcribe notes</option>
                    <option value="explain">Explain problem</option>
                    <option value="flashcards">Photo → Flashcards</option>
                </select>
                <button
                    type="button"
                    className="toolbar-btn"
                    disabled={scanningPhoto}
                    onClick={() => scanInputRef.current?.click()}
                    title="Upload a photo of handwritten notes, whiteboard, or math problem"
                >
                    <i className={`fas ${scanningPhoto ? 'fa-spinner fa-spin' : 'fa-camera'}`} />{' '}
                    {scanningPhoto ? 'Scanning...' : 'Scan Photo'}
                </button>
            </div>

            {(aiSource === 'youtube' || aiSource === 'website') && (
                <div style={{ display: 'grid', gap: '0.38rem' }}>
                    <input
                        type="url"
                        className="ai-source-url"
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder={
                            aiSource === 'youtube'
                                ? 'Paste YouTube study video link...'
                                : 'Paste article or webpage URL (server fetches text)...'
                        }
                    />
                    {aiSource === 'youtube' && (
                        <label
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.42rem',
                                fontSize: '0.73rem',
                                color: 'var(--text-secondary)',
                                cursor: 'pointer',
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={watchVideo}
                                onChange={(e) => setWatchVideo(e.target.checked)}
                            />
                            <span>Watch video visually with Gemini (uses more quota; falls back to captions)</span>
                        </label>
                    )}
                </div>
            )}

            {aiSource === 'document' && docParsing && (
                <div className="ai-doc-badge">
                    <i className="fas fa-spinner fa-spin" /> Reading document...
                </div>
            )}

            {aiSource === 'document' && !loadedDoc && !docParsing && (
                <button
                    type="button"
                    className="toolbar-btn"
                    onClick={() => docInputRef.current?.click()}
                >
                    <i className="fas fa-file-upload" /> Choose PDF, DOCX, PPTX, XLSX, or TXT
                </button>
            )}

            {aiSource === 'document' && loadedDoc && !docParsing && (
                <div className="ai-doc-badge ai-doc-badge-row">
                    <span className="ai-doc-badge-name" title={loadedDoc.name}>
                        <i
                            className={`fas ${
                                loadedDoc.kind === 'pdf'
                                    ? 'fa-file-pdf'
                                    : loadedDoc.kind === 'docx'
                                      ? 'fa-file-word'
                                      : loadedDoc.kind === 'pptx'
                                        ? 'fa-file-powerpoint'
                                        : 'fa-file-lines'
                            }`}
                        />{' '}
                        {loadedDoc.name}
                        {loadedDoc.pageCount > 1 ? ` (${loadedDoc.pageCount}p)` : ''}
                    </span>
                    <div className="ai-doc-badge-actions">
                        <button
                            type="button"
                            className="ai-doc-action-btn"
                            onClick={() => setDocViewerOpen(true)}
                            title="Open document viewer"
                        >
                            <i className="fas fa-eye" /> View
                        </button>
                        <button
                            type="button"
                            className="ai-doc-action-btn"
                            onClick={() => docInputRef.current?.click()}
                            title="Replace document"
                        >
                            <i className="fas fa-upload" />
                        </button>
                        <button
                            type="button"
                            className="ai-doc-action-btn danger"
                            onClick={handleRemoveDoc}
                            title="Remove document"
                            aria-label="Remove document"
                        >
                            <i className="fas fa-times" />
                        </button>
                    </div>
                </div>
            )}

            <div className="ai-input-area">
                <textarea
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) runAI();
                    }}
                    placeholder="Ask Gemini about your notes, formulas, or essays... (Ctrl+Enter to send)"
                />
                <div className="ai-actions">
                    <button type="button" className="generate-btn" disabled={aiStreaming} onClick={() => runAI()}>
                        <i className={`fas ${aiStreaming ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} />{' '}
                        {aiStreaming ? 'Streaming...' : 'Generate'}
                    </button>
                    <button type="button" className="clear-btn" onClick={handleClearAI}>
                        <i className="fas fa-eraser" /> Clear
                    </button>
                    <button type="button" className="paste-btn" onClick={handlePasteLastAI}>
                        <i className="fas fa-paste" /> Paste
                    </button>
                </div>
            </div>

            <div className="ai-chat-container" ref={chatContainerRef}>
                {messages.map((msg) => (
                    <div
                        key={msg.id}
                        className={`ai-message${msg.role === 'user' ? ' user-msg' : ''}`}
                    >
                        <div className={`avatar ${msg.role === 'user' ? 'user-avatar' : 'ai-avatar'}`}>
                            <i className={`fas ${msg.role === 'user' ? 'fa-user' : 'fa-robot'}`} />
                        </div>
                        <div className="bubble">
                            {msg.role === 'ai' ? renderCleanAiContent(msg.text) : msg.text || '…'}
                        </div>
                    </div>
                ))}
            </div>

            <div className="ai-quick-chips">
                <button
                    type="button"
                    className="page-btn"
                    disabled={aiStreaming}
                    onClick={() => runAI('Summarize the main points of my current notes clearly')}
                >
                    <CafeIcon name="file" /> Summarize
                </button>
                <button
                    type="button"
                    className="page-btn"
                    disabled={aiStreaming}
                    onClick={() => runAI('Explain this concept simply with an intuitive example')}
                >
                    <CafeIcon name="book" /> Explain
                </button>
                <button
                    type="button"
                    className="page-btn"
                    disabled={aiStreaming}
                    onClick={() => runAI('Create a structured study guide from my notes')}
                >
                    <CafeIcon name="grad-cap" /> Guide
                </button>
                <button
                    type="button"
                    className="page-btn"
                    disabled={aiStreaming}
                    onClick={() => runAI('Give me 5 practice questions with short answers at the end')}
                >
                    <CafeIcon name="help" /> Practice
                </button>
                <button
                    type="button"
                    className="page-btn"
                    disabled={aiStreaming}
                    onClick={() => runAI('Organize these notes into Cornell Cues, Notes, and Summary')}
                >
                    <CafeIcon name="clipboard" /> Cornell
                </button>
            </div>

            {/* AI Chat History Modal */}
            {historyOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setHistoryOpen(false)}>
                        <div className="notes-modal-card" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-clock-rotate-left" /> AI Chat History
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setHistoryOpen(false)}
                                    aria-label="Close chat history"
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="ai-history-list">
                                {chatHistory.length === 0 ? (
                                    <p className="notes-modal-footnote">
                                        No saved conversations yet. Send a message to start your
                                        history.
                                    </p>
                                ) : (
                                    chatHistory.map((chat) => (
                                        <div
                                            key={chat.id}
                                            className={`ai-history-row${chat.id === activeChatId ? ' active' : ''}`}
                                        >
                                            {editingChatId === chat.id ? (
                                                <input
                                                    className="notes-modal-input"
                                                    value={editingChatTitle}
                                                    onChange={(e) =>
                                                        setEditingChatTitle(e.target.value)
                                                    }
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            handleSaveChatRename(chat.id);
                                                        }
                                                    }}
                                                    autoFocus
                                                />
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="ai-history-main"
                                                    onClick={() => handleLoadChat(chat)}
                                                >
                                                    <strong>{chat.title}</strong>
                                                    <small>
                                                        {chat.messages?.filter(
                                                            (m) => m.id !== 'welcome'
                                                        ).length || 0}{' '}
                                                        messages ·{' '}
                                                        {new Date(
                                                            chat.updatedAt
                                                        ).toLocaleDateString()}
                                                    </small>
                                                </button>
                                            )}
                                            <div className="ai-history-actions">
                                                {editingChatId === chat.id ? (
                                                    <button
                                                        type="button"
                                                        className="page-btn primary"
                                                        onClick={() =>
                                                            handleSaveChatRename(chat.id)
                                                        }
                                                    >
                                                        Save
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="ai-doc-action-btn"
                                                        title="Rename chat"
                                                        onClick={() => {
                                                            setEditingChatId(chat.id);
                                                            setEditingChatTitle(chat.title);
                                                        }}
                                                    >
                                                        <i className="fas fa-pen" />
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="ai-doc-action-btn danger"
                                                    title="Delete chat"
                                                    onClick={() => handleDeleteChat(chat.id)}
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            <div className="notes-modal-actions">
                                {chatHistory.length > 0 && (
                                    <button
                                        type="button"
                                        className="page-btn danger"
                                        onClick={() => {
                                            setChatHistory([]);
                                            setMemorySettings((prev) => ({
                                                ...prev,
                                                selectedIds: [],
                                            }));
                                            handleStartNewChat();
                                        }}
                                    >
                                        Clear all history
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="page-btn primary"
                                    onClick={() => {
                                        handleStartNewChat();
                                        setHistoryOpen(false);
                                    }}
                                >
                                    <i className="fas fa-plus" /> New Chat
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* AI Memory Settings Modal */}
            {memoryOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setMemoryOpen(false)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-brain" /> AI Memory Settings
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setMemoryOpen(false)}
                                    aria-label="Close memory settings"
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="ai-memory-options">
                                {[
                                    {
                                        id: 'none',
                                        title: 'No memory',
                                        desc: 'Every message starts completely fresh with zero past chat context.',
                                    },
                                    {
                                        id: 'current',
                                        title: 'Current chat only',
                                        desc: 'AI remembers earlier messages only in this active conversation.',
                                    },
                                    {
                                        id: 'selected',
                                        title: 'Specific conversations',
                                        desc: 'Pick the exact saved chats you want AI to remember.',
                                    },
                                    {
                                        id: 'all',
                                        title: 'All conversations',
                                        desc: 'AI draws memory from across your saved chat history.',
                                    },
                                ].map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        className={`ai-memory-option${memorySettings.mode === opt.id ? ' active' : ''}`}
                                        onClick={() =>
                                            setMemorySettings((prev) => ({
                                                ...prev,
                                                mode: opt.id,
                                            }))
                                        }
                                    >
                                        <i
                                            className={`fas ${
                                                memorySettings.mode === opt.id
                                                    ? 'fa-circle-check'
                                                    : 'fa-circle'
                                            }`}
                                            style={{ marginTop: 2 }}
                                        />
                                        <span>
                                            <strong>{opt.title}</strong>
                                            <small>{opt.desc}</small>
                                        </span>
                                    </button>
                                ))}
                            </div>

                            {memorySettings.mode === 'selected' && (
                                <div className="ai-memory-checklist">
                                    {chatHistory.length === 0 ? (
                                        <small style={{ color: 'var(--text-secondary)' }}>
                                            No saved chats yet — start chatting to select them here.
                                        </small>
                                    ) : (
                                        chatHistory.map((chat) => {
                                            const checked = memorySettings.selectedIds.includes(
                                                chat.id
                                            );
                                            return (
                                                <label
                                                    key={chat.id}
                                                    className="ai-memory-check-item"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() =>
                                                            setMemorySettings((prev) => ({
                                                                ...prev,
                                                                selectedIds: checked
                                                                    ? prev.selectedIds.filter(
                                                                          (id) => id !== chat.id
                                                                      )
                                                                    : [
                                                                          ...prev.selectedIds,
                                                                          chat.id,
                                                                      ],
                                                            }))
                                                        }
                                                    />
                                                    <span>{chat.title}</span>
                                                </label>
                                            );
                                        })
                                    )}
                                </div>
                            )}

                            <div className="notes-modal-actions">
                                <button
                                    type="button"
                                    className="page-btn primary"
                                    onClick={() => setMemoryOpen(false)}
                                >
                                    Done
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* Document Viewer Modal (PDF native embed + formatted DOCX/PPTX/XLSX/TXT reader) */}
            {docViewerOpen &&
                loadedDoc &&
                createPortal(
                    <div
                        className="notes-modal-overlay"
                        onClick={() => setDocViewerOpen(false)}
                    >
                        <div
                            className="notes-modal-card doc-viewer-modal"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="notes-modal-header">
                                <h3 title={loadedDoc.name}>
                                    <i
                                        className={`fas ${
                                            loadedDoc.kind === 'pdf'
                                                ? 'fa-file-pdf'
                                                : loadedDoc.kind === 'docx'
                                                  ? 'fa-file-word'
                                                  : loadedDoc.kind === 'pptx'
                                                    ? 'fa-file-powerpoint'
                                                    : 'fa-file-lines'
                                        }`}
                                    />{' '}
                                    {loadedDoc.name}
                                </h3>
                                <div className="doc-viewer-head-actions">
                                    {onImportDocToPages && (
                                        <button
                                            type="button"
                                            className="page-btn primary"
                                            onClick={() => {
                                                onImportDocToPages(loadedDoc);
                                                setDocViewerOpen(false);
                                            }}
                                        >
                                            <i className="fas fa-file-import" /> Send to Notepad
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="notes-modal-close"
                                        onClick={() => setDocViewerOpen(false)}
                                        aria-label="Close document viewer"
                                    >
                                        &times;
                                    </button>
                                </div>
                            </div>
                            {loadedDoc.kind === 'pdf' && loadedDoc.objectUrl ? (
                                <iframe
                                    className="doc-viewer-pdf-frame"
                                    src={loadedDoc.objectUrl}
                                    title={loadedDoc.name}
                                />
                            ) : (
                                <div
                                    className="doc-viewer-body"
                                    dangerouslySetInnerHTML={{
                                        __html: loadedDoc.html || '<p>No preview available.</p>',
                                    }}
                                />
                            )}
                        </div>
                    </div>,
                    document.body
                )}

        </div>
    );
}
