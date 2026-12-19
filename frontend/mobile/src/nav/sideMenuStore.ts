import { useEffect, useState } from 'react';

/** Abre y cierra el menú lateral desde cualquier pantalla (el avatar del encabezado o deslizar desde el borde). */
let open = false;
const listeners = new Set<(v: boolean) => void>();
const set = (v: boolean) => { if (v === open) return; open = v; listeners.forEach((l) => l(v)); };

export const openSideMenu = () => set(true);
export const closeSideMenu = () => set(false);
export const isSideMenuOpen = () => open;

export function useSideMenuOpen(): boolean {
  const [v, setV] = useState(open);
  useEffect(() => { listeners.add(setV); return () => { listeners.delete(setV); }; }, []);
  return v;
}
