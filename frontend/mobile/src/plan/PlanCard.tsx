import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useOptionalAccount } from '@/account/AccountProvider';
import { ActionButton } from '@/components/ActionButton';
import { Sheet } from '@/components/Sheet';
import { getOnboardingDone } from '@/settings/devicePrefs';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';
import { FREE_LIMITS, useFullVersion } from './fullVersion';
import { isDismissed, planMoment, rememberClaim, takeClaim, trialDaysLeft, type PlanMoment } from './planMoment';

const safe = (v: string) => v.replace(/[^a-zA-Z0-9]/g, '');
const read = (k: string) => SecureStore.getItemAsync(k).catch(() => null);
const write = (k: string, v: string) => SecureStore.setItemAsync(k, v).catch(() => undefined);

const TRIAL_ITEMS = ['Todas las rutinas y ejercicios', 'Nutrición y comida por foto', 'Modo híbrido e historial completo'];
const NO_CHARGE = 'Sin tarjeta y sin cobro al terminar.';

/**
 * Tu plan en Inicio: dice qué tienes y ofrece la prueba de 7 días. Además de la tarjeta, la primera vez sale un aviso
 * grande, pero solo cuando la persona ya vio Inicio, salió a otra pantalla y regresó: primero prueba, luego se ofrece.
 * `quiet` lo detiene mientras hay un festejo o una sesión de entrenamiento abierta.
 */
