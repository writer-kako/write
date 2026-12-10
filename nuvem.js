import {
    getFirestore,
    collection,
    doc,
    setDoc,
    getDocs,
    deleteDoc,
    query,
    orderBy
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const authApi = window.CalishAuth;
const db = authApi?.app ? getFirestore(authApi.app) : getFirestore();
let currentUser = authApi?.getUser?.() || null;
let saveTimer = null;

function docsRef(uid) {
    return collection(db, 'users', uid, 'docs');
}

async function saveDoc(docPayload) {
    const activeUser = currentUser || window.CalishAuth?.getUser?.() || null;
    if (!activeUser || !docPayload || !docPayload.contentHtml) return null;

    const id = String(docPayload.id || `doc_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const data = {
        ...docPayload,
        id,
        uid: activeUser.uid,
        syncedAt: new Date().toISOString()
    };

    await setDoc(doc(docsRef(activeUser.uid), id), data, { merge: true });
    return data;
}

function scheduleSaveDoc(docPayload, delay = 1000) {
    const activeUser = currentUser || window.CalishAuth?.getUser?.() || null;
    if (!activeUser || !docPayload) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        saveDoc(docPayload).catch(err => console.warn('[Nuvem]', err.message));
    }, delay);
}

async function listDocs() {
    const activeUser = currentUser || window.CalishAuth?.getUser?.() || null;
    if (!activeUser) return [];
    const q = query(docsRef(activeUser.uid), orderBy('savedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

async function removeDoc(docId) {
    const activeUser = currentUser || window.CalishAuth?.getUser?.() || null;
    if (!activeUser || !docId) return;
    await deleteDoc(doc(docsRef(activeUser.uid), docId));
}

async function syncNow() {
    const activeUser = currentUser || window.CalishAuth?.getUser?.() || null;
    if (!activeUser) return [];

    const remoteDocs = await listDocs();
    const localDocs = typeof window.obterDocumentosLocais === 'function'
        ? window.obterDocumentosLocais()
        : [];

    const mergedMap = new Map();

    localDocs.forEach(item => {
        if (item?.id) mergedMap.set(item.id, item);
    });

    for (const remote of remoteDocs) {
        const local = mergedMap.get(remote.id);
        const remoteTime = Date.parse(remote.savedAt || remote.syncedAt || 0) || 0;
        const localTime = Date.parse(local?.savedAt || local?.syncedAt || 0) || 0;

        if (!local || remoteTime >= localTime) {
            mergedMap.set(remote.id, remote);
        } else if (local.contentHtml) {
            await saveDoc(local).catch(() => {});
        }
    }

    const mergedList = Array.from(mergedMap.values()).sort((a, b) => {
        const timeA = Date.parse(a.savedAt || a.syncedAt || 0) || 0;
        const timeB = Date.parse(b.savedAt || b.syncedAt || 0) || 0;
        return timeB - timeA;
    });

    if (typeof window.salvarDocumentosLocais === 'function') {
        window.salvarDocumentosLocais(mergedList);
    }
    if (typeof window.renderizarListaDocumentos === 'function') {
        window.renderizarListaDocumentos(mergedList);
    }

    return mergedList;
}

function hookEditorSync() {
    const originalSync = window.sincronizarDocumentoAtualNaLista;
    if (typeof originalSync !== 'function' || originalSync.__nuvemHooked) return;

    const wrapped = function (html, downloadJson = false) {
        const payload = originalSync.apply(this, arguments);
        const activeUser = currentUser || window.CalishAuth?.getUser?.() || null;
        if (payload && activeUser) {
            if (downloadJson) {
                saveDoc(payload).catch(err => console.warn('[Nuvem]', err.message));
            } else {
                scheduleSaveDoc(payload);
            }
        }
        return payload;
    };

    wrapped.__nuvemHooked = true;
    window.sincronizarDocumentoAtualNaLista = wrapped;
}

window.CalishNuvem = {
    saveDoc,
    listDocs,
    removeDoc,
    syncNow
};

function init() {
    hookEditorSync();
    window.CalishAuth?.onAuthChange(user => {
        currentUser = user || null;
        if (currentUser) {
            syncNow().catch(err => console.warn('[Nuvem]', err.message));
        }
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
