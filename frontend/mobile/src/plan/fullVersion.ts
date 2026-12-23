import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useOptionalAccount } from '@/account/AccountProvider';
import { call } from '@/account/rpc';

/**
 * Versión gratis contra completa. Un solo interruptor ("full") que el servidor prende por cualquiera de sus fuentes:
 * suscripción en la app (Apple/Google), membresía de un gimnasio asociado, cortesía del panel o prueba de 7 días.
 * Los límites de la versión gratis viven aquí para ajustarlos en un solo lugar.
 */
export const FREE_LIMITS = {
  /** Rutinas propias que puede tener la versión gratis. */
  routines: 3,
  /** Días de historial visibles (lo anterior no se borra). */
  historyDays: 30,
} as const;

export type EntitlementSource = 'store_subscription' | 'gym_membership' | 'courtesy' | 'trial';
export type Entitlement = { full: boolean; source: EntitlementSource | null; expiresAt: string | null; trialUsed: boolean };
export const FREE: Entitlement = { full: false, source: null, expiresAt: null, trialUsed: false };

const SOURCE_LABEL: Record<EntitlementSource, string> = {
  store_subscription: 'Suscripción',
  gym_membership: 'Incluida con tu membresía',
  courtesy: 'Cortesía de ATHLETE',
  trial: 'Prueba gratis',
};
export const sourceLabel = (s: EntitlementSource | null) => (s ? SOURCE_LABEL[s] : 'Versión gratis');

const cacheKey = (uid: string) => `athlete3.entitlement.${uid.replace(/[^a-zA-Z0-9]/g, '')}`;

/** Lo último que dijo el servidor, para no bloquear sin internet. Respeta la fecha de vencimiento. */
export function fromCache(raw: string | null, now = Date.now()): Entitlement | null {
  if (!raw) return null;
  try {
    const e = JSON.parse(raw) as Entitlement;
    if (e.full && e.expiresAt && Date.parse(e.expiresAt) <= now) return { ...e, full: false, source: null };
    return { full: Boolean(e.full), source: e.source ?? null, expiresAt: e.expiresAt ?? null, trialUsed: Boolean(e.trialUsed) };
  } catch { return null; }
}

/** Las pestañas siguen montadas: al activarse la prueba en una pantalla, las demás se enteran sin reiniciar la app. */
type Listener = (uid: string, e: Entitlement) => void;
const listeners = new Set<Listener>();
const announce = (uid: string, e: Entitlement) => listeners.forEach((l) => l(uid, e));

/** Estado de la versión completa de la cuenta con sesión (sin cuenta: versión gratis). */
export function useFullVersion() {
  const account = useOptionalAccount();
  const uid = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [state, setState] = useState<Entitlement>(FREE);
  // De qué cuenta es lo que se muestra: al entrar o cambiar de cuenta se considera "cargando" hasta tener lo suyo.
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const current = useRef(uid);
  current.current = uid;
  const owner = useRef<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    const l: Listener = (who, e) => { if (who === uid) { setState(e); setLoadedFor(uid); } };
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, [uid]);

  const refresh = useCallback(async () => {
    if (!uid) { owner.current = null; setState(FREE); setLoadedFor(null); return; }
    if (owner.current !== uid) { owner.current = uid; setState(FREE); } // nunca mostrar lo de otra cuenta
    const cached = fromCache(await SecureStore.getItemAsync(cacheKey(uid)).catch(() => null));
    if (cached && current.current === uid) setState(cached);
    try {
      const e = await call<Entitlement>('my_entitlement');
      if (current.current !== uid) return;
      announce(uid, e);
      await SecureStore.setItemAsync(cacheKey(uid), JSON.stringify(e)).catch(() => undefined);
    } catch { /* sin red: se queda lo guardado */ }
    if (current.current !== uid) return;
    setLoadedFor(uid);
  }, [uid]);

  useEffect(() => { void refresh(); }, [refresh]);

  const startTrial = useCallback(async () => {
    const e = await call<Entitlement>('start_trial', undefined, { INVALID_STATE: 'Ya usaste tu prueba gratis en esta cuenta.' });
    setState(e);
    if (uid) announce(uid, e);
    if (uid) await SecureStore.setItemAsync(cacheKey(uid), JSON.stringify(e)).catch(() => undefined);
    return e;
  }, [uid]);

  return { ...state, loading: loadedFor !== uid, signedIn: Boolean(uid), refresh, startTrial };
}

export function canCreateRoutine(full: boolean, ownCount: number): boolean {
  return full || ownCount < FREE_LIMITS.routines;
}

/** Fecha desde la que se muestra el historial en la versión gratis (null = todo). */
export function historyCutoff(full: boolean, now = new Date()): Date | null {
  return full ? null : new Date(now.getTime() - FREE_LIMITS.historyDays * 86_400_000);
}

/** Lo que no trae la versión gratis: explica y lleva a la pantalla de la versión completa. */
export function showLocked(what: string, canTry = false) {
  Alert.alert(what, canTry ? 'Pruébalo 7 días gratis, sin tarjeta.' : 'Esto viene en la versión completa de ATHLETE.', [
    { text: 'Ahora no', style: 'cancel' },
    { text: canTry ? 'Probar gratis' : 'Ver versión completa', onPress: () => router.push('/plan' as never) },
  ]);
}
