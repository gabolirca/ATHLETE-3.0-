import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { GODS, ageOn, godById, type GodId } from '@athlete/domain';
import { useOptionalAccount } from '@/account/AccountProvider';
import { ActionButton } from '@/components/ActionButton';
import { AppInput } from '@/components/AppInput';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Sheet, sheetStyles as st } from '@/components/Sheet';
import { Title } from '@/components/Typography';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import { FIGURE_COLORS, godBody } from '@/greek/figure';
import { cleanName, MEASURE_FIELDS, NAME_MAX, type GreekPrefs } from '@/greek/greek';
import { GodThumb, GreekFigure } from '@/greek/GreekFigure';
import { SetupSheet, type Draft } from '@/greek/SetupSheet';
import { useGreek } from '@/greek/useGreek';
import { healthApi } from '@/health/healthApi';
import { localDateOfDevice } from '@/lib/localDate';
import { colors, themed } from '@/theme/colors';
import { display, displayBold } from '@/theme/fonts';

/**
 * Tu forma griega: una figura propia dibujada con tus medidas, con los atributos del dios que elijas. Compara
 * proporciones, no peso; no califica ni sugiere bajar de peso. Privada hasta que la compartas.
 */
export default function GreekScreen() {
  const router = useRouter();
  const repository = useTrainingRepository();
  const signedIn = useOptionalAccount()?.auth?.status === 'signed_in';
  const { data, figure, failed, refresh, update } = useGreek();
  const [sheet, setSheet] = useState<'measures' | 'goal' | 'style' | null>(null);
  const [compare, setCompare] = useState(false);

  async function save({ sex, measures }: Draft) {
    if (!repository || !data) return;
    // Si ya dio su fecha de nacimiento en la ficha de salud, manda esa.
    const birth = signedIn && !data.prefs ? await healthApi.mine().then((h) => h?.birthDate ?? null).catch(() => null) : null;
    if (birth && ageOn(birth, localDateOfDevice(new Date())) < 18) { setSheet(null); router.back(); return; }
    const measuredAt = new Date().toISOString();
    if (measures.height && measures.height !== data.measures.height) await repository.saveHeight(measures.height);
    for (const f of MEASURE_FIELDS) { const v = measures[f.key]; if (f.type && v && v !== data.measures[f.key]) await repository.addBodyMeasurement({ type: f.type, value: v, measuredAt }); }
    await update({ adult: true, goal: data.prefs?.goal ?? null, color: data.prefs?.color ?? 'gold', name: data.prefs?.name || data.suggestedName, sex });
    await refresh(); setSheet(null);
  }
  const set = (patch: Partial<GreekPrefs>) => { if (data?.prefs) void update({ ...data.prefs, ...patch }); };

  const head = <View style={s.head}>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.icon}><Ionicons name="chevron-back" size={24} color={colors.text}/></Pressable>
    <Text style={s.headText}>Tu forma griega</Text>
    <View style={s.lock}><Ionicons name="lock-closed" size={12} color={colors.secondary}/><Text style={s.lockText}>Solo tú</Text></View>
  </View>;
  if (failed) return <Screen>{head}<EmptyState icon="alert-circle-outline" title="No pudimos cargar tus medidas" detail="Siguen guardadas en tu teléfono." action="Reintentar" onAction={() => void refresh()}/></Screen>;
  if (!data) return <Screen>{head}</Screen>;

  const setup = <SetupSheet visible={sheet === 'measures'} first={!data.prefs} sex={data.prefs?.sex ?? null} measures={data.measures} onClose={() => setSheet(null)} onSave={save}/>;
  if (!data.prefs || !figure) return <Screen>
    {head}
    <View style={s.stage}><View style={s.trio}><GodThumb god="atenea" height={210}/><GodThumb god="poseidon" height={250}/></View></View>
    <Title>Crea tu propio dios griego</Title>
    <Text style={s.copy}>Con tus medidas dibujamos una figura que es solo tuya y cambia contigo. También verás a qué dios se parece tu forma.</Text>
    <ActionButton onPress={() => setSheet('measures')}>{data.prefs ? 'Completar mis medidas' : 'Empezar'}</ActionButton>
    {setup}
  </Screen>;

  const prefs = data.prefs; const god = godById(figure.god); const same = god.sex === prefs.sex;
  const main = FIGURE_COLORS.find((c) => c.id === prefs.color)!.main;
  const name = prefs.name || 'Tu figura';
  return <Screen>
    {head}
    <View style={s.stage}>
      <GreekFigure height={344} god={figure.god} color={prefs.color} body={{ sex: prefs.sex, shape: figure.shape }} ghost={compare && same ? godBody(figure.god) : undefined} label={`Tu figura con los atributos de ${god.name}`}/>
      <Pressable accessibilityRole="button" accessibilityLabel="Cambiar nombre y color" onPress={() => setSheet('style')} style={s.brush}><Ionicons name="color-palette-outline" size={21} color={colors.text}/></Pressable>
    </View>
    {same ? <View style={s.compare}><Text style={s.compareText}>Comparar con {god.name}</Text>
      <Switch accessibilityLabel={`Comparar con ${god.name}`} value={compare} onValueChange={setCompare} trackColor={{ true: colors.blue, false: colors.graphite }}/></View> : null}
    <View>
      <Text style={[s.name, { color: prefs.color === 'marble' ? colors.text : main }]} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
      <Text style={s.copy}>{prefs.goal && prefs.goal !== figure.closest ? `Hoy tu forma se parece a la de ${godById(figure.closest).name}. Vas hacia ${god.name}.` : `Tu forma se parece a la de ${god.name}. ${god.line}`}</Text>
    </View>
    <View style={s.parts}>{figure.parts.map((p) => <View key={p.part} style={s.part} accessible accessibilityLabel={`${p.name}: ${p.word}`}>
      <View style={s.between}><Text style={s.partName}>{p.name}</Text><Text style={s.partWord}>{p.word}</Text></View>
      <View style={s.track}><View style={[s.fill, { width: `${p.value * 100}%`, backgroundColor: main }]}/></View>
    </View>)}</View>
    <Text style={s.copy}>{figure.next ? `Para acercarte a ${god.name}: ${god.work}` : `Ya tienes la forma de ${god.name}. Elige otra meta cuando quieras.`}</Text>
    <ActionButton onPress={() => setSheet('goal')}>Elegir mi meta</ActionButton>
    <View style={s.actions}>
      <Action icon="share-outline" label="Compartir" onPress={() => router.push('/greek/share' as never)}/>
      <Action icon="people-outline" label="Duelo" onPress={() => router.push('/greek/duel' as never)}/>
      <Action icon="body-outline" label="Medidas" onPress={() => setSheet('measures')}/>
    </View>
    <Text style={s.note}>Es un dibujo aproximado hecho con proporciones. No es una evaluación de salud.</Text>

    {setup}
    <GoalSheet visible={sheet === 'goal'} current={figure.god} ownSex={prefs.sex} onClose={() => setSheet(null)} onPick={(goal) => { set({ goal }); setSheet(null); }}/>
    <Sheet visible={sheet === 'style'} title="Tu figura" onClose={() => setSheet(null)}>
      <AppInput label="Nombre" defaultValue={prefs.name} maxLength={NAME_MAX} onChangeText={(v) => set({ name: cleanName(v) })} autoCorrect={false}/>
      <Text style={st.label}>COLOR</Text>
      <View style={s.colors}>{FIGURE_COLORS.map((c) => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={c.name} accessibilityState={{ selected: prefs.color === c.id }} onPress={() => set({ color: c.id })} style={[s.color, prefs.color === c.id && s.colorOn]}>
        <View style={[s.dot, { backgroundColor: c.main }]}/><Text style={s.colorText}>{c.name}</Text></Pressable>)}</View>
      <ActionButton onPress={() => setSheet(null)}>Listo</ActionButton>
    </Sheet>
  </Screen>;
}

