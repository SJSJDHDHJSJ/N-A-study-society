import { useMemo, useState } from 'react';
import { useCafe } from '../../context/useCafe';
import { apiRequest } from '../../config/api';

export default function NotesFlashcardsPanel({ cards, setCards, getCurrentPlainText }) {
    const { isAuthenticated, showToast, openConfirm } = useCafe();
    const [viewMode, setViewMode] = useState('study'); // 'study' | 'add' | 'quiz'
    const [deckFilter, setDeckFilter] = useState('all'); // 'all' | 'weak'
    const [cardIndex, setCardIndex] = useState(0);
    const [flipped, setFlipped] = useState(false);
    const [aiGenerating, setAiGenerating] = useState(false);

    // Add card form
    const [frontDraft, setFrontDraft] = useState('');
    const [backDraft, setBackDraft] = useState('');
    const [tagDraft, setTagDraft] = useState('');

    // Weak-Spot MCQ Quiz state
    const [quizLoading, setQuizLoading] = useState(false);
    const [quizQuestions, setQuizQuestions] = useState([]);
    const [quizAnswers, setQuizAnswers] = useState({});

    // Feynman "Teach-Back" Evaluator state
    const [feynmanTopic, setFeynmanTopic] = useState('');
    const [feynmanText, setFeynmanText] = useState('');
    const [feynmanLoading, setFeynmanLoading] = useState(false);
    const [feynmanReview, setFeynmanReview] = useState(null);

    const weakCount = useMemo(() => cards.filter((c) => c.weak).length, [cards]);
    const masteredCount = useMemo(() => cards.filter((c) => c.mastered && !c.weak).length, [cards]);

    const activeDeck = useMemo(
        () => (deckFilter === 'weak' ? cards.filter((c) => c.weak) : cards),
        [cards, deckFilter]
    );

    const safeIdx = activeDeck.length > 0 ? cardIndex % activeDeck.length : 0;
    const currentCard = activeDeck[safeIdx] || null;

    const handleAddCard = (e) => {
        e.preventDefault();
        const front = frontDraft.trim();
        const back = backDraft.trim();
        if (!front || !back) {
            showToast('Incomplete card', 'Enter both a question/term and an answer.', 'warning');
            return;
        }
        const newCard = {
            id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            front,
            back,
            tag: tagDraft.trim() || 'General',
            weak: false,
            mastered: false,
            reviews: 0,
        };
        setCards((prev) => [newCard, ...prev]);
        setFrontDraft('');
        setBackDraft('');
        setTagDraft('');
        setViewMode('study');
        setDeckFilter('all');
        setCardIndex(0);
        setFlipped(false);
        showToast('Flashcard added', front, 'success');
    };

    const handleGenerateFromNote = async () => {
        const raw = (getCurrentPlainText?.() || '').trim();
        if (!raw || raw.length < 15) {
            showToast('Notepad needs content', 'Write some notes in your Notepad first.', 'info');
            return;
        }

        // Try live Gemini AI flashcard generation when signed in
        if (isAuthenticated) {
            setAiGenerating(true);
            const res = await apiRequest('/ai/generate-flashcards', {
                method: 'POST',
                body: { noteText: raw, count: 6, tag: 'AI Deck' },
            });
            setAiGenerating(false);
            if (res.ok && Array.isArray(res.data?.cards) && res.data.cards.length > 0) {
                setCards((prev) => [...res.data.cards, ...prev]);
                setViewMode('study');
                setDeckFilter('all');
                setCardIndex(0);
                setFlipped(false);
                showToast(
                    'Gemini flashcards ready!',
                    `Generated ${res.data.cards.length} active-recall cards from your notes.`,
                    'success'
                );
                return;
            }
            showToast('AI unavailable — trying quick extract', res.error || '', 'warning');
        }

        // Offline / guest regex fallback for "Term: Definition" lines
        const lines = raw
            .split(/\r?\n/)
            .map((l) => l.replace(/^[-•*]\s*/, '').trim())
            .filter(Boolean);

        const extracted = [];
        for (const line of lines) {
            const match = /^([^:—–-]{2,80})\s*[:—–-]\s*(.{4,260})$/.exec(line);
            if (match) {
                extracted.push({
                    id: `fc-${Date.now()}-${extracted.length}-${Math.random().toString(36).slice(2, 5)}`,
                    front: match[1].trim(),
                    back: match[2].trim(),
                    tag: 'From Note',
                    weak: false,
                    mastered: false,
                    reviews: 0,
                });
            }
            if (extracted.length >= 10) break;
        }

        if (extracted.length === 0) {
            showToast(
                'No pairs detected',
                'Sign in for live Gemini AI flashcards, or write "Term: Definition" lines.',
                'info'
            );
            return;
        }

        setCards((prev) => [...extracted, ...prev]);
        setViewMode('study');
        setDeckFilter('all');
        setCardIndex(0);
        setFlipped(false);
        showToast('Flashcards created', `Extracted ${extracted.length} card(s) from your current note!`, 'success');
    };

    const handleStartWeakSpotQuiz = async () => {
        if (!isAuthenticated) {
            showToast('Sign in required', 'Sign in to generate a live Gemini recall quiz.', 'warning');
            return;
        }
        const sourceCards = cards.filter((c) => c.weak).length > 0 ? cards.filter((c) => c.weak) : cards;
        if (sourceCards.length === 0) {
            showToast('No flashcards yet', 'Add or generate at least one flashcard first.', 'info');
            return;
        }

        setQuizLoading(true);
        setQuizAnswers({});
        setViewMode('quiz');
        const res = await apiRequest('/ai/quiz-weak-spots', {
            method: 'POST',
            body: { cards: sourceCards.slice(0, 15) },
        });
        setQuizLoading(false);

        if (!res.ok || !Array.isArray(res.data?.questions)) {
            setQuizQuestions([]);
            showToast('Quiz failed', res.error || 'Could not generate recall quiz.', 'warning');
            setViewMode('study');
            return;
        }
        setQuizQuestions(res.data.questions);
    };

    const handleRunFeynmanCheck = async (e) => {
        e.preventDefault();
        if (!feynmanTopic.trim() || feynmanText.trim().length < 15) {
            showToast('Need more detail', 'Enter a topic and explain it in at least a full sentence.', 'warning');
            return;
        }
        setFeynmanLoading(true);
        const res = await apiRequest('/ai/feynman-check', {
            method: 'POST',
            body: {
                topic: feynmanTopic.trim(),
                explanation: feynmanText.trim(),
                noteText: (getCurrentPlainText?.() || '').trim().slice(0, 3500),
            },
        });
        setFeynmanLoading(false);
        if (!res.ok || !res.data?.review) {
            showToast('Feynman check failed', res.error || 'Could not evaluate explanation.', 'warning');
            return;
        }
        setFeynmanReview(res.data.review);
    };

    const handleRate = (status) => {
        if (!currentCard) return;
        const targetId = currentCard.id;
        setCards((prev) =>
            prev.map((c) =>
                c.id === targetId
                    ? {
                          ...c,
                          weak: status === 'weak',
                          mastered: status === 'got-it',
                          reviews: (c.reviews || 0) + 1,
                      }
                    : c
            )
        );
        setFlipped(false);
        setCardIndex((prev) => (activeDeck.length > 1 ? (prev + 1) % activeDeck.length : 0));
        if (status === 'weak') {
            showToast('Added to Weak Spots', 'This card will stay in your Review Again queue.', 'info');
        }
    };

    const handleDeleteCurrent = () => {
        if (!currentCard) return;
        openConfirm({
            title: 'Delete Flashcard',
            message: `Delete card "${currentCard.front}"?`,
            confirmText: 'Delete',
            onConfirm: () => {
                setCards((prev) => prev.filter((c) => c.id !== currentCard.id));
                setCardIndex(0);
                setFlipped(false);
            },
        });
    };

    const masteryPercent = cards.length > 0 ? Math.round((masteredCount / cards.length) * 100) : 0;
    const quizCorrectCount = quizQuestions.reduce(
        (sum, q) => sum + (quizAnswers[q.id] === q.correctIndex ? 1 : 0),
        0
    );

    return (
        <div className="notes-card flashcards-card">
            <div className="workbench-card-head">
                <h2>
                    <i className="fas fa-clone" /> Active-Recall Flashcards
                </h2>
                <div className="fc-head-actions">
                    <button
                        type="button"
                        className="toolbar-btn"
                        disabled={aiGenerating}
                        onClick={handleGenerateFromNote}
                        title="Generate active-recall flashcards from your active Notepad page"
                    >
                        <i className={`fas ${aiGenerating ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                        {aiGenerating ? 'Making...' : isAuthenticated ? 'AI from Note' : 'Pull Note'}
                    </button>
                    <button
                        type="button"
                        className={`toolbar-btn${viewMode === 'quiz' ? ' active' : ''}`}
                        disabled={quizLoading || cards.length === 0}
                        onClick={handleStartWeakSpotQuiz}
                        title="Generate a quick multiple-choice quiz from your weak spots"
                    >
                        <i className={`fas ${quizLoading ? 'fa-spinner fa-spin' : 'fa-bolt'}`} /> Quiz
                    </button>
                    <button
                        type="button"
                        className={`toolbar-btn${viewMode === 'feynman' ? ' active' : ''}`}
                        onClick={() => setViewMode((v) => (v === 'feynman' ? 'study' : 'feynman'))}
                        title="Explain a concept in your own words and let Gemini grade your understanding"
                    >
                        <i className="fas fa-chalkboard-user" /> Feynman
                    </button>
                    <button
                        type="button"
                        className={`toolbar-btn${viewMode === 'add' ? ' active' : ''}`}
                        onClick={() => setViewMode((v) => (v === 'add' ? 'study' : 'add'))}
                    >
                        <i className={`fas ${viewMode === 'add' ? 'fa-play' : 'fa-plus'}`} />{' '}
                        {viewMode === 'add' ? 'Study' : 'New'}
                    </button>
                </div>
            </div>

            {/* Deck Filters + Mastery Bar */}
            <div className="fc-top-bar">
                <div className="bookshelf-folder-pills">
                    <button
                        type="button"
                        className={`folder-pill${deckFilter === 'all' && viewMode === 'study' ? ' active' : ''}`}
                        onClick={() => {
                            setDeckFilter('all');
                            setViewMode('study');
                            setCardIndex(0);
                            setFlipped(false);
                        }}
                    >
                        All ({cards.length})
                    </button>
                    <button
                        type="button"
                        className={`folder-pill weak-pill${deckFilter === 'weak' && viewMode === 'study' ? ' active' : ''}`}
                        onClick={() => {
                            setDeckFilter('weak');
                            setViewMode('study');
                            setCardIndex(0);
                            setFlipped(false);
                        }}
                    >
                        Weak Spots ({weakCount})
                    </button>
                </div>
                <span className="fc-mastery-label">
                    {masteredCount}/{cards.length} ({masteryPercent}%)
                </span>
            </div>

            {viewMode === 'feynman' ? (
                <div className="fc-feynman-panel">
                    <form className="fc-add-form" onSubmit={handleRunFeynmanCheck}>
                        <label>
                            Concept / Topic
                            <input
                                type="text"
                                className="links-input"
                                placeholder="e.g., How recursion works, Mitosis vs Meiosis..."
                                value={feynmanTopic}
                                onChange={(e) => setFeynmanTopic(e.target.value)}
                            />
                        </label>
                        <label>
                            Explain it simply in your own words
                            <textarea
                                rows={3}
                                placeholder="Pretend you're teaching this to a classmate without looking at notes..."
                                value={feynmanText}
                                onChange={(e) => setFeynmanText(e.target.value)}
                            />
                        </label>
                        <div className="fc-add-footer">
                            <button
                                type="submit"
                                className="links-save-btn"
                                disabled={feynmanLoading}
                            >
                                <i className={`fas ${feynmanLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                                {feynmanLoading ? 'Evaluating...' : 'Check My Understanding'}
                            </button>
                            <button
                                type="button"
                                className="toolbar-btn"
                                onClick={() => setViewMode('study')}
                            >
                                Back
                            </button>
                        </div>
                    </form>
                    {feynmanReview && (
                        <div className="fc-feynman-result">
                            <div className="fc-feynman-head">
                                <strong>{feynmanReview.verdict}</strong>
                                <span className="fc-feynman-score">{feynmanReview.score}/10</span>
                            </div>
                            {feynmanReview.strengths && (
                                <p><strong>Nailed:</strong> {feynmanReview.strengths}</p>
                            )}
                            <p><strong>Tighten up:</strong> {feynmanReview.gaps}</p>
                            {feynmanReview.simplerAnalogy && (
                                <p><strong>Analogy:</strong> {feynmanReview.simplerAnalogy}</p>
                            )}
                            {feynmanReview.followUpQuestion && (
                                <p className="fc-feynman-q"><strong>Next check:</strong> {feynmanReview.followUpQuestion}</p>
                            )}
                        </div>
                    )}
                </div>
            ) : viewMode === 'quiz' ? (
                <div className="fc-quiz-panel">
                    {quizLoading ? (
                        <div className="bookshelf-empty fc-empty">
                            <i className="fas fa-spinner fa-spin" style={{ fontSize: '1.5rem', color: 'var(--accent-dark)' }} />
                            <span>Gemini is crafting recall questions from your deck...</span>
                        </div>
                    ) : (
                        <>
                            <div className="fc-quiz-score">
                                <span>
                                    Score: <strong>{quizCorrectCount}/{quizQuestions.length}</strong>
                                </span>
                                <button type="button" className="toolbar-btn" onClick={() => setViewMode('study')}>
                                    Back to Cards
                                </button>
                            </div>
                            <div className="fc-quiz-list">
                                {quizQuestions.map((q, qIdx) => {
                                    const picked = quizAnswers[q.id];
                                    const answered = picked !== undefined;
                                    return (
                                        <div key={q.id} className="fc-quiz-item">
                                            <p className="fc-quiz-q">
                                                {qIdx + 1}. {q.question}
                                            </p>
                                            <div className="fc-quiz-options">
                                                {q.options.map((opt, oIdx) => {
                                                    let cls = 'fc-quiz-opt';
                                                    if (answered) {
                                                        if (oIdx === q.correctIndex) cls += ' correct';
                                                        else if (oIdx === picked) cls += ' wrong';
                                                    }
                                                    return (
                                                        <button
                                                            key={oIdx}
                                                            type="button"
                                                            className={cls}
                                                            disabled={answered}
                                                            onClick={() =>
                                                                setQuizAnswers((prev) => ({
                                                                    ...prev,
                                                                    [q.id]: oIdx,
                                                                }))
                                                            }
                                                        >
                                                            {opt}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            {answered && q.explanation && (
                                                <small className="fc-quiz-exp">{q.explanation}</small>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
            ) : viewMode === 'add' ? (
                <form className="fc-add-form" onSubmit={handleAddCard}>
                    <label>
                        Front (Question or Term)
                        <textarea
                            rows={2}
                            placeholder="e.g., What is the powerhouse of the cell?"
                            value={frontDraft}
                            onChange={(e) => setFrontDraft(e.target.value)}
                        />
                    </label>
                    <label>
                        Back (Answer or Formula)
                        <textarea
                            rows={3}
                            placeholder="e.g., Mitochondria — generates ATP via cellular respiration"
                            value={backDraft}
                            onChange={(e) => setBackDraft(e.target.value)}
                        />
                    </label>
                    <div className="fc-add-footer">
                        <input
                            type="text"
                            className="links-input"
                            placeholder="Subject tag (e.g., Biology)"
                            value={tagDraft}
                            onChange={(e) => setTagDraft(e.target.value)}
                        />
                        <button type="submit" className="links-save-btn">
                            <i className="fas fa-check" /> Save Card
                        </button>
                    </div>
                </form>
            ) : !currentCard ? (
                <div className="bookshelf-empty fc-empty">
                    <i className="fas fa-graduation-cap" style={{ fontSize: '1.7rem', color: 'var(--accent-dark)' }} />
                    {deckFilter === 'weak' ? (
                        <span>No weak spots right now! Great job reviewing your deck.</span>
                    ) : (
                        <span>
                            Create flashcards manually or click <strong>AI from Note</strong> to turn
                            your Notepad into active-recall cards.
                        </span>
                    )}
                </div>
            ) : (
                <div className="fc-study-area">
                    <div
                        className={`fc-stage${flipped ? ' flipped' : ''}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => setFlipped((f) => !f)}
                        onKeyDown={(e) => {
                            if (e.key === ' ' || e.key === 'Enter') {
                                e.preventDefault();
                                setFlipped((f) => !f);
                            }
                        }}
                    >
                        <div className="fc-card-meta">
                            <span className="link-cat-badge">{currentCard.tag}</span>
                            <span className={`fc-status-chip ${currentCard.weak ? 'weak' : currentCard.mastered ? 'mastered' : 'new'}`}>
                                {currentCard.weak ? 'Review again' : currentCard.mastered ? 'Mastered' : 'New'}
                            </span>
                            <span className="fc-counter">
                                {safeIdx + 1} / {activeDeck.length}
                            </span>
                        </div>

                        <div className="fc-card-body">
                            <small className="fc-side-label">{flipped ? 'ANSWER' : 'QUESTION / PROMPT'}</small>
                            <p>{flipped ? currentCard.back : currentCard.front}</p>
                        </div>

                        <span className="fc-flip-hint">
                            <i className="fas fa-sync-alt" /> Click card to {flipped ? 'see question' : 'reveal answer'}
                        </span>
                    </div>

                    <div className="fc-controls-row">
                        <button
                            type="button"
                            className="toolbar-btn"
                            disabled={activeDeck.length <= 1}
                            onClick={() => {
                                setFlipped(false);
                                setCardIndex((prev) => (prev - 1 + activeDeck.length) % activeDeck.length);
                            }}
                        >
                            <i className="fas fa-chevron-left" />
                        </button>

                        <div className="fc-rating-group">
                            <button
                                type="button"
                                className="fc-rate-btn weak"
                                onClick={() => handleRate('weak')}
                                title="Keep in Weak Spots queue"
                            >
                                <i className="fas fa-redo" /> Again
                            </button>
                            <button
                                type="button"
                                className="fc-rate-btn good"
                                onClick={() => handleRate('got-it')}
                                title="Mark as mastered"
                            >
                                <i className="fas fa-check" /> Got It
                            </button>
                        </div>

                        <div className="fc-nav-right">
                            <button
                                type="button"
                                className="toolbar-btn"
                                disabled={activeDeck.length <= 1}
                                onClick={() => {
                                    setFlipped(false);
                                    setCardIndex((prev) => (prev + 1) % activeDeck.length);
                                }}
                            >
                                <i className="fas fa-chevron-right" />
                            </button>
                            <button
                                type="button"
                                className="link-icon-btn danger"
                                title="Delete current card"
                                onClick={handleDeleteCurrent}
                            >
                                <i className="fas fa-trash" />
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
