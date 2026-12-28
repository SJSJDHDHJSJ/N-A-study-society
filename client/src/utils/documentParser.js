import mammoth from 'mammoth';
import JSZip from 'jszip';

const escapeHtml = (str) =>
    String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

const decodeXmlText = (str) =>
    String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");

function sanitizeAndForceBlackInk(html) {
    const clean = String(html || '').trim();
    if (!clean) return '';
    // Strip inline color declarations so imported grey/light text turns crisp black
    const stripped = clean
        .replace(/color\s*:\s*[^;"']+;?/gi, '')
        .replace(/style="\s*"/gi, '');
    return `<div class="imported-doc-content" style="color:#111111;">${stripped}</div>`;
}

function plainTextToHtml(text) {
    const blocks = String(text || '')
        .replace(/\r\n/g, '\n')
        .split(/\n{2,}/)
        .map((b) => b.trim())
        .filter(Boolean);
    if (!blocks.length) return '';
    return blocks
        .map((b) => `<p style="color:#111111;">${escapeHtml(b).replace(/\n/g, '<br>')}</p>`)
        .join('');
}

async function parsePdfFile(file) {
    if (!window.pdfjsLib) {
        throw new Error('PDF reader is still loading. Wait a moment and try again.');
    }
    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const maxPages = Math.min(pdf.numPages, 60);
    const pageHtmls = [];
    const textChunks = [];

    for (let p = 1; p <= maxPages; p += 1) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const items = content.items || [];
        let lastY = null;
        const lines = [];
        let current = '';

        for (const item of items) {
            const str = item.str || '';
            const y = item.transform?.[5];
            if (lastY !== null && typeof y === 'number' && Math.abs(y - lastY) > 6) {
                if (current.trim()) lines.push(current.trim());
                current = str;
            } else {
                current += (current && str && !current.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
            }
            if (typeof y === 'number') lastY = y;
        }
        if (current.trim()) lines.push(current.trim());

        const pageText = lines.join('\n').trim();
        if (pageText) {
            textChunks.push(`--- Page ${p} ---\n${pageText}`);
            pageHtmls.push(
                lines.map((ln) => `<p>${escapeHtml(ln)}</p>`).join('')
            );
        }
    }

    return {
        kind: 'pdf',
        name: file.name,
        mimeType: file.type || 'application/pdf',
        pageCount: maxPages,
        totalPages: pdf.numPages,
        text: textChunks.join('\n\n'),
        html: pageHtmls.join('\n'),
        pageHtmls,
    };
}

async function parseDocxFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const [htmlRes, textRes] = await Promise.all([
        mammoth.convertToHtml({ arrayBuffer }),
        mammoth.extractRawText({ arrayBuffer }),
    ]);

    const cleanHtml = String(htmlRes?.value || '').trim();
    const cleanText = String(textRes?.value || '').trim();

    return {
        kind: 'docx',
        name: file.name,
        mimeType:
            file.type ||
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        pageCount: 1,
        text: cleanText,
        html: cleanHtml || plainTextToHtml(cleanText),
        pageHtmls: null,
    };
}

async function parsePptxFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const slideFiles = Object.keys(zip.files)
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
        .sort((a, b) => {
            const na = Number((a.match(/slide(\d+)/i) || [])[1] || 0);
            const nb = Number((b.match(/slide(\d+)/i) || [])[1] || 0);
            return na - nb;
        });

    const pageHtmls = [];
    const textChunks = [];

    for (let i = 0; i < slideFiles.length; i += 1) {
        const xml = await zip.files[slideFiles[i]].async('string');
        const matches = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi)];
        const lines = matches
            .map((m) => decodeXmlText(m[1]).trim())
            .filter(Boolean);
        if (lines.length) {
            const title = `Slide ${i + 1}`;
            textChunks.push(`${title}\n${lines.join('\n')}`);
            pageHtmls.push(
                `<h3>${title}</h3>${lines.map((ln) => `<p>${escapeHtml(ln)}</p>`).join('')}`
            );
        }
    }

    return {
        kind: 'pptx',
        name: file.name,
        mimeType:
            file.type ||
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        pageCount: slideFiles.length || 1,
        text: textChunks.join('\n\n'),
        html: pageHtmls.join('\n'),
        pageHtmls: pageHtmls.length ? pageHtmls : null,
    };
}

