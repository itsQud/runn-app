// Colour themes. The choice is kept on this device (localStorage) and applied to <html data-theme>.
// The landing page and sign-in always show the default Runn theme (see useBrandTheme).
import { useEffect } from 'react';

export const THEMES = ['runn', 'dark', 'christmas', 'minimal', 'ocean', 'forest'] as const;
export type Theme = (typeof THEMES)[number];

const KEY = 'runn-theme';

export function storedTheme(): Theme {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
  return (THEMES as readonly string[]).includes(v ?? '') ? (v as Theme) : 'runn';
}

function apply(theme: Theme) {
  const html = document.documentElement;
  if (theme === 'runn') delete html.dataset.theme;
  else html.dataset.theme = theme;
}

/** Applies the saved theme (called once at start-up, before the first paint). */
export function applyStoredTheme() {
  apply(storedTheme());
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  apply(theme);
  window.dispatchEvent(new Event('runn-theme'));
}

/** Landing page and sign-in: show the brand colours while mounted, then go back to the saved theme. */
export function useBrandTheme() {
  useEffect(() => {
    apply('runn');
    return () => apply(storedTheme());
  }, []);
}
