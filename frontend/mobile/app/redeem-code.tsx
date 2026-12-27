import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppState, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { Eyebrow, Title } from '@/components/Typography';
import { call } from '@/account/rpc';
import { cleanCode } from '@/plan/codes';
import { PLAN_NAME, sourceLabel, useFullVersion } from '@/plan/fullVersion';
import { giftTime, redeemUrl, type Gift } from '@/purchases/gift';
import { confirmWithServer, isTestStore, purchasesAvailable, syncStore, type Offer, type Owned } from '@/purchases/purchases';
import { colors, themed } from '@/theme/colors';
import { display, displayBold } from '@/theme/fonts';

type Redeemed = { code: string; by: string | null; gift?: Gift | null };
type Active = { owned: Owned; offers: Offer[]; confirmed: boolean };
const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Código de un atleta: guarda quién te invitó y, si el código trae regalo, lleva a canjearlo en la App Store.
 * La app nunca abre funciones por el código (Apple 3.1.1): el plan se activa solo si la tienda confirma la oferta.
 */
export default function RedeemCodeScreen() {
  const router = useRouter();
  const plan = useFullVersion();
  const { uid, refresh } = plan;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Redeemed | null>(null);
  const [sent, setSent] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const checking = useRef(false);

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function redeem() {
    if (busy) return;
    if (code.length < 3) { setError('Escribe el código completo.'); return; }
    setBusy(true); setError('');
    try {
      setDone(await call<Redeemed>('redeem_referral_code', { p_code: code }, {
        NOT_FOUND: 'Ese código no existe o ya venció. Revisa que esté bien escrito.',
        VALIDATION_FAILED: 'Tu cuenta ya tiene guardado otro código.',
        RATE_LIMITED: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar. Intenta de nuevo.');
    } finally { setBusy(false); }
  }

  /** Pregunta a la tienda si ya se canjeó; el plan lo decide el servidor. */
  const check = useCallback(async () => {
    if (!uid || checking.current) return;
    checking.current = true; setBusy(true); setError('');
    try {
      const { owned, offers } = await syncStore(uid);
      if (!owned) { setError('Todavía no vemos tu regalo. Si ya lo canjeaste, espera un momento y toca "Ya lo canjeé".'); return; }
      const tier = await confirmWithServer();
      await refresh();
      setActive({ owned, offers, confirmed: tier !== null });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos revisar tu regalo. Intenta de nuevo.');
    } finally { checking.current = false; setBusy(false); }
  }, [uid, refresh]);

  // Vuelve de la App Store: se revisa solo.
  useEffect(() => {
    if (!sent || active) return;
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void check(); });
    return () => sub.remove();
  }, [sent, active, check]);

  async function openStore() {
    if (!done) return;
    setError(''); setSent(true);
    try { await Linking.openURL(redeemUrl(done.code)); }
    catch { setError('No se pudo abrir la App Store. Intenta de nuevo.'); }
  }

  const gift = done?.gift && giftTime(done.gift.period) ? done.gift : null;
  const has = plan.full && plan.source !== 'trial';
  const canRedeem = Platform.OS === 'ios' && purchasesAvailable() && !isTestStore();

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={leave} hitSlop={12}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <View><Eyebrow>CÓDIGO DE ATLETA</Eyebrow><Title>{active ? 'Tu regalo está activo' : gift ? 'Tienes un regalo' : done ? '¡Listo!' : 'Escribe tu código'}</Title></View>

    {!uid ? <Card><Text style={s.copy}>Entra a tu cuenta para guardar tu código y recibir tu regalo.</Text>
      <ActionButton onPress={() => router.push('/account/login' as never)}>Crear cuenta o entrar</ActionButton></Card>

    : active ? <ActiveGift active={active} by={done?.by ?? null} onDone={leave} onPlan={() => router.replace('/plan' as never)}/>

    : !done ? <Card>
      <Text style={s.copy}>Si un atleta o tu coach te compartió su código, escríbelo aquí. Guardamos quién te invitó y, si trae un regalo, te decimos cómo activarlo.</Text>
      <TextInput accessibilityLabel="Código" defaultValue={code} onChangeText={(v) => { setCode(cleanCode(v)); setError(''); }} placeholder="Tu código"
        placeholderTextColor={colors.secondary} autoCapitalize="characters" autoCorrect={false} maxLength={24} style={s.input} returnKeyType="done" onSubmitEditing={() => void redeem()}/>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <ActionButton loading={busy} disabled={!code} onPress={() => void redeem()}>Continuar</ActionButton>
    </Card>

    : <Card accent={gift && !has ? colors.amber : colors.green}>
      {gift && !has ? <View style={s.gift}>
        <Ionicons name="gift" size={40} color={colors.amber}/>
        <Text style={s.giftTime}>{giftTime(gift.period)}</Text>
        <Text style={s.giftPlan}>de {PLAN_NAME[gift.plan]} gratis</Text>
      </View> : null}
      <Text style={s.copy}>Te invitó <Text style={s.strong}>{done.by ?? done.code}</Text>.{gift ? '' : ' Ya quedó guardado en tu cuenta.'}</Text>
      {!gift ? <ActionButton onPress={leave}>Listo</ActionButton>
      : has ? <><Text style={s.copy}>Ya tienes {PLAN_NAME[plan.tier]} ({sourceLabel(plan.source).toLowerCase()}), así que no necesitas activar este regalo.</Text><ActionButton onPress={leave}>Entendido</ActionButton></>
      : !canRedeem ? <><Text style={s.copy}>{Platform.OS === 'ios' ? 'Para activarlo necesitas la versión más reciente de ATHLETE en la App Store.' : 'Por ahora este regalo solo se puede activar en iPhone.'} Tu código ya quedó guardado.</Text><ActionButton onPress={leave}>Entendido</ActionButton></>
      : <>
        <Text style={s.copy}>Se activa en la App Store con tu código <Text style={s.strong}>{done.code}</Text>. Apple te muestra las condiciones antes de confirmar. Después regresa aquí.</Text>
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
        <ActionButton secondary={sent} disabled={busy} onPress={() => void openStore()}>{sent ? 'Abrir la App Store otra vez' : 'Activar mi regalo'}</ActionButton>
        {sent ? <ActionButton loading={busy} onPress={() => void check()}>Ya lo canjeé</ActionButton> : null}
      </>}
    </Card>}
  </Screen>;
}

function ActiveGift({ active: { owned, offers, confirmed }, by, onDone, onPlan }: { active: Active; by: string | null; onDone: () => void; onPlan: () => void }) {
  const price = offers.find((o) => o.tier === owned.tier && o.period === owned.period)?.price;
  const after = owned.renews
    ? `Después se renueva${price ? ` por ${price} ${owned.period === 'year' ? 'al año' : 'al mes'}` : ' al precio normal'}, salvo que canceles antes.`
    : 'Al terminar vuelves al plan gratuito. No se cobra nada y no se borra lo que registraste.';
  return <Card accent={colors.green}>
    <View style={s.gift}>
      <Ionicons name="checkmark-circle" size={44} color={colors.green}/>
      <Text style={s.giftTime}>{PLAN_NAME[owned.tier]}</Text>
      {owned.endsAt ? <Text style={s.giftPlan}>hasta el {fmt(owned.endsAt)}</Text> : null}
    </View>
    {by ? <Text style={s.copy}>Te invitó <Text style={s.strong}>{by}</Text>.</Text> : null}
    <Text style={s.copy}>{after}</Text>
    {!confirmed ? <Text style={s.copy}>Apple ya lo confirmó. En la app puede tardar unos minutos en verse.</Text> : null}
    <ActionButton onPress={onDone}>Empezar a entrenar</ActionButton>
    <ActionButton secondary onPress={onPlan}>Ver mi plan</ActionButton>
  </Card>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  copy: { color: colors.secondary, fontSize: 15, lineHeight: 22 },
  strong: { color: colors.text, fontWeight: '800' },
  input: { minHeight: 58, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 16, color: colors.text,
    fontSize: 22, letterSpacing: 3, ...displayBold, textAlign: 'center' },
  error: { color: colors.red, fontSize: 13, lineHeight: 18 },
  gift: { alignItems: 'center', gap: 2, paddingVertical: 10 },
  giftTime: { color: colors.text, fontSize: 46, lineHeight: 50, ...display },
  giftPlan: { color: colors.text, fontSize: 18, ...displayBold },
}));
