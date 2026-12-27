import { SourcesLink } from '@/legal/SourcesLink';
import { useCallback, useRef, useState } from 'react';
import { cancelOpenWorkoutReminder, remindOpenWorkout } from '@/notifications/trainingReminder';
import { DEFAULT_REST_SECONDS, RestTimerBar, RestTimerFullScreen, useRestTimer } from '@/components/RestTimer';
import { useStrictRest } from '@/settings/devicePrefs';
import { formatWeight, useWeightUnits, type WeightUnit } from '@/settings/weightUnits';
import { BlockHeader, clock, isWholeBlock } from '@/workout/blocks';
import { formatPrescription } from '@/program/format';
import { exerciseProgress, isLoggedWorkingSet, nextStepLabel, workoutGuide, type ExerciseProgress, type ExerciseStatus } from '@/workout/guide';
import { NewRecordBadge } from '@/progress/records';
import { exerciseSuggestion, formatSuggestion } from '@/workout/coach';
import { TimedSetEditor } from '@/components/TimedSetEditor';
import { BusyMachineSheet } from '@/workout/BusyMachineSheet';
import { getSwaps, pendingSwaps, removeSwap, saveSwap, type ExerciseSwaps } from '@/workout/exerciseSwaps';
import { SetStrip } from '@/workout/SetStrip';
import { display } from '@/theme/fonts';
import type { SessionExercise, TrainingSet, WorkoutBlock } from '@/data/trainingTypes';
import { AppInput } from '@/components/AppInput';
import { isPastWorkout } from '@/data/OfficialTrainingRepository';
import { dayLabel, localDateOfDevice } from '@/lib/localDate';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { ExercisePicker } from '@/components/ExercisePicker';
import { showLocked, useFullVersion } from '@/plan/fullVersion';
import { SetEditor } from '@/components/SetEditor';
import { Eyebrow, Label, Title } from '@/components/Typography';
import { Screen, Row } from '@/components/Screen';
import { LocalSaveBadge } from '@/components/SyncBadge';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import type { WorkoutDetail } from '@/data/trainingTypes';
import { colors, themed } from '@/theme/colors';
import { ScreenSkeleton } from '@/components/Loading';

