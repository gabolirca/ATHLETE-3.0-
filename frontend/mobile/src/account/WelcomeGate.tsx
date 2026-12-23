import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import LoginScreen from '../../app/account/login';
import { AthleteDrawLoader } from '@/components/Loading';
import { useOptionalAccount } from '@/account/AccountProvider';
import { colors, themed } from '@/theme/colors';

const SKIP_KEY = 'athlete3.welcome.skipped.v1';

/**
 * Pantalla inicial: ATHLETE abre en el inicio de sesión (como Mundo Fit), pero la cuenta es opcional: se puede
 * "Continuar sin cuenta" y ese teléfono ya no pregunta. Al cerrar sesión vuelve a aparecer.
 * Sin internet se conserva la sesión guardada, así que no bloquea a quien ya entró.
 */
export function WelcomeGate({ children }: { children: ReactNode }) {
  const account = useOptionalAccount();
  const [skipped, setSkipped] = useState<boolean | null>(null);
  const status = account?.auth?.status;

  useEffect(() => { void SecureStore.getItemAsync(SKIP_KEY).then((v) => setSkipped((cur) => cur ?? v === '1')).catch(() => setSkipped((cur) => cur ?? false)); }, []);
  useEffect(() => {
    if (status !== 'signed_in') return;
    setSkipped(false);
    void SecureStore.deleteItemAsync(SKIP_KEY).catch(() => undefined);
  }, [status]);

  if (!account?.available || status === 'signed_in') return <>{children}</>;
  if (skipped === null || account.auth === null) return <View testID="welcome-loading" style={s.loading}><AthleteDrawLoader/></View>;
  if (skipped) return <>{children}</>;
  return <LoginScreen embedded onSkip={() => { setSkipped(true); void SecureStore.setItemAsync(SKIP_KEY, '1').catch(() => undefined); }}/>;
}

const s = themed(() => StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.black },
}));
