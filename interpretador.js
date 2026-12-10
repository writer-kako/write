function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function isSafeUrl(url) {
    return /^(https?:\/\/|mailto:|tel:|data:image\/)/i.test(url.trim());
}

function applyAutoCap(text) {
    return text.replace(
        /(^\s*|[.!?]\s+)([a-zà-ú])/g,
        (_, separator, letter) => separator + letter.toUpperCase()
    );
}

function applyAutoLink(text) {
    return text.replace(
        /(https?:\/\/[^\s<]+)/g,
        url => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
    );
}

function parseFormatting(text) {
    if (!text) return '';

    let formatted = escapeHtml(String(text));

    try {
        if (typeof getSetting === 'function' && getSetting('autocap')) {
            formatted = applyAutoCap(formatted);
        }

        const map = typeof emojiMap !== 'undefined' && emojiMap ? emojiMap : {};

        formatted = formatted
            .replace(/#([a-zA-Z0-9_-]+)/g, (_, name) => map[name.toLowerCase()] || `#${name}`)
            .replace(/`([^`]+)`/g, '<span class="code-inline">$1</span>')
            .replace(/__(.+?)__/g, '<u>$1</u>')
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, (_, prefix, inner) => `${prefix}<em>${inner}</em>`)
            .replace(/~(.+?)~/g, '<del>$1</del>');

        if (typeof getSetting === 'function' && getSetting('autolink')) {
            formatted = applyAutoLink(formatted);
        }
    } catch (err) {
        console.error('Erro em parseFormatting:', err);
    }

    return formatted;
}

/* =========================
   UPDATES (.TXT)
========================= */

const UPDATES_FILE_URL = 'updates.txt';
const UPDATES_CACHE_KEY = 'cales_updates_txt_cache';
let updatesCacheMemory = null;

async function fetchUpdatesText() {
    if (typeof updatesCacheMemory === 'string') {
        return updatesCacheMemory;
    }

    try {
        const res = await fetch(UPDATES_FILE_URL, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        updatesCacheMemory = text;
        try {
            localStorage.setItem(UPDATES_CACHE_KEY, text);
        } catch {}
        return text;
    } catch {
        try {
            const cached = localStorage.getItem(UPDATES_CACHE_KEY);
            if (typeof cached === 'string') {
                updatesCacheMemory = cached;
                return cached;
            }
        } catch {}
        return null;
    }
}

function buildNodesFromRawText(rawText) {
    const wrapper = document.createElement('div');
    interpretarDocumentoCorrido(wrapper, rawText);
    return Array.from(wrapper.childNodes);
}

function appendAsyncNodesToFlow(flow, promiseOrText) {
    if (!flow) return;

    const placeholder = document.createElement('p');
    placeholder.textContent = 'Carregando novidades...';
    flow.appendChild(placeholder);

    Promise.resolve(promiseOrText)
        .then(rawText => {
            if (!placeholder.isConnected) return;
            if (!rawText || !rawText.trim()) {
                placeholder.textContent = 'Não foi possível carregar updates.txt.';
                return;
            }
            const nodes = buildNodesFromRawText(rawText);
            placeholder.replaceWith(...nodes);
            if (typeof autoSave === 'function') {
                autoSave(false);
            }
        })
        .catch(() => {
            if (placeholder.isConnected) {
                placeholder.textContent = 'Erro ao ler updates.txt.';
            }
        });
}

/* =========================
   HELP
========================= */

const help = {
    comandos: [
        ['!help', 'Mostra esta ajuda'],
        ['!log / !whatsnew / !updates / !new', 'Mostra o registro de novidades do updates.txt'],
        ['!save', 'Força salvar no cache e na nuvem (quando há alterações)'],
        ['!json', 'Exporta o documento atual em .json'],
        ['!undo', 'Desfaz a última alteração'],
        ['!redo', 'Refaz uma alteração desfeita'],
        ['!clear', 'Limpa o conteúdo do documento'],
        ['!delete', 'Apaga o documento e as configurações'],
        ['!stats', 'Mostra estatísticas do documento'],
        ['!export / !download', 'Imprime ou salva em PDF']
    ],
    configuracoes: [
        ['!size [1-72]', 'Ajusta o tamanho da fonte do editor em px'],
        ['!autocap on/off', 'Ativa ou desativa maiúsculas automáticas'],
        ['!autolink on/off', 'Ativa ou desativa links automáticos'],
        [
            '!theme [' +
                (typeof AVAILABLE_THEMES !== 'undefined'
                    ? [...AVAILABLE_THEMES, 'auto'].join('/')
                    : 'light/dark/dracula/parchment/forest/midnight/mono/bordo/lavender/vanilla/auto') +
                ']',
            'Troca o tema do documento'
        ]
    ],
    data: [
        ['date', 'Insere a data atual'],
        ['date-time', 'Insere data e hora atuais']
    ],
    vocabulario: [
        ['word nome = valor', 'Cria ou altera uma palavra'],
        ['word nome', 'Consulta uma palavra'],
        ['word nome = delete', 'Apaga uma palavra']
    ],
    contadores: [
        ['counter nome = valor', 'Cria ou altera um contador'],
        ['counter nome', 'Consulta um contador'],
        ['counter nome = delete', 'Apaga um contador']
    ],
    sintaxe: [
        ['# Título', 'Cria um título (até ######)'],
        ['**texto**', 'Negrito'],
        ['*texto*', 'Itálico'],
        ['~texto~', 'Riscado'],
        ['__texto__', 'Sublinhado'],
        ['`texto`', 'Grifado'],
        ['> item', 'Cria um item de lista'],
        ['---', 'Cria uma linha horizontal'],
        ['-! aviso !-', 'Cria uma caixa de atenção']
    ],
    midia: [
        ['@url', 'Insere uma mídia ou link'],
        ['@url | legenda', 'Insere mídia ou link com legenda']
    ],
    tabelas: [
        ['tab Nome: item/item | Outro: item/item', 'Cria uma tabela']
    ]
};

function buildHelpFragment(topic) {
    const sections = topic
        ? Object.entries(help).filter(([name]) => name === topic)
        : Object.entries(help);

    if (!sections.length) {
        const p = document.createElement('p');
        p.textContent = `Tópico não encontrado: ${topic}`;
        return [p];
    }

    const nodes = [];
    sections.forEach(([title, items]) => {
        const heading = document.createElement('h3');
        heading.textContent = title.charAt(0).toUpperCase() + title.slice(1);
        nodes.push(heading);

        items.forEach(([syntax, description]) => {
            const p = document.createElement('p');
            const strong = document.createElement('strong');
            strong.textContent = syntax;
            p.append(strong, ` · ${description}`);
            nodes.push(p);
        });
    });

    return nodes;
}

/* =========================
   CONSTRUTORES DE BLOCO
========================= */

function createHeadingNode(line) {
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (!match) return null;

    const level = match[1].length;
    const text = match[2].trim();
    const heading = document.createElement(`h${level}`);
    heading.innerHTML = parseFormatting(text);
    return heading;
}

function createDateNode(content) {
    if (content !== 'date' && content !== 'date-time') return null;

    const now = new Date();
    const date = [
        String(now.getDate()).padStart(2, '0'),
        String(now.getMonth() + 1).padStart(2, '0'),
        now.getFullYear()
    ].join('/');

    const p = document.createElement('p');
    if (content === 'date') {
        p.textContent = date;
    } else {
        const time = [
            String(now.getHours()).padStart(2, '0'),
            String(now.getMinutes()).padStart(2, '0')
        ].join(':');
        p.textContent = `${date} - ${time}`;
    }
    return p;
}

function createNoticeNode(content) {
    if (!content.startsWith('-!') || !content.endsWith('!-') || content.length < 4) return null;

    const text = content.slice(2, -2).trim();
    const box = document.createElement('div');
    box.className = 'aviso-box';

    const title = document.createElement('div');
    title.className = 'aviso-titulo';
    title.textContent = 'Atenção!';

    const body = document.createElement('div');
    body.className = 'aviso-texto';
    body.innerHTML = parseFormatting(text);

    box.append(title, body);
    return box;
}

function handleStoreLine(content, type) {
    const prefix = type === 'word' ? 'word ' : 'counter ';
    if (!content.startsWith(prefix)) return null;

    const raw = content.slice(prefix.length).trim();
    const store = typeof getStore === 'function' ? getStore(type) : {};

    if (raw.includes('=')) {
        const [key, ...rest] = raw.split('=');
        const cleanKey = key.trim();
        const value = rest.join('=').trim();

        if (!cleanKey || !value) return { handled: true, nodes: [] };

        if (value.toLowerCase() === 'delete') {
            delete store[cleanKey];
            if (typeof saveStore === 'function') saveStore(type, store);
            return { handled: true, nodes: [] };
        }

        store[cleanKey] = value;
        if (typeof saveStore === 'function') saveStore(type, store);

        const p = document.createElement('p');
        p.innerHTML = parseFormatting(value);
        return { handled: true, nodes: [p] };
    }

    if (store[raw] !== undefined) {
        const p = document.createElement('p');
        p.innerHTML = parseFormatting(store[raw]);
        return { handled: true, nodes: [p] };
    }

    return { handled: true, nodes: [] };
}

function createTableNode(content) {
    if (!content.startsWith('tab ')) return null;

    const columns = content.slice(4).split('|');
    const headers = [];
    const data = [];

    columns.forEach(column => {
        const [header, ...rows] = column.split(':');
        if (!rows.length) return;

        headers.push(parseFormatting(header.trim()));
        data.push(rows.join(':').split('/').map(row => parseFormatting(row.trim())));
    });

    if (!headers.length) return null;

    const maxRows = Math.max(...data.map(col => col.length), 0);
    const table = document.createElement('table');

    table.innerHTML =
        `<thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>` +
        `<tbody>${Array.from({ length: maxRows }, (_, row) =>
            `<tr>${data.map(col => `<td>${col[row] || ''}</td>`).join('')}</tr>`
        ).join('')}</tbody>`;

    return table;
}

function createMediaNode(content) {
    if (!content.startsWith('@')) return null;

    const parts = content.slice(1).trim().split('|').map(x => x.trim());
    const url = parts.shift();
    if (!url || !isSafeUrl(url)) return null;

    const label = parts.join(' | ') || url;
    const lower = url.toLowerCase();

    const isImage =
        /\.(png|jpg|jpeg|webp|gif|svg)(\?.*)?$/i.test(lower) ||
        lower.includes('giphy.com/media') ||
        lower.includes('tenor.com/view');

    const isVideo = /\.(mp4|webm|ogg)(\?.*)?$/i.test(lower);

    if (isImage) {
        const img = document.createElement('img');
        img.src = url;
        img.alt = label;
        img.style.cssText = 'max-width:100%;border-radius:6px;margin:10px 0';
        return img;
    }

    if (isVideo) {
        const video = document.createElement('video');
        video.src = url;
        video.controls = true;
        video.style.cssText = 'max-width:100%;border-radius:6px;margin:10px 0';
        return video;
    }

    const p = document.createElement('p');
    const link = document.createElement('a');
    link.href = url;
    link.textContent = label;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    p.appendChild(link);
    return p;
}

function handleInstantCommand(line, fullText = '') {
    const validThemes = typeof AVAILABLE_THEMES !== 'undefined'
        ? AVAILABLE_THEMES
        : ['light', 'dark', 'dracula', 'parchment', 'forest', 'midnight', 'mono', 'bordo', 'lavender', 'vanilla'];

    if (line.startsWith('!help')) {
        const topic = line.slice('!help'.length).trim().toLowerCase();
        return { stop: false, nodes: buildHelpFragment(topic) };
    }

    if (/^!(log|whatsnew|updates|new)(\s|$)/i.test(line)) {
        return { stop: false, nodes: [], asyncLoader: fetchUpdatesText };
    }

    if (line === '!save') {
        return { stop: false, nodes: [], saveAfterRender: true };
    }

    if (line === '!json') {
        return { stop: false, nodes: [], exportJson: true };
    }

    if (line.startsWith('!size')) {
        const rawArg = line.slice('!size'.length).trim().replace(',', '.');
        const value = Number(rawArg);

        if (!rawArg || !Number.isFinite(value) || value < 1 || value > 72) {
            const p = document.createElement('p');
            p.textContent = 'Uso correto: !size [1-72] (exemplo: !size 20)';
            return { stop: false, nodes: [p] };
        }

        if (typeof setEditorFontSize === 'function') {
            setEditorFontSize(value);
        } else {
            document.documentElement.style.setProperty('--editor-font-size', `${value}px`);
        }

        const p = document.createElement('p');
        p.textContent = `Tamanho da fonte ajustado para ${value}px.`;
        return { stop: false, nodes: [p] };
    }

    if (line.startsWith('!theme')) {
        const mode = line.split(/\s+/)[1]?.toLowerCase();
        const validModes = [...validThemes, 'auto'];
        if (!validModes.includes(mode)) {
            const p = document.createElement('p');
            p.textContent = `Temas disponíveis: ${validModes.join(', ')}`;
            return { stop: false, nodes: [p] };
        }
        if (typeof setThemePreference === 'function') {
            setThemePreference(mode);
        }
        return { stop: false, nodes: [] };
    }

    for (const name of ['autocap', 'autolink']) {
        if (line.startsWith(`!${name}`)) {
            const state = line.split(/\s+/)[1]?.toLowerCase();
            if (!['on', 'off'].includes(state)) {
                const p = document.createElement('p');
                p.textContent = `Uso correto: !${name} on ou !${name} off`;
                return { stop: false, nodes: [p] };
            }
            if (typeof setSetting === 'function') {
                setSetting(name, state);
            }
            return { stop: false, nodes: [] };
        }
    }

    if (line === '!undo') {
        if (typeof undo === 'function' && !undo()) alert('Não há nada para desfazer.');
        return { stop: true };
    }

    if (line === '!redo') {
        if (typeof redo === 'function' && !redo()) alert('Não há nada para refazer.');
        return { stop: true };
    }

    if (line === '!delete') {
        if (confirm('Deseja apagar todo o documento e dicionários salvos?')) {
            [
                'cales_documento_html',
                'cales_documentos_salvos',
                'cales_documento_ativo_id',
                'cales_vocabulario',
                'cales_contadores',
                'cales_autocap',
                'cales_autolink',
                'cales_theme',
                'cales_font_size'
            ].forEach(key => localStorage.removeItem(key));
            location.reload();
        }
        return { stop: true };
    }

    if (line === '!clear') {
        if (confirm('Deseja limpar todo o conteúdo do documento atual?')) {
            localStorage.removeItem('cales_documento_html');
            if (typeof restoreDocument === 'function') restoreDocument('');
            if (typeof saveHistoryState === 'function') saveHistoryState();
        }
        return { stop: true };
    }

    if (['!download', '!export'].includes(line)) {
        const flow = typeof getFlowElement === 'function' ? getFlowElement() : document.getElementById('doc-flow');
        if (flow) flow.removeAttribute('contenteditable');
        setTimeout(() => {
            window.print();
            if (flow) flow.setAttribute('contenteditable', 'true');
        }, 200);
        return { stop: true };
    }

    if (line === '!stats') {
        const text = String(fullText || '');
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        const p = document.createElement('p');
        p.textContent = `Estatísticas do documento: ${words} palavras | ${text.length} caracteres`;
        return { stop: false, nodes: [p] };
    }

    return null;
}

/* =========================
   INTERPRETADOR PRINCIPAL
========================= */

function interpretarDocumentoCorrido(container, rawText) {
    if (!container) return;

    const text = String(rawText || '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    const fragment = document.createDocumentFragment();

    let currentList = null;
    let shouldSaveAfter = false;
    let shouldExportJson = false;
    const asyncLoaders = [];

    const flushList = () => {
        if (currentList && currentList.children.length > 0) {
            fragment.appendChild(currentList);
        }
        currentList = null;
    };

    for (let i = 0; i < lines.length; i++) {
        const rawLine = lines[i];
        const trimmed = rawLine.trim();

        if (!trimmed) {
            flushList();
            continue;
        }

        if (trimmed.startsWith('!')) {
            flushList();
            const cmdResult = handleInstantCommand(trimmed, text);
            if (cmdResult) {
                if (cmdResult.saveAfterRender) shouldSaveAfter = true;
                if (cmdResult.exportJson) shouldExportJson = true;
                if (typeof cmdResult.asyncLoader === 'function') {
                    asyncLoaders.push(cmdResult.asyncLoader);
                }
                if (Array.isArray(cmdResult.nodes)) {
                    cmdResult.nodes.forEach(node => fragment.appendChild(node));
                }
                if (cmdResult.stop) {
                    return;
                }
                continue;
            }
        }

        if (trimmed === '---') {
            flushList();
            fragment.appendChild(document.createElement('hr'));
            continue;
        }

        if (/^>\s+/.test(trimmed)) {
            const itemText = trimmed.replace(/^>\s+/, '');
            if (!currentList) {
                currentList = document.createElement('ul');
            }
            const li = document.createElement('li');
            li.innerHTML = parseFormatting(itemText);
            currentList.appendChild(li);
            continue;
        }

        flushList();

        const headingNode = createHeadingNode(trimmed);
        if (headingNode) {
            fragment.appendChild(headingNode);
            continue;
        }

        const noticeNode = createNoticeNode(trimmed);
        if (noticeNode) {
            fragment.appendChild(noticeNode);
            continue;
        }

        const tableNode = createTableNode(trimmed);
        if (tableNode) {
            fragment.appendChild(tableNode);
            continue;
        }

        const mediaNode = createMediaNode(trimmed);
        if (mediaNode) {
            fragment.appendChild(mediaNode);
            continue;
        }

        const wordResult = handleStoreLine(trimmed, 'word');
        if (wordResult?.handled) {
            wordResult.nodes.forEach(node => fragment.appendChild(node));
            continue;
        }

        const counterResult = handleStoreLine(trimmed, 'counter');
        if (counterResult?.handled) {
            counterResult.nodes.forEach(node => fragment.appendChild(node));
            continue;
        }

        const dateNode = createDateNode(trimmed);
        if (dateNode) {
            fragment.appendChild(dateNode);
            continue;
        }

        const p = document.createElement('p');
        p.innerHTML = parseFormatting(trimmed);
        fragment.appendChild(p);
    }

    flushList();
    container.replaceChildren(fragment);

    asyncLoaders.forEach(loader => {
        appendAsyncNodesToFlow(container, loader());
    });

    if (shouldSaveAfter && typeof autoSave === 'function') {
        autoSave(true);
    }

    if (shouldExportJson) {
        if (typeof window.sincronizarDocumentoAtualNaLista === 'function') {
            window.sincronizarDocumentoAtualNaLista(container.innerHTML, true);
        } else if (typeof upsertCurrentDocument === 'function') {
            upsertCurrentDocument(true);
        } else {
            console.warn('A exportação JSON não está disponível neste contexto.');
        }
    }
}
