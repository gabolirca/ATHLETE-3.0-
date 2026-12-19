import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ImageBackground, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import { useGym } from '@/gym/useGym';
import { branchImage } from '@/gym/branchPhotos';
import { useAppRefresh } from '@/brand/useAppRefresh';
import { localDateOfDevice } from '@/lib/localDate';
import { loadChallenge, MEDALS, monthName, myDaysWithLocal, myRank, ordinal, type ChallengeStatus } from '@/challenge/challengeApi';
import { colors, themed } from '@/theme/colors';

/** Reto del mes: tu avance, tu calendario y la batalla entre sedes. */
export default function ChallengeScreen() {
  const router = useRouter();
  const repository = useTrainingRepository();
  const gym = useGym();
  const [status, setStatus] = useState<ChallengeStatus | null | undefined>(undefined);
  const [dates, setDates] = useState<string[]>([]);

  const load = useCallback(async (force = false, isActive: () => boolean = () => true) => {
    const [st, workouts, cardio] = await Promise.all([
      loadChallenge({ force }),
      repository?.listHistory().catch(() => []) ?? [],
      repository?.listCardio().catch(() => []) ?? [],
    ]);
    if (!isActive()) return;
    setStatus(st);
    setDates([...workouts.map((w) => localDateOfDevice(new Date(w.startedAt))), ...cardio.map((c) => c.localDate)]);
  }, [repository]);
  useFocusEffect(useCallback(() => { let active = true; void load(false, () => active); return () => { active = false; }; }, [load]));
  const refresh = useAppRefresh(useCallback(() => load(true), [load]));

  if (status === undefined) return <Screen><Title>Reto del mes</Title></Screen>;
  if (status === null) return <Screen><Title>Reto del mes</Title><EmptyState icon="trophy-outline" title="Entra con tu cuenta" detail="El reto mensual se cuenta en la nube para que tu sede compita con las demás." action="Ir a mi cuenta" onAction={() => router.push('/account/login' as never)}/></Screen>;

  const days = myDaysWithLocal(status, dates);
  const done = days >= status.goal;
  const rank = myRank(status);
  const mine = status.branches.find((b) => b.mine) ?? null;
  const branch = gym.info.branches.find((b) => b.slug === status.myBranch) ?? gym.info.branches[0];
  const maxAvg = Math.max(1, ...status.branches.map((b) => b.avgDays));
  const trained = new Set(dates.filter((d) => d.startsWith(status.month.slice(0, 7))));
  const today = localDateOfDevice(new Date());

  return <Screen refreshing={refresh.refreshing} onRefresh={refresh.onRefresh}>
    <ImageBackground source={branchImage(branch) ?? undefined} resizeMode="cover" style={s.hero} imageStyle={s.heroImg}>
      <View style={s.veil}/>
      <Text style={s.eyebrow}>RETO DE {monthName(status.month).toUpperCase()}</Text>
      <Text style={s.heroTitle}>{status.title}</Text>
      <View style={s.heroRow}>
        <Ring value={days} goal={status.goal} done={done}/>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.heroBig}>{done ? '¡Cumplido! 🏆' : `Faltan ${status.goal - days} ${status.goal - days === 1 ? 'día' : 'días'}`}</Text>
          <Text style={s.heroSub}>Quedan {status.daysLeft + 1} días del mes</Text>
          {rank ? <Text style={s.heroSub}>{branch?.name ?? 'Tu sede'} va {ordinal(rank)} de {status.branches.length}</Text> : null}
        </View>
      </View>
    </ImageBackground>
    {status.detail ? <Text style={s.detail}>{status.detail}</Text> : null}

    <View style={s.card}>
      <View style={s.cardHead}><MaterialCommunityIcons name="calendar-month" size={18} color={colors.blue}/><Text style={s.cardTitle}>Tus días de {monthName(status.month)}</Text></View>
      <MonthGrid month={status.month} trained={trained} today={today}/>
      <Text style={s.note}>Cuenta un día por cada día que entrenes, fuerza o cardio.</Text>
    </View>

    <View style={s.card}>
      <View style={s.cardHead}><MaterialCommunityIcons name="sword-cross" size={18} color={colors.amber}/><Text style={s.cardTitle}>Batalla de sedes</Text></View>
      {status.branches.map((b, i) => <View key={b.slug} style={[s.rankRow, b.mine && s.rankMine]}>
        <View style={[s.medal, { backgroundColor: MEDALS[i] ?? colors.surfaceRaised }]}><Text style={s.medalText}>{i + 1}</Text></View>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={s.rankTop}><Text style={s.rankName} numberOfLines={1}>{b.name}</Text>{b.mine ? <Text style={s.mineTag}>TU SEDE</Text> : null}</View>
          <View style={s.track}><View style={[s.fill, { width: `${Math.max(4, (b.avgDays / maxAvg) * 100)}%`, backgroundColor: b.mine ? colors.blue : colors.secondary }]}/></View>
          <Text style={s.rankInfo}>{b.avgDays} días por socio · {b.finishers} {b.finishers === 1 ? 'lo cumplió' : 'lo cumplieron'}</Text>
        </View>
      </View>)}
      <Text style={s.note}>Gana la sede con más días entrenados por socio. Solo se ven totales, nunca nombres.</Text>
    </View>

    <View style={s.tiles}>
      <Tile icon="trophy-variant" value={String(status.completedMonths + (done ? 1 : 0))} label="RETOS CUMPLIDOS" color={colors.amber}/>
      <Tile icon="account-group" value={String(mine?.participants ?? 0)} label="ENTRENANDO EN TU SEDE" color={colors.green}/>
    </View>
  </Screen>;
}

