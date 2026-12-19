import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { chatApi, myUserId, subscribeChat } from './chatApi';

/** Mensajes sin leer (para el globito en el encabezado). Se actualiza al instante cuando te escriben. */
const listeners = new Set<() => void>();
export function refreshUnreadChats() { listeners.forEach((l) => l()); }

export function useUnreadChats(): number {
  const [n, setN] = useState(0);
  const load = useCallback(() => { chatApi.unread().then(setN).catch(() => undefined); }, []);
  useFocusEffect(load);
  useEffect(() => {
    listeners.add(load);
    const app = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    let off = () => undefined as void;
    let alive = true;
    void myUserId().then((uid) => { if (uid && alive) off = subscribeChat('unread', `recipient_id=eq.${uid}`, uid, () => setN((x) => x + 1)); });
    return () => { alive = false; listeners.delete(load); app.remove(); off(); };
  }, [load]);
  return n;
}
