import { createPortal } from 'react-dom';
import { useState } from 'react';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function formatBinDaysLeft(deletedAt) {
    if (!deletedAt) return '30d left';
    const expires = new Date(deletedAt).getTime() + THIRTY_DAYS_MS;
    const days = Math.max(1, Math.ceil((expires - Date.now()) / (24 * 60 * 60 * 1000)));
    return `${Math.min(30, days)}d left`;
}

export default function NotesLibraryPanel({
    bookshelf,
    recycleBin,
    folders = [],
    onSaveNotebook,
    onLoadFromBookshelf,
    onDeleteToBin,
    onPermanentDeleteBook,
    onTogglePinBook,
    onDuplicateBook,
    onRestoreFromBin,
    onPermanentDelete,
    onEmptyBin,
}) {
    const [folderFilter, setFolderFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [binOpen, setBinOpen] = useState(false);

    const dynamicFolderTabs = ['All', ...new Set(folders.filter(Boolean))];
    const activeFilter = dynamicFolderTabs.includes(folderFilter) ? folderFilter : 'All';

    const filteredBooks = bookshelf
        .filter((item) => {
            if (activeFilter !== 'All' && (item.folder || 'General') !== activeFilter) return false;
            if (!searchQuery.trim()) return true;
            return (item.title || '').toLowerCase().includes(searchQuery.toLowerCase());
        })
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

    return (
        <>
            <section className="notes-card notes-library-panel">
                <div className="notes-library-heading">
                    <div>
                        <h2>
                            <i className="fas fa-book-open" /> Bookshelf
                            <span className="bookshelf-count">({bookshelf.length})</span>
                        </h2>
                        <p>Saved notebooks and library actions.</p>
                    </div>
                    <div className="notes-library-actions">
                        <button
                            type="button"
                            className="page-btn primary"
                            onClick={onSaveNotebook}
                        >
                            <i className="fas fa-plus" /> Save notebook
                        </button>
                        <button
                            type="button"
                            className="recycle-btn"
                            onClick={() => setBinOpen(true)}
                            title="Open Recycle Bin"
                        >
                            <i className="fas fa-trash-alt" /> Recycle Bin
                            <span>{recycleBin.length}</span>
                        </button>
                    </div>
                </div>

                <div className="bookshelf-filters">
                    <input
                        type="text"
                        className="bookshelf-search"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="Search saved notebooks..."
                        aria-label="Search saved notebooks"
                    />
                    <div className="bookshelf-folder-pills" role="tablist" aria-label="Filter notebooks by folder">
                        {dynamicFolderTabs.map((folder) => (
                            <button
                                key={folder}
                                type="button"
                                role="tab"
                                aria-selected={activeFilter === folder}
                                className={`folder-pill${activeFilter === folder ? ' active' : ''}`}
                                onClick={() => setFolderFilter(folder)}
                            >
                                {folder}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="bookshelf-grid">
                    {filteredBooks.length === 0 ? (
                        <div className="bookshelf-empty">
                            <i className="fas fa-book-open" />
                            <span>No notebooks saved in this view yet</span>
                        </div>
                    ) : (
                        filteredBooks.map((book) => (
                            <article
                                key={book.id}
                                className={`bookshelf-item${book.pinned ? ' pinned' : ''}`}
                            >
                                <button
                                    type="button"
                                    className="bookshelf-item-main"
                                    onClick={() => onLoadFromBookshelf(book.id)}
                                    title={`Open ${book.title}`}
                                >
                                    <strong>
                                        {book.pinned && <i className="fas fa-thumbtack" />}{' '}
                                        {book.title}
                                    </strong>
                                    <small>
                                        {book.folder || 'General'} · {book.pages?.length || 1} pg ·{' '}
                                        {new Date(book.savedAt).toLocaleDateString()}
                                    </small>
                                </button>
                                <div className="bookshelf-item-actions">
                                    <button
                                        type="button"
                                        title={book.pinned ? 'Unpin' : 'Pin'}
                                        aria-label={`${book.pinned ? 'Unpin' : 'Pin'} ${book.title}`}
                                        onClick={() => onTogglePinBook(book.id)}
                                    >
                                        <i className="fas fa-thumbtack" />
                                    </button>
                                    <button
                                        type="button"
                                        title="Duplicate"
                                        aria-label={`Duplicate ${book.title}`}
                                        onClick={() => onDuplicateBook(book.id)}
                                    >
                                        <i className="fas fa-copy" />
                                    </button>
                                    <button
                                        type="button"
                                        className="danger"
                                        title="Move to Recycle Bin (30-day restore)"
                                        aria-label={`Move ${book.title} to Recycle Bin`}
                                        onClick={() => onDeleteToBin(book.id)}
                                    >
                                        <i className="fas fa-trash" />
                                    </button>
                                    {onPermanentDeleteBook && (
                                        <button
                                            type="button"
                                            className="danger"
                                            title="Delete permanently"
                                            aria-label={`Permanently delete ${book.title}`}
                                            onClick={() => onPermanentDeleteBook(book.id)}
                                        >
                                            <i className="fas fa-trash-can" />
                                        </button>
                                    )}
                                </div>
                            </article>
                        ))
                    )}
                </div>
            </section>

            {binOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setBinOpen(false)}>
                        <div className="notes-modal-card" onClick={(event) => event.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-trash-alt" /> Recycle Bin
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setBinOpen(false)}
                                    aria-label="Close Recycle Bin"
                                >
                                    &times;
                                </button>
                            </div>
                            <div className="recycle-warning">
                                <i className="fas fa-clock" /> Items are permanently deleted after 30
                                days.
                            </div>
                            <div className="recycle-list">
                                {recycleBin.length === 0 ? (
                                    <p className="notes-modal-footnote">Recycle bin is empty.</p>
                                ) : (
                                    recycleBin.map((item) => (
                                        <div className="recycle-row" key={item.id}>
                                            <div className="recycle-row-meta">
                                                <strong>{item.title}</strong>
                                                <small>
                                                    Deleted{' '}
                                                    {new Date(item.deletedAt).toLocaleDateString()} ·{' '}
                                                    {formatBinDaysLeft(item.deletedAt)}
                                                </small>
                                            </div>
                                            <div className="recycle-row-actions">
                                                <button
                                                    type="button"
                                                    className="page-btn primary"
                                                    onClick={() => onRestoreFromBin(item.id)}
                                                >
                                                    Restore
                                                </button>
                                                <button
                                                    type="button"
                                                    className="page-btn danger"
                                                    onClick={() => onPermanentDelete(item.id)}
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            {recycleBin.length > 0 && (
                                <div className="notes-modal-actions">
                                    <button
                                        type="button"
                                        className="page-btn danger"
                                        onClick={onEmptyBin}
                                    >
                                        Empty Recycle Bin
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
