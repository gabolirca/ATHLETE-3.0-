import { SourcesLink } from '@/legal/SourcesLink';
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EMPTY_HEALTH, formatBirthDate, type HealthAnswers } from '@athlete/domain';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { useOptionalAccount } from '@/account/AccountProvider';
import { healthApi } from '@/health/healthApi';
import { HealthForm, checkHealth, cleanForSave } from '@/health/HealthForm';
import { markHealthDone } from '@/health/HealthPromptCard';
import { localDateOfDevice } from '@/lib/localDate';
import { colors, themed } from '@/theme/colors';
import { ScreenSkeleton } from '@/components/Loading';

/** Salud y lesiones (Ajustes): tu ficha para entrenar seguro (PAR-Q, molestias y condiciones). */
export default function HealthScreen() {
  const router = useRouter();
  const account = useOptionalAccount();
  const uid = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [a, setA] = useState<HealthAnswers>(EMPTY_HEALTH);
  const [birth, setBirth] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    healthApi.mine().then((h) => { if (h) { setA({ ...EMPTY_HEALTH, ...h.answers }); setBirth(formatBirthDate(h.birthDate)); } })
      .catch((e: Error) => setMsg({ ok: false, text: e.message })).finally(() => setLoading(false));
  }, []);

  async function save() {
    setMsg(null);
    const r = checkHealth(a, birth, localDateOfDevice(new Date()));
    if ('error' in r) { setMsg({ ok: false, text: r.error }); return; }
    setBusy(true);
    try { await healthApi.save(cleanForSave(a), r.birthDate); setMsg({ ok: true, text: 'Guardado.' }); if (uid) void markHealthDone(uid); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  }

  if (loading) return <Screen><ScreenSkeleton cards={3} label="Cargando tu ficha de salud"/></Screen>;
  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Salud y lesiones</Title>
    <View style={s.privacy}><Ionicons name="lock-closed" size={15} color={colors.secondary}/><Text style={s.detail}>Solo la ves tú. Sirve para avisarte qué cuidar al entrenar. No es un diagnóstico.</Text></View>
    <SourcesLink/>
    <HealthForm value={a} onChange={(v) => { setA(v); setMsg(null); }} birth={birth} onBirthChange={(t) => { setBirth(t); setMsg(null); }}/>
    {msg ? <Text accessibilityRole={msg.ok ? undefined : 'alert'} style={[s.msg, { color: msg.ok ? colors.green : colors.red }]}>{msg.ok ? '✓ ' : ''}{msg.text}</Text> : null}
    <ActionButton onPress={() => void save()} loading={busy}>Guardar</ActionButton>
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  privacy: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  detail: { color: colors.secondary, fontSize: 12, lineHeight: 17, flex: 1 },
  msg: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
}));
