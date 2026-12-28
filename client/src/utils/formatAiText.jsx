/**
 * Strips raw markdown clutter (*, **, ###, `, _) so AI answers read naturally
 * both in the chat panel and when pasted directly into the Notepad.
 */
export function cleanAiPlainText(rawText) {
    if (!rawText) return '';
    return String(rawText)
        .replace(/\r\n/g, '\n')
        // Remove fenced code backticks while keeping the inner content
        .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
        .replace(/`/g, '')
        // Convert markdown headings (### Title -> Title)
        .replace(/^\s{0,3}#{1,6}\s+/gm, '')
        // Convert markdown bullet symbols (* item or - item -> • item)
        .replace(/^\s*[*+-]\s+/gm, '• ')
        // Strip bold / italic asterisks & underscores around text
        .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        // Clean stray standalone asterisks left by partial streams
        .replace(/\*\*/g, '')
        .replace(/(^|\s)\*(?=\S)/g, '$1')
        .replace(/(?<=\S)\*(\s|$)/g, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Renders AI messages cleanly with real headings, bold spans, bullet dots,
 * and numbered lines — zero raw asterisks or hashes.
 */
export function renderCleanAiContent(rawText) {
    const cleaned = String(rawText || '')
        .replace(/\r\n/g, '\n')
        .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
        .replace(/`/g, '');

    if (!cleaned.trim()) return '…';

    const lines = cleaned.split('\n');
    return lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={`sp-${idx}`} className="ai-line-gap" />;

        // Headings (### Heading)
        const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
        if (headingMatch) {
            return (
                <div key={`h-${idx}`} className="ai-clean-heading">
                    {renderInlineSegments(headingMatch[1])}
                </div>
            );
        }

        // Bullets (* item, - item, • item)
        const bulletMatch = line.match(/^(?:[*+-]|•)\s+(.+)$/);
        if (bulletMatch) {
            return (
                <div key={`b-${idx}`} className="ai-clean-bullet">
                    <span className="ai-clean-dot">•</span>
                    <span>{renderInlineSegments(bulletMatch[1])}</span>
                </div>
            );
        }

        // Numbered list (1. item)
        const numMatch = line.match(/^(\d+[.)])\s+(.+)$/);
        if (numMatch) {
            return (
                <div key={`n-${idx}`} className="ai-clean-bullet">
                    <span className="ai-clean-num">{numMatch[1]}</span>
                    <span>{renderInlineSegments(numMatch[2])}</span>
                </div>
            );
        }

        // Plain section title ending in ":"
        if (line.length < 64 && line.endsWith(':') && !line.includes('http')) {
            return (
                <div key={`t-${idx}`} className="ai-clean-heading">
                    {renderInlineSegments(line)}
                </div>
            );
        }

        return (
            <div key={`p-${idx}`} className="ai-clean-para">
                {renderInlineSegments(line)}
            </div>
        );
    });
}

function renderInlineSegments(text) {
    // Turn **bold** into real <strong> and remove stray * / __ markers
    const parts = [];
    const regex = /\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*/g;
    let last = 0;
    let match;
    let key = 0;
    while ((match = regex.exec(text)) !== null) {
        if (match.index > last) {
            parts.push(text.slice(last, match.index).replace(/\*+/g, ''));
        }
        const inner = match[1] || match[2] || match[3] || '';
        if (match[1] || match[2]) {
            parts.push(<strong key={`s-${key++}`}>{inner}</strong>);
        } else {
            parts.push(<em key={`e-${key++}`}>{inner}</em>);
        }
        last = regex.lastIndex;
    }
    if (last < text.length) {
        parts.push(text.slice(last).replace(/\*+/g, ''));
    }
    return parts;
}
