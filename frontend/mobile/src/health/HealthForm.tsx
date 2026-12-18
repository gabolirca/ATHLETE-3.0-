import { useState } from 'react';
import { BirthDateField, nativeDatePickerAvailable } from './BirthDateField';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  CONDITIONS, PAIN_LEVELS, PAIN_ZONES, PARQ, SIDED, parqComplete, parqPositive, parseBirthDate,
  type ConditionId, type HealthAnswers, type PainLevel, type PainSide, type PainZone,
} from '@athlete/domain';
import { AppInput } from '@/components/AppInput';
import { colors, themed } from '@/theme/colors';

/** ¿Se puede guardar? Devuelve el error a mostrar o la fecha ya en formato AAAA-MM-DD. */
export function checkHealth(a: HealthAnswers, birth: string, today: string): { error: string } | { birthDate: string | null } {
  if (!parqComplete(a)) return { error: 'En el paso 1, marca los que te aplican o toca «Ninguno me aplica».' };
  const birthDate = birth.trim() ? parseBirthDate(birth, today) : null;
  if (birth.trim() && !birthDate) return { error: 'Escribe tu fecha de nacimiento como día/mes/año, por ejemplo 15/03/1998.' };
  return { birthDate };
}
/** Lo que se guarda: la autorización médica solo cuenta si hubo un "sí" en el PAR-Q. */
export const cleanForSave = (a: HealthAnswers): HealthAnswers => ({ ...a, medicalClearance: parqPositive(a) ? a.medicalClearance : null });
/** ¿Tocó algo? (para que la bienvenida no guarde una ficha vacía). */
export const healthTouched = (a: HealthAnswers, birth: string) =>
  Object.keys(a.parq).length > 0 || a.pains.length > 0 || a.conditions.length > 0 || Boolean(a.disability || a.notes || birth.trim());

function YesNo({ value, onChange, label }: { value: boolean | undefined; onChange: (v: boolean) => void; label: string }) {
  return <View style={s.yesno} accessibilityLabel={label}>
    {([[true, 'Sí'], [false, 'No']] as const).map(([v, t]) => <Pressable key={t} accessibilityRole="button" accessibilityLabel={`${label}: ${t}`} accessibilityState={{ selected: value === v }}
      onPress={() => onChange(v)} style={[s.yn, value === v && (v ? s.ynYes : s.ynNo)]}><Text style={[s.ynText, value === v && s.ynTextOn]}>{t}</Text></Pressable>)}
  </View>;
}

function Section({ n, title, detail, children }: { n: number; title: string; detail?: string; children: React.ReactNode }) {
  return <View style={s.section}>
    <View style={s.head}><Text style={s.num}>{n}</Text><View style={s.flex}><Text style={s.heading}>{title}</Text>{detail ? <Text style={s.detail}>{detail}</Text> : null}</View></View>
    {children}
  </View>;
}

/** PAR-Q en tarjetas: texto corto + ícono (la pregunta completa va en la etiqueta de accesibilidad). */
const PARQ_CARD: Record<string, { short: string; icon: string }> = {
  heart: { short: 'Corazón o presión', icon: 'heart-pulse' },
  chest_pain: { short: 'Dolor en el pecho', icon: 'heart-broken' },
  dizziness: { short: 'Mareos o desmayos', icon: 'head-flash-outline' },
  chronic: { short: 'Enfermedad crónica', icon: 'medical-bag' },
  medication: { short: 'Tomo medicamentos', icon: 'pill' },
  bone_joint: { short: 'Huesos o articulaciones', icon: 'bone' },
  supervised: { short: 'Mi médico pide supervisión', icon: 'doctor' },
};

const CONDITION_ICON: Record<string, string> = {
  sciatica: 'lightning-bolt', herniated_disc: 'human-handsdown', scoliosis: 'vector-curve', arthritis: 'hand-back-left-outline',
  recent_surgery: 'bandage', hypertension: 'gauge', diabetes: 'water-outline', asthma: 'lungs', heart_condition: 'heart-outline',
  pregnancy: 'human-pregnant', postpartum: 'baby-carriage', osteoporosis: 'bone',
};

