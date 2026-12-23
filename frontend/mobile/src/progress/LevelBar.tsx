import { StyleSheet, Text, View } from 'react-native';
import { athleteLevel } from '@athlete/domain';
import { BRAND_COLOR } from '@/brand/assets';
import { colors, themed } from '@/theme/colors';

/** Nivel griego (Mortal → Olímpico) y cuánto falta para el siguiente. No baja nunca. */
export function LevelBar({ totalDays }: { totalDays: number }) {
  const lv = athleteLevel(totalDays);
  const tint = lv.level.color ?? BRAND_COLOR;
  const left = lv.next ? `${lv.toNext} ${lv.toNext === 1 ? 'día' : 'días'} para ${lv.next.name}` : '¡Nivel máximo!';
  return <View style={s.level} accessible accessibilityLabel={`Nivel ${lv.level.name}. ${totalDays} días entrenados. ${left}`}>
    <View style={s.top}><Text style={s.name}><Text style={{ color: tint }}>● </Text>NIVEL {lv.level.name.toUpperCase()}</Text><Text style={s.next}>{left}</Text></View>
    <View style={s.track}><View style={[s.fill, { width: `${Math.round(lv.progress * 100)}%`, backgroundColor: tint }]}/></View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  level: { gap: 6, marginTop: 2 }, top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }, next: { color: colors.secondary, fontSize: 11 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceRaised, overflow: 'hidden' }, fill: { height: 6, borderRadius: 3 },
}));
