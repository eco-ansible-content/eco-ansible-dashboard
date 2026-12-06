import { useEffect, useState } from 'react';
export function readPreference(key: string) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}
export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export function usePreferences(mode: string) {
  const requested = new URL(location.href).searchParams.get('details');
  const [layout, setLayout] = useState<'list' | 'tiles'>(() =>
    requested === 'inline' || requested === 'floating' || readPreference('eco-layout') === 'tiles'
      ? 'tiles'
      : 'list',
  );
  const [display, setDisplay] = useState<'floating' | 'inline'>(
    requested === 'inline' ? 'inline' : 'floating',
  );
  const [theme, setTheme] = useState(
    () =>
      readPreference('eco-theme') ||
      (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('pf-v6-theme-dark', theme === 'dark');
  }, [theme]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)'),
      change = (e: MediaQueryListEvent) => {
        if (!readPreference('eco-theme')) setTheme(e.matches ? 'dark' : 'light');
      };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.layout = mode === 'issues' ? 'list' : layout;
    document.documentElement.dataset.detailsDisplay = display;
  }, [mode, layout, display]);
  return {
    layout,
    display,
    theme,
    toggleLayout: () => {
      const next = layout === 'list' ? 'tiles' : 'list';
      setLayout(next);
      savePreference('eco-layout', next);
    },
    toggleTheme: () => {
      const next = theme === 'dark' ? 'light' : 'dark';
      setTheme(next);
      savePreference('eco-theme', next);
    },
    setDisplay: (next: 'floating' | 'inline') => {
      setDisplay(next);
      const url = new URL(location.href);
      url.searchParams.set('details', next);
      history.replaceState(null, '', url);
    },
  };
}