/** Puntos del cuerpo (vista de espalda: la izquierda de la figura es tu izquierda). x, y en un lienzo de 200 × 300. */
type Spot = { zone: PainZone; side: PainSide; x: number; y: number };
const SPOTS: Spot[] = [
  { zone: 'neck', side: null, x: 100, y: 52 },
  { zone: 'shoulder', side: 'left', x: 66, y: 70 }, { zone: 'shoulder', side: 'right', x: 134, y: 70 },
  { zone: 'upper_back', side: null, x: 100, y: 92 }, { zone: 'lower_back', side: null, x: 100, y: 136 },
  { zone: 'elbow', side: 'left', x: 50, y: 118 }, { zone: 'elbow', side: 'right', x: 150, y: 118 },
  { zone: 'wrist', side: 'left', x: 40, y: 160 }, { zone: 'wrist', side: 'right', x: 160, y: 160 },
  { zone: 'hip', side: 'left', x: 82, y: 162 }, { zone: 'hip', side: 'right', x: 118, y: 162 },
  { zone: 'knee', side: 'left', x: 82, y: 222 }, { zone: 'knee', side: 'right', x: 118, y: 222 },
  { zone: 'ankle', side: 'left', x: 80, y: 280 }, { zone: 'ankle', side: 'right', x: 120, y: 280 },
];
const spotName = (sp: Spot) => `${PAIN_ZONES.find((z) => z.id === sp.zone)!.label}${sp.side === 'left' ? ' izquierda' : sp.side === 'right' ? ' derecha' : ''}`;
const LEVEL_COLOR = (l: PainLevel) => (l === 3 ? colors.red : l === 2 ? colors.amber : colors.green);

