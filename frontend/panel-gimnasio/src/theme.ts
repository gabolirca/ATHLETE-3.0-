import { useEffect, useState } from 'react';

/** Tema del panel: sigue al sistema, o claro / oscuro fijo. Se recuerda en este navegador. */
export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'athlete.gym.theme';
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function readPref(): ThemePref {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
}
export function applyTheme(pref: ThemePref) {
  const dark = pref === 'dark' || (pref === 'system' && Boolean(media()?.matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(readPref);
  useEffect(() => {
    applyTheme(pref);
    const m = media();
    if (pref !== 'system' || !m) return;
    const on = () => applyTheme('system');
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [pref]);
  return [pref, (p) => { try { localStorage.setItem(KEY, p); } catch { /* sin almacenamiento */ } setPref(p); }];
}
