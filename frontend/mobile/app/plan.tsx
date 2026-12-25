import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { FREE_LIMITS, PLAN_NAME, PRICES, PRO_MEALS_PER_DAY, sourceLabel, useFullVersion, type PlanTier } from '@/plan/fullVersion';
import { PRIVACY_URL } from '@/account/deleteAccount';
import { buy, confirmWithServer, isTestStore, loadStore, manage, purchasesAvailable, restore, type Offer, type PaidTier, type Period } from '@/purchases/purchases';
import { rememberClaim } from '@/plan/planMoment';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

const PLANS: ReadonlyArray<{ tier: PlanTier; items: readonly string[] }> = [
  { tier: 'free', items: [`Hasta ${FREE_LIMITS.routines} rutinas propias`, 'Ejercicios básicos del catálogo', `Historial de ${FREE_LIMITS.historyDays} días`, '1 programa híbrido de 3 días', 'Racha, niveles y récords', 'Tu forma griega y duelo'] },
  { tier: 'pro', items: ['Todo lo del plan gratuito', 'Todos los ejercicios', 'Todos los programas híbridos', 'Rutinas e historial sin límite', `Registro de ${PRO_MEALS_PER_DAY} comidas al día`] },
  { tier: 'olimpico', items: ['Todo lo de Pro', 'Comidas sin límite', 'Plan de comida con tus datos', 'Cargar el plan de tu nutriólogo', 'Foto de comida con IA'] },
];
/** Condiciones estándar de Apple: su tienda pide enlazarlas donde se vende una suscripción. */
const APPLE_TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const money = (n: number) => `$${n.toLocaleString('es-MX')}`;
const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** Los tres planes, cuál tienes, la prueba de 7 días y la suscripción (App Store / Google Play). */
export default function PlanScreen() {
  const router = useRouter();
  const plan = useFullVersion();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // A un socio de gimnasio no se le ofrece comprar: ya tiene todo.
  const included = plan.full && plan.source !== 'store_subscription' && plan.source !== 'trial';
  const canBuy = purchasesAvailable() && !included && !plan.loading;
  const [period, setPeriod] = useState<Period>('month');
  const [store, setStore] = useState<{ offers: Offer[]; owned: PaidTier | null } | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const uid = plan.uid;

  const loadPrices = useCallback(async () => {
    if (!canBuy || !uid) { setStore(null); return; }
    try { setStore(await loadStore(uid)); } catch { setStore({ offers: [], owned: null }); }
  }, [canBuy, uid]);
  useEffect(() => { void loadPrices(); }, [loadPrices]);

  /** La tienda ya cobró: el servidor lo revisa y se refresca el plan en toda la app. */
  async function activate() {
    const tier = await confirmWithServer();
    await Promise.all([plan.refresh(), loadPrices()]);
    setMsg({ ok: true, text: tier ? `¡Listo! Tu plan ${PLAN_NAME[tier]} está activo.` : 'Recibimos tu pago. Tu plan se activa en unos minutos.' });
  }
  async function act(id: string, job: (uid: string) => Promise<void>) {
    if (!uid) { router.push('/account/login'); return; }
    setWorking(id); setMsg(null);
    try { await job(uid); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo completar. Intenta de nuevo.' }); }
    finally { setWorking(null); }
  }
  const subscribe = (offer: Offer) => act(offer.tier, async (u) => { if (await buy(u, offer)) await activate(); });
  const restorePurchases = () => act('restore', async (u) => {
    if (await restore(u)) await activate();
    else setMsg({ ok: false, text: 'No encontramos una suscripción activa en tu cuenta de la tienda.' });
  });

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

    {canBuy && (!uid || store?.offers.length) ? <View style={s.periods}>
      {(['month', 'year'] as const).map((p) => <Pressable key={p} accessibilityRole="button" accessibilityState={{ selected: period === p }} onPress={() => setPeriod(p)} style={[s.period, period === p && s.periodOn]}><Text style={[s.periodText, period === p && s.periodTextOn]}>{p === 'month' ? 'Mensual' : 'Anual'}</Text></Pressable>)}
    </View> : null}
    {canBuy && isTestStore() ? <Text style={s.detail}>Tienda de prueba: no se cobra nada y los precios salen en dólares.</Text> : null}

    {PLANS.map(({ tier, items }) => {
      const mine = !plan.loading && plan.tier === tier;
      const tone = tier === 'olimpico' ? colors.amber : tier === 'pro' ? colors.blue : colors.secondary;
      const price = tier === 'free' ? null : PRICES[tier];
      const offer = store?.offers.find((o) => o.tier === tier && o.period === period);
      // No se ofrece lo que ya paga, ni Pro a quien paga Olímpico (lo baja desde su tienda).
      const sell = canBuy && price && store?.owned !== tier && store?.owned !== 'olimpico' && (!uid || offer);
      return <View key={tier} style={[s.card, mine && { borderColor: tone }]}>
        <View style={s.head}><Text style={[s.name, { color: tone }]}>{tier === 'free' ? 'Gratis' : PLAN_NAME[tier]}</Text>{mine ? <Text style={[s.mine, { color: tone, borderColor: tone }]}>TU PLAN</Text> : null}</View>
        {price && !included ? offer
          ? <Text style={s.price}>{offer.price} <Text style={s.per}>{period === 'month' ? 'al mes' : 'al año'}</Text></Text>
          : <Text style={s.price}>{money(price.month)} <Text style={s.per}>al mes, o {money(price.year)} al año</Text></Text> : null}
        {items.map((t) => <View key={t} style={s.item}><Ionicons name="checkmark" size={18} color={tone}/><Text style={s.itemText}>{t}</Text></View>)}
        {sell ? <ActionButton secondary={tier === 'pro'} loading={working === tier} disabled={working !== null} onPress={() => { if (!uid) router.push('/account/login'); else if (offer) void subscribe(offer); }}>{!uid ? 'Entra para suscribirte' : store?.owned === 'pro' ? 'Cambiar a Olímpico' : `Suscribirme a ${PLAN_NAME[tier]}`}</ActionButton> : null}
      </View>;
    })}
    {canBuy ? <>
      <Text style={s.detail}>El cobro se hace a tu cuenta de {Platform.OS === 'ios' ? 'Apple' : 'Google Play'}. La suscripción se renueva sola cada mes o cada año hasta que la canceles; puedes hacerlo cuando quieras, al menos 24 horas antes de la renovación.</Text>
      {uid && store && !store.offers.length ? <Pressable accessibilityRole="button" onPress={() => void loadPrices()}><Text style={s.link}>No se pudieron cargar los precios. Reintentar</Text></Pressable> : null}
      <Pressable accessibilityRole="button" disabled={working !== null} onPress={() => void restorePurchases()}><Text style={s.link}>{working === 'restore' ? 'Buscando…' : 'Restaurar compras'}</Text></Pressable>
      {store?.owned && !isTestStore() ? <Pressable accessibilityRole="button" onPress={() => void act('manage', manage)}><Text style={s.link}>Administrar o cancelar mi suscripción</Text></Pressable> : null}
      {Platform.OS === 'ios' ? <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(APPLE_TERMS_URL)}><Text style={s.link}>Términos de uso</Text></Pressable> : null}
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}><Text style={s.link}>Aviso de privacidad</Text></Pressable>
    </> : !included && !plan.loading ? <Text style={s.detail}>Precios en pesos mexicanos. Todavía no puedes suscribirte desde esta versión.</Text> : null}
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
  periods: { flexDirection: 'row', gap: 8 },
  period: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  periodOn: { borderColor: colors.blue },
  periodText: { color: colors.secondary, fontSize: 15, fontWeight: '700' },
  periodTextOn: { color: colors.text },
  link: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  msg: { fontSize: 14, fontWeight: '700' },
}));
