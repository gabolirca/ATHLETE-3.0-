import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppInput } from '@/components/AppInput';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import type { Exercise, SessionExercise } from '@/data/trainingTypes';
import { Sheet, sheetStyles as st } from '@/components/Sheet';
import { colors, themed } from '@/theme/colors';
import { freeAlternatives, machineAlternatives } from './busyMachine';
import { Ring, SkeletonRows } from '@/components/Loading';

const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Hoja "Máquina ocupada": variantes para no esperar. Elegir una cambia el ejercicio de la sesión. */
export function BusyMachineSheet({ lockFull = false, onLocked, exercise, onClose, onPick, replaces, onRestore }: { /** Plan gratuito: las variantes de paga van al final y con candado. */ lockFull?: boolean; onLocked?: (e: Exercise) => void; exercise: SessionExercise | null; onClose: () => void; onPick: (e: Exercise, always: boolean) => Promise<void>; /** Este ejercicio está aquí porque tu gym no tiene otro. */ replaces?: string | null; onRestore?: () => Promise<void> }) {
  const repository = useTrainingRepository();
  const [catalog, setCatalog] = useState<Exercise[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!exercise) return;
    setQuery(''); setError(''); setBusy(null); setMissing(false);
    repository?.searchExercises('', { modality: 'all' }).then(setCatalog).catch(() => setCatalog([]));
  }, [exercise, repository]);
  const current = catalog?.find((e) => e.id === exercise?.exerciseId);
  const options = useMemo(() => (missing ? freeAlternatives : machineAlternatives)(current, catalog ?? []), [current, catalog, missing]);
  const results = useMemo(() => {
    const q = fold(query.trim());
    return q.length < 2 || !catalog ? [] : catalog.filter((e) => e.id !== exercise?.exerciseId && fold(e.name).includes(q)).slice(0, 10);
  }, [query, catalog, exercise]);
  if (!exercise) return null;
  const isLocked = (e: Exercise) => lockFull && e.tier === 'pro';
  const openFirst = (list: readonly Exercise[]) => (lockFull ? [...list].sort((a, b) => Number(isLocked(a)) - Number(isLocked(b))) : list);
  const pick = async (e: Exercise) => {
    if (isLocked(e)) { onLocked?.(e); return; }
    setBusy(e.id); setError('');
    try { await onPick(e, missing); onClose(); } catch { setError('No se pudo cambiar el ejercicio. Intenta de nuevo.'); } finally { setBusy(null); }
  };
  const row = (e: Exercise) => <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`Cambiar por ${e.name}`} disabled={busy !== null} onPress={() => void pick(e)} style={s.item}>
    <View style={{ flex: 1 }}><Text style={s.name}>{e.name}</Text><Text style={s.sub}>{e.equipment ?? 'Sin equipo'} · {e.muscleGroup}{e.tier === 'pro' ? ' · PRO' : ''}</Text></View>
    {busy === e.id ? <Ring size={18}/> : <Text style={s.go}>{isLocked(e) ? '🔒' : 'Cambiar'}</Text>}
  </Pressable>;
  return <Sheet visible title={`Cambiar · ${exercise.exerciseName}`} onClose={onClose}>
    <Text style={st.hint}>Haz una variante y sigue con tu rutina. Se conservan las series, repeticiones y descanso del plan.</Text>
    {replaces && onRestore ? <Pressable accessibilityRole="button" onPress={() => void onRestore().then(onClose).catch(() => setError('No se pudo regresar. Intenta de nuevo.'))} style={s.item}>
      <View style={{ flex: 1 }}><Text style={s.name}>Mi gym ya tiene: {replaces}</Text><Text style={s.sub}>Regresa al ejercicio original y deja de cambiarlo</Text></View><Text style={s.go}>Regresar</Text>
    </Pressable> : null}
    <View style={s.item}>
      <View style={{ flex: 1 }}><Text style={s.name}>Mi gym no tiene esta máquina</Text><Text style={s.sub}>Elige una variante y la usaremos siempre en su lugar</Text></View>
      <Switch accessibilityLabel="Mi gym no tiene esta máquina" value={missing} onValueChange={setMissing} trackColor={{ true: colors.blue, false: colors.graphite }}/>
    </View>
    {catalog === null ? <SkeletonRows rows={4} avatar={false}/> : options.length
      ? <><Text style={st.label}>{missing ? 'VARIANTES CON PESO LIBRE PRIMERO' : 'VARIANTES SUGERIDAS'}</Text><View style={s.list}>{openFirst(options).map(row)}</View></>
      : <Text style={st.hint}>No encontramos variantes parecidas. Búscala en el catálogo.</Text>}
    <AppInput label="Buscar otra" defaultValue="" onChangeText={setQuery} placeholder="Ej. mancuerna, polea, prensa" autoCorrect={false}/>
    {results.length ? <View style={s.list}>{openFirst(results).map(row)}</View> : null}
    {error ? <Text accessibilityRole="alert" style={st.error}>{error}</Text> : null}
  </Sheet>;
}

const s = themed(() => StyleSheet.create({
  list: { gap: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 11, backgroundColor: colors.surfaceRaised },
  name: { color: colors.text, fontSize: 14, fontWeight: '700' }, sub: { color: colors.secondary, fontSize: 11, marginTop: 2 },
  go: { color: colors.blue, fontSize: 12, fontWeight: '800' },
}));
