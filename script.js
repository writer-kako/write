const DOC_STORAGE_KEY = 'cales_documento_html';
const VOCAB_STORAGE_KEY = 'cales_vocabulario';
const COUNTER_STORAGE_KEY = 'cales_contadores';
const AUTOCAP_STORAGE_KEY = 'cales_autocap';
const AUTOLINK_STORAGE_KEY = 'cales_autolink';
const FONT_SIZE_STORAGE_KEY = 'cales_font_size';

let docHistory = [];
let docRedoStack = [];
let toggleBoldActive = false;
let isHandlingEnter = false;

function getFlowElement() {
    return document.getElementById('doc-flow');
}

function getEditorFontSize() {
    const raw = Number(localStorage.getItem(FONT_SIZE_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 1 && raw <= 72) {
        return raw;
    }
    return 16;
}

function applyEditorFontSize() {
    const size = getEditorFontSize();
    document.documentElement.style.setProperty('--editor-font-size', `${size}px`);
}

function setEditorFontSize(size) {
    const num = Number(size);
    if (!Number.isFinite(num) || num < 1 || num > 72) {
        return false;
    }
    localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(num));
    applyEditorFontSize();
    return true;
}

function getSetting(name) {
    if (name === 'autocap') {
        return localStorage.getItem(AUTOCAP_STORAGE_KEY) === 'true';
    }
    if (name === 'autolink') {
        return localStorage.getItem(AUTOLINK_STORAGE_KEY) === 'true';
    }
    return false;
}

function setSetting(name, state) {
    const enabled = state === 'on';
    if (name === 'autocap') {
        localStorage.setItem(AUTOCAP_STORAGE_KEY, String(enabled));
    } else if (name === 'autolink') {
        localStorage.setItem(AUTOLINK_STORAGE_KEY, String(enabled));
    }
}

function getStore(type) {
    const key = type === 'word' ? VOCAB_STORAGE_KEY : COUNTER_STORAGE_KEY;
    try {
        const data = JSON.parse(localStorage.getItem(key) || '{}');
        return data && typeof data === 'object' ? data : {};
    } catch {
        return {};
    }
}

function saveStore(type, store) {
    const key = type === 'word' ? VOCAB_STORAGE_KEY : COUNTER_STORAGE_KEY;
    localStorage.setItem(key, JSON.stringify(store));
}

function getVocabulary() {
    return getStore('word');
}

function getCounters() {
    return getStore('counter');
}

function cleanTextForMarkdown(str) {
    return String(str || '').replace(/\u00a0/g, ' ');
}

function nodeToRawText(node) {
    if (!node) return '';
    if (node.nodeType === Node.TEXT_NODE) {
        return cleanTextForMarkdown(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const tag = node.tagName.toLowerCase();
    const innerRaw = Array.from(node.childNodes).map(nodeToRawText).join('');

    if (tag === 'br') return '\n';
    if (tag === 'hr') return '\n---\n';
    if (tag === 'strong' || tag === 'b') {
        const cleanInner = innerRaw.replace(/^\*\*|\*\*$/g, '');
        return cleanInner ? `**${cleanInner}**` : '';
    }
    if (tag === 'em' || tag === 'i') {
        const cleanInner = innerRaw.replace(/^\*|\*$/g, '');
        return cleanInner ? `*${cleanInner}*` : '';
    }
    if (tag === 'del' || tag === 's') {
        const cleanInner = innerRaw.replace(/^~|~$/g, '');
        return cleanInner ? `~${cleanInner}~` : '';
    }
    if (tag === 'u') {
        const cleanInner = innerRaw.replace(/^__|__$/g, '');
        return cleanInner ? `__${cleanInner}__` : '';
    }
    if (tag === 'span' && node.classList.contains('code-inline')) {
        const cleanInner = cleanTextForMarkdown(node.textContent || '').replace(/^`|`$/g, '');
        return cleanInner ? `\`${cleanInner}\`` : '';
    }
    if (tag === 'li') {
        const trimmedItem = innerRaw.replace(/^>\s+/, '').trim();
        return trimmedItem ? `> ${trimmedItem}` : '';
    }
    if (tag === 'ul') {
        return Array.from(node.children)
            .map(nodeToRawText)
            .filter(Boolean)
            .join('\n');
    }
    if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag.slice(1));
        const trimmedHeading = innerRaw.replace(/^#{1,6}\s+/, '').trim();
        return trimmedHeading ? `${'#'.repeat(level)} ${trimmedHeading}` : '';
    }
    if (node.classList.contains('aviso-box')) {
        const body = node.querySelector('.aviso-texto');
        const bodyText = body ? Array.from(body.childNodes).map(nodeToRawText).join('').trim() : '';
        return bodyText ? `-! ${bodyText} !-` : '';
    }
    if (tag === 'img' || tag === 'video') {
        return `@${node.getAttribute('src') || ''}`;
    }
    if (tag === 'p' || tag === 'div') {
        return innerRaw;
    }

    return innerRaw;
}

function htmlToCales(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html || '';
    const blocks = [];

    Array.from(temp.childNodes).forEach(child => {
        const raw = nodeToRawText(child);
        if (raw.trim() || child.tagName?.toLowerCase() === 'hr') {
            blocks.push(raw);
        }
    });

    return blocks.join('\n\n');
}

function placeCaretAtStart(element) {
    if (!element) return;
    element.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.setStart(element, 0);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
}

function extractRawLinesFromFlow(flow) {
    const lines = [];
    Array.from(flow.childNodes).forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
            cleanTextForMarkdown(node.textContent || '')
                .split('\n')
                .forEach(part => lines.push(part));
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const tag = node.tagName.toLowerCase();
        if (tag === 'ul') {
            Array.from(node.children).forEach(li => {
                lines.push(nodeToRawText(li));
            });
            return;
        }
        if (tag === 'hr') {
            lines.push('---');
            return;
        }
        const raw = nodeToRawText(node);
        raw.split('\n').forEach(part => lines.push(part));
    });
    return lines.join('\n');
}

