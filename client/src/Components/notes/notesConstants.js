// Constants, presets, templates, and local study helper for Notes Studio

export const PAPER_STYLES = [
    { value: 'blank', label: 'Blank paper' },
    { value: 'college', label: 'College ruled' },
    { value: 'wide', label: 'Wide ruled' },
    { value: 'grid', label: 'Grid paper' },
    { value: 'graph', label: 'Graph paper' },
];

export const FONT_OPTIONS = [
    { value: 'font-inter', label: 'Inter' },
    { value: 'font-serif', label: 'Playfair' },
    { value: 'font-caveat', label: 'Handwriting' },
    { value: 'font-dancing', label: 'Cursive' },
    { value: 'font-kalam', label: 'Kalam' },
    { value: 'font-patrick', label: 'Patrick Hand' },
    { value: 'font-schoolbell', label: 'Schoolbell' },
    { value: 'font-gaegu', label: 'Gaegu' },
    { value: 'font-gloria', label: 'Gloria' },
    { value: 'font-shantell', label: 'Shantell' },
    { value: 'font-mono', label: 'Monospace' },
    { value: 'font-georgia', label: 'Georgia' },
    { value: 'font-arial', label: 'Arial' },
    { value: 'font-times', label: 'Times' },
];

export const FONT_SIZES = ['14', '16', '18', '20', '24', '28', '32'];

export const HIGHLIGHTER_PRESETS = [
    { color: '#fff9c4', label: 'Pastel Yellow' },
    { color: '#c8e6c9', label: 'Pastel Green' },
    { color: '#f8bbd0', label: 'Pastel Pink' },
    { color: '#bbdefb', label: 'Pastel Blue' },
    { color: '#e1bee7', label: 'Pastel Purple' },
    { color: '#ffff00', label: 'Neon Yellow' },
    { color: '#ff6bff', label: 'Neon Pink' },
    { color: '#39ff14', label: 'Neon Green' },
    { color: '#ff8c00', label: 'Neon Orange' },
    { color: '#00f0ff', label: 'Neon Blue' },
];

export const STICKER_PRESETS = [
    { label: 'Star', value: '⭐' },
    { label: 'Sparkles', value: '✨' },
    { label: 'Heart', value: '♡' },
    { label: 'Bow', value: '🎀' },
    { label: 'Flower', value: '🌸' },
    { label: 'Tulip', value: '🌷' },
    { label: 'Leaf', value: '🍃' },
    { label: 'Cloud', value: '☁️' },
    { label: 'Moon', value: '🌙' },
    { label: 'Sun', value: '☀️' },
    { label: 'Strawberry', value: '🍓' },
    { label: 'Cherry', value: '🍒' },
    { label: 'Coffee', value: '☕' },
    { label: 'Book', value: '📖' },
    { label: 'Pencil', value: '✏️' },
    { label: 'Pin', value: '📌' },
    { label: 'Paperclip', value: '📎' },
    { label: 'Check', value: '✅' },
    { label: 'Flask', value: '🧪' },
    { label: 'Atom', value: '⚛️' },
    { label: 'DNA', value: '🧬' },
    { label: 'Math', value: '∑' },
    { label: 'Formula', value: 'π' },
    { label: 'Lightbulb', value: '💡' },
    { label: 'Cat', value: '🐱' },
    { label: 'Bunny', value: '🐰' },
    { label: 'Butterfly', value: '🦋' },
    { label: 'Ribbon', value: '୨୧' },
];

export const SHAPE_PRESETS = [
    { id: 'rectangle', label: 'Rounded box', icon: '▭', color: '#dff3ff', width: 170, height: 86, text: 'Edit me' },
    { id: 'circle', label: 'Circle', icon: '○', color: '#ffd6e7', width: 110, height: 110, text: 'Key' },
    { id: 'speech', label: 'Speech bubble', icon: '☁', color: '#fff2b8', width: 170, height: 96, text: 'Remember!' },
    { id: 'arrow', label: 'Arrow', icon: '➜', color: '#c8e6c9', width: 190, height: 64, text: '' },
    { id: 'bracket', label: 'Bracket', icon: '{', color: '#d9ccff', width: 70, height: 120, text: '' },
    { id: 'line', label: 'Highlight line', icon: '—', color: '#f8bbd0', width: 220, height: 14, text: '' },
    { id: 'flowchart', label: 'Flowchart step', icon: '▱', color: '#e9dcff', width: 165, height: 72, text: 'Step' },
];

export const NOTE_TEMPLATES = [
    { id: 'science', label: 'Science notes', iconKey: 'flask' },
    { id: 'cornell', label: 'Cornell notes', iconKey: 'clipboard' },
    { id: 'split', label: 'Split-page notes', iconKey: 'split' },
    { id: 'mindmap', label: 'Mind map', iconKey: 'brain' },
    { id: 'checklist', label: 'Checklist', iconKey: 'checklist' },
    { id: 'formula', label: 'Formula sheet', icon: '∑' },
    { id: 'flashcards', label: 'Flashcards', iconKey: 'cards' },
    { id: 'essay', label: 'Essay planner', iconKey: 'pen' },
];

