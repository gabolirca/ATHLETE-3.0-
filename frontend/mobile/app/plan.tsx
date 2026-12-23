import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { FREE_LIMITS, sourceLabel, useFullVersion } from '@/plan/fullVersion';
import { rememberClaim } from '@/plan/planMoment';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

const FREE_ITEMS = [
  `Hasta ${FREE_LIMITS.routines} rutinas propias`,
  'Ejercicios básicos del catálogo',
  'Rutinas de la biblioteca ATHLETE',
  `Historial de los últimos ${FREE_LIMITS.historyDays} días`,
  'Progreso, racha y sesión libre',
];
const FULL_ITEMS = [
  'Rutinas propias ilimitadas',
  'Todo el catálogo de ejercicios',
  'Historial y récords completos',
  'Nutrición: plan que calcula la app, cargar tu plan y comida por foto',
  'Modo híbrido completo',
];

const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** Versión completa: qué trae, el estado de la cuenta y cómo obtenerla (prueba de 7 días; la suscripción, al publicar). */
export default function PlanScreen() {
  const router = useRouter();
  const plan = useFullVersion();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function trial() {
    if (!plan.signedIn) { rememberClaim(); router.push('/account/login'); return; }
    setBusy(true); setMsg(null);
    try { await plan.startTrial(); setMsg({ ok: true, text: '¡Listo! Tienes 7 días de la versión completa.' }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo activar la prueba.' }); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Versión completa</Title>

    <View style={[s.status, plan.full && s.statusOn]}>
      <Ionicons name={plan.full ? 'checkmark-circle' : 'lock-open-outline'} size={22} color={plan.full ? colors.green : colors.blue}/>
      <View style={s.flex}>
        <Text style={s.statusTitle}>{plan.full ? sourceLabel(plan.source) : plan.signedIn ? 'Tu plan gratuito está activo' : 'Estás usando ATHLETE sin cuenta'}</Text>
        <Text style={s.detail}>{plan.full ? (plan.expiresAt ? `Activa hasta el ${fmt(plan.expiresAt)}` : 'Activa') : plan.signedIn ? 'Entrena sin costo; desbloquea todo cuando quieras.' : 'Tu avance vive solo en este teléfono. Con una cuenta se respalda y puedes reclamar 7 días gratis.'}</Text>
      </View>
    </View>

    <View style={s.card}>
      <Text style={s.heading}>GRATIS</Text>
      {FREE_ITEMS.map((t) => <View key={t} style={s.item}><Ionicons name="checkmark" size={18} color={colors.secondary}/><Text style={s.itemText}>{t}</Text></View>)}
    </View>
    <View style={[s.card, s.cardFull]}>
      <Text style={[s.heading, { color: colors.blue }]}>COMPLETA</Text>
      {FULL_ITEMS.map((t) => <View key={t} style={s.item}><Ionicons name="star" size={16} color={colors.blue}/><Text style={s.itemText}>{t}</Text></View>)}
    </View>

    {msg ? <Text accessibilityRole="alert" style={[s.msg, { color: msg.ok ? colors.green : colors.red }]}>{msg.text}</Text> : null}
    {!plan.full && !plan.trialUsed ? <ActionButton onPress={() => void trial()} loading={busy}>{plan.signedIn ? 'Probar 7 días gratis' : 'Crear cuenta y reclamar 7 días gratis'}</ActionButton> : null}
    {!plan.full && !plan.trialUsed ? <Text style={s.detail}>Sin tarjeta y sin cobro al terminar. Después sigues con tu plan gratuito y no se borra nada.</Text> : null}
    {!plan.full ? <Text style={s.detail}>La suscripción dentro de la app estará disponible al publicar ATHLETE en App Store y Google Play.</Text> : null}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  flex: { flex: 1, gap: 2 },
  status: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  statusOn: { borderColor: colors.green },
  statusTitle: { color: colors.text, fontSize: 18, ...displayBold },
  detail: { color: colors.secondary, fontSize: 12, lineHeight: 17 },
  card: { gap: 8, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardFull: { borderColor: colors.blue, backgroundColor: colors.accentSoft },
  heading: { color: colors.secondary, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  item: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  itemText: { color: colors.text, fontSize: 14, lineHeight: 20, flex: 1 },
  msg: { fontSize: 13, fontWeight: '700' },
}));
