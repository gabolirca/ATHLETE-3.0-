import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { PRIVACY_URL } from '@/account/deleteAccount';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { GreekFigure } from '@/greek/GreekFigure';
import { PLAN_NAME, PRICES, sourceLabel, useFullVersion, type PlanTier } from '@/plan/fullVersion';
import { COMPARE, PLAN_CONTENT, TIERS, yearlySaving } from '@/plan/planContent';
import { rememberClaim } from '@/plan/planMoment';
import { buy, confirmWithServer, isTestStore, loadStore, manage, purchasesAvailable, restore, type Offer, type Owned, type PaidTier, type Period } from '@/purchases/purchases';
import { colors, themed } from '@/theme/colors';
import { display, displayBold } from '@/theme/fonts';

/** Condiciones estándar de Apple: su tienda pide enlazarlas donde se vende una suscripción. */
const APPLE_TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const money = (n: number) => `$${n.toLocaleString('es-MX')}`;
const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
const PERIOD: Record<Period, string> = { month: 'mensual', year: 'anual' };
const toneOf = (t: PlanTier) => (t === 'olimpico' ? colors.amber : t === 'pro' ? colors.blue : colors.secondary);
const rank = (t: PlanTier | null | undefined) => (t ? TIERS.indexOf(t) : 0);

