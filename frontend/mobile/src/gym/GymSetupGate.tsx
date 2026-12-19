import { useEffect, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { useOptionalAccount } from '@/account/AccountProvider';
import { colors, themed } from '@/theme/colors';
import { gymApi } from './gymApi';
import { gymPromptStorageKey, readGymSnapshot, writeGyms } from './offlineCache';

/** Pregunta una vez tras crear/usar cuenta ATHLETE; la membresía y solicitudes siempre se leen de las RPC. */
export function GymSetupGate({ children }: { children: ReactNode }) {
  const account = useOptionalAccount();
  const router = useRouter();
  const userId = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [state, setState] = useState<'prompt' | 'done'>('done');

  useEffect(() => {
    if (!userId) { setState('done'); return; }
    let alive = true;
    void (async () => {
      const dismissed = await SecureStore.getItemAsync(gymPromptStorageKey(userId)).catch(() => null);
      if (dismissed) { if (alive) setState('done'); return; }
      const cached = await readGymSnapshot(userId);
      if (cached?.gyms.some((g) => g.membership.state !== 'none')) { if (alive) setState('done'); return; }
      try {
        const memberships = await gymApi.myGyms();
        await writeGyms(userId, memberships);
        const hasGym = memberships.some((g) => g.membership.state !== 'none');
        if (hasGym) {
          await SecureStore.setItemAsync(gymPromptStorageKey(userId), '1').catch(() => undefined);
          if (alive) setState('done');
        } else if (alive) setState('prompt');
      } catch {
        // Una respuesta fallida no impide entrar en ATHLETE. Se conserva el estado previo si existe.
        if (alive) setState('done');
      }
    })();
    return () => { alive = false; };
  }, [userId]);

  async function dismiss() {
    if (userId) await SecureStore.setItemAsync(gymPromptStorageKey(userId), '1').catch(() => undefined);
    setState('done');
  }

  if (state === 'prompt') return <Screen>
    <Title>¿Tu gym está asociado?</Title>
    <Text style={s.copy}>Si tu gimnasio trabaja con ATHLETE, recepción puede vincular tu cuenta para mostrarte su marca y beneficios.</Text>
    <ActionButton onPress={() => { void dismiss().then(() => router.push('/gym' as never)); }}>Sí, buscar mi gym</ActionButton>
    <ActionButton secondary onPress={() => void dismiss()}>No, seguir con ATHLETE individual</ActionButton>
  </Screen>;
  return <>{children}</>;
}

const s = themed(() => StyleSheet.create({ copy: { color: colors.secondary, fontSize: 15, lineHeight: 22 } }));