export default function WorkoutScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const repository = useTrainingRepository();
  const plan = useFullVersion();
  // Sesión libre o de rutina: en el plan gratuito solo se agregan ejercicios gratis (los que ya trae la rutina se quedan).
  const lockFull = !plan.full && !plan.loading;
  const [detail, setDetail] = useState<WorkoutDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [finishError, setFinishError] = useState('');
  const [actionError, setActionError] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [duration, setDuration] = useState('60');
  const timer = useRestTimer();
  const timerStarted = useRef(new Set<string>());
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [openSets, setOpenSets] = useState<Set<string>>(new Set());
  const [units, setUnit] = useWeightUnits();
  const [strictRest] = useStrictRest();
  const [sessionRpe, setSessionRpe] = useState<number | null>(null);
  const [swaps, setSwaps] = useState<ExerciseSwaps>({});
  const [swapNote, setSwapNote] = useState('');
  const [busyFor, setBusyFor] = useState<SessionExercise | null>(null);

  const refresh = useCallback(async (showLoading = true) => {
    if (!repository) return;
    if (showLoading) setLoading(true);
    try {
      let next = await repository.getWorkout(sessionId);
      const saved = await getSwaps();
      setSwaps(saved);
      // Máquinas que tu gym no tiene: se cambian solas, solo en una sesión de hoy y antes de registrar algo.
      const todo = next && next.workout.state === 'active' && !isPastWorkout(next.workout.startedAt) ? pendingSwaps(next.exercises, saved) : [];
      for (const { sessionExerciseId, swap } of todo) await repository.swapWorkoutExercise(sessionId, sessionExerciseId, swap.to);
      if (todo.length) { next = await repository.getWorkout(sessionId); setSwapNote(todo.map((t) => `${t.swap.fromName} → ${t.swap.toName}`).join(' · ')); }
      setDetail(next); setLoadError(false);
    }
    catch { setLoadError(true); }
    finally { if (showLoading) setLoading(false); }
  }, [repository, sessionId]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  async function finish() {
    if (!repository || !detail) return;
    let durationMinutes: number | undefined;
    if (isPastWorkout(detail.workout.startedAt)) {
      const n = Number(duration.trim());
      if (!/^\d{1,3}$/.test(duration.trim()) || n < 1 || n > 600) { setFinishError('Indica cuántos minutos duró (entre 1 y 600).'); return; }
      durationMinutes = n;
    }
    setFinishing(true); setFinishError('');
    try { await repository.finishWorkout(sessionId, { ...(durationMinutes ? { durationMinutes } : {}), sessionRpe }); void cancelOpenWorkoutReminder(); router.replace(`/history/${sessionId}`); }
    catch (error) { setFinishError(error instanceof Error && error.message === 'WORKOUT_REQUIRES_RECORDED_SET' ? 'Registra al menos una serie con peso o repeticiones antes de finalizar.' : 'No pudimos finalizar la sesión. La información sigue guardada localmente.'); }
    finally { setFinishing(false); }
  }

  if (loading) return <Screen><ScreenSkeleton cards={3} label="Cargando sesión guardada"/></Screen>;
  if (loadError) return <Screen><Title>Sesión</Title><EmptyState icon="alert-circle-outline" title="No pudimos cargar la sesión" detail="La base local no se modificó. Intenta volver a abrirla." action="Reintentar" onAction={() => void refresh()}/></Screen>;
  if (!detail) return <Screen><Title>Sesión</Title><EmptyState title="Sesión no disponible" detail="Puede que se haya eliminado de este dispositivo." action="Ir a Entrenar" onAction={() => router.replace('/train')}/></Screen>;

  const past = isPastWorkout(detail.workout.startedAt);
  const guide = workoutGuide(detail.exercises);
  const active = detail.workout.state === 'active';
  // Programa híbrido: la sesión viene por bloques (calentamiento, fuerza, WOD, cardio…).
  const blocks: WorkoutBlock[] = detail.blocks ?? [];
  const hasBlocks = blocks.length > 0;
  const prescription = (e: SessionExercise) => formatPrescription({ sets: e.setsTarget, repsMin: e.repsTarget, repsMax: e.repsMax ?? e.repsTarget, durationSeconds: e.targetDurationSeconds ?? null, distanceMeters: e.targetDistanceMeters ?? null, perSide: e.perSide ?? false });
  const confirmRemove = (exercise: SessionExercise) => Alert.alert(`¿Quitar ${exercise.exerciseName}?`, exercise.sets.some((x) => x.reps !== null || x.durationSeconds || x.distanceMeters) ? 'Se borran también sus series de hoy.' : undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Quitar', style: 'destructive', onPress: () => { void (async () => {
      try { await repository?.removeWorkoutExercise(sessionId, exercise.id); setActionError(''); await refresh(false); }
      catch { setActionError('No se pudo quitar el ejercicio. Intenta de nuevo.'); }
    })(); } },
  ]);
  const refreshQuiet = async () => { const updated = repository ? await repository.getWorkout(sessionId) : null; if (updated) setDetail(updated); };
  const renderExercise = (exercise: SessionExercise, exIndex: number) => {
      const status = guide.statuses[exIndex] ?? 'free';
      const progress = exerciseProgress(exercise);
      // Abierto: el actual, los libres o los que el usuario abrió. Plegados: los terminados y los que vienen.
      const open = toggled.has(exercise.id) ? status === 'done' || status === 'upcoming' : status === 'current' || status === 'free';
      const loggedSets = exercise.sets.filter(isLoggedWorkingSet);
      const suggestion = detail.workout.state === 'active' ? exerciseSuggestion(exercise) : null;
      return <View key={exercise.id} style={s.exerciseBlock}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${exercise.exerciseName}, ${statusLabel(status, progress)}`} accessibilityState={{ expanded: open }}
        onPress={() => setToggled((cur) => { const next = new Set(cur); if (next.has(exercise.id)) next.delete(exercise.id); else next.add(exercise.id); return next; })}>
      <Card accent={status === 'current' ? colors.blue : status === 'done' ? colors.green : colors.graphite}><Row><View style={{flex:1}}>
        <View style={s.statusRow}>
          {status === 'current' ? <Text style={s.now}>AHORA</Text> : null}
          {status === 'done' ? <Text style={s.doneTag}>✓ COMPLETADO</Text> : null}
          {status === 'upcoming' ? <Text style={s.upcoming}>DESPUÉS</Text> : null}
          <Eyebrow>{hasBlocks ? (prescription(exercise) || 'EJERCICIO').toUpperCase() : exercise.setsTarget ? `${exercise.setsTarget} × ${exercise.repsTarget ?? '—'} REPS` : 'EJERCICIO'}</Eyebrow>
        </View>
        <Text style={s.exerciseName}>{exercise.exerciseName}</Text>
        <Text style={s.detail}>{progress.target !== null ? (progress.complete ? `${progress.done} de ${progress.target} series hechas` : `Serie ${progress.done + 1} de ${progress.target}`) : `${progress.done} ${progress.done === 1 ? 'serie' : 'series'}`}{exercise.restSeconds ? ` · descanso ${exercise.restSeconds} s` : ''}</Text>
        {!open && loggedSets.length ? <Text style={s.summary}>{loggedSets.map((x) => setSummary(x, units[exercise.exerciseId] ?? 'kg')).join(' · ')}</Text> : null}
      </View>
      {open ? <Pressable accessibilityRole="button" accessibilityLabel={`Agregar serie a ${exercise.exerciseName}`} onPress={async () => { try { await repository?.addSet(sessionId, exercise.id); setActionError(''); await refresh(false); } catch { setActionError('No se pudo agregar la serie. Intenta de nuevo.'); } }} style={s.addSet}><Ionicons name="add" size={18} color={colors.blue}/><Text style={s.addSetText}>Serie</Text></Pressable>
        : <Ionicons name="chevron-down" size={18} color={colors.secondary}/>}
      </Row></Card></Pressable>
      {open ? <>
      {status === 'current' ? <SetStrip sets={exercise.sets} target={exercise.setsTarget} unit={units[exercise.exerciseId] ?? 'kg'}/> : null}
      {exercise.previous ? <Text style={s.previous}>
        La vez pasada · {dayLabel(exercise.previous.localDate, localDateOfDevice(new Date()))}: {exercise.previous.sets.map((p) => p.weightKg === null ? `${p.reps ?? '—'} reps` : `${formatWeight(p.weightKg, units[exercise.exerciseId] ?? 'kg')} × ${p.reps ?? '—'}`).join(' · ')}
      </Text> : null}
      {suggestion ? <View style={s.suggestBox} accessibilityLabel={`Sugerencia de hoy: ${formatSuggestion(suggestion)}. ${suggestion.reason}`}>
        <Text style={s.suggestTitle}>Sugerencia de hoy · {formatSuggestion(suggestion)}</Text>
        <Text style={s.suggestReason}>{suggestion.reason}</Text>
        <SourcesLink/>
      </View> : null}
      <NewRecordBadge records={exercise.newRecords ?? []}/>
      {exercise.modality === 'cardio' || exercise.loadType === 'time' ? exercise.sets.filter((set, i) => i < Math.max(exercise.setsTarget ?? 1, exercise.sets.filter((x) => x.durationSeconds || x.distanceMeters).length + (active && !progress.complete ? 1 : 0))).map((set, index) =>
        <TimedSetEditor key={set.id} set={set} label={(exercise.setsTarget ?? 1) > 1 ? `SERIE ${index + 1}` : 'REGISTRO'} targetSeconds={exercise.targetDurationSeconds ?? null} targetMeters={exercise.targetDistanceMeters ?? null}
          withTimer={exercise.loadType === 'time'}
          onSave={async (values) => {
            await repository?.saveSet(sessionId, set.id, values);
            const updated = repository ? await repository.getWorkout(sessionId) : null;
            if (updated) setDetail(updated);
            if (active && exercise.loadType === 'time' && !timerStarted.current.has(set.id)) {
              timerStarted.current.add(set.id);
              if (active && !isPastWorkout(detail!.workout.startedAt)) void remindOpenWorkout(sessionId);
              const finishedAll = updated ? workoutGuide(updated.exercises).allComplete : false;
              if (!finishedAll) timer.start(exercise.restSeconds ?? DEFAULT_REST_SECONDS, updated ? nextStepLabel(updated.exercises, exIndex) : `Siguiente: ${exercise.exerciseName}`);
            }
          }}/>)
      : (() => {
        const unit: WeightUnit = units[exercise.exerciseId] ?? 'kg';
        const isDone = (x: TrainingSet) => isLoggedWorkingSet(x) || (x.isWarmup && x.reps !== null);
        const firstOpen = exercise.sets.find((x) => !isDone(x)) ?? null;
        // Una serie hecha se pliega cuando ya respondiste el esfuerzo o ya registraste la siguiente: así no se cierra mientras eliges.
        const folded = (x: TrainingSet) => isDone(x) && !openSets.has(x.id) && (x.rir !== null || x.isWarmup || exercise.sets.some((y) => y.setIndex > x.setIndex && isDone(y)));
        const showCurrent = firstOpen !== null && !(progress.complete && !toggled.has(exercise.id));
        const visible = exercise.sets.filter((x) => isDone(x) || (showCurrent && x.id === firstOpen?.id));
        return visible.map((set) => folded(set)
          ? <Pressable key={set.id} accessibilityRole="button" accessibilityLabel={`Serie ${set.setIndex + 1} hecha: ${setSummary(set, unit)}. Tocar para editar`} onPress={() => setOpenSets((cur) => new Set(cur).add(set.id))} style={s.doneSet}>
              <Text style={s.doneSetText}>✓ SERIE {set.setIndex + 1}{exercise.setsTarget && set.setIndex < exercise.setsTarget ? `/${exercise.setsTarget}` : ''}{set.isWarmup ? ' · calentamiento' : ''}</Text>
              <Text style={s.doneSetValue}>{setSummary(set, unit)}{set.rir !== null ? ` · ${set.rir} en reserva` : ''}</Text>
            </Pressable>
          : renderSetEditor(set, unit));
        function renderSetEditor(set: TrainingSet, unit: WeightUnit) {
        const prev = exercise.previous?.sets[set.setIndex] ?? null;
        return <SetEditor key={set.id} set={set} unit={unit} onUnitChange={(u) => setUnit(exercise.exerciseId, u)} bodyweight={exercise.loadType === 'bodyweight' || exercise.loadType === 'assisted'} total={exercise.setsTarget}
          targetRir={exercise.targetRir ?? null} previous={prev ? { weightKg: prev.weightKg, reps: prev.reps } : null} suggestion={suggestion ? { weightKg: suggestion.weightKg, reps: suggestion.reps } : null} onSave={async (values) => {
          await repository?.saveSet(sessionId, set.id, values);
          const updated = repository ? await repository.getWorkout(sessionId) : null;
          if (updated) setDetail(updated);
          // El descanso arranca una sola vez por serie: cuando una serie de trabajo ya tiene repeticiones.
          if (!values.isWarmup && values.reps !== null && !timerStarted.current.has(set.id)) {
            timerStarted.current.add(set.id);
              if (active && !isPastWorkout(detail!.workout.startedAt)) void remindOpenWorkout(sessionId);
            const label = updated ? nextStepLabel(updated.exercises, exIndex) : `Siguiente: ${exercise.exerciseName}`;
            const finishedAll = updated ? workoutGuide(updated.exercises).allComplete : false;
            if (!finishedAll) timer.start(exercise.restSeconds ?? DEFAULT_REST_SECONDS, label);
          }
        }} />;
        }
      })()}
      {active && status !== 'done' ? <Pressable accessibilityRole="button" accessibilityLabel={`Máquina ocupada: ver variantes de ${exercise.exerciseName}`} onPress={() => setBusyFor(exercise)} style={s.busy}>
        <Ionicons name="swap-horizontal" size={15} color={colors.amber}/><Text style={s.busyText}>¿Ocupada o no la hay? Ver variantes</Text></Pressable> : null}
      {active && (!detail.trainingDayId || !exercise.fromPlan) ? <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${exercise.exerciseName}`} onPress={() => confirmRemove(exercise)} style={s.remove}>
        <Ionicons name="trash-outline" size={14} color={colors.red}/><Text style={s.removeText}>Quitar ejercicio</Text></Pressable> : null}
      </> : null}
    </View>;
  };
  return <View style={s.root}><Screen>
    <View><Eyebrow>{past
      ? `${dayLabel(localDateOfDevice(new Date(detail.workout.startedAt)), localDateOfDevice(new Date()))} · ${new Date(detail.workout.startedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`.toUpperCase()
      : `INICIADA ${new Date(detail.workout.startedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`}</Eyebrow><Title>{detail.dayName ?? (past ? 'Entrenamiento pasado' : 'Entrenamiento')}</Title></View>
    <LocalSaveBadge status={detail.workout.syncStatus}/>
    {detail.exercises.length === 0 ? <EmptyState icon="barbell-outline" title="Agrega tu primer ejercicio" detail="Elige un ejercicio del catálogo local y registra tus series." action={showPicker ? undefined : 'Buscar ejercicios'} onAction={() => setShowPicker(true)}/> : null}
    {guide.guided && !hasBlocks && detail.workout.state === 'active' ? <Card accent={guide.allComplete ? colors.green : colors.blue}>
      <Text style={s.guideTitle}>{guide.allComplete ? '¡Rutina completa! Finaliza y guarda' : `Ejercicio ${(guide.currentIndex ?? 0) + 1} de ${detail.exercises.length}`}</Text>
      <View style={s.track}><View style={[s.fill, { width: `${guide.setsTarget ? Math.round((guide.setsDone / guide.setsTarget) * 100) : 0}%` }, guide.allComplete && s.fillDone]}/></View>
      <Text style={s.detail}>{guide.setsDone} de {guide.setsTarget} series</Text>
    </Card> : null}
    {hasBlocks ? blocks.map((block) => {
      const inBlock = detail.exercises.map((e, i) => [e, i] as const).filter(([e]) => e.blockId === block.id);
      return <View key={block.id} style={s.block}>
        <BlockHeader block={block} editable={active} onRest={(seconds, label) => timer.start(seconds, label)} onSaveResult={async (r) => { await repository?.saveBlockResult(sessionId, block.id, r); await refreshQuiet(); }}/>
        {isWholeBlock(block.format)
          ? <Card>{inBlock.map(([e]) => <View key={e.id} style={s.wodRow}><Text style={s.wodName}>{e.exerciseName}</Text><Text style={s.wodPresc}>{prescription(e)}</Text></View>)}</Card>
          : inBlock.map(([e, i]) => renderExercise(e, i))}
      </View>;
    }) : detail.exercises.map((exercise, exIndex) => renderExercise(exercise, exIndex))}
    {hasBlocks && detail.exercises.some((e) => !blocks.some((b) => b.id === e.blockId)) ? <>
      <Eyebrow>OTROS EJERCICIOS</Eyebrow>
      {detail.exercises.map((e, i) => [e, i] as const).filter(([e]) => !blocks.some((b) => b.id === e.blockId)).map(([e, i]) => renderExercise(e, i))}
    </> : null}
    {detail.exercises.length ? <ActionButton secondary onPress={() => setShowPicker((value) => !value)}>{showPicker ? 'Cerrar catálogo' : '＋ Agregar ejercicio'}</ActionButton> : null}
    {showPicker ? <ExercisePicker lockFull={lockFull} onLocked={(e) => showLocked(e.name, !plan.trialUsed)} onSelect={async (exercise) => { try { await repository?.addExercise(sessionId, exercise.id); setActionError(''); setShowPicker(false); await refresh(false); } catch { setActionError('No se pudo agregar el ejercicio. Intenta de nuevo.'); } }} /> : null}
    {swapNote ? <Text style={s.detail}>Cambiamos lo que tu gym no tiene: {swapNote}</Text> : null}
    {actionError ? <Text accessibilityRole="alert" style={s.error}>{actionError}</Text> : null}
    {past && detail.workout.state === 'active' ? <AppInput label="¿Cuánto duró? (minutos)" defaultValue={duration} onChangeText={setDuration} keyboardType="number-pad" maxLength={3}/> : null}
    {active ? <Card>
      <Eyebrow>¿QUÉ TAN DURA FUE LA SESIÓN? (RPE)</Eyebrow>
      <Text style={s.detail}>1 = muy fácil · 10 = esfuerzo máximo. Con esto se calcula tu carga de la semana.</Text>
      <View style={s.rpeRow}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <Pressable key={n} accessibilityRole="button" accessibilityLabel={`RPE ${n}`} accessibilityState={{ selected: sessionRpe === n }} onPress={() => setSessionRpe(sessionRpe === n ? null : n)} style={[s.rpe, sessionRpe === n && s.rpeOn]}><Text style={[s.rpeText, sessionRpe === n && s.rpeTextOn]}>{n}</Text></Pressable>)}</View>
    </Card> : null}
    {finishError ? <Text accessibilityRole="alert" style={s.error}>{finishError}</Text> : null}
    <ActionButton onPress={finish} loading={finishing} disabled={detail.workout.state !== 'active'}>Finalizar y guardar sesión</ActionButton>
    {timer.active ? <View style={{ height: 84 }}/> : null}
    <BusyMachineSheet lockFull={lockFull} onLocked={(e) => { setBusyFor(null); setTimeout(() => showLocked(e.name, !plan.trialUsed), 450); /* iOS: el aviso espera a que cierre la hoja */ }} exercise={busyFor} onClose={() => setBusyFor(null)} replaces={busyFor ? Object.values(swaps).find((x) => x.to === busyFor.exerciseId)?.fromName ?? null : null}
      onRestore={async () => { const [from] = Object.entries(swaps).find(([, x]) => x.to === busyFor!.exerciseId)!; await removeSwap(from); await repository?.swapWorkoutExercise(sessionId, busyFor!.id, from); await refresh(false); }}
      onPick={async (e, always) => {
        // Volver a elegir a mano el ejercicio original también quita el cambio automático.
        if (always) await saveSwap({ id: busyFor!.exerciseId, name: busyFor!.exerciseName }, { id: e.id, name: e.name }); else if (swaps[e.id]) await removeSwap(e.id);
        await repository?.swapWorkoutExercise(sessionId, busyFor!.id, e.id); setActionError(''); await refresh(false); }}/>
  </Screen>{strictRest ? <RestTimerFullScreen timer={timer}/> : <RestTimerBar timer={timer}/>}</View>;
}