function Ring({ value, goal, done }: { value: number; goal: number; done: boolean }) {
  const r = 38; const c = 2 * Math.PI * r; const pct = Math.min(1, value / Math.max(1, goal));
  return <View style={s.ring}>
    <Svg width={92} height={92}><Circle cx={46} cy={46} r={r} stroke="rgba(255,255,255,0.25)" strokeWidth={9} fill="none"/>
      <Circle cx={46} cy={46} r={r} stroke={done ? '#F5B841' : '#F01414'} strokeWidth={9} fill="none" strokeDasharray={`${pct * c} ${c}`} strokeLinecap="round" rotation={-90} origin="46, 46"/></Svg>
    <View style={s.ringCenter}><Text style={s.ringValue}>{value}</Text><Text style={s.ringGoal}>de {goal}</Text></View>
  </View>;
}

function MonthGrid({ month, trained, today }: { month: string; trained: Set<string>; today: string }) {
  const [y, m] = [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
  const total = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // lunes primero
  const cells = [...Array<null>(lead).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  return <View style={s.grid}>
    {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <Text key={`h${i}`} style={s.gridHead}>{d}</Text>)}
    {cells.map((d, i) => {
      if (d === null) return <View key={`e${i}`} style={s.cell}/>;
      const iso = `${month.slice(0, 8)}${String(d).padStart(2, '0')}`;
      const on = trained.has(iso);
      return <View key={iso} style={s.cell} accessibilityLabel={`${d}: ${on ? 'entrenaste' : 'sin entrenar'}`}>
        <View style={[s.day, on && s.dayOn, iso === today && s.dayToday]}>
          {on ? <MaterialCommunityIcons name="dumbbell" size={13} color="white"/> : <Text style={[s.dayText, iso > today && s.dayFuture]}>{d}</Text>}
        </View>
      </View>;
    })}
  </View>;
}

function Tile({ icon, value, label, color }: { icon: string; value: string; label: string; color: string }) {
  return <View style={[s.tile, { borderColor: color }]}>
    <MaterialCommunityIcons name={icon as never} size={22} color={color}/><Text style={s.tileValue}>{value}</Text><Text style={s.tileLabel}>{label}</Text>
  </View>;
}

const s = themed(() => StyleSheet.create({
  hero: { borderRadius: 22, overflow: 'hidden', padding: 16, gap: 8, backgroundColor: colors.surfaceRaised },
  heroImg: { borderRadius: 22 },
  veil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  eyebrow: { color: '#F5B841', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { color: 'white', fontSize: 24, fontWeight: '900' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  heroBig: { color: 'white', fontSize: 20, fontWeight: '900' }, heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  ring: { width: 92, height: 92, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center' }, ringValue: { color: 'white', fontSize: 28, fontWeight: '900' }, ringGoal: { color: 'rgba(255,255,255,0.8)', fontSize: 11 },
  detail: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  card: { borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 14, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 }, cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  gridHead: { width: `${100 / 7}%`, textAlign: 'center', color: colors.muted, fontSize: 11, fontWeight: '800', marginBottom: 4 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  day: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  dayOn: { backgroundColor: colors.blue }, dayToday: { borderWidth: 2, borderColor: colors.amber },
  dayText: { color: colors.text, fontSize: 12, fontWeight: '700' }, dayFuture: { color: colors.muted },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: 'transparent' },
  rankMine: { borderColor: colors.blue, backgroundColor: colors.accentSoft },
  medal: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, medalText: { color: '#111', fontSize: 14, fontWeight: '900' },
  rankTop: { flexDirection: 'row', alignItems: 'center', gap: 8 }, rankName: { color: colors.text, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  mineTag: { color: colors.blue, fontSize: 10, fontWeight: '900' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceRaised, overflow: 'hidden' }, fill: { height: 8, borderRadius: 4 },
  rankInfo: { color: colors.secondary, fontSize: 11 },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderRadius: 16, borderWidth: 1, backgroundColor: colors.surface, padding: 12, gap: 4 },
  tileValue: { color: colors.text, fontSize: 24, fontWeight: '900' }, tileLabel: { color: colors.secondary, fontSize: 10, fontWeight: '800' },
}));
