import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StreakBadge, STREAK_WARM, nextMilestone } from '@/brand/DumbbellStreak';
import { Card } from '@/components/Card';
import { LevelBar } from './LevelBar';
import type { StreakSummary } from '@/data/trainingTypes';
import { colors, themed } from '@/theme/colors';

export const STREAK_COLOR = STREAK_WARM;

/** Mensaje de la racha: lo que toca hoy. */
export function streakMessage(s: StreakSummary): string {
  const d = s.days;
  if (d.todayDone) return d.current > 1 ? '¡Hoy ya entrenaste! Racha asegurada.' : '¡Hoy ya entrenaste! Así empieza una racha.';
  if (d.atRisk) return s.programName ? 'Hoy te toca entrenar: hazlo para no perder tu racha.' : 'Entrena hoy para no perder tu racha.';
  if (d.current > 0) return s.programName ? 'Hoy es descanso en tu programa: la racha sigue.' : 'Hoy puedes descansar: la racha sigue.';
  if (d.daysSinceLast !== null && d.daysSinceLast >= 2) return `Llevas ${d.daysSinceLast} días sin entrenar. Hoy es buen día para volver.`;
  return 'Entrena hoy y empieza tu racha.';
}

/**
 * Racha tipo Duolingo pero pensada para entrenar: los días de descanso del programa no la rompen.
 * El ícono es la insignia: la mancuerna dentro de un anillo que se llena hacia la siguiente meta (3, 7, 14, 30… días).
 */
export function StreakCard({ streak, onShare }: { streak: StreakSummary; onShare?: () => void }) {
  const d = streak.days;
  const lit = d.current > 0;
  return <Card accent={lit ? STREAK_COLOR : undefined}>
    <View style={s.row}>
      <StreakBadge days={d.current}/>
      <View style={s.flex}>
        <Text style={s.big} accessibilityLabel={`Racha de ${d.current} días`}>{d.current} <Text style={s.unit}>{d.current === 1 ? 'día' : 'días'}</Text></Text>
        <Text style={s.label}>de racha{d.best > d.current ? ` · tu mejor: ${d.best}` : d.current > 0 && d.best === d.current ? ' · ¡tu mejor racha!' : ''}</Text>
      </View>
      {streak.weeks && streak.weeks.current > 0 ? <View style={s.weeks}><Text style={s.weeksNum}>{streak.weeks.current}</Text><Text style={s.weeksLabel}>{streak.weeks.current === 1 ? 'semana' : 'semanas'}{'\n'}cumplidas</Text></View> : null}
      {lit && onShare ? <Pressable accessibilityRole="button" accessibilityLabel="Compartir mi racha" hitSlop={8} onPress={onShare} style={s.share}><Ionicons name="share-outline" size={20} color={colors.text}/></Pressable> : null}
    </View>
    <Text style={[s.msg, d.atRisk && s.risk]}>{streakMessage(streak)}</Text>
    {lit ? <Text style={s.label}>{(() => { const m = nextMilestone(d.current); const left = m.target - d.current; return `${left} ${left === 1 ? 'día' : 'días'} para la meta de ${m.target}`; })()}</Text> : null}
    {streak.totalDays !== undefined ? <LevelBar totalDays={streak.totalDays}/> : null}
  </Card>;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 }, flex: { flex: 1 },
  big: { color: colors.text, fontSize: 30, fontWeight: '800' }, unit: { fontSize: 15, color: colors.secondary, fontWeight: '700' },
  label: { color: colors.secondary, fontSize: 12 },
  share: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  weeks: { alignItems: 'center' }, weeksNum: { color: colors.green, fontSize: 22, fontWeight: '800' }, weeksLabel: { color: colors.secondary, fontSize: 10, textAlign: 'center' },
  msg: { color: colors.text, fontSize: 13, lineHeight: 19 }, risk: { color: STREAK_COLOR, fontWeight: '800' },
}));
