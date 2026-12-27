import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { Eyebrow, Title } from '@/components/Typography';
import { colors, themed } from '@/theme/colors';
import { gymApi, type GymApi, type GymInfo, type GymStatus, type PublicGym } from './gymApi';
import { useOptionalAccount } from '@/account/AccountProvider';
import { setActiveGymId } from './activeGym';
import { readGymSnapshot, writeGymInfo, writeGymStatus, writeGyms } from './offlineCache';
import { Branches, Contact, MemberCard } from './MyGymView';
import { brandPrimary, loadGymInfo } from './gymData';
import { useGym } from './useGym';
import { ENTRY_QR, EntryPassCard } from './EntryPassCard';

const SERVICES: Array<{ route: string; title: string; icon: string }> = [
  { route: '/gym-routines', title: 'Rutinas del gym', icon: 'barbell-outline' },
  { route: '/chat', title: 'Chat con tu equipo', icon: 'chatbubbles-outline' },
  { route: '/nutrition/pro', title: 'Plan de nutrición', icon: 'nutrition-outline' },
  { route: '/appointments', title: 'Citas', icon: 'calendar-outline' },
  { route: '/challenge', title: 'Reto del mes', icon: 'trophy-outline' },
];

export function GymWelcomeScreen({ api = gymApi }: { api?: GymApi }) {
  const router = useRouter();
  const account = useOptionalAccount();
  const userId = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [query, setQuery] = useState('');
  const [gyms, setGyms] = useState<PublicGym[]>([]);
  const [myGyms, setMyGyms] = useState<Array<{ id: string; name: string; city: string; brand: Record<string, unknown> | null; membership: GymStatus }>>([]);
  const [switching, setSwitching] = useState(false);
  const [selection, setSelection] = useState<PublicGym | null>(null);
  const [joinState, setJoinState] = useState<GymStatus | null>(null);
  const [gymInfo, setGymInfo] = useState<GymInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const full = useGym();

  useEffect(() => {
    let alive = true;
    void api.myGyms().then((items) => {
      if (userId) void writeGyms(userId, items);
      if (!alive) return;
      setMyGyms(items.map((item) => ({ ...item, city: '' })));
      const member = items.find((item) => item.membership.state !== 'none');
      if (member) {
        setSelection({ id: member.id, name: member.name, city: '', brand: member.brand });
        setJoinState(member.membership);
      }
    }).catch(async () => {
      const cached = userId ? await readGymSnapshot(userId) : null;
      if (!alive || !cached) return;
      setMyGyms(cached.gyms.map((item) => ({ ...item, city: '' })));
      const member = cached.gyms.find((item) => item.membership.state !== 'none');
      if (member) {
        setSelection({ id: member.id, name: member.name, city: '', brand: member.brand });
        setJoinState(member.membership);
        setGymInfo(cached.infoById[member.id] ?? null);
      }
    });
    return () => { alive = false; };
  }, [api, userId]);

  useEffect(() => { let alive = true; void api.publicGyms(query).then((items) => { if (alive) setGyms(items); }).catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : 'No pudimos buscar gimnasios. Intenta de nuevo.'); }); return () => { alive = false; }; }, [api, query]);

  const refreshStatus = useCallback(async () => {
    if (!selection) return;
    try {
      const status = await api.status(selection.id);
      setJoinState(status);
      if (userId) await writeGymStatus(userId, selection.id, status);
      if (status.state === 'active' || status.state === 'grace') {
        await setActiveGymId(selection.id);
        void loadGymInfo({ force: true });
        const info = await api.info(selection.id);
        setGymInfo(info);
        if (userId) await writeGymInfo(userId, info);
      }
      else setGymInfo(null);
    } catch (cause) {
      const cached = userId ? await readGymSnapshot(userId) : null;
      const member = cached?.gyms.find((g) => g.id === selection.id);
      if (member) {
        setJoinState(member.membership);
        setGymInfo(cached?.infoById[selection.id] ?? null);
        setError('Sin conexión: mostramos el último estado guardado.');
      } else setError(cause instanceof Error ? cause.message : 'No pudimos consultar tu solicitud.');
    }
  }, [api, selection, userId]);
  useFocusEffect(useCallback(() => { void refreshStatus(); }, [refreshStatus]));

  async function requestJoin() {
    if (!selection) return;
    setBusy(true); setError('');
    try { await api.requestJoin(selection.id); await refreshStatus(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos enviar la solicitud. Intenta de nuevo.'); }
    finally { setBusy(false); }
  }

  function openService(route: string) {
    if (!selection || !joinState || joinState.state === 'expired' || joinState.state === 'pending' || joinState.state === 'none') return;
    void setActiveGymId(selection.id).then(() => router.push(route as never));
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar a Ajustes" onPress={() => setSelection(null)} style={s.back}><Ionicons name="chevron-back" size={18} color={colors.accentText}/><Text style={s.backText}>Ajustes</Text></Pressable>
    {joinState?.state === 'active' || joinState?.state === 'grace' ? <>
      <Eyebrow>MI GIMNASIO</Eyebrow><Title>{gymInfo?.name ?? selection?.name ?? 'Tu gimnasio'}</Title>
      {full.info.gym && full.info.gym.id === selection?.id ? <MemberCard info={full.info}/> : null}
      {ENTRY_QR && userId && selection ? <EntryPassCard userId={userId} gymId={selection.id}/> : null}
      {joinState.state === 'grace' ? <View style={s.notice}><Ionicons name="time-outline" size={20} color={colors.amber}/><Text style={s.noticeText}>Te quedan {joinState.graceDaysLeft ?? 0} días de gracia. Tus datos se conservan; al vencer, las funciones del gym se bloquean.</Text></View> : null}
      {typeof gymInfo?.brand?.tagline === 'string' || typeof gymInfo?.brand?.phrase === 'string' ? <Text style={s.copy}>{String(gymInfo?.brand?.tagline ?? gymInfo?.brand?.phrase)}</Text> : null}
      {SERVICES.map((item) => <Pressable key={item.route} accessibilityRole="button" accessibilityLabel={item.title} onPress={() => openService(item.route)}><Card><View style={s.row}><Ionicons name={item.icon as never} size={20} color={brandColor(gymInfo?.brand)}/><Text style={s.gymName}>{item.title}</Text><Ionicons name="chevron-forward" size={18} color={colors.secondary}/></View></Card></Pressable>)}
      {full.info.gym && full.info.gym.id === selection?.id ? <><Branches info={full.info}/><Contact info={full.info}/></> : null}
      {gymInfo?.privacyUrl ? <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(gymInfo.privacyUrl!).catch(() => undefined)}><Text style={s.link}>Aviso de privacidad de {gymInfo.name}</Text></Pressable> : null}
      {myGyms.length > 1 ? <>
        <ActionButton secondary onPress={() => setSwitching(!switching)}>{switching ? 'Cerrar selector' : 'Cambiar de gimnasio'}</ActionButton>
        {switching ? myGyms.filter((g) => g.membership.state === 'active' || g.membership.state === 'grace').map((g) => <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={`Cambiar a ${g.name}`} onPress={() => { setSelection({ id: g.id, name: g.name, city: g.city, brand: g.brand }); setJoinState(g.membership); setSwitching(false); }} style={s.gymCard}><Text style={s.gymName}>{g.name}</Text><Ionicons name="chevron-forward" size={18} color={colors.secondary}/></Pressable>) : null}
      </> : null}
    </> : joinState?.state === 'expired' ? <>
      <View style={[s.heroIcon, { backgroundColor: colors.redSoft }]}><Ionicons name="lock-closed-outline" size={28} color={colors.red}/></View>
      <Eyebrow>MEMBRESÍA VENCIDA</Eyebrow><Title>Continúa con ATHLETE</Title>
      <Text style={s.copy}>Las funciones de {selection?.name} están bloqueadas hasta que recepción reactive tu membresía. Tus entrenamientos y datos personales se conservan.</Text>
      <ActionButton onPress={() => router.replace('/')}>Seguir con ATHLETE</ActionButton>
      <ActionButton secondary onPress={() => void refreshStatus()}>Ya renové, revisar de nuevo</ActionButton>
    </> : joinState?.state === 'pending' ? <>
      <View style={[s.heroIcon, { backgroundColor: colors.greenSoft }]}><Ionicons name="time-outline" size={30} color={colors.green}/></View>
      <Eyebrow>SOLICITUD PENDIENTE</Eyebrow><Title>Te esperamos en {selection?.name}</Title>
      <Text style={s.copy}>Recepción debe confirmar tu registro. La app te avisará cuando tu membresía esté activa.</Text>
      <Card><View style={s.row}><Ionicons name="checkmark-circle" size={22} color={colors.green}/><View style={s.flex}><Text style={s.gymName}>En espera de recepción</Text><Text style={s.muted}>El estado se consulta en tu cuenta.</Text></View></View></Card>
      <ActionButton secondary onPress={() => void api.cancelJoin(selection!.id).then(() => setJoinState({ state: 'none', graceDaysLeft: null })).catch(() => setError('No pudimos cancelar la solicitud.'))}>Cancelar solicitud</ActionButton>
      <ActionButton secondary onPress={() => { setJoinState(null); setSelection(null); }}>Buscar otro gimnasio</ActionButton>
    </> : <>
      <Eyebrow>ATHLETE · TU ENTRENAMIENTO, TUYO</Eyebrow><Title>¿Tu gym está asociado?</Title>
      <Text style={s.copy}>Busca tu gimnasio. Cuando recepción confirme tu registro, aparecerá aquí tu marca, membresía y beneficios.</Text>
      <View style={s.search}><Ionicons name="search" size={19} color={colors.secondary}/><TextInput accessibilityLabel="Buscar gimnasios" placeholder="Nombre o ciudad" placeholderTextColor={colors.secondary} value={query} onChangeText={setQuery} style={s.input} autoCapitalize="words" returnKeyType="search"/></View>
      {gyms.map((gym) => <Pressable key={gym.id} accessibilityRole="button" accessibilityLabel={`Seleccionar ${gym.name}, ${gym.city}`} accessibilityState={{ selected: selection?.id === gym.id }} onPress={() => setSelection(gym)} style={[s.gymCard, selection?.id === gym.id && s.gymSelected]}>
        <View style={[s.logo, { backgroundColor: `${brandColor(gym.brand)}22` }]}><Ionicons name="barbell" size={22} color={brandColor(gym.brand)}/></View>
        <View style={s.flex}><Text style={s.gymName}>{gym.name}</Text><Text style={s.muted}>{gym.city}</Text></View>
        <Ionicons name={selection?.id === gym.id ? 'checkmark-circle' : 'chevron-forward'} size={21} color={selection?.id === gym.id ? colors.blue : colors.secondary}/>
      </Pressable>)}
      {!gyms.length ? <Text style={s.muted}>No encontramos gimnasios con ese nombre. Revisa la escritura o prueba otra ciudad.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <ActionButton disabled={!selection} loading={busy} onPress={() => void requestJoin()}>{joinState?.state === 'none' ? 'Solicitar alta' : 'Solicitar alta'}</ActionButton>
      <Pressable accessibilityRole="button" accessibilityLabel="Seguir con ATHLETE individual" onPress={() => router.replace('/')} style={s.individual}><Ionicons name="person-outline" size={19} color={colors.accentText}/><View style={s.flex}><Text style={s.gymName}>No tengo un gym asociado</Text><Text style={s.muted}>Seguir con ATHLETE individual.</Text></View><Ionicons name="arrow-forward" size={18} color={colors.secondary}/></Pressable>
    </>}
  </Screen>;
}

function brandColor(brand: Record<string, unknown> | null | undefined) {
  return brandPrimary(brand) ?? colors.blue;
}


const s = themed(() => StyleSheet.create({ back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 38 }, backText: { color: colors.accentText, fontWeight: '700' }, heroIcon: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, brandLogo: { width: 58, height: 58, resizeMode: 'contain' }, copy: { color: colors.secondary, fontSize: 14, lineHeight: 21 }, link: { color: colors.accentText, fontSize: 13, fontWeight: '700' }, notice: { flexDirection: 'row', gap: 10, padding: 13, backgroundColor: colors.amberSoft, borderRadius: 14 }, noticeText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 19 }, search: { minHeight: 54, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }, input: { flex: 1, color: colors.text, fontSize: 16, minHeight: 48 }, gymCard: { minHeight: 76, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }, gymSelected: { borderColor: colors.blue, backgroundColor: colors.accentSoft }, logo: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, flex: { flex: 1, gap: 3 }, gymName: { color: colors.text, fontSize: 15, fontWeight: '800' }, muted: { color: colors.secondary, fontSize: 12, lineHeight: 17 }, individual: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 15, flexDirection: 'row', gap: 12, alignItems: 'center' }, row: { flexDirection: 'row', gap: 12, alignItems: 'center' }, error: { color: colors.red, fontSize: 13 } }));
