import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/Screen';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { Eyebrow, Title } from '@/components/Typography';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import { startPreset, useGymRoutines, type PresetRoutine } from '@/gym/gymRoutines';
import { useGym } from '@/gym/useGym';
import { brandPrimary } from '@/gym/gymData';
import { colors, themed } from '@/theme/colors';

export default function GymRoutinesScreen() {
  const router = useRouter();
  const repository = useTrainingRepository();
  const routines = useGymRoutines();
  const gym = useGym();
  const accent = brandPrimary(gym.info.gym?.brand) ?? colors.blue;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function open(r: PresetRoutine) {
    if (!repository || busy) return;
    setBusy(r.key); setError('');
    try { router.push(`/workout/${await startPreset(repository, r)}` as never); }
    catch (cause) { setError(cause instanceof Error && cause.message === 'CATALOG_OUTDATED' ? 'Actualiza la app para usar esta rutina.' : 'No pudimos iniciar la rutina. Intenta de nuevo.'); }
    finally { setBusy(null); }
  }

  return <Screen>
    <Eyebrow>{gym.info.gym?.name?.toUpperCase() ?? 'TU GIMNASIO'}</Eyebrow>
    <Title>Rutinas del gym</Title>
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {routines.length === 0 ? <EmptyState icon="barbell-outline" title="Aún no hay rutinas" detail="Cuando tu gimnasio publique rutinas, aparecerán aquí." /> : null}
    {routines.map((r) => <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={`Empezar ${r.name}`} disabled={busy !== null} onPress={() => void open(r)}>
      <Card><View style={s.row}>
        <View style={[s.icon, { backgroundColor: `${accent}22` }]}><Ionicons name="barbell" size={20} color={accent}/></View>
        <View style={s.flex}><Text style={s.name}>{r.name}</Text><Text style={s.muted}>{[r.focus, `${r.minutes} min`, `${r.exercises.length} ejercicios`].filter(Boolean).join(' · ')}</Text></View>
        <Text style={[s.go, { color: accent }]}>{busy === r.key ? '…' : 'Empezar'}</Text>
      </View></Card>
    </Pressable>)}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 }, flex: { flex: 1, gap: 2 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 15, fontWeight: '800' }, muted: { color: colors.secondary, fontSize: 12 },
  go: { fontSize: 14, fontWeight: '800' }, error: { color: colors.red, fontSize: 13 },
}));
