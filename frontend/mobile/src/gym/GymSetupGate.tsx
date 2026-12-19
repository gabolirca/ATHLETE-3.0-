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

const key = (userId: string) => `athlete3.gym-prompt.${userId.replace(/[^a-zA-Z0-9]/g, '')}`;

/** Pregunta una vez tras crear/usar cuenta ATHLETE; la membresía y solicitudes siempre se leen de las RPC. */
export function GymSetupGate({ children }: { children: ReactNode }) {
  const account = useOptionalAccount();
  const router = useRouter();
  const userId = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [state, setState] = useState<'checking' | 'prompt' | 'done'>('checking');

  useEffect(() => {
    if (!userId) { setState('done'); return; }
    let alive = true;
    setState('checking');
    void (async () => {
      const dismissed = await SecureStore.getItemAsync(key(userId)).catch(() => null);
      if (dismissed) { if (alive) setState('done'); return; }
      try {
        const memberships = await gymApi.myGyms();
        const hasGym = memberships.some((g) => g.membership.state !== 'none');
        if (hasGym) {
          await SecureStore.setItemAsync(key(userId), '1').catch(() => undefined);
          if (alive) setState('done');
        } else if (alive) setState('prompt');
      } catch {
        if (alive) setState('done');
      }
    })();
    return () => { alive = false; };
  }, [userId]);

  async function dismiss() {
    if (userId) await SecureStore.setItemAsync(key(userId), '1').catch(() => undefined);
    setState('done');
  }

  if (state === 'checking') return <Screen><Title>Preparando ATHLETE…</Title></Screen>;
  if (state === 'prompt') return <Screen>
    <Title>¿Tu gym está asociado?</Title>
    <Text style={s.copy}>Si tu gimnasio trabaja con ATHLETE, recepción puede vincular tu cuenta para mostrarte su marca y beneficios.</Text>
    <ActionButton onPress={() => { void dismiss().then(() => router.push('/gym' as never)); }}>Sí, buscar mi gym</ActionButton>
    <ActionButton secondary onPress={() => void dismiss()}>No, seguir con ATHLETE individual</ActionButton>
  </Screen>;
  return <>{children}</>;
}

const s = themed(() => StyleSheet.create({ copy: { color: colors.secondary, fontSize: 15, lineHeight: 22 } }));
