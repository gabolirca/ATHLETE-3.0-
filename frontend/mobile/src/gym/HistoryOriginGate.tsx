import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { PRIVACY_VERSION } from '@/account/PrivacyGate';
import { useOptionalAccount } from '@/account/AccountProvider';
import { colors, themed } from '@/theme/colors';
import { gymApi, type GymApi, type HistoryOrigin } from './gymApi';
import { setHistoryStartDate } from './historyVisibility';

export function HistoryOriginGate({ children, api = gymApi }: { children: ReactNode; api?: GymApi }) {
  const account = useOptionalAccount();
  const userId = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [origin, setOrigin] = useState<HistoryOrigin | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    setError('');
    try { const value = await api.historyOrigin(); setHistoryStartDate(value.startDate); setOrigin(value); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos revisar tu historial.'); }
  }

  useEffect(() => {
    if (!userId) { setOrigin({ needsChoice: false, startDate: null }); setHistoryStartDate(null); return; }
    let alive = true;
    setOrigin(null);
    setError('');
    void api.historyOrigin().then((value) => { if (alive) { setHistoryStartDate(value.startDate); setOrigin(value); } })
      .catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : 'No pudimos revisar tu historial.'); });
    return () => { alive = false; };
  }, [api, userId]);

  async function choose(choice: 'import' | 'fresh') {
    setBusy(true); setError('');
    try { const value = await api.chooseHistory(choice, PRIVACY_VERSION); setHistoryStartDate(value.startDate); setOrigin(value); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar tu decisión.'); }
    finally { setBusy(false); }
  }

  if (error) return <Screen><Title>No pudimos revisar tu historial</Title><Text style={s.body}>{error}</Text><ActionButton onPress={() => void refresh()}>Reintentar</ActionButton></Screen>;
  if (!origin) return <Screen><Title>Revisando tu cuenta…</Title></Screen>;
  if (origin.needsChoice) return <Screen>
    <Title>Tu historial de Mundo Fit</Title>
    <Text style={s.body}>Encontramos entrenamientos de Mundo Fit asociados con esta cuenta. Tú decides si quieres verlos en ATHLETE. Los datos del gimnasio, como membresía, chat, citas y planes, no se transfieren.</Text>
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <ActionButton loading={busy} onPress={() => void choose('import')}>Traer mi historial</ActionButton>
    <ActionButton secondary loading={busy} onPress={() => void choose('fresh')}>Empezar de cero</ActionButton>
  </Screen>;
  return <>{children}</>;
}

const s = themed(() => StyleSheet.create({ body: { color: colors.secondary, fontSize: 15, lineHeight: 23 }, error: { color: colors.red, fontSize: 13 } }));
