import { useCallback, useEffect, useState } from 'react';
import { syncBrowserColour } from './usePageField';

export type Theme = 'light' | 'dark' | 'system';
/** The order the header button steps through. */
export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
export const THEME_LABEL: Record<Theme, string> = { light: 'Light', dark: 'Dark', system: 'Auto' };

const KEY = 'cv-theme';
const DARK = '(prefers-color-scheme: dark)';
const isTheme = (v: unknown): v is Theme => v === 'light' || v === 'dark' || v === 'system';

function readStored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return isTheme(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

function apply(theme: Theme): void {
  const dark = theme === 'system' ? !!window.matchMedia?.(DARK).matches : theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  syncBrowserColour();
}

/**
 * Light / dark / system. Persists in localStorage['cv-theme']; a `?theme=`
 * URL param overrides it for this page view without being saved (used by
 * screenshots and design review links). `data-theme` on <html> always holds
 * the theme in effect, so the stylesheet needs one dark block.
 */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('theme');
    return isTheme(fromUrl) ? fromUrl : readStored();
  });

  useEffect(() => {
    apply(theme);
    if (theme !== 'system') return;
    const media = window.matchMedia?.(DARK);
    const follow = () => apply('system');
    media?.addEventListener('change', follow);
    return () => media?.removeEventListener('change', follow);
  }, [theme]);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem(KEY, t);
    } catch {
      /* private mode: the choice lasts for this page view */
    }
  }, []);

  return [theme, setTheme];
}
