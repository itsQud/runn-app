// Theme selection is device-local and applies to public and signed-in screens alike.
export const THEMES = ['runn', 'dark', 'christmas', 'minimal', 'ocean', 'forest'] as const;
export type Theme = (typeof THEMES)[number];

const KEY = 'runn-theme';
const DEFAULT_THEME: Theme = 'dark';

export function storedTheme(): Theme {
  try {
    const value = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return (THEMES as readonly string[]).includes(value ?? '') ? (value as Theme) : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101712' : '#10251c');
}

export function applyStoredTheme() {
  apply(storedTheme());
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Still let the active page switch when the browser disallows storage.
  }
  apply(theme);
  window.dispatchEvent(new Event('runn-theme'));
}
