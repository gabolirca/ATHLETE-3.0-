import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { Eyebrow, Title } from '@/components/Typography';
import { colors, themed } from '@/theme/colors';
import { mockGymApi, type GymJoinState, type PublicGym } from './gymApi';

export function GymWelcomeScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [gyms, setGyms] = useState<PublicGym[]>([]);
  const [selection, setSelection] = useState<PublicGym | null>(null);
  const [join, setJoin] = useState<GymJoinState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { let alive = true; void mockGymApi.publicGyms(query).then((items) => { if (alive) setGyms(items); }).catch(() => { if (alive) setError('No pudimos buscar gimnasios. Intenta de nuevo.'); }); return () => { alive = false; }; }, [query]);

  async function requestJoin() {
    if (!selection) return;
    setBusy(true); setError('');
    try { setJoin(await mockGymApi.requestJoin(selection.id)); }
    catch { setError('No pudimos enviar la solicitud. Intenta de nuevo.'); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar a Ajustes" onPress={() => setSelection(null)} style={s.back}><Ionicons name="chevron-back" size={18} color={colors.accentText}/><Text style={s.backText}>Ajustes</Text></Pressable>
    {join ? <>
      <View style={[s.heroIcon, { backgroundColor: colors.greenSoft }]}><Ionicons name="time-outline" size={30} color={colors.green}/></View>
      <Eyebrow>SOLICITUD ENVIADA</Eyebrow><Title>Te esperamos en {selection?.name}</Title>
      <Text style={s.copy}>Recepción debe confirmar tu registro. La app te avisará cuando tu membresía esté activa.</Text>
      <Card><View style={s.row}><Ionicons name="checkmark-circle" size={22} color={colors.green}/><View style={s.flex}><Text style={s.gymName}>En espera de recepción</Text><Text style={s.muted}>Tu solicitud quedó guardada en esta demostración.</Text></View></View></Card>
      <ActionButton secondary onPress={() => { setJoin(null); setSelection(null); }}>Buscar otro gimnasio</ActionButton>
    </> : <>
      <Eyebrow>ATHLETE · TU ENTRENAMIENTO, TUYO</Eyebrow><Title>¿Tu gym está asociado?</Title>
      <Text style={s.copy}>Busca tu gimnasio. Cuando recepción confirme tu registro, aparecerá aquí tu marca, membresía y beneficios.</Text>
      <View style={s.search}><Ionicons name="search" size={19} color={colors.secondary}/><TextInput accessibilityLabel="Buscar gimnasios" placeholder="Nombre o ciudad" placeholderTextColor={colors.secondary} value={query} onChangeText={setQuery} style={s.input} autoCapitalize="words" returnKeyType="search"/></View>
      {gyms.map((gym) => <Pressable key={gym.id} accessibilityRole="button" accessibilityLabel={`Seleccionar ${gym.name}, ${gym.city}`} accessibilityState={{ selected: selection?.id === gym.id }} onPress={() => setSelection(gym)} style={[s.gymCard, selection?.id === gym.id && s.gymSelected]}>
        <View style={[s.logo, { backgroundColor: `${gym.color}22` }]}><Ionicons name="barbell" size={22} color={gym.color}/></View>
        <View style={s.flex}><Text style={s.gymName}>{gym.name}</Text><Text style={s.muted}>{gym.city}</Text></View>
        <Ionicons name={selection?.id === gym.id ? 'checkmark-circle' : 'chevron-forward'} size={21} color={selection?.id === gym.id ? colors.blue : colors.secondary}/>
      </Pressable>)}
      {!gyms.length ? <Text style={s.muted}>No encontramos gimnasios con ese nombre. Revisa la escritura o prueba otra ciudad.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <ActionButton disabled={!selection} loading={busy} onPress={() => void requestJoin()}>Solicitar alta</ActionButton>
      <Pressable accessibilityRole="button" accessibilityLabel="Seguir con ATHLETE individual" onPress={() => router.replace('/')} style={s.individual}><Ionicons name="person-outline" size={19} color={colors.accentText}/><View style={s.flex}><Text style={s.gymName}>No tengo un gym asociado</Text><Text style={s.muted}>Seguir con ATHLETE individual.</Text></View><Ionicons name="arrow-forward" size={18} color={colors.secondary}/></Pressable>
    </>}
  </Screen>;
}

const s = themed(() => StyleSheet.create({ back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 38 }, backText: { color: colors.accentText, fontWeight: '700' }, heroIcon: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }, copy: { color: colors.secondary, fontSize: 14, lineHeight: 21 }, search: { minHeight: 54, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }, input: { flex: 1, color: colors.text, fontSize: 16, minHeight: 48 }, gymCard: { minHeight: 76, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }, gymSelected: { borderColor: colors.blue, backgroundColor: colors.accentSoft }, logo: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, flex: { flex: 1, gap: 3 }, gymName: { color: colors.text, fontSize: 15, fontWeight: '800' }, muted: { color: colors.secondary, fontSize: 12, lineHeight: 17 }, individual: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 15, flexDirection: 'row', gap: 12, alignItems: 'center' }, row: { flexDirection: 'row', gap: 12, alignItems: 'center' }, error: { color: colors.red, fontSize: 13 } }));
