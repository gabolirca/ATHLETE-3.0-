import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, themed } from '@/theme/colors';
import { monthName, myDaysWithLocal, myRank, ordinal, type ChallengeStatus } from './challengeApi';

/** Tarjeta del reto en Inicio: una bolita por cada día de la meta; se llenan conforme entrenas. */
export function ChallengeCard({ status, localDates, onPress }: { status: ChallengeStatus; localDates: readonly string[]; onPress: () => void }) {
  const days = myDaysWithLocal(status, localDates);
  const done = days >= status.goal;
  const rank = myRank(status);
  const left = Math.max(0, status.goal - days);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Reto de ${monthName(status.month)}: ${days} de ${status.goal} días`} onPress={onPress}
    style={({ pressed }) => [s.card, done && s.cardDone, pressed && { opacity: 0.85 }]}>
    <View style={s.top}>
      <View style={s.badge}><MaterialCommunityIcons name={done ? 'trophy' : 'trophy-outline'} size={18} color={colors.amber}/></View>
      <View style={{ flex: 1 }}>
        <Text style={s.eyebrow}>RETO DE {monthName(status.month).toUpperCase()}</Text>
        <Text style={s.title} numberOfLines={2}>{status.title}</Text>
      </View>
      <Text style={s.count}>{days}<Text style={s.countGoal}>/{status.goal}</Text></Text>
    </View>
    <View style={s.dots}>{Array.from({ length: status.goal }, (_, i) =>
      <View key={i} style={[s.dot, i < days ? s.dotOn : null, i < days && done ? s.dotDone : null]}/>)}</View>
    <View style={s.bottom}>
      <Text style={s.info}>{done ? '¡Reto cumplido! 🏆' : `Te faltan ${left} ${left === 1 ? 'día' : 'días'} · quedan ${status.daysLeft + 1} del mes`}</Text>
      {rank ? <Text style={s.rank}>Tu sede va {ordinal(rank)} 🔥</Text> : null}
    </View>
  </Pressable>;
}

const s = themed(() => StyleSheet.create({
  card: { borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 14, gap: 12 },
  cardDone: { borderColor: colors.amber },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.amberSoft, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: colors.amber, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  count: { color: colors.text, fontSize: 28, fontWeight: '900' }, countGoal: { color: colors.secondary, fontSize: 16, fontWeight: '700' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  dotOn: { backgroundColor: colors.blue, borderColor: colors.blue }, dotDone: { backgroundColor: colors.amber, borderColor: colors.amber },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  info: { color: colors.secondary, fontSize: 12, flex: 1 }, rank: { color: colors.text, fontSize: 12, fontWeight: '800' },
}));
