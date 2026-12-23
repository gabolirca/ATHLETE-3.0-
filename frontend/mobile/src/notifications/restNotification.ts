import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

/**
 * Aviso de fin de descanso con el sonido propio de ATHLETE: dos discos de hierro chocando (assets/sounds/discos.wav).
 * Solo local (sin servidor ni token push).
 * - Con la pantalla apagada o la app en segundo plano: notificación con sonido y vibración.
 * - Con la app abierta: solo el sonido (el temporizador ya está en pantalla, no hace falta el banner).
 *   Antes en primer plano no sonaba nada: solo una vibración corta que se perdía en el gym.
 */
/** Sonido propio (declarado en app.json → expo-notifications → sounds). */
export const APP_SOUND = 'discos.wav';
/**
 * Android fija el sonido al CREAR el canal y ya no se puede cambiar: por eso los canales llevan versión.
 * Si algún día cambia el sonido, sube la versión (descanso-v3, avisos-v3) para que se creen de nuevo.
 */
export const ANDROID_CHANNEL = 'descanso-v2';
/** Canal de los avisos push en Android (el servidor manda channelId 'avisos'; ver ensurePushChannel). */
export const PUSH_CHANNEL = 'avisos';
const REST_KIND = 'rest-end';

let scheduledId: string | null = null;
let permission: 'unknown' | 'granted' | 'denied' = 'unknown';
let handlerSet = false;
let channelReady = false;

/**
 * Qué hacer con una notificación que llega con la app abierta: el fin de descanso solo suena (el temporizador ya está
 * en pantalla); un aviso push (mensaje, rutina, cita) se muestra como banner; lo demás, nada.
 */
export function foregroundBehavior(data: Record<string, unknown> | undefined) {
  if (data?.kind === 'open-workout') return { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
  const rest = data?.kind === REST_KIND;
  return { shouldShowBanner: !rest, shouldShowList: !rest, shouldPlaySound: true, shouldSetBadge: false };
}

export function installNotificationHandler() { setHandler(); }

/** Android 8+: el sonido lo fija el canal. Crea el canal de avisos. */
export async function ensurePushChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    // ATHLETE aún no tiene instalaciones en Android, así que el canal 'avisos' nace ya con el sonido de los discos.
    await Notifications.setNotificationChannelAsync(PUSH_CHANNEL, {
      name: 'Avisos de ATHLETE', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 250, 120, 250], sound: APP_SOUND,
    });
  } catch { /* sin canal: Android usa el de por defecto */ }
}

/**
 * Al abrir la app (con o sin cuenta): manejador de primer plano y canales listos, para que cualquier aviso que llegue
 * (aunque todavía no se haya registrado el teléfono en esta apertura) suene.
 */
export async function setupAppNotifications(): Promise<void> {
  setHandler();
  await Promise.all([ensurePushChannel(), ensureChannel()]);
}

function setHandler() {
  if (handlerSet) return;
  handlerSet = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => foregroundBehavior(n.request.content.data as Record<string, unknown> | undefined),
    });
  } catch { /* sin módulo nativo (pruebas): no pasa nada */ }
}

/** Android 8+: el sonido va en el canal, no en la notificación. */
async function ensureChannel() {
  if (channelReady || Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
      name: 'Fin del descanso',
      importance: Notifications.AndroidImportance.HIGH,
      sound: APP_SOUND,
      vibrationPattern: [0, 300, 150, 300],
    });
    channelReady = true;
  } catch { /* sin canal: Android usa el sonido por defecto */ }
}

async function ensurePermission(): Promise<boolean> {
  if (permission !== 'unknown') return permission === 'granted';
  try {
    const current = await Notifications.getPermissionsAsync();
    const status = current.granted ? current : await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    permission = status.granted ? 'granted' : 'denied';
  } catch { permission = 'denied'; }
  return permission === 'granted';
}

export async function scheduleRestEnd(endAt: number, label: string): Promise<void> {
  setHandler();
  await cancelRestEnd();
  if (!(await ensurePermission())) return;
  await ensureChannel();
  const seconds = Math.round((endAt - Date.now()) / 1000);
  if (seconds < 2) return;
  try {
    scheduledId = await Notifications.scheduleNotificationAsync({
      content: { title: '¡A darle! Se acabó el descanso', body: label || 'Siguiente serie', sound: APP_SOUND, data: { kind: REST_KIND } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false, channelId: ANDROID_CHANNEL },
    });
  } catch { scheduledId = null; }
}

export async function cancelRestEnd(): Promise<void> {
  const id = scheduledId;
  scheduledId = null;
  if (!id) return;
  try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* ya se mostró o no existe */ }
}

/** Solo para pruebas. */
export function _resetRestNotificationForTesting() { scheduledId = null; permission = 'unknown'; handlerSet = false; channelReady = false; }
