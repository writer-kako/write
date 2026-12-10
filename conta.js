import {
    updateProfile,
    sendEmailVerification,
    sendPasswordResetEmail,
    deleteUser
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    deleteDoc
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const authApi = window.CalishAuth;
const auth = authApi?.auth;
const db = authApi?.app ? getFirestore(authApi.app) : null;

const DEFAULT_AVATAR = 'https://i.postimg.cc/Kj7ntTW0/Picsart-26-12-09-01-53-36-447.jpg';

function getLocalAvatarKey(uid) {
    return `cales_avatar_${uid}`;
}

function getLocalAvatar(uid) {
    if (!uid) return DEFAULT_AVATAR;
    try {
        return localStorage.getItem(getLocalAvatarKey(uid)) || DEFAULT_AVATAR;
    } catch {
        return DEFAULT_AVATAR;
    }
}

function setLocalAvatar(uid, src) {
    if (!uid) return;
    try {
        if (!src || src === DEFAULT_AVATAR) {
            localStorage.removeItem(getLocalAvatarKey(uid));
        } else {
            localStorage.setItem(getLocalAvatarKey(uid), src);
        }
    } catch {}
}

function setAccStatus(msg, isError = false) {
    const el = document.getElementById('acc-status');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isError ? '#ef4444' : 'var(--text-muted)';
}

function compressImageToDataUrl(file, maxSize = 220) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * scale));
                const h = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', 0.8));
            };
            img.onerror = reject;
            img.src = reader.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function loadAccountData(user) {
    if (!user) {
        window.location.href = 'login.html';
        return;
    }

    const avatarPreview = document.getElementById('acc-avatar-preview');
    const photoUrlInput = document.getElementById('acc-photo-url');
    const nameInput = document.getElementById('acc-name');
    const displayNameInput = document.getElementById('acc-display-name');
    const bioInput = document.getElementById('acc-bio');
    const emailSpan = document.getElementById('acc-email');
    const verifiedSpan = document.getElementById('acc-verified');
    const providerSpan = document.getElementById('acc-provider');
    const verifyBtn = document.getElementById('acc-verify-btn');
    const resetPassBtn = document.getElementById('acc-reset-pass-btn');

    const providerId = user.providerData?.[0]?.providerId || 'password';
    const isGoogle = providerId === 'google.com';

    if (emailSpan) emailSpan.textContent = user.email || '—';
    if (verifiedSpan) verifiedSpan.textContent = user.emailVerified ? 'Verificado' : 'Não verificado';
    if (providerSpan) providerSpan.textContent = isGoogle ? 'Google' : 'E-mail e senha';

    if (verifyBtn) {
        verifyBtn.style.display = !user.emailVerified && !isGoogle ? 'block' : 'none';
    }
    if (resetPassBtn) {
        resetPassBtn.style.display = isGoogle ? 'none' : 'block';
    }

    let profileData = {};
    if (db) {
        try {
            const snap = await getDoc(doc(db, 'users', user.uid));
            if (snap.exists()) profileData = snap.data();
        } catch {}
    }

    const localAvatar = getLocalAvatar(user.uid);
    if (avatarPreview) avatarPreview.src = localAvatar;
    if (photoUrlInput) photoUrlInput.value = /^https?:\/\//i.test(localAvatar) ? localAvatar : '';
    if (nameInput) nameInput.value = profileData.nome || user.displayName || '';
    if (displayNameInput) displayNameInput.value = profileData.displayName || user.displayName || '';
    if (bioInput) bioInput.value = profileData.bio || '';
}

