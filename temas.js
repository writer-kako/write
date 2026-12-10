const AVAILABLE_THEMES = [
    'light',
    'dark',
    'dracula',
    'parchment',
    'forest',
    'midnight',
    'mono',
    'bordo',
    'lavender',
    'vanilla',
    'ocean',
    'rose',
    'sakura',
    'coffee',
    'obsidian',
    'cobalt',
    'sage',
    'sunset',
    'copper',
    'slate'
];

const LIGHT_THEMES = new Set([
    'light',
    'parchment',
    'mono',
    'lavender',
    'vanilla',
    'rose',
    'sakura',
    'sage'
]);

function getThemePreference() {
    const savedTheme = localStorage.getItem('cales_theme');
    if (savedTheme && AVAILABLE_THEMES.includes(savedTheme)) {
        return savedTheme;
    }
    return 'auto';
}

function setThemePreference(mode) {
    if (mode === 'auto') {
        localStorage.removeItem('cales_theme');
    } else if (AVAILABLE_THEMES.includes(mode)) {
        localStorage.setItem('cales_theme', mode);
    }
    syncBrowserTheme();
}

function syncBrowserTheme() {
    const pref = getThemePreference();
    const root = document.documentElement;

    if (pref === 'auto') {
        root.removeAttribute('data-theme');
        root.style.colorScheme = 'light dark';
        return;
    }

    root.dataset.theme = pref;
    root.style.colorScheme = LIGHT_THEMES.has(pref) ? 'light' : 'dark';
}

syncBrowserTheme();
window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', syncBrowserTheme);


