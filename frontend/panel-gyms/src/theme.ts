import { useEffect, useState } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
const STORAGE_KEY = 'athlete.panel-gyms.theme';

const getMedia = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

export function readThemePref(): ThemePref {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && Boolean(getMedia()?.matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function useTheme(): [ThemePref, (next: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(readThemePref);

  useEffect(() => {
    applyTheme(pref);
    const media = getMedia();
    if (pref !== 'system' || !media) return;
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [pref]);

  const update = (next: ThemePref) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Sin almacenamiento disponible
    }
    setPref(next);
  };

  return [pref, update];
}

/** true si hoy se ve oscuro (incluye "Sistema"), para elegir el logo correcto. */
export function isDarkTheme(pref: ThemePref): boolean {
  return pref === 'dark' || (pref === 'system' && Boolean(getMedia()?.matches));
}