/** Silueta simple de espalda con un punto por zona; el punto se pinta según qué tanto duele. */
function BodyMap({ pains, selected, onPick }: { pains: HealthAnswers['pains']; selected: Spot | null; onPick: (sp: Spot) => void }) {
  const W = 200, H = 300, scale = 1.1;
  const level = (sp: Spot) => pains.find((p) => p.zone === sp.zone && p.side === (SIDED.has(sp.zone) ? sp.side : null))?.level;
  const body = colors.surfaceRaised;
  return <View style={[s.map, { width: W * scale, height: H * scale }]}>
    <Svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`}>
      <Circle cx={100} cy={30} r={18} fill={body}/>
      <Rect x={70} y={58} width={60} height={100} rx={22} fill={body}/>
      <Line x1={72} y1={70} x2={42} y2={160} stroke={body} strokeWidth={16} strokeLinecap="round"/>
      <Line x1={128} y1={70} x2={158} y2={160} stroke={body} strokeWidth={16} strokeLinecap="round"/>
      <Line x1={86} y1={150} x2={80} y2={282} stroke={body} strokeWidth={20} strokeLinecap="round"/>
      <Line x1={114} y1={150} x2={120} y2={282} stroke={body} strokeWidth={20} strokeLinecap="round"/>
    </Svg>
    {SPOTS.map((sp) => {
      const l = level(sp);
      const on = selected?.zone === sp.zone && selected.side === sp.side;
      return <Pressable key={`${sp.zone}-${sp.side}`} accessibilityRole="button" accessibilityLabel={spotName(sp)} accessibilityState={{ selected: on }} hitSlop={6} onPress={() => onPick(sp)}
        style={[s.spot, { left: sp.x * scale - 13, top: sp.y * scale - 13 }, l ? { backgroundColor: LEVEL_COLOR(l), borderColor: LEVEL_COLOR(l) } : null, on && s.spotOn]}/>;
    })}
  </View>;
}

function Tile({ icon, label, on, onPress, a11y }: { icon: string; label: string; on: boolean; onPress: () => void; a11y?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [s.tile, on && s.tileOn, pressed && s.pressed]}>
    <MaterialCommunityIcons name={icon as never} size={24} color={on ? colors.amber : colors.secondary}/>
    <Text style={[s.tileText, on && s.tileTextOn]}>{label}</Text>
    {on ? <MaterialCommunityIcons name="check-circle" size={18} color={colors.amber} style={s.tileCheck}/> : null}
  </Pressable>;
}

/**
 * Formulario de la ficha de salud, visual y con poco texto: tarjetas para el PAR-Q, un dibujo del cuerpo para los
 * dolores y tarjetas para las condiciones. Lo usan "Salud y lesiones" y la bienvenida. El padre guarda; este solo edita.
 */
export function HealthForm({ value: a, onChange, birth, onBirthChange }: { value: HealthAnswers; onChange: (a: HealthAnswers) => void; birth: string; onBirthChange: (t: string) => void }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [more, setMore] = useState(Boolean(a.disability || a.notes || birth));
  const set = (patch: Partial<HealthAnswers>) => onChange({ ...a, ...patch });
  const allNo = Object.fromEntries(PARQ.map((q) => [q.id, false])) as HealthAnswers['parq'];
  // Tocar una tarjeta = "sí" a esa pregunta; las que no tocó cuentan como "no".
  const toggleParq = (id: (typeof PARQ)[number]['id']) => set({ parq: { ...allNo, ...a.parq, [id]: !a.parq[id] } });
  const noneParq = parqComplete(a) && !parqPositive(a);
  const sideOf = (sp: Spot): PainSide => (SIDED.has(sp.zone) ? sp.side : null);
  const painAt = (sp: Spot) => a.pains.find((p) => p.zone === sp.zone && p.side === sideOf(sp));
  const setPain = (sp: Spot, level: PainLevel | null) =>
    set({ pains: [...a.pains.filter((p) => !(p.zone === sp.zone && p.side === sideOf(sp))), ...(level ? [{ zone: sp.zone, side: sideOf(sp), level }] : [])] });
  const toggleCondition = (c: ConditionId) => set({ conditions: a.conditions.includes(c) ? a.conditions.filter((x) => x !== c) : [...a.conditions, c] });

  return <View style={s.root}>
    <Section n={1} title="¿Alguno de estos te aplica?" detail="Toca los que sí. Si ninguno, usa el botón verde.">
      <View style={s.grid}>{PARQ.map((q) => <Tile key={q.id} icon={PARQ_CARD[q.id]!.icon} label={PARQ_CARD[q.id]!.short} a11y={q.text} on={a.parq[q.id] === true} onPress={() => toggleParq(q.id)}/>)}</View>
      <Pressable accessibilityRole="button" accessibilityLabel="Ninguno me aplica" accessibilityState={{ selected: noneParq }} onPress={() => set({ parq: allNo, medicalClearance: null })} style={[s.none, noneParq && s.noneOn]}>
        <MaterialCommunityIcons name={noneParq ? 'check-circle' : 'check-circle-outline'} size={22} color={noneParq ? 'white' : colors.green}/>
        <Text style={[s.noneText, noneParq && s.noneTextOn]}>Ninguno me aplica</Text>
      </Pressable>
      {parqPositive(a) ? <View style={s.warn}>
        <Text style={s.warnText}>Consulta a tu médico antes de subir la intensidad.</Text>
        <Text style={s.qText}>¿Tu médico te autorizó a entrenar?</Text>
        <YesNo label="Autorización médica" value={a.medicalClearance === null ? undefined : a.medicalClearance === 'yes'} onChange={(v) => set({ medicalClearance: v ? 'yes' : 'no' })}/>
      </View> : null}
    </Section>

    <Section n={2} title="¿Te duele algo?" detail="Toca el punto en el cuerpo (vista de espalda). Si nada, sigue.">
      <View style={s.mapRow}>
        <BodyMap pains={a.pains} selected={spot} onPick={(sp) => setSpot(spot && spot.zone === sp.zone && spot.side === sp.side ? null : sp)}/>
        <View style={s.legend}>
          {([[1, 'Leve'], [2, 'Moderado'], [3, 'Fuerte']] as const).map(([l, t]) => <View key={l} style={s.legendRow}><View style={[s.dot, { backgroundColor: LEVEL_COLOR(l) }]}/><Text style={s.detail}>{t}</Text></View>)}
        </View>
      </View>
      {spot ? <View style={s.levelBox}>
        <Text style={s.qText}>{spotName(spot)}</Text>
        <View style={s.levels}>
          {PAIN_LEVELS.map((l) => { const on = painAt(spot)?.level === l.id; return <Pressable key={l.id} accessibilityRole="button" accessibilityLabel={l.label} accessibilityState={{ selected: on }}
            onPress={() => setPain(spot, l.id)} style={[s.level, on && { backgroundColor: LEVEL_COLOR(l.id), borderColor: LEVEL_COLOR(l.id) }]}><Text style={[s.levelText, on && s.levelTextOn]}>{l.label}</Text></Pressable>; })}
        </View>
        {painAt(spot) ? <Pressable accessibilityRole="button" onPress={() => { setPain(spot, null); setSpot(null); }}><Text style={s.link}>Ya no me duele</Text></Pressable> : null}
      </View> : null}
      {a.pains.length ? <Text style={s.detail}>{a.pains.length} {a.pains.length === 1 ? 'zona marcada' : 'zonas marcadas'}</Text> : null}
    </Section>

    <Section n={3} title="¿Tienes alguna de estas?" detail="Opcional.">
      <View style={s.grid}>{CONDITIONS.map((c) => <Tile key={c.id} icon={CONDITION_ICON[c.id] ?? 'circle-outline'} label={c.label} on={a.conditions.includes(c.id)} onPress={() => toggleCondition(c.id)}/>)}</View>
    </Section>

    <Section n={4} title="Algo más" detail="Opcional.">
      {more ? <View style={s.card}>
        {nativeDatePickerAvailable() ? <BirthDateField value={birth} onChange={onBirthChange}/>
          : <AppInput label="Fecha de nacimiento (día/mes/año)" value={birth} onChangeText={onBirthChange} keyboardType="numbers-and-punctuation" maxLength={10} placeholder="15/03/1998"/>}
        <AppInput label="Discapacidad o movilidad reducida" value={a.disability ?? ''} onChangeText={(t) => set({ disability: t || null })} maxLength={200} placeholder="Ej. uso prótesis en la pierna izquierda"/>
        <AppInput label="Algo más que debas cuidar" value={a.notes ?? ''} onChangeText={(t) => set({ notes: t || null })} maxLength={500} multiline placeholder="Ej. me duele la espalda al cargar la barra"/>
      </View> : <Pressable accessibilityRole="button" onPress={() => setMore(true)} style={s.addMore}>
        <MaterialCommunityIcons name="plus-circle-outline" size={20} color={colors.accentText}/><Text style={s.link}>Agregar fecha de nacimiento y notas</Text>
      </Pressable>}
    </Section>
  </View>;
}

const s = themed(() => StyleSheet.create({
  root: { gap: 22 },
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  section: { gap: 10 },
  head: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accentSoft, color: colors.accentText, textAlign: 'center', lineHeight: 26, fontSize: 13, fontWeight: '800', overflow: 'hidden' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '800' },
  detail: { color: colors.secondary, fontSize: 12, lineHeight: 17 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48.5%', minHeight: 74, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 12, gap: 6, justifyContent: 'center' },
  tileOn: { borderColor: colors.amber, backgroundColor: colors.amberSoft },
  tileText: { color: colors.text, fontSize: 13, fontWeight: '700', lineHeight: 17 },
  tileTextOn: { color: colors.amber },
  tileCheck: { position: 'absolute', top: 8, right: 8 },
  none: { minHeight: 52, borderRadius: 16, borderWidth: 2, borderColor: colors.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  noneOn: { backgroundColor: colors.green },
  noneText: { color: colors.green, fontSize: 15, fontWeight: '800' }, noneTextOn: { color: 'white' },
  qText: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  yesno: { flexDirection: 'row', gap: 8 },
  yn: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  ynYes: { borderColor: colors.green, backgroundColor: colors.greenSoft }, ynNo: { borderColor: colors.amber, backgroundColor: colors.amberSoft },
  ynText: { color: colors.secondary, fontSize: 15, fontWeight: '800' }, ynTextOn: { color: colors.text },
  warn: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.amberSoft, borderWidth: 1, borderColor: colors.amber },
  warnText: { color: colors.amber, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  mapRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  map: { position: 'relative' },
  spot: { position: 'absolute', width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.secondary, backgroundColor: colors.surface },
  spotOn: { borderColor: colors.blue, borderWidth: 3, transform: [{ scale: 1.15 }] },
  legend: { gap: 8 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  levelBox: { gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  levels: { flexDirection: 'row', gap: 8 },
  level: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  levelText: { color: colors.text, fontSize: 14, fontWeight: '800' }, levelTextOn: { color: 'white' },
  link: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  addMore: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
}));