async function parseXlsxFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const sharedFile = zip.files['xl/sharedStrings.xml'];
    const shared = [];
    if (sharedFile) {
        const xml = await sharedFile.async('string');
        const matches = [...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/gi)];
        for (const m of matches) {
            const val = decodeXmlText(m[1]).trim();
            if (val) shared.push(val);
        }
    }
    const text = shared.join('\n');
    return {
        kind: 'xlsx',
        name: file.name,
        mimeType:
            file.type ||
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pageCount: 1,
        text,
        html: plainTextToHtml(text),
        pageHtmls: null,
    };
}

export async function parseAnyDocument(file) {
    if (!file) throw new Error('No file selected.');
    const lower = (file.name || '').toLowerCase();

    if (lower.endsWith('.pdf')) {
        return parsePdfFile(file);
    }
    if (lower.endsWith('.docx')) {
        return parseDocxFile(file);
    }
    if (lower.endsWith('.pptx')) {
        return parsePptxFile(file);
    }
    if (lower.endsWith('.xlsx')) {
        return parseXlsxFile(file);
    }
    if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        const raw = await file.text();
        const tmp = document.createElement('div');
        tmp.innerHTML = raw;
        tmp.querySelectorAll('script, style').forEach((n) => n.remove());
        return {
            kind: 'html',
            name: file.name,
            mimeType: file.type || 'text/html',
            pageCount: 1,
            text: (tmp.innerText || tmp.textContent || '').trim(),
            html: tmp.innerHTML,
            pageHtmls: null,
        };
    }

    // TXT, MD, CSV, JSON, XML, LOG, code files, etc.
    const text = await file.text();
    return {
        kind: 'text',
        name: file.name,
        mimeType: file.type || 'text/plain',
        pageCount: 1,
        text: text.trim(),
        html: plainTextToHtml(text),
        pageHtmls: null,
    };
}

/**
 * Splits an HTML document cleanly into multiple Notepad pages so overflowing
 * imports automatically flow onto Page 2, Page 3, etc. without clipping.
 */
export function splitHtmlIntoNotepadPages(html, maxCharsPerPage = 1650) {
    const clean = String(html || '').trim();
    if (!clean) return ['<p></p>'];

    const container = document.createElement('div');
    container.innerHTML = clean;
    const nodes = Array.from(container.childNodes).filter((n) => {
        if (n.nodeType === Node.TEXT_NODE) return (n.textContent || '').trim().length > 0;
        return n.nodeType === Node.ELEMENT_NODE;
    });

    if (nodes.length === 0) return [clean];

    const pages = [];
    let currentHtml = '';
    let currentLen = 0;

    const pushCurrent = () => {
        if (currentHtml.trim()) {
            pages.push(sanitizeAndForceBlackInk(currentHtml));
            currentHtml = '';
            currentLen = 0;
        }
    };

    for (const node of nodes) {
        const outer =
            node.nodeType === Node.ELEMENT_NODE
                ? node.outerHTML
                : `<p>${escapeHtml(node.textContent || '')}</p>`;
        const textLen = (node.textContent || '').trim().length;

        // If a single block is huge, slice it by paragraphs/sentences
        if (textLen > maxCharsPerPage * 1.15 && node.nodeType === Node.ELEMENT_NODE) {
            pushCurrent();
            const rawText = (node.textContent || '').trim();
            const sentences = rawText.split(/(?<=[.!?])\s+/);
            let chunk = '';
            for (const s of sentences) {
                if (chunk && chunk.length + s.length + 1 > maxCharsPerPage) {
                    pages.push(sanitizeAndForceBlackInk(`<p>${escapeHtml(chunk)}</p>`));
                    chunk = s;
                } else {
                    chunk += (chunk ? ' ' : '') + s;
                }
            }
            if (chunk) pages.push(sanitizeAndForceBlackInk(`<p>${escapeHtml(chunk)}</p>`));
            continue;
        }

        if (currentLen > 0 && currentLen + textLen > maxCharsPerPage) {
            pushCurrent();
        }
        currentHtml += outer;
        currentLen += Math.max(textLen, 1);
    }

    pushCurrent();
    return pages.length ? pages : [sanitizeAndForceBlackInk(clean)];
}

export const SUPPORTED_DOC_ACCEPT =
    '.pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.html,.htm,.xml,.log';