export function PlanCard({ quiet = false }: { quiet?: boolean }) {
  const router = useRouter();
  const account = useOptionalAccount();
  const plan = useFullVersion();
  const uid = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const who = uid ? safe(uid) : 'guest';
  const usable = Boolean(account?.available) && account?.auth !== null && !plan.loading;
  const moment: PlanMoment = usable ? planMoment(plan) : 'none';

  const cardKey = `athlete3.plan.card.${moment}.${who}`;
  const [dismissed, setDismissed] = useState<{ key: string; value: boolean } | null>(null);
  const [visits, setVisits] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const claiming = useRef(false);

  useEffect(() => {
    let alive = true;
    void read(cardKey).then((v) => { if (alive) setDismissed({ key: cardKey, value: isDismissed(moment, v) }); });
    return () => { alive = false; };
  }, [cardKey, moment]);

  // Cuenta las veces que vuelve a Inicio, ya con la bienvenida hecha.
  const { refresh } = plan;
  useFocusEffect(useCallback(() => {
    let alive = true;
    void refresh();
    void getOnboardingDone().then((done) => { if (alive && done) setVisits((n) => n + 1); });
    return () => { alive = false; setSheet(false); };
  }, [refresh]));

  useEffect(() => {
    if (visits < 2 || quiet || (moment !== 'guest' && moment !== 'free')) return;
    let alive = true;
    const k = `athlete3.plan.welcome.${who}`;
    void read(k).then((seen) => { if (alive && !seen) { setSheet(true); void write(k, '1'); } });
    return () => { alive = false; };
  }, [visits, quiet, moment, who]);

  const { startTrial } = plan;
  const claim = useCallback(async () => {
    if (claiming.current) return;
    if (!uid) { setSheet(false); rememberClaim(); router.push('/account/login' as never); return; }
    claiming.current = true; setBusy(true); setMsg(null);
    try { await startTrial(); setMsg({ ok: true, text: '¡Listo! Tienes 7 días con todo ATHLETE.' }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo activar la prueba.' }); }
    finally { claiming.current = false; setBusy(false); setSheet(false); }
  }, [uid, startTrial, router]);

  // Tocó "Reclamar" sin sesión, entró a su cuenta y volvió: se activa sola.
  useEffect(() => { if (uid && usable && takeClaim() && moment === 'free') void claim(); }, [uid, usable, moment, claim]);

  if (moment === 'none' || !dismissed || dismissed.key !== cardKey) return null;
  const dismiss = () => { setDismissed({ key: cardKey, value: true }); setMsg(null); void write(cardKey, String(Date.now())); };
  const seePlan = () => { setSheet(false); router.push('/plan' as never); };
  const message = msg ? <Text accessibilityRole="alert" style={[s.detail, { color: msg.ok ? colors.green : colors.red }]}>{msg.text}</Text> : null;

  if (moment === 'trial') {
    const left = trialDaysLeft(plan.expiresAt);
    return <Pressable accessibilityRole="button" accessibilityLabel={`Prueba gratis, ${left} ${left === 1 ? 'día' : 'días'}. Ver mi plan`} onPress={seePlan} style={[s.card, s.on]}>
      <View style={s.row}><Ionicons name="star" size={20} color={colors.green}/>
        <View style={s.flex}><Text style={s.title}>{left <= 1 ? 'Último día de tu prueba gratis' : `Te quedan ${left} días de prueba`}</Text>
          {message ?? <Text style={s.detail}>Al terminar sigues con tu plan gratuito. {NO_CHARGE}</Text>}</View>
        <Ionicons name="chevron-forward" size={18} color={colors.secondary}/></View>
    </Pressable>;
  }

  if (moment === 'ended') {
    if (dismissed.value) return null;
    return <View style={s.card}>
      <Text style={s.title}>Tu prueba terminó</Text>
      <Text style={s.detail}>Sigues con tu plan gratuito. No borramos nada de lo que registraste.</Text>
      <View style={s.actions}><Link label="Ver mi plan" onPress={seePlan}/><Link label="Entendido" muted onPress={dismiss}/></View>
    </View>;
  }

  const guest = moment === 'guest';
  const offer = <>
    {TRIAL_ITEMS.map((t) => <View key={t} style={s.item}><Ionicons name="checkmark-circle" size={18} color={colors.blue}/><Text style={s.itemText}>{t}</Text></View>)}
    {guest ? <View style={s.item}><Ionicons name="checkmark-circle" size={18} color={colors.blue}/><Text style={s.itemText}>Tu avance respaldado si cambias de teléfono</Text></View> : null}
  </>;
  return <>
    {dismissed.value ? null : <View style={[s.card, s.offer]}>
      <View style={s.row}>
        <Ionicons name={guest ? 'gift-outline' : 'checkmark-circle'} size={24} color={guest ? colors.blue : colors.green}/>
        <View style={s.flex}>
          <Text style={s.title}>{guest ? 'Reclama 7 días gratis' : 'Tu plan gratuito está activo'}</Text>
          <Text style={s.detail}>{guest ? `Crea tu cuenta para probar todo ATHLETE y respaldar tu avance. ${NO_CHARGE}` : `También tienes 7 días para probar todo. ${NO_CHARGE}`}</Text>
          {message}
        </View>
      </View>
      <ActionButton secondary loading={busy} onPress={() => void claim()}>{guest ? 'Crear cuenta o entrar' : 'Reclamar mis 7 días'}</ActionButton>
      <View style={s.actions}><Link label="Ver qué incluye" onPress={seePlan}/><Link label="Ahora no" muted onPress={dismiss}/></View>
    </View>}
    <Sheet visible={sheet} title={guest ? 'Reclama tu prueba gratis' : 'Tu plan gratuito está activo'} onClose={() => setSheet(false)}>
      <Text style={s.body}>{guest
        ? 'Puedes seguir sin cuenta. Si creas una, te damos 7 días con todo:'
        : `Ya puedes entrenar, crear ${FREE_LIMITS.routines} rutinas y llevar tu racha. Y te regalamos 7 días con todo:`}</Text>
      <View style={s.items}>{offer}</View>
      <ActionButton loading={busy} onPress={() => void claim()}>{guest ? 'Crear cuenta o entrar' : 'Reclamar mis 7 días'}</ActionButton>
      <ActionButton secondary onPress={() => setSheet(false)}>{guest ? 'Seguir sin cuenta' : 'Seguir con el gratuito'}</ActionButton>
      <Text style={s.foot}>{NO_CHARGE}</Text>
    </Sheet>
  </>;
}

function Link({ label, onPress, muted }: { label: string; onPress: () => void; muted?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={s.link}><Text style={[s.linkText, muted && { color: colors.secondary }]}>{label}</Text></Pressable>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 12, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  on: { borderColor: colors.green }, offer: { borderColor: colors.blue },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 }, flex: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 20, lineHeight: 23, ...displayBold },
  detail: { color: colors.secondary, fontSize: 13, lineHeight: 18 },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  items: { gap: 10 }, item: { flexDirection: 'row', alignItems: 'center', gap: 10 }, itemText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 20 },
  actions: { flexDirection: 'row', justifyContent: 'space-between' }, link: { minHeight: 32, justifyContent: 'center' },
  linkText: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  foot: { color: colors.secondary, fontSize: 12, textAlign: 'center' },
}));