export const BOOKSHELF_FOLDERS = ['All', 'General', 'Lecture', 'Exam Prep', 'Templates'];

export function createBlankPage(index = 1, name = '') {
    return {
        id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: name || `Page ${index}`,
        content: '<p>Start writing your notes here...</p>',
        doodleDataUrl: '',
        decorItems: [],
        stickyNotes: [],
    };
}

export function getTemplateName(type) {
    const found = NOTE_TEMPLATES.find((t) => t.id === type);
    return found ? found.label : 'Template Notes';
}

export function getTemplateHtml(type) {
    const start = '<div class="editable-template-page">';
    const end = '</div>';

    if (type === 'science') {
        return `${start}
            <div class="template-title-box"><h1>Acids, Bases &amp; Salts</h1><div>Subject • Chapter • Date</div></div>
            <div class="template-section-grid">
                <div class="template-box"><h2>1. Key definitions</h2><p><b>Acid:</b> Add your definition here...</p><p><b>Base:</b> Add your definition here...</p></div>
                <div class="template-box"><h2>2. Important facts</h2><ul><li>Edit this point</li><li>Add diagrams/images</li><li>Highlight formulas</li></ul></div>
                <div class="template-box"><h2>3. Examples</h2><p>Example 1: Sodium hydroxide...</p><p>Example 2: Hydrochloric acid...</p></div>
                <div class="template-box"><h2>4. Diagram / image</h2><div class="template-image-placeholder">Tap Image button to add a diagram here</div></div>
                <div class="template-box full"><h2>Summary</h2><p>Write the whole lesson summary in your own words...</p></div>
            </div>${end}`;
    }

    if (type === 'cornell') {
        return `${start}
            <div class="template-title-box"><h1>Topic Title</h1><div>Essential question: write your question here</div></div>
            <div class="template-section-grid cornell-grid">
                <div class="template-box"><h2>Cues / Questions</h2><p>• Keyword</p><p>• Question</p><p>• Formula</p></div>
                <div class="template-box"><h2>Notes</h2><p>Write detailed notes here...</p><p>Add examples, diagrams, definitions, and explanations.</p></div>
                <div class="template-box full"><h2>Summary</h2><p>Write a 3–5 sentence summary here...</p></div>
            </div>${end}`;
    }

    if (type === 'split') {
        return `${start}
            <div class="template-title-box"><h1>Chapter / Class Notes</h1></div>
            <div class="template-section-grid">
                <div class="template-box"><h2>Main content</h2><p>Write explanation here...</p></div>
                <div class="template-box"><h2>Examples / diagrams</h2><p>Add images, doodles, formulas, and examples here...</p></div>
                <div class="template-box full"><h2>Teacher hints + doubts</h2><p>Add doubts, reminders, or questions here...</p></div>
            </div>${end}`;
    }

    if (type === 'mindmap') {
        return `${start}
            <div class="template-title-box"><h1>Mind Map Topic</h1></div>
            <div class="template-mindmap">
                <div class="template-node center-node"><b>Main idea</b></div>
                <div class="template-node branch-1">Branch 1</div>
                <div class="template-node branch-2">Branch 2</div>
                <div class="template-node branch-3">Branch 3</div>
                <div class="template-node branch-4">Branch 4</div>
            </div>${end}`;
    }

    if (type === 'checklist') {
        return `${start}
            <div class="template-title-box"><h1>Study Checklist</h1><div>Goal: edit your goal here</div></div>
            <div class="template-section-grid">
                <div class="template-box"><h2>To learn</h2><p>☐ Topic 1</p><p>☐ Topic 2</p><p>☐ Topic 3</p></div>
                <div class="template-box"><h2>Practice</h2><p>☐ Questions</p><p>☐ Past paper</p><p>☐ Review mistakes</p></div>
                <div class="template-box full"><h2>Done / reflection</h2><p>What did I understand? What do I need to revise?</p></div>
            </div>${end}`;
    }

    if (type === 'formula') {
        return `${start}
            <div class="template-title-box"><h1>Formula Sheet</h1><div>Subject • Unit</div></div>
            <div class="template-section-grid">
                <div class="template-box"><h2>Formula</h2><p><b>F = ma</b></p><p>Meaning: edit here...</p></div>
                <div class="template-box"><h2>When to use</h2><p>Use when...</p></div>
                <div class="template-box"><h2>Example</h2><p>Worked example here...</p></div>
                <div class="template-box"><h2>Mistakes to avoid</h2><p>Common mistake here...</p></div>
            </div>${end}`;
    }

    if (type === 'flashcards') {
        return `${start}
            <div class="template-title-box"><h1>Flashcards</h1><div>Tap and edit each card</div></div>
            <div class="template-flashcards">
                <div class="template-cardlet"><h2>Q1</h2><p>Question...</p><hr><p>Answer...</p></div>
                <div class="template-cardlet card-blue"><h2>Q2</h2><p>Question...</p><hr><p>Answer...</p></div>
                <div class="template-cardlet card-pink"><h2>Q3</h2><p>Question...</p><hr><p>Answer...</p></div>
                <div class="template-cardlet card-mint"><h2>Q4</h2><p>Question...</p><hr><p>Answer...</p></div>
            </div>${end}`;
    }

    return `${start}
        <div class="template-title-box"><h1>Essay Planner</h1><div>Prompt: edit your essay prompt here</div></div>
        <div class="template-section-grid">
            <div class="template-box full"><h2>Thesis</h2><p>Write your thesis statement...</p></div>
            <div class="template-box"><h2>Point 1</h2><p>Evidence + explanation...</p></div>
            <div class="template-box"><h2>Point 2</h2><p>Evidence + explanation...</p></div>
            <div class="template-box"><h2>Counterpoint</h2><p>Opposing idea + response...</p></div>
            <div class="template-box"><h2>Conclusion</h2><p>Final takeaway...</p></div>
        </div>${end}`;
}