function Action({ icon, label, onPress }: { icon: 'share-outline' | 'people-outline' | 'body-outline'; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.action, pressed && { opacity: 0.7 }]}><Ionicons name={icon} size={21} color={colors.text}/><Text style={s.actionText}>{label}</Text></Pressable>;
}

function GoalSheet({ visible, current, ownSex, onClose, onPick }: { visible: boolean; current: GodId; ownSex: 'm' | 'f'; onClose: () => void; onPick: (g: GodId) => void }) {
  const [picked, setPicked] = useState<GodId | null>(null);
  const id = picked ?? current; const god = godById(id);
  const list = [...GODS].sort((a, b) => Number(b.sex === ownSex) - Number(a.sex === ownSex));
  const close = () => { setPicked(null); onClose(); };
  return <Sheet visible={visible} title="¿A quién quieres parecerte?" onClose={close}>
    <Text style={s.copy}>Ninguno es mejor que otro. Cambia cuando quieras.</Text>
    <View style={s.gods}>{list.map((g) => <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={g.name} accessibilityState={{ selected: g.id === id }} onPress={() => setPicked(g.id)} style={[s.god, g.id === id && s.godOn]}>
      <GodThumb god={g.id} height={106}/><Text style={s.godName} numberOfLines={1} adjustsFontSizeToFit>{g.name}</Text></Pressable>)}</View>
    <View><Text style={s.godTitle}>{god.name}</Text><Text style={s.copy}>{god.line} Para acercarte: {god.work}</Text></View>
    <ActionButton onPress={() => { setPicked(null); onPick(id); }}>Este es mi camino</ActionButton>
  </Sheet>;
}

const s = themed(() => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }, icon: { width: 60, height: 44, justifyContent: 'center' },
  headText: { color: colors.text, fontSize: 16, fontWeight: '700' }, lock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, width: 60 }, lockText: { color: colors.secondary, fontSize: 12, fontWeight: '600' },
  // Fondo oscuro también en el tema claro: el dibujo está hecho para verse sobre negro.
  stage: { alignItems: 'center', borderRadius: 24, backgroundColor: '#11151D', paddingVertical: 12 }, trio: { flexDirection: 'row', alignItems: 'flex-end' },
  brush: { position: 'absolute', right: 10, top: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  compare: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: -10 }, compareText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  name: { fontSize: 56, lineHeight: 58, ...display }, copy: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
  parts: { gap: 14 }, part: { gap: 7 }, between: { flexDirection: 'row', justifyContent: 'space-between' }, partName: { color: colors.text, fontSize: 14, fontWeight: '700' }, partWord: { color: colors.secondary, fontSize: 13 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.graphite, overflow: 'hidden' }, fill: { height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', gap: 10 }, action: { flex: 1, minHeight: 66, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '700' }, note: { color: colors.secondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  gods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, god: { width: '23%', flexGrow: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 2, borderColor: '#11151D', backgroundColor: '#11151D' },
  godOn: { borderColor: '#FFC23D' }, godName: { color: '#F4F6FA', fontSize: 15, ...displayBold }, godTitle: { color: colors.amber, fontSize: 28, lineHeight: 32, ...display },
  colors: { flexDirection: 'row', gap: 8 }, color: { flex: 1, minHeight: 66, borderRadius: 14, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: 6 }, colorOn: { borderColor: colors.blue },
  dot: { width: 22, height: 22, borderRadius: 11 }, colorText: { color: colors.text, fontSize: 12, fontWeight: '700' },
}));