/** "60 kg × 10", "135 lb × 8", "12 reps", "0:45", "500 m". */
export function setSummary(set: Pick<TrainingSet, 'weightKg' | 'reps' | 'durationSeconds' | 'distanceMeters'>, unit: WeightUnit = 'kg'): string {
  if (set.reps === null && (set.durationSeconds || set.distanceMeters)) return [set.durationSeconds ? clock(set.durationSeconds) : null, set.distanceMeters ? `${set.distanceMeters} m` : null].filter(Boolean).join(' · ');
  if (set.weightKg === null) return `${set.reps ?? '—'} reps`;
  return `${formatWeight(set.weightKg, unit)} × ${set.reps ?? '—'}`;
}

function statusLabel(status: ExerciseStatus, p: ExerciseProgress): string {
  if (status === 'done') return 'completado';
  if (status === 'current') return p.target ? `ahora, serie ${p.done + 1} de ${p.target}` : 'ahora';
  if (status === 'upcoming') return 'después';
  return `${p.done} series`;
}

const s=themed(() => StyleSheet.create({root:{flex:1},busy:{flexDirection:'row',alignItems:'center',gap:6,alignSelf:'flex-start',paddingVertical:8,paddingHorizontal:12,borderRadius:10,borderWidth:1,borderColor:colors.amber,backgroundColor:colors.amberSoft},busyText:{color:colors.amber,fontSize:12,fontWeight:'800'},doneSet:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,borderWidth:1,borderColor:colors.border,borderRadius:12,paddingHorizontal:12,paddingVertical:10,backgroundColor:colors.surface},doneSetText:{color:colors.green,fontSize:11,fontWeight:'800',letterSpacing:0.5},doneSetValue:{color:colors.text,fontSize:13,fontWeight:'700'},remove:{flexDirection:'row',alignItems:'center',gap:5,alignSelf:'flex-start',paddingVertical:6,paddingHorizontal:4},removeText:{color:colors.red,fontSize:12,fontWeight:'700'},block:{gap:9},wodRow:{flexDirection:'row',justifyContent:'space-between',gap:10},wodName:{flex:1,color:colors.text,fontSize:13},wodPresc:{color:colors.text,fontSize:13,fontWeight:'800'},rpeRow:{flexDirection:'row',flexWrap:'wrap',gap:6},rpe:{width:40,height:40,borderRadius:11,borderWidth:1,borderColor:colors.border,alignItems:'center',justifyContent:'center',backgroundColor:colors.surfaceRaised},rpeOn:{borderColor:colors.amber,backgroundColor:colors.amberSoft},rpeText:{color:colors.secondary,fontSize:15,fontWeight:'800'},rpeTextOn:{color:colors.amber},suggestBox:{borderWidth:1,borderColor:colors.green,backgroundColor:colors.greenSoft,borderRadius:12,padding:10,gap:3},suggestTitle:{color:colors.green,fontSize:13,fontWeight:'800'},suggestReason:{color:colors.secondary,fontSize:11,lineHeight:16},guideTitle:{color:colors.text,fontSize:16,fontWeight:'800'},track:{height:8,borderRadius:4,backgroundColor:colors.surfaceRaised,overflow:'hidden'},fill:{height:8,borderRadius:4,backgroundColor:colors.blue},fillDone:{backgroundColor:colors.green},statusRow:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},now:{color:'white',backgroundColor:colors.blue,fontSize:10,fontWeight:'800',paddingHorizontal:6,paddingVertical:2,borderRadius:6,overflow:'hidden'},doneTag:{color:colors.green,fontSize:10,fontWeight:'800'},upcoming:{color:colors.muted,fontSize:10,fontWeight:'800'},summary:{color:colors.secondary,fontSize:12,marginTop:4},previous:{color:colors.accentText,fontSize:12,lineHeight:17,paddingHorizontal:4},exerciseBlock:{gap:9},exerciseName:{color:colors.text,fontSize:30,lineHeight:32,marginTop:5,...display},detail:{color:colors.secondary,fontSize:11,lineHeight:16},addSet:{flexDirection:'row',alignItems:'center',gap:3,padding:7},addSetText:{color:colors.blue,fontSize:11,fontWeight:'800'},error:{color:colors.red,fontSize:12,lineHeight:18}}));
