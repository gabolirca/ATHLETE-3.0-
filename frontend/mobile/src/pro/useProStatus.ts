import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { fetchProStatus, type ProStatus } from './proApi';

/**
 * Roles de la cuenta (coach, nutriólogo, recepción, dueño). Se vuelven a leer cada vez que la pantalla toma el foco
 * y cada vez que la app regresa al frente, así un cambio hecho en recepción se ve en cuanto la persona vuelve a la app.
 * El último valor se guarda en memoria para que las pantallas no "parpadeen" al montarse.
 */
let last: ProStatus | null = null;
const listeners = new Set<(s: ProStatus | null) => void>();
let inflight: Promise<void> | null = null;

export function refreshProStatus(): Promise<void> {
  inflight ??= fetchProStatus()
    .then((s) => { last = s; listeners.forEach((l) => l(s)); })
    .catch(() => undefined)
    .finally(() => { inflight = null; });
  return inflight;
}

export function useProStatus(): ProStatus | null {
  const [status, setStatus] = useState<ProStatus | null>(last);
  useEffect(() => {
    listeners.add(setStatus);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void refreshProStatus(); });
    return () => { listeners.delete(setStatus); sub.remove(); };
  }, []);
  useFocusEffect(useCallback(() => { void refreshProStatus(); }, []));
  return status;
}

export function isProfessional(s: ProStatus | null): boolean {
  return Boolean(s && (s.isCoach || s.isNutritionist || s.isOwner));
}