function stripFormattingTagsIfPlain(container) {
    if (!container) return;
    container.querySelectorAll('strong, b, em, i, u, del, s, span.code-inline').forEach(el => {
        const text = el.textContent || '';
        const hasMarkdownSyntax = /(\*\*|\*|__|~|`)/.test(text);
        if (!hasMarkdownSyntax) {
            el.replaceWith(document.createTextNode(text));
        }
    });
}

function fallbackRenderText(container, rawText) {
    const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
    container.innerHTML = lines
        .filter(line => line.trim() !== '')
        .map(line => {
            const escaped = line
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, (_, pre, inner) => `${pre}<em>${inner}</em>`)
                .replace(/__(.+?)__/g, '<u>$1</u>')
                .replace(/~(.+?)~/g, '<del>$1</del>');
            return `<p>${escaped}</p>`;
        })
        .join('');
}

function formatFlowNow(flow, syncList = false) {
    if (!flow) return;
    stripFormattingTagsIfPlain(flow);
    const rawText = extractRawLinesFromFlow(flow);
    if (typeof interpretarDocumentoCorrido === 'function') {
        interpretarDocumentoCorrido(flow, rawText);
    } else {
        fallbackRenderText(flow, rawText);
    }
    autoSave(syncList);
}

function triggerEnterParagraph(flow) {
    if (!flow || isHandlingEnter) return;
    isHandlingEnter = true;

    try {
        formatFlowNow(flow, false);

        const lastChild = flow.lastElementChild;
        const newP = document.createElement('p');
        newP.appendChild(document.createElement('br'));

        if (lastChild && lastChild.tagName.toLowerCase() === 'ul') {
            const lastLi = lastChild.lastElementChild;
            if (lastLi && !(lastLi.textContent || '').trim()) {
                lastLi.remove();
                if (!lastChild.children.length) lastChild.remove();
                flow.appendChild(newP);
                placeCaretAtStart(newP);
                autoSave(false);
                return;
            }
            const nextLi = document.createElement('li');
            nextLi.appendChild(document.createElement('br'));
            lastChild.appendChild(nextLi);
            placeCaretAtStart(nextLi);
            autoSave(false);
            return;
        }

        flow.appendChild(newP);
        placeCaretAtStart(newP);
        autoSave(false);
    } finally {
        setTimeout(() => {
            isHandlingEnter = false;
        }, 30);
    }
}

function saveHistoryState() {
    const flow = getFlowElement();
    if (!flow) return;
    const html = flow.innerHTML;
    if (docHistory[docHistory.length - 1] !== html) {
        docHistory.push(html);
        if (docHistory.length > 50) docHistory.shift();
        docRedoStack = [];
    }
}

function undo() {
    const flow = getFlowElement();
    if (!flow || docHistory.length <= 1) return false;
    const current = docHistory.pop();
    docRedoStack.push(current);
    const previous = docHistory[docHistory.length - 1] || '';
    flow.innerHTML = previous;
    localStorage.setItem(DOC_STORAGE_KEY, previous);
    return true;
}

function redo() {
    const flow = getFlowElement();
    if (!flow || !docRedoStack.length) return false;
    const next = docRedoStack.pop();
    docHistory.push(next);
    flow.innerHTML = next;
    localStorage.setItem(DOC_STORAGE_KEY, next);
    return true;
}

function autoSave(syncList = false) {
    const flow = getFlowElement();
    if (!flow) return;
    const html = flow.innerHTML;
    localStorage.setItem(DOC_STORAGE_KEY, html);
    saveHistoryState();

    if (syncList && typeof window.sincronizarDocumentoAtualNaLista === 'function') {
        window.sincronizarDocumentoAtualNaLista(html, false);
    }
}

function restoreDocument(html) {
    const flow = getFlowElement();
    if (!flow) return;
    flow.innerHTML = html || '';
    localStorage.setItem(DOC_STORAGE_KEY, html || '');
    saveHistoryState();
}

function insertTextOrWrap(prefix, suffix = '') {
    const flow = getFlowElement();
    if (!flow) return;
    flow.focus({ preventScroll: true });

    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) {
        const p = flow.querySelector('p') || document.createElement('p');
        if (!p.isConnected) flow.appendChild(p);
        const node = document.createTextNode(prefix + suffix);
        p.appendChild(node);
        const r = document.createRange();
        r.setStart(node, prefix.length);
        r.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(r);
        localStorage.setItem(DOC_STORAGE_KEY, flow.innerHTML);
        return;
    }

    const range = sel.getRangeAt(0);
    if (!flow.contains(range.commonAncestorContainer)) return;

    const selectedText = range.toString();
    const insertion = `${prefix}${selectedText}${suffix}`;

    range.deleteContents();
    const textNode = document.createTextNode(insertion);
    range.insertNode(textNode);

    const newRange = document.createRange();
    if (selectedText) {
        newRange.setStartAfter(textNode);
    } else {
        newRange.setStart(textNode, prefix.length);
    }
    newRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(newRange);

    localStorage.setItem(DOC_STORAGE_KEY, flow.innerHTML);
}

function handleToolbarAction(btn) {
    const fmt = btn.getAttribute('data-fmt');
    const prefixAttr = btn.getAttribute('data-md-prefix');

    if (prefixAttr !== null) {
        const suffixAttr = btn.getAttribute('data-md-suffix') ?? prefixAttr;
        insertTextOrWrap(prefixAttr, suffixAttr);
        return;
    }

    switch (fmt) {
        case 'bold':
            insertTextOrWrap('**', '**');
            break;
        case 'italic':
            insertTextOrWrap('*', '*');
            break;
        case 'underline':
            insertTextOrWrap('__', '__');
            break;
        case 'strike':
            insertTextOrWrap('~', '~');
            break;
        case 'toggle-bold':
            toggleBoldActive = !toggleBoldActive;
            btn.setAttribute('aria-pressed', String(toggleBoldActive));
            btn.classList.toggle('active', toggleBoldActive);
            insertTextOrWrap('...');
            break;
    }
}

function bindEditorEvents() {
    applyEditorFontSize();

    const flow = getFlowElement();
    if (!flow) return;

    flow.setAttribute('contenteditable', 'true');

    const savedHtml = localStorage.getItem(DOC_STORAGE_KEY);
    if (savedHtml && savedHtml.trim()) {
        flow.innerHTML = savedHtml;
    } else if (!flow.innerHTML.trim()) {
        const initialP = document.createElement('p');
        initialP.appendChild(document.createElement('br'));
        flow.appendChild(initialP);
    }
    saveHistoryState();

    flow.addEventListener('input', () => {
        localStorage.setItem(DOC_STORAGE_KEY, flow.innerHTML);
    });

    flow.addEventListener('beforeinput', e => {
        if (e.inputType === 'insertParagraph') {
            e.preventDefault();
            triggerEnterParagraph(flow);
        }
    });

    flow.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.keyCode === 13) && !e.shiftKey) {
            e.preventDefault();
            triggerEnterParagraph(flow);
        }
    });

    flow.addEventListener('focusout', e => {
        const related = e.relatedTarget;
        if (related && related.closest && related.closest('#format-toolbar')) {
            return;
        }
        setTimeout(() => {
            if (document.activeElement !== flow) {
                formatFlowNow(flow, true);
            }
        }, 0);
    });

    document.querySelectorAll('#format-toolbar [data-fmt], [data-md-prefix]').forEach(btn => {
        btn.addEventListener('pointerdown', e => e.preventDefault());
        btn.addEventListener('mousedown', e => e.preventDefault());
        btn.addEventListener('click', () => handleToolbarAction(btn));
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEditorEvents);
} else {
    bindEditorEvents();
}
