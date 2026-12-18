import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useOptionalAccount } from '@/account/AccountProvider';
import { registerForPush } from './push';

/** Con cuenta y aviso aceptado: registra el teléfono y, al tocar un aviso, abre la pantalla que indica. */
export function PushRegistrar() {
  const account = useOptionalAccount();
  const userId = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;

  useEffect(() => {
    if (!userId) return;
    void registerForPush(true).catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      const url = r?.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) setTimeout(() => router.push(url as never), 50);
    };
    let sub: { remove: () => void } | null = null;
    try {
      sub = Notifications.addNotificationResponseReceivedListener(open);
      void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    } catch { /* sin módulo nativo (pruebas) */ }
    return () => sub?.remove();
  }, []);
  return null;
}