function bindAccountEvents() {
    const avatarPreview = document.getElementById('acc-avatar-preview');
    const photoFileInput = document.getElementById('acc-photo-file');
    const photoUrlInput = document.getElementById('acc-photo-url');
    const nameInput = document.getElementById('acc-name');
    const displayNameInput = document.getElementById('acc-display-name');
    const bioInput = document.getElementById('acc-bio');

    let pendingLocalAvatar = null;

    avatarPreview?.addEventListener('error', () => {
        avatarPreview.src = DEFAULT_AVATAR;
    });

    photoFileInput?.addEventListener('change', async () => {
        const file = photoFileInput.files?.[0];
        if (!file) return;
        try {
            pendingLocalAvatar = await compressImageToDataUrl(file);
            if (avatarPreview) avatarPreview.src = pendingLocalAvatar;
            if (photoUrlInput) photoUrlInput.value = '';
            setAccStatus('Foto carregada apenas neste aparelho. Clique em "Salvar alterações".');
        } catch {
            setAccStatus('Não foi possível ler essa imagem.', true);
        }
    });

    photoUrlInput?.addEventListener('input', () => {
        const url = photoUrlInput.value.trim();
        pendingLocalAvatar = /^https?:\/\//i.test(url) ? url : null;
        if (avatarPreview) {
            avatarPreview.src = pendingLocalAvatar || DEFAULT_AVATAR;
        }
    });

    document.getElementById('acc-save-btn')?.addEventListener('click', async () => {
        const user = auth?.currentUser;
        if (!user) return;

        const nome = (nameInput?.value || '').trim();
        const displayName = (displayNameInput?.value || '').trim();
        const bio = (bioInput?.value || '').trim();
        const photoUrl = (photoUrlInput?.value || '').trim();

        if (!displayName) {
            setAccStatus('O nome de display não pode ficar vazio.', true);
            return;
        }

        setAccStatus('Salvando alterações...');

        try {
            const avatarToSave =
                pendingLocalAvatar || (/^https?:\/\//i.test(photoUrl) ? photoUrl : DEFAULT_AVATAR);
            setLocalAvatar(user.uid, avatarToSave);
            pendingLocalAvatar = null;
            if (avatarPreview) avatarPreview.src = avatarToSave;

            await updateProfile(user, { displayName });

            if (db) {
                await setDoc(
                    doc(db, 'users', user.uid),
                    {
                        uid: user.uid,
                        nome,
                        displayName,
                        bio,
                        email: user.email || '',
                        updatedAt: new Date().toISOString()
                    },
                    { merge: true }
                );
            }

            if (typeof window.atualizarRodapeContaDocs === 'function') {
                window.atualizarRodapeContaDocs(user);
            }

            setAccStatus('Perfil atualizado com sucesso.');
        } catch {
            setAccStatus('Não foi possível salvar as alterações agora.', true);
        }
    });

    document.getElementById('acc-verify-btn')?.addEventListener('click', async () => {
        const user = auth?.currentUser;
        if (!user) return;
        try {
            await sendEmailVerification(user);
            setAccStatus('E-mail de verificação reenviado.');
        } catch {
            setAccStatus('Não foi possível reenviar agora. Tente em alguns instantes.', true);
        }
    });

    document.getElementById('acc-reset-pass-btn')?.addEventListener('click', async () => {
        const user = auth?.currentUser;
        if (!user?.email) return;
        try {
            await sendPasswordResetEmail(auth, user.email);
            setAccStatus('Enviamos o link para redefinir sua senha para ' + user.email + '.');
        } catch {
            setAccStatus('Não foi possível enviar o e-mail de redefinição agora.', true);
        }
    });

    document.getElementById('acc-logout-btn')?.addEventListener('click', async () => {
        try {
            await authApi?.logout?.();
            window.location.href = 'login.html';
        } catch {
            setAccStatus('Erro ao sair da conta.', true);
        }
    });

    document.getElementById('acc-delete-btn')?.addEventListener('click', async () => {
        const user = auth?.currentUser;
        if (!user) return;
        if (!confirm('Tem certeza que deseja excluir sua conta permanentemente?')) return;

        try {
            setLocalAvatar(user.uid, null);
            if (db) {
                await deleteDoc(doc(db, 'users', user.uid)).catch(() => {});
            }
            await deleteUser(user);
            window.location.href = 'index.html';
        } catch (err) {
            if (err?.code === 'auth/requires-recent-login') {
                setAccStatus('Por segurança, saia e entre novamente antes de excluir a conta.', true);
            } else {
                setAccStatus('Não foi possível excluir a conta agora.', true);
            }
        }
    });
}

document.addEventListener('DOMContentLoaded', () => {
    bindAccountEvents();
    let initialized = false;
    if (authApi?.onAuthChange) {
        authApi.onAuthChange(user => {
            if (!initialized) {
                initialized = true;
                loadAccountData(user);
            }
        });
    } else {
        auth?.onAuthStateChanged(user => {
            if (!initialized) {
                initialized = true;
                loadAccountData(user);
            }
        });
    }
});
