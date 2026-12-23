import * as Notifications from 'expo-notifications';
import { ANDROID_CHANNEL, APP_SOUND } from './restNotification';

/** Kind del recordatorio: con la app abierta no se muestra ni suena (ya estás entrenando). */
export const OPEN_WORKOUT_KIND = 'open-workout';
export const REMIND_AFTER_MINUTES = 20;
let id: string | null = null;

/**
 * "¿Sigues entrenando?": si pasan 20 minutos desde tu última serie y no guardaste la sesión, avisa. Se reinicia con
 * cada serie y se cancela al finalizar. Es local (funciona sin internet) y solo si ya diste permiso de notificaciones.
 */
export async function remindOpenWorkout(sessionId: string): Promise<void> {
  try {
    await cancelOpenWorkoutReminder();
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    id = await Notifications.scheduleNotificationAsync({
      content: { title: '¿Sigues entrenando?', body: 'Tu sesión quedó abierta. Haz la siguiente serie o guárdala para que cuente en tu racha.', sound: APP_SOUND, data: { kind: OPEN_WORKOUT_KIND, url: `/workout/${sessionId}` } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: REMIND_AFTER_MINUTES * 60, repeats: false, channelId: ANDROID_CHANNEL },
    });
  } catch { id = null; }
}

export async function cancelOpenWorkoutReminder(): Promise<void> {
  try {
    if (id) { await Notifications.cancelScheduledNotificationAsync(id); id = null; return; }
    // La app se cerró y se volvió a abrir: se busca el que quedó programado.
    for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
      if ((n.content.data as { kind?: string } | null)?.kind === OPEN_WORKOUT_KIND) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  } catch { /* sin módulo nativo (pruebas) o ya se mostró */ }
}
