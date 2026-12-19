import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { getCloud } from '@/account/cloud';
import { call } from '@/account/rpc';
import { PUSH_CHANNEL, ensurePushChannel, installNotificationHandler } from '@/notifications/restNotification';

/**
 * Notificaciones push (Expo Push). El teléfono se registra al entrar con cuenta (después de aceptar el aviso de
 * privacidad); los avisos los genera el servidor y la función `enviar-avisos` los manda.
 */
const TOKEN_KEY = 'athlete3.push.token';
export { PUSH_CHANNEL };

export type PushPermission = 'granted' | 'denied' | 'undetermined';


export async function pushPermission(): Promise<PushPermission> {
  try { const p = await Notifications.getPermissionsAsync(); return p.granted ? 'granted' : p.canAskAgain === false ? 'denied' : 'undetermined'; }
  catch { return 'denied'; }
}

/** Pide permiso (si aún se puede), obtiene el token del teléfono y lo liga a la cuenta. Devuelve el permiso final. */
export async function registerForPush(ask = true): Promise<PushPermission> {
  installNotificationHandler();
  await ensurePushChannel();
  let perm = await pushPermission();
  if (perm === 'undetermined' && ask) {
    try { perm = (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: true } })).granted ? 'granted' : 'denied'; }
    catch { perm = 'denied'; }
  }
  if (perm !== 'granted') return perm;
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return perm;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await call('register_push_token', { p_token: token, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  await SecureStore.setItemAsync(TOKEN_KEY, token).catch(() => undefined);
  return perm;
}

/** Al salir de la cuenta: este teléfono deja de recibir sus avisos. */
export async function unregisterPush(): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (!token) return;
  await call('unregister_push_token', { p_token: token }).catch(() => undefined);
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
}

/** "Despierta" el envío de los avisos pendientes . No falla nunca. */
export function kickPush(): void {
  const cloud = getCloud();
  if (!cloud) return;
  void cloud.supabase.functions.invoke('enviar-avisos', { body: {} }).catch(() => undefined);
}

/** Ajustes → Probar notificaciones. Devuelve un texto para mostrar. */
export async function sendTestPush(): Promise<{ ok: boolean; text: string }> {
  const perm = await registerForPush(true).catch(() => 'denied' as const);
  if (perm !== 'granted') return { ok: false, text: 'Las notificaciones están apagadas. Actívalas en los ajustes del teléfono para ATHLETE.' };
  const r = await call<{ devices: number }>('send_test_push');
  if (!r.devices) return { ok: false, text: 'Este teléfono aún no quedó registrado. Revisa tu conexión e intenta de nuevo.' };
  const cloud = getCloud();
  const sent = await cloud?.supabase.functions.invoke('enviar-avisos', { body: {} });
  if (sent?.error) return { ok: false, text: 'El servidor todavía no envía avisos (falta publicar la función enviar-avisos).' };
  return { ok: true, text: 'Enviada: te debe llegar en unos segundos.' };
}
