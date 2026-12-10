(function () {
    const STORAGE_DOCS_KEY = 'cales_documentos_salvos';
    const STORAGE_ACTIVE_ID_KEY = 'cales_documento_ativo_id';
    const DEFAULT_AVATAR = 'https://i.postimg.cc/Kj7ntTW0/Picsart-26-12-09-01-53-36-447.jpg';

    function getLocalAvatar(uid) {
        if (!uid) return DEFAULT_AVATAR;
        try {
            return localStorage.getItem(`cales_avatar_${uid}`) || DEFAULT_AVATAR;
        } catch {
            return DEFAULT_AVATAR;
        }
    }

    function getSavedDocuments() {
        try {
            const list = JSON.parse(localStorage.getItem(STORAGE_DOCS_KEY) || '[]');
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    }

    function setSavedDocuments(docs) {
        localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(docs));
    }

    function getActiveDocId() {
        return localStorage.getItem(STORAGE_ACTIVE_ID_KEY) || null;
    }

    function setActiveDocId(id) {
        if (id) {
            localStorage.setItem(STORAGE_ACTIVE_ID_KEY, id);
        } else {
            localStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
        }
    }

    function extractDocTitle(html) {
        const temp = document.createElement('div');
        temp.innerHTML = html || '';
        const firstHeading = temp.querySelector('h1, h2, h3, h4, h5, h6');
        if (firstHeading && firstHeading.textContent.trim()) {
            return firstHeading.textContent.trim().slice(0, 40);
        }
        const blockText = temp.innerText || temp.textContent || '';
        const firstText = blockText
            .split('\n')
            .map(line => line.replace(/^#+\s*/, '').trim())
            .find(Boolean);

        return firstText ? firstText.slice(0, 40) : 'Documento';
    }

    function buildDocPayload(html) {
        const cleanHtml = (html || '').trim();
        const calesText =
            typeof htmlToCales === 'function' ? htmlToCales(cleanHtml).trim() : cleanHtml;

        return {
            id: getActiveDocId() || 'doc_' + Date.now(),
            title: extractDocTitle(cleanHtml),
            savedAt: new Date().toISOString(),
            theme: typeof getThemePreference === 'function' ? getThemePreference() : 'auto',
            settings: {
                autocap: typeof getSetting === 'function' ? getSetting('autocap') : false,
                autolink: typeof getSetting === 'function' ? getSetting('autolink') : false
            },
            vocabulary: typeof getVocabulary === 'function' ? getVocabulary() : {},
            counters: typeof getCounters === 'function' ? getCounters() : {},
            contentCales: calesText,
            contentHtml: cleanHtml
        };
    }

    function downloadDocJSON(payload) {
        const jsonStr = JSON.stringify(payload, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const safeName =
            (payload.title || 'documento')
                .toLowerCase()
                .replace(/[^a-z0-9à-ú_-]+/gi, '-')
                .replace(/^-+|-+$/g, '') || 'documento';
        const stamp = new Date().toISOString().slice(0, 10);

        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function hasUnsavedChanges(html) {
        const cleanHtml = (html || '').trim();
        const temp = document.createElement('div');
        temp.innerHTML = cleanHtml;
        if (!cleanHtml || !temp.textContent.trim()) return false;

        const activeId = getActiveDocId();
        if (!activeId) return true;

        const docs = getSavedDocuments();
        const currentDoc = docs.find(d => d.id === activeId);
        if (!currentDoc) return true;

        return (currentDoc.contentHtml || '').trim() !== cleanHtml;
    }

    function exportCurrentDocJSON(html) {
        const cleanHtml = (html || '').trim();
        const payload = buildDocPayload(cleanHtml);
        downloadDocJSON(payload);
        return payload;
    }

    function syncDocumentHtml(html, downloadJson = false) {
        const cleanHtml = (html || '').trim();
        const temp = document.createElement('div');
        temp.innerHTML = cleanHtml;
        if (!cleanHtml || !temp.textContent.trim()) return null;

        const payload = buildDocPayload(cleanHtml);
        const docs = getSavedDocuments();
        const existingIndex = docs.findIndex(d => d.id === payload.id);

        if (existingIndex >= 0) {
            docs[existingIndex] = payload;
        } else {
            docs.unshift(payload);
        }

        setSavedDocuments(docs);
        setActiveDocId(payload.id);

        if (downloadJson) {
            downloadDocJSON(payload);
        }

        if (typeof window.CalishNuvem?.saveDoc === 'function') {
            window.CalishNuvem.saveDoc(payload).catch(() => {});
        }

        renderDocumentsList(docs);
        return payload;
    }

    function upsertCurrentDocument(downloadJson = false) {
        const flow =
            typeof getFlowElement === 'function'
                ? getFlowElement()
                : document.getElementById('doc-flow');
        if (!flow) return null;

        return syncDocumentHtml(flow.innerHTML, downloadJson);
    }

    window.sincronizarDocumentoAtualNaLista = syncDocumentHtml;
    window.temAlteracaoParaSalvar = hasUnsavedChanges;
    window.exportarDocumentoAtualJSON = exportCurrentDocJSON;

    function createNewDocument() {
        upsertCurrentDocument(true);

        setActiveDocId(null);
        localStorage.removeItem('cales_documento_html');

        if (typeof restoreDocument === 'function') {
            restoreDocument('');
        } else {
            const flow = document.getElementById('doc-flow');
            if (flow) flow.innerHTML = '';
        }

        if (typeof docHistory !== 'undefined' && Array.isArray(docHistory)) {
            docHistory.length = 0;
            if (typeof docRedoStack !== 'undefined') docRedoStack.length = 0;
            if (typeof saveHistoryState === 'function') saveHistoryState();
        }

        renderDocumentsList();
        closeDrawer();

        const flow = document.getElementById('doc-flow');
        if (flow) flow.focus({ preventScroll: true });
    }

    function openSavedDocument(docId) {
        const currentId = getActiveDocId();
        if (currentId !== docId) {
            upsertCurrentDocument(false);
        }

        const docs = getSavedDocuments();
        const targetDoc = docs.find(d => d.id === docId);
        if (!targetDoc) return;

        setActiveDocId(targetDoc.id);

        if (typeof restoreDocument === 'function') {
            restoreDocument(targetDoc.contentHtml || '');
        } else {
            const flow = document.getElementById('doc-flow');
            if (flow) flow.innerHTML = targetDoc.contentHtml || '';
            localStorage.setItem('cales_documento_html', targetDoc.contentHtml || '');
        }

        if (typeof docHistory !== 'undefined' && Array.isArray(docHistory)) {
            docHistory.length = 0;
            if (typeof docRedoStack !== 'undefined') docRedoStack.length = 0;
            if (typeof saveHistoryState === 'function') saveHistoryState();
        }

        renderDocumentsList(docs);
        closeDrawer();
    }

    function deleteSavedDocument(docId, event) {
        event.stopPropagation();
        const docs = getSavedDocuments().filter(d => d.id !== docId);
        setSavedDocuments(docs);

        if (getActiveDocId() === docId) {
            setActiveDocId(null);
        }

        if (typeof window.CalishNuvem?.removeDoc === 'function') {
            window.CalishNuvem.removeDoc(docId).catch(() => {});
        }

        renderDocumentsList(docs);
    }

    function formatShortLabel(text) {
        const clean = String(text || '').trim();
        if (!clean) return '';
        return clean.length > 14 ? clean.slice(0, 11) + '...' : clean;
    }

    function updateAccountFooter(user) {
        const cta = document.getElementById('docs-cloud-cta');
        if (!cta) return;

        const activeUser = user !== undefined ? user : window.CalishAuth?.getUser?.() || null;

        if (!activeUser) {
            cta.innerHTML = `<a href="login.html">Crie uma conta</a> para salvar seus documentos na nuvem!`;
            return;
        }

        const avatarSrc = getLocalAvatar(activeUser.uid);
        const label = formatShortLabel(activeUser.displayName || activeUser.email || activeUser.uid);

        cta.innerHTML = `
            <span style="display:inline-flex;align-items:center;justify-content:space-between;gap:8px;width:100%;">
                <a href="conta.html" title="Gerenciar conta (${activeUser.email || ''})" style="display:inline-flex;align-items:center;gap:7px;min-width:0;flex:1;font-weight:700;color:var(--h1-color);text-decoration:none;cursor:pointer;">
                    <img id="docs-cloud-avatar" src="${avatarSrc}" alt="Avatar" style="width:24px;height:24px;border-radius:50%;object-fit:cover;border:1px solid var(--highlight-border);flex-shrink:0;">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:underline;">${label}</span>
                </a>
                <button type="button" id="docs-cloud-logout-btn" style="border:1px solid var(--border-color);background:var(--btn-bg);color:var(--btn-text);border-radius:5px;padding:2px 7px;font-size:8.5pt;font-weight:700;cursor:pointer;flex-shrink:0;">Sair</button>
            </span>
        `;

        const avatarImg = document.getElementById('docs-cloud-avatar');
        avatarImg?.addEventListener('error', () => {
            avatarImg.src = DEFAULT_AVATAR;
        });

        document.getElementById('docs-cloud-logout-btn')?.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            window.CalishAuth?.logout?.().catch(() => {});
        });
    }

    function renderDocumentsList(customDocs) {
        const listEl = document.getElementById('saved-docs-list');
        if (!listEl) return;

        const docs = Array.isArray(customDocs) ? customDocs : getSavedDocuments();
        const activeId = getActiveDocId();
        listEl.innerHTML = '';

        if (!docs.length) {
            const empty = document.createElement('p');
            empty.className = 'docs-empty-msg';
            empty.textContent = 'Sem documentos para listar :/';
            listEl.appendChild(empty);
            return;
        }

        docs.forEach(doc => {
            const item = document.createElement('div');
            item.className = 'saved-doc-item' + (doc.id === activeId ? ' active' : '');
            item.setAttribute('role', 'button');
            item.setAttribute('tabindex', '0');

            const titleSpan = document.createElement('span');
            titleSpan.className = 'saved-doc-title';
            titleSpan.textContent = doc.title || 'Documento';

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'saved-doc-del';
            delBtn.title = 'Remover da lista';
            delBtn.textContent = '×';
            delBtn.addEventListener('click', e => deleteSavedDocument(doc.id, e));

            item.addEventListener('click', () => openSavedDocument(doc.id));
            item.addEventListener('keydown', e => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openSavedDocument(doc.id);
                }
            });

            item.append(titleSpan, delBtn);
            listEl.appendChild(item);
        });
    }

    function openDrawer() {
        const drawer = document.getElementById('docs-drawer');
        const backdrop = document.getElementById('docs-backdrop');
        if (!drawer || !backdrop) return;

        upsertCurrentDocument(false);
        renderDocumentsList();
        updateAccountFooter();
        drawer.classList.add('open');
        backdrop.classList.add('open');

        if (typeof window.CalishNuvem?.syncNow === 'function') {
            window.CalishNuvem.syncNow().catch(() => {});
        }
    }

    function closeDrawer() {
        const drawer = document.getElementById('docs-drawer');
        const backdrop = document.getElementById('docs-backdrop');
        if (!drawer || !backdrop) return;

        drawer.classList.remove('open');
        backdrop.classList.remove('open');
    }

    function injectUI() {
        if (!document.body || document.getElementById('docs-menu-btn')) return;

        const menuBtn = document.createElement('button');
        menuBtn.id = 'docs-menu-btn';
        menuBtn.className = 'docs-menu-btn no-print';
        menuBtn.type = 'button';
        menuBtn.setAttribute('aria-label', 'Abrir documentos salvos');
        menuBtn.textContent = '☰';

        const backdrop = document.createElement('div');
        backdrop.id = 'docs-backdrop';
        backdrop.className = 'docs-backdrop no-print';

        const drawer = document.createElement('aside');
        drawer.id = 'docs-drawer';
        drawer.className = 'docs-drawer no-print';
        drawer.setAttribute('aria-label', 'Documentos salvos');

        drawer.innerHTML = `
            <div class="docs-drawer-header">
                <span class="docs-drawer-title">Documentos salvos:</span>
                <button type="button" id="docs-new-btn" class="docs-new-btn" title="Salvar atual em JSON e criar novo">+</button>
            </div>
            <div id="saved-docs-list" class="saved-docs-list"></div>
        `;

        const cloudCta = document.createElement('div');
        cloudCta.id = 'docs-cloud-cta';
        cloudCta.className = 'docs-cloud-cta';
        drawer.appendChild(cloudCta);

        document.body.append(menuBtn, backdrop, drawer);

        updateAccountFooter();

        menuBtn.addEventListener('click', e => {
            e.stopPropagation();
            if (drawer.classList.contains('open')) {
                closeDrawer();
            } else {
                openDrawer();
            }
        });

        backdrop.addEventListener('click', closeDrawer);
        document.getElementById('docs-new-btn')?.addEventListener('click', createNewDocument);

        const existingHtml = localStorage.getItem('cales_documento_html');
        if (existingHtml && existingHtml.trim()) {
            syncDocumentHtml(existingHtml, false);
        } else {
            renderDocumentsList();
        }
    }

    window.renderizarListaDocumentos = renderDocumentsList;
    window.atualizarRodapeContaDocs = updateAccountFooter;
    window.obterDocumentosLocais = getSavedDocuments;
    window.salvarDocumentosLocais = setSavedDocuments;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectUI);
    } else {
        injectUI();
    }
})();
