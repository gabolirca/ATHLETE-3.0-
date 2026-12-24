import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { FREE_LIMITS, PLAN_NAME, PRICES, PRO_MEALS_PER_DAY, sourceLabel, useFullVersion, type PlanTier } from '@/plan/fullVersion';
import { rememberClaim } from '@/plan/planMoment';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

const PLANS: ReadonlyArray<{ tier: PlanTier; items: readonly string[] }> = [
  { tier: 'free', items: [`Hasta ${FREE_LIMITS.routines} rutinas propias`, 'Ejercicios básicos del catálogo', `Historial de ${FREE_LIMITS.historyDays} días`, '1 programa híbrido de 3 días', 'Racha, niveles y récords', 'Tu forma griega y duelo'] },
  { tier: 'pro', items: ['Todo lo del plan gratuito', 'Todos los ejercicios', 'Todos los programas híbridos', 'Rutinas e historial sin límite', `Registro de ${PRO_MEALS_PER_DAY} comidas al día`] },
  { tier: 'olimpico', items: ['Todo lo de Pro', 'Comidas sin límite', 'Plan de comida con tus datos', 'Cargar el plan de tu nutriólogo', 'Foto de comida con IA'] },
];
const money = (n: number) => `$${n.toLocaleString('es-MX')}`;
const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** Los tres planes, cuál tienes y la prueba de 7 días. La compra dentro de la app llega con RevenueCat. */
export default function PlanScreen() {
  const router = useRouter();
  const plan = useFullVersion();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // A un socio de gimnasio no se le ofrece comprar: ya tiene todo.
  const included = plan.full && plan.source !== 'store_subscription' && plan.source !== 'trial';

  async function trial() {
    if (!plan.signedIn) { rememberClaim(); router.push('/account/login'); return; }
    setBusy(true); setMsg(null);
    try { await plan.startTrial(); setMsg({ ok: true, text: '¡Listo! Tienes 7 días con todo ATHLETE.' }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo activar la prueba.' }); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Tu plan</Title>

    <View style={[s.status, plan.full && s.statusOn]}>
      <Ionicons name={plan.full ? 'checkmark-circle' : 'lock-open-outline'} size={22} color={plan.full ? colors.green : colors.blue}/>
      <View style={s.flex}>
        <Text style={s.statusTitle}>{plan.full ? `${PLAN_NAME[plan.tier]} · ${sourceLabel(plan.source)}` : plan.signedIn ? 'Tu plan gratuito está activo' : 'Estás usando ATHLETE sin cuenta'}</Text>
        <Text style={s.detail}>{plan.full ? (plan.expiresAt ? `Activo hasta el ${fmt(plan.expiresAt)}` : 'Activo') : plan.signedIn ? 'Entrena sin costo; desbloquea todo cuando quieras.' : 'Tu avance vive solo en este teléfono. Con una cuenta se respalda y puedes reclamar 7 días gratis.'}</Text>
      </View>
    </View>

    {msg ? <Text accessibilityRole="alert" style={[s.msg, { color: msg.ok ? colors.green : colors.red }]}>{msg.text}</Text> : null}
    {!plan.loading && !plan.full && !plan.trialUsed ? <>
      <ActionButton onPress={() => void trial()} loading={busy}>{plan.signedIn ? 'Probar 7 días gratis' : 'Crear cuenta y reclamar 7 días gratis'}</ActionButton>
      <Text style={s.detail}>Pruebas todo lo de Olímpico. Sin tarjeta y sin cobro al terminar: después sigues con tu plan gratuito y no se borra nada.</Text>
    </> : null}

    {PLANS.map(({ tier, items }) => {
      const mine = !plan.loading && plan.tier === tier;
      const tone = tier === 'olimpico' ? colors.amber : tier === 'pro' ? colors.blue : colors.secondary;
      const price = tier === 'free' ? null : PRICES[tier];
      return <View key={tier} style={[s.card, mine && { borderColor: tone }]}>
        <View style={s.head}><Text style={[s.name, { color: tone }]}>{tier === 'free' ? 'Gratis' : PLAN_NAME[tier]}</Text>{mine ? <Text style={[s.mine, { color: tone, borderColor: tone }]}>TU PLAN</Text> : null}</View>
        {price && !included ? <Text style={s.price}>{money(price.month)} <Text style={s.per}>al mes, o {money(price.year)} al año</Text></Text> : null}
        {items.map((t) => <View key={t} style={s.item}><Ionicons name="checkmark" size={18} color={tone}/><Text style={s.itemText}>{t}</Text></View>)}
      </View>;
    })}
    {!included ? <Text style={s.detail}>Precios en pesos mexicanos. Podrás suscribirte aquí cuando ATHLETE salga en App Store y Google Play.</Text> : null}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  flex: { flex: 1, gap: 2 },
  status: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  statusOn: { borderColor: colors.green },
  statusTitle: { color: colors.text, fontSize: 18, ...displayBold },
  detail: { color: colors.secondary, fontSize: 13, lineHeight: 18 },
  card: { gap: 9, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { fontSize: 26, lineHeight: 29, ...displayBold },
  mine: { fontSize: 11, fontWeight: '800', borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  price: { color: colors.text, fontSize: 28, lineHeight: 31, ...displayBold },
  per: { color: colors.secondary, fontSize: 16 },
  item: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  itemText: { color: colors.text, fontSize: 15, lineHeight: 20, flex: 1 },
  msg: { fontSize: 14, fontWeight: '700' },
}));
