import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';
export type AccentColor = 'emerald' | 'blue' | 'indigo' | 'amber';

const STORAGE_KEY = 'splitnest-theme';
const ACCENT_STORAGE_KEY = 'splitnest-accent';

export const ACCENT_OPTIONS: { id: AccentColor; label: string; swatch: string }[] = [
  { id: 'emerald', label: 'Emerald', swatch: '#10b981' },
  { id: 'blue', label: 'Blue', swatch: '#3b82f6' },
  { id: 'indigo', label: 'Indigo', swatch: '#6366f1' },
  { id: 'amber', label: 'Amber', swatch: '#f59e0b' }
];

export function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark';
}

export function getInitialAccent(): AccentColor {
  if (typeof window === 'undefined') return 'emerald';
  const saved = window.localStorage.getItem(ACCENT_STORAGE_KEY);
  if (saved === 'emerald' || saved === 'blue' || saved === 'indigo' || saved === 'amber') return saved;
  return 'emerald';
}

export function applyTheme(theme: ThemeMode, accent: AccentColor = 'emerald') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.setAttribute('data-accent', accent);
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#121417' : '#f4f6f8');
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme);
  const [accent, setAccentState] = useState<AccentColor>(getInitialAccent);

  useEffect(() => {
    applyTheme(theme, accent);
    window.localStorage.setItem(STORAGE_KEY, theme);
    window.localStorage.setItem(ACCENT_STORAGE_KEY, accent);
  }, [theme, accent]);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, setTheme: setThemeState, toggleTheme, accent, setAccent: setAccentState };
}