/** Los tres planes, cuál tienes, la prueba de 7 días y la suscripción (App Store / Google Play). */
export default function PlanScreen() {
  const router = useRouter();
  const plan = useFullVersion();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // A un socio de gimnasio no se le ofrece comprar: ya tiene todo.
  const included = plan.full && plan.source !== 'store_subscription' && plan.source !== 'trial';
  const canBuy = purchasesAvailable() && !included && !plan.loading;
  const [chosen, setPeriod] = useState<Period | null>(null);
  const [picked, setPicked] = useState<PlanTier | null>(null);
  const [store, setStore] = useState<{ offers: Offer[]; owned: Owned | null } | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const uid = plan.uid;
  const owned = store?.owned ?? null;
  const period: Period = chosen ?? owned?.period ?? 'month';

  const loadPrices = useCallback(async () => {
    if (!canBuy || !uid) { setStore(null); return; }
    try { setStore(await loadStore(uid)); } catch { setStore({ offers: [], owned: null }); }
  }, [canBuy, uid]);
  useEffect(() => { void loadPrices(); }, [loadPrices]);

  /** La tienda ya cobró: el servidor lo revisa y se refresca el plan en toda la app. */
  async function activate() {
    const tier = await confirmWithServer();
    await Promise.all([plan.refresh(), loadPrices()]);
    if (tier) setPicked(tier);
    setMsg({ ok: true, text: tier ? `¡Listo! Tu plan ${PLAN_NAME[tier]} está activo.` : 'Recibimos tu pago. Tu plan se activa en unos minutos.' });
  }
  async function act(id: string, job: (uid: string) => Promise<void>) {
    if (!uid) { router.push('/account/login'); return; }
    setWorking(id); setMsg(null);
    try { await job(uid); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo completar. Intenta de nuevo.' }); }
    finally { setWorking(null); }
  }
  const subscribe = (offer: Offer, later: boolean) => act('buy', async (u) => {
    if (!(await buy(u, offer, later))) return;
    if (!later || !owned) { await activate(); return; }
    await Promise.all([confirmWithServer().then(() => plan.refresh()), loadPrices()]);
    setMsg({ ok: true, text: `Listo. Sigues con ${PLAN_NAME[owned.tier]}${owned.endsAt ? ` hasta el ${fmt(owned.endsAt)}` : ''} y después pasas a ${PLAN_NAME[offer.tier]} ${PERIOD[offer.period]}.` });
  });
  // La cancelación siempre la hace la persona en su cuenta de Apple o Google.
  const manageOrExplain = () => { if (isTestStore()) setMsg({ ok: true, text: 'En la tienda de prueba no se cancela: el plan se vence solo. En la app publicada, aquí se abre tu cuenta de Apple o Google.' }); else void act('manage', manage); };
  const restorePurchases = () => act('restore', async (u) => {
    if (await restore(u)) await activate();
    else setMsg({ ok: false, text: 'No encontramos una suscripción activa en tu cuenta de la tienda.' });
  });

  // Pagó y el servidor todavía no lo tiene (se cayó la red, por ejemplo): se revisa solo, una vez por visita.
  const pending = Boolean(owned) && !plan.loading && plan.source !== 'store_subscription' && rank(plan.tier) < rank(owned?.tier);
  const checked = useRef(false);
  const latest = useRef(activate);
  latest.current = activate;
  useEffect(() => { if (pending && !working && !checked.current) { checked.current = true; void latest.current(); } }, [pending, working]);

  async function trial() {
    if (!plan.signedIn) { rememberClaim(); router.push('/account/login'); return; }
    setWorking('trial'); setMsg(null);
    try { await plan.startTrial(); setPicked('olimpico'); setMsg({ ok: true, text: '¡Listo! Tienes 7 días con todo ATHLETE.' }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo activar la prueba.' }); }
    finally { setWorking(null); }
  }

  // Abre en el plan que pagas; si no pagas ninguno, en Pro (o en Olímpico si ya lo tienes por tu gimnasio o la prueba).
  const tier: PlanTier = picked ?? owned?.tier ?? (plan.tier === 'free' ? 'pro' : plan.tier);
  const content = PLAN_CONTENT[tier];
  const tone = toneOf(tier);
  const mine = !plan.loading && plan.tier === tier;
  const find = (p: Period) => store?.offers.find((o) => o.tier === tier && o.period === p);
  const offer = find(period);
  const list = tier === 'free' ? null : PRICES[tier];
  const saving = list ? yearlySaving(find('month')?.amount ?? list.month, find('year')?.amount ?? list.year) : null;
  const canTry = !plan.loading && !plan.full && !plan.trialUsed && !owned;

  // Qué botón va: suscribirse, subir, bajar, cambiar de mensual a anual, o nada si ya lo tienes.
  const up = rank(tier) > rank(owned?.tier);
  const down = Boolean(owned) && tier !== 'free' && rank(tier) < rank(owned?.tier);
  const same = owned?.tier === tier;
  const scheduled = down && owned?.next === tier;
  const change = canBuy && tier !== 'free' && !scheduled && (!uid || offer) && (!same || (owned?.period && owned.period !== period));
  const label = !uid ? 'Entra para suscribirte' : !owned ? `Suscribirme a ${content.name}` : same ? `Cambiar a pago ${PERIOD[period]}` : `Cambiar a ${content.name}`;
  const until = owned?.endsAt ? ` hasta el ${fmt(owned.endsAt)}` : ' hasta que termine lo que ya pagaste';
  const note = !canBuy || !owned ? null
    : tier === 'free' ? `Para volver a Gratis, cancela tu suscripción. Sigues con ${PLAN_NAME[owned.tier]}${until} y no se borra nada.`
    : scheduled ? `Ya tienes ${content.name} contratado para cuando termine ${PLAN_NAME[owned.tier]}.`
    : same && !change ? 'Para cambiar de plan, elige otro arriba.'
    : up ? 'El cambio entra al momento. Tu tienda te muestra el total antes de cobrar.'
    : `Sigues con ${PLAN_NAME[owned.tier]}${same && owned.period ? ` ${PERIOD[owned.period]}` : ''}${until}. Después entra el cambio.`;

  const status = plan.loading ? null
    : owned && plan.source === 'store_subscription' ? `Tienes ${PLAN_NAME[owned.tier]}${owned.period ? ` ${PERIOD[owned.period]}` : ''}${owned.endsAt ? ` · ${owned.renews ? 'se renueva' : 'termina'} el ${fmt(owned.endsAt)}` : ''}`
    : plan.full ? `Tienes ${PLAN_NAME[plan.tier]} · ${sourceLabel(plan.source)}${plan.expiresAt ? ` · hasta el ${fmt(plan.expiresAt)}` : ''}`
    : plan.signedIn ? 'Tienes el plan gratuito' : 'Estás usando ATHLETE sin cuenta';

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <View style={s.top}>
      <Title>Tu plan</Title>
      {status ? <Text style={s.detail}>{status}</Text> : null}
    </View>

    {msg ? <View accessibilityRole="alert" style={[s.msg, { backgroundColor: msg.ok ? colors.greenSoft : colors.redSoft }]}>
      <Ionicons name={msg.ok ? 'checkmark-circle' : 'alert-circle'} size={20} color={msg.ok ? colors.green : colors.red}/>
      <Text style={s.msgText}>{msg.text}</Text>
    </View> : null}

    <View style={s.tabs}>
      {TIERS.map((t) => <Pressable key={t} accessibilityRole="button" accessibilityLabel={`Ver plan ${PLAN_CONTENT[t].name}`} accessibilityState={{ selected: tier === t }} onPress={() => setPicked(t)} style={[s.tab, tier === t && { backgroundColor: colors.surfaceRaised, borderColor: toneOf(t) }]}>
        <Text style={[s.tabText, tier === t && { color: colors.text }]}>{PLAN_CONTENT[t].name}</Text>
      </Pressable>)}
    </View>

    <View style={[s.hero, { borderColor: tone }]}>
      <View style={s.heroTop}>
        <View style={s.heroText}>
          {mine ? <Text style={[s.mine, { color: tone, borderColor: tone }]}>TU PLAN</Text> : null}
          <Text style={[s.name, { color: tier === 'free' ? colors.text : tone }]}>{content.name}</Text>
          <Text style={s.line}>{content.line}</Text>
          {list && !included ? <View style={s.priceBox}>
            <Text style={s.price}>{offer ? offer.price : money(period === 'month' ? list.month : list.year)}</Text>
            <Text style={s.detail}>{period === 'month' ? 'al mes' : 'al año'}</Text>
            {period === 'year' && saving && offer?.perMonth ? <Text style={s.detail}>Sale en {offer.perMonth} al mes</Text> : null}
          </View> : null}
        </View>
        <View style={s.figure}>
          <Svg width={210} height={210} style={s.glow}><Defs><RadialGradient id="g" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={tone} stopOpacity={0.38}/><Stop offset="1" stopColor={tone} stopOpacity={0}/></RadialGradient></Defs><Circle cx={105} cy={105} r={105} fill="url(#g)"/></Svg>
          <GreekFigure god={content.god} color={content.color} height={196} label={`Figura del plan ${content.name}`}/>
        </View>
      </View>

      {list && !included ? <View style={s.periods}>
        {(['month', 'year'] as const).map((p) => <Pressable key={p} accessibilityRole="button" accessibilityLabel={p === 'month' ? 'Pago mensual' : 'Pago anual'} accessibilityState={{ selected: period === p }} onPress={() => setPeriod(p)} style={[s.period, period === p && s.periodOn]}>
          <Text style={[s.periodText, period === p && { color: colors.text }]}>{p === 'month' ? 'Mensual' : 'Anual'}</Text>
          {p === 'year' && saving ? <Text style={s.save}>−{saving} %</Text> : null}
        </Pressable>)}
      </View> : null}

      <View style={s.items}>{content.items.map(({ icon, text }) => <View key={text} style={s.item}>
        <View style={s.itemIcon}><Ionicons name={icon} size={18} color={tone}/></View><Text style={s.itemText}>{text}</Text>
      </View>)}</View>

      {change ? <ActionButton secondary={down} loading={working === 'buy'} disabled={working !== null} onPress={() => { if (!uid) router.push('/account/login'); else if (offer) void subscribe(offer, Boolean(owned) && !up); }}>{label}</ActionButton> : null}
      {canBuy && owned && (same || tier === 'free') ? <ActionButton secondary disabled={working !== null} onPress={manageOrExplain}>{tier === 'free' ? 'Cancelar mi suscripción' : 'Administrar o cancelar'}</ActionButton> : null}
      {note ? <Text style={s.small}>{note}</Text> : null}
      {canTry && tier !== 'free' ? <>
        <ActionButton secondary={Boolean(change)} loading={working === 'trial'} disabled={working !== null} onPress={() => void trial()}>{plan.signedIn ? 'Probar 7 días gratis' : 'Crear cuenta y probar 7 días'}</ActionButton>
        <Text style={s.small}>La prueba abre todo Olímpico. Sin tarjeta y sin cobro al terminar.</Text>
      </> : null}
      {canBuy && isTestStore() ? <Text style={s.small}>Tienda de prueba: no se cobra nada y los precios salen en dólares.</Text> : null}
    </View>

    {!included && !plan.loading ? <Pressable accessibilityRole="button" onPress={() => router.push('/redeem-code' as never)} style={s.code}>
      <Ionicons name="gift-outline" size={20} color={colors.accentText}/><Text style={s.codeText}>Tengo un código de atleta</Text><Ionicons name="chevron-forward" size={18} color={colors.secondary}/>
    </Pressable> : null}

    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: compare }} onPress={() => setCompare((v) => !v)} style={s.compareHead}>
        <Text style={s.compareTitle}>Comparar los planes</Text><Ionicons name={compare ? 'chevron-up' : 'chevron-down'} size={20} color={colors.secondary}/>
      </Pressable>
      {compare ? <View style={s.table}>
        <View style={s.tr}><Text style={s.th}/>{TIERS.map((t) => <Text key={t} style={[s.td, s.tdHead, { color: toneOf(t) }]}>{PLAN_CONTENT[t].name}</Text>)}</View>
        {COMPARE.map(({ label, values }) => <View key={label} accessible accessibilityLabel={`${label}. ${values.map((v, i) => `${PLAN_CONTENT[TIERS[i]!].name}: ${v === true ? 'sí' : v === false ? 'no' : v}`).join(', ')}`} style={[s.tr, s.trLine]}>
          <Text style={s.th}>{label}</Text>
          {values.map((v, i) => <View key={i} style={s.tdBox}>{v === true ? <Ionicons name="checkmark-circle" size={18} color={toneOf(TIERS[i]!)}/> : <Text style={[s.td, v === false && { color: colors.muted }]}>{v === false ? '—' : v}</Text>}</View>)}
        </View>)}
      </View> : null}
    </View>

    {canBuy ? <View style={s.legal}>
      {uid && store && !store.offers.length ? <Link label="No se pudieron cargar los precios. Reintentar" onPress={() => void loadPrices()}/> : null}
      <Text style={s.small}>El cobro se hace a tu cuenta de {Platform.OS === 'ios' ? 'Apple' : 'Google Play'}. La suscripción se renueva sola cada mes o cada año hasta que la canceles; puedes hacerlo cuando quieras, al menos 24 horas antes de la renovación.</Text>
      <View style={s.links}>
        <Link label={working === 'restore' ? 'Buscando…' : 'Restaurar compras'} disabled={working !== null} onPress={() => void restorePurchases()}/>
        {Platform.OS === 'ios' ? <Link label="Términos de uso" onPress={() => void Linking.openURL(APPLE_TERMS_URL)}/> : null}
        <Link label="Aviso de privacidad" onPress={() => void Linking.openURL(PRIVACY_URL)}/>
      </View>
    </View> : !included && !plan.loading ? <Text style={s.small}>Precios en pesos mexicanos. Todavía no puedes suscribirte desde esta versión.</Text> : null}
  </Screen>;
}

function Link({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} hitSlop={6} onPress={onPress} style={s.link}><Text style={s.linkText}>{label}</Text></Pressable>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  top: { gap: 4 },
  detail: { color: colors.secondary, fontSize: 14, lineHeight: 19 },
  small: { color: colors.secondary, fontSize: 12, lineHeight: 17 },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14 },
  msgText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 6, padding: 5, borderRadius: 16, backgroundColor: colors.surface },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
  tabText: { color: colors.secondary, fontSize: 18, ...displayBold },
  hero: { gap: 16, padding: 18, borderRadius: 24, borderWidth: 1.5, backgroundColor: colors.surface, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', minHeight: 196 },
  heroText: { flex: 1, justifyContent: 'center', gap: 4 },
  figure: { width: 134, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', left: -38, top: -7 },
  mine: { alignSelf: 'flex-start', fontSize: 11, fontWeight: '800', borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 2, overflow: 'hidden' },
  name: { fontSize: 46, lineHeight: 48, ...display },
  line: { color: colors.text, fontSize: 15, lineHeight: 20 },
  priceBox: { marginTop: 10 },
  price: { color: colors.text, fontSize: 38, lineHeight: 41, ...display },
  periods: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: colors.black },
  period: { flex: 1, minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  periodOn: { backgroundColor: colors.surfaceRaised },
  periodText: { color: colors.secondary, fontSize: 15, fontWeight: '700' },
  save: { color: colors.green, backgroundColor: colors.greenSoft, fontSize: 12, fontWeight: '800', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' },
  items: { gap: 12 },
  item: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  itemIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  itemText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 20 },
  code: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderRadius: 16, backgroundColor: colors.surface },
  codeText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  compareHead: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  compareTitle: { color: colors.text, fontSize: 20, ...displayBold },
  table: { paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 46, gap: 4 },
  trLine: { borderTopWidth: 1, borderTopColor: colors.border },
  th: { flex: 1.35, color: colors.text, fontSize: 13, lineHeight: 17 },
  tdBox: { flex: 1, alignItems: 'center' },
  td: { color: colors.text, fontSize: 13, textAlign: 'center' },
  tdHead: { flex: 1, fontSize: 16, ...displayBold },
  legal: { gap: 10 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  link: { minHeight: 40, justifyContent: 'center' },
  linkText: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
}));
