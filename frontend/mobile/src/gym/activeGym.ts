import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

/**
 * El gimnasio con el que trabaja la app ahora (ATHLETE puede tener varios). Las funciones del gym
 * mandan su id como p_gym_id (ver src/pro/proApi.ts). Sin gym activo, la base usa los gyms del usuario.
 */
const KEY = 'athlete3.gym.active';
let current: string | null = null;
let loaded = false;
const listeners = new Set<(id: string | null) => void>();

export function getActiveGymId(): string | null { return current; }

export async function loadActiveGymId(): Promise<string | null> {
  if (loaded) return current;
  loaded = true;
  try { current = (await SecureStore.getItemAsync(KEY)) || null; } catch { current = null; }
  listeners.forEach((l) => l(current));
  return current;
}

export async function setActiveGymId(id: string | null): Promise<void> {
  loaded = true;
  if (id === current) return;
  current = id;
  listeners.forEach((l) => l(id));
  try { if (id) await SecureStore.setItemAsync(KEY, id); else await SecureStore.deleteItemAsync(KEY); } catch { /* best effort */ }
}

export function useActiveGymId(): string | null {
  const [id, setId] = useState(current);
  useEffect(() => {
    listeners.add(setId);
    void loadActiveGymId();
    return () => { listeners.delete(setId); };
  }, []);
  return id;
}

/** Solo para pruebas. */
export function _resetActiveGym() { current = null; loaded = false; }