export function getTemplateDecor(type) {
    const baseId = Date.now();
    return [
        {
            id: `decor-${baseId}-1`,
            type: 'tape',
            text: 'editable',
            color: '#ffd6e7',
            x: 32,
            y: 14,
            width: 140,
            height: 30,
            rotation: -4,
            zIndex: 21,
            locked: false,
        },
        {
            id: `decor-${baseId}-2`,
            type: 'sticker',
            content: type === 'science' ? '🧪' : type === 'mindmap' ? '💡' : '✨',
            x: 420,
            y: 18,
            width: 58,
            height: 58,
            rotation: 8,
            zIndex: 22,
            locked: false,
        },
    ];
}

export function generateLocalStudyReply(source, prompt, noteText = '', attachmentText = '') {
    const cleanPrompt = prompt.trim();
    const combinedSource = (attachmentText || noteText || '').trim();
    const sentences = combinedSource
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 6 && !s.startsWith('Start writing your notes'));

    const lower = cleanPrompt.toLowerCase();
    const sourceBadge =
        source === 'youtube'
            ? 'YouTube Study Notes'
            : source === 'website'
              ? 'Website Reference'
              : source === 'document'
                ? 'Document Context'
                : 'Notepad Context';

    if (lower.includes('flashcard')) {
        const cards = sentences.slice(0, 4).map(
            (s, i) => `Q${i + 1}: Explain the key idea behind "${s.slice(0, 56)}${s.length > 56 ? '...' : ''}"\nA${i + 1}: ${s}`
        );
        return cards.length
            ? `Flashcards (${sourceBadge})\n\n${cards.join('\n\n')}`
            : `Flashcard Starter (${sourceBadge})\n\nQ1: What is the core definition of "${cleanPrompt}"?\nA1: Summarize the concept in one plain sentence.\n\nQ2: What is one real-world example?\nA2: Connect it to something familiar from class.\n\nQ3: What common mistake should you avoid?\nA3: Note one edge case or exception.`;
    }

    if (lower.includes('cornell')) {
        const bullets = sentences.length
            ? sentences.slice(0, 5).map((s) => `• ${s}`).join('\n')
            : `• Key idea 1 for: ${cleanPrompt}\n• Supporting evidence or formula\n• Example walkthrough`;
        return `Cornell Breakdown (${sourceBadge})\n\nCUES / QUESTIONS:\n• What is the main takeaway?\n• How does this connect to earlier chapters?\n• Which terms need active recall?\n\nNOTES:\n${bullets}\n\nSUMMARY:\nRe-read the notes above and write 2–3 sentences in your own words without looking.`;
    }

    if (lower.includes('practice') || lower.includes('question') || lower.includes('quiz')) {
        return `Practice Questions (${sourceBadge})\n\n1. Recall: Define the core concept in "${cleanPrompt || 'your current page'}" without checking your notes.\n2. Application: Walk through one concrete example step-by-step.\n3. Compare: How does this differ from a closely related concept?\n4. Teach-back: Explain it in 30 seconds as if teaching a friend.\n\nTip: Click "Paste" to add these directly into your Notepad.`;
    }

    if (lower.includes('summarize') || lower.includes('summary')) {
        if (sentences.length) {
            return `Summary (${sourceBadge})\n\n${sentences
                .slice(0, 5)
                .map((s) => `• ${s}`)
                .join('\n')}\n\nNext step: Highlight the 2 most exam-relevant points above.`;
        }
        return `Summary Frame (${sourceBadge})\n\nTopic: ${cleanPrompt}\n• Main Thesis: State the central idea in one line.\n• Key Mechanism: How or why does it work?\n• Key Example: Anchor it with one memorable case.\n\n(Add more lines to your Notepad or connect a backend LLM API later for deeper synthesis.)`;
    }

    return `Study Guide (${sourceBadge})\n\nFocus: ${cleanPrompt}\n\n1. Core Idea — Break "${cleanPrompt}" into 2–3 simple building blocks.\n2. Active Check — ${
        sentences[0] ? `From your notes: "${sentences[0]}"` : 'Write down what you already know before re-reading.'
    }\n3. Memory Hook — Pair each term with a visual cue or sticky note.\n4. 5-Minute Review — Close the notes and recite the key steps aloud.\n\n(Local assistant preview — click "Paste" to insert into your Notepad.)`;
}
