import type { CardioSession } from '@athlete/contracts';
import type { LoggedSetInput, RoutineInput } from './trainingSchemas';

/**
 * Ejercicio para la UI. `muscleGroup` y `equipment` son los nombres ya unidos para mostrar;
 * `muscles`/`equipmentList` sirven para filtrar. `tier = 'pro'` se marca con la etiqueta PRO.
 */
export type Exercise = {
  id: string; name: string; muscleGroup: string; equipment: string | null; origin: 'sample' | 'server';
  muscles?: string[]; equipmentList?: string[];
  /** Patrón de movimiento, modalidad y tipo de carga (0.7.0): para sugerir reemplazos y saber cómo se registra. */
  movementPattern?: string | null; modality?: 'strength' | 'cardio'; loadType?: string;
  /** Músculos por papel (slug + nombre), para diagnosticar rutinas. */
  muscleRoles?: { primary: Array<{ slug: string; name: string }>; secondary: Array<{ slug: string; name: string }> }; tier?: 'free' | 'pro'; isCustom?: boolean; mechanics?: 'compound' | 'isolation' | null;
};
/** Lo que hiciste en este ejercicio la última vez (series de trabajo, sin calentamiento). */
export type PreviousPerformance = { localDate: string; sets: Array<{ weightKg: number | null; reps: number | null; rir: number | null }> };
export type RoutineExercise = { exerciseId: string; exerciseName: string; sortOrder: number; sets: number | null; reps: number | null; restSeconds: number | null };
export type Routine = { id: string; name: string; exercises: RoutineExercise[]; updatedAt: string; /** Coach que la asignó (0.9.0). */ coachName?: string | null };
export type TrainingSet = LoggedSetInput & { id: string; setIndex: number };

/** Récord que esta sesión supera (peso máximo o 1RM estimado). La primera vez que haces un ejercicio no cuenta como récord. */
export type SessionRecord = { kind: 'max_weight' | 'best_e1rm'; value: number; weightKg: number | null; reps: number | null };
/** Bloque de la sesión (programa híbrido) con su resultado si ya se registró. */
export type WorkoutBlock = {
  id: string; name: string; kind: string; format: 'sets' | 'rounds' | 'amrap' | 'emom' | 'for_time' | 'intervals' | 'continuous';
  rounds: number | null; timeCapSeconds: number | null; restSeconds: number | null; targetRpe: number | null; notes: string | null;
  result: { id: string; roundsCompleted: number | null; extraReps: number | null; durationSeconds: number | null } | null;
};
export type SessionExercise = { id: string; exerciseId: string; exerciseName: string; sortOrder: number; setsTarget: number | null; repsTarget: number | null; restSeconds: number | null; targetRir?: number | null; sets: TrainingSet[]; newRecords?: SessionRecord[]; previous?: PreviousPerformance | null; /** Incremento para la carga sugerida; null = sin carga externa. */ incrementKg?: number | null;
  /** 0.7.0 (programa): bloque, objetivos de tiempo/distancia, por lado y cómo se registra. */
  blockId?: string | null; targetDurationSeconds?: number | null; targetDistanceMeters?: number | null; perSide?: boolean;
  modality?: 'strength' | 'cardio'; loadType?: string; repsMax?: number | null; notes?: string | null;
  /** Viene del plan (no se puede quitar en un entrenamiento del plan). */ fromPlan?: boolean;
};
export type Workout = { id: string; state: 'active' | 'completed'; startedAt: string; completedAt: string | null; localVersion: number | null; serverVersion: number | null; syncStatus: 'pending' | 'synced' | 'conflict' | 'failed'; exerciseCount: number; setCount: number; durationMinutes: number | null };
export type WorkoutDetail = {
  workout: Workout; exercises: SessionExercise[];
  /** Programa híbrido: bloques del día (vacío en rutinas y sesiones libres), RPE de la sesión y día de origen. */
  blocks?: WorkoutBlock[]; sessionRpe?: number | null; trainingDayId?: string | null; dayName?: string | null;
};
/** `sessionsThisWeek` = fuerza + cardio. `activityMinutesThisWeek` incluye la duración del cardio. */
export type TrainingOverview = { sessionsThisWeek: number; strengthSessionsThisWeek: number; cardioSessionsThisWeek: number; activityMinutesThisWeek: number; pendingSyncCount: number; latestWorkout: Workout | null };
export type OutboxOperation = { id: string; clientMutationId: string; aggregateType: string; aggregateId: string; operation: string; localVersion: number; baseServerVersion: number | null; payloadJson: string; status: 'pending' | 'syncing' | 'failed' | 'conflict' | 'acked'; attemptCount: number };
/** Medidas que pueden tener meta. */
export type BodyGoalType = 'weight_kg' | 'waist_cm' | 'chest_cm' | 'hip_cm';
export type BodyMeasurement = { id: string; type: BodyGoalType | 'shoulders_cm' | 'arm_cm' | 'thigh_cm' | 'calf_cm'; value: number; unit: 'kg' | 'cm'; measuredAt: string; localVersion: number | null; serverVersion: number | null; syncStatus: Workout['syncStatus'] };
/**
 * Récords de un ejercicio: el peso más alto que levantaste (con sus reps) y el mejor 1RM estimado (Epley,
 * series de 1 a 12 reps). El estimado NO es una medición: es lo que podrías levantar una vez.
 */
export type ExerciseRecord = {
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number | null;
  measuredAt: string;
  e1rm: { valueKg: number; weightKg: number; reps: number; localDate: string } | null;
};
export type ProgressSummary = { weeklyVolumeKg: number; sessionsThisMonth: number; dailyVolumeKg: Array<{ label: string; volumeKg: number }>; records: ExerciseRecord[]; measurements: BodyMeasurement[] };
/**
 * Series efectivas por músculo en los últimos 7 días (incluye la sesión en curso). Principal = 1, secundario = 0.5.
 * `status` compara con una referencia general de hipertrofia; `untracked` = músculo que no se diagnostica.
 */
export type MuscleVolumeItem = { muscle: string; name: string; sets: number; status: 'low' | 'ok' | 'high' | 'untracked'; range: readonly [number, number] | null };
export type WeeklyMuscleVolume = { items: MuscleVolumeItem[]; totalSets: number; sessions: number };
export type LocalAthletePreferences = { displayName: string; unitSystem: 'metric' | 'imperial'; preferredSport: 'strength' | 'hybrid' | 'running' | 'swimming'; sports?: Array<'strength' | 'running' | 'swimming' | 'cycling' | 'rowing' | 'functional_fitness' | 'other'>; timezone: string };

export type RoutineDraft = RoutineInput;

/** Actividad cardiovascular tal como la muestra la app. Ritmo y velocidad se derivan; no se guardan. */
export type CardioEntry = Pick<CardioSession,
  'id' | 'activity' | 'startedAt' | 'localDate' | 'durationSeconds' | 'distanceMeters' | 'rounds' | 'rpe'
  | 'avgHeartRateBpm' | 'maxHeartRateBpm' | 'swim' | 'notes'> & { syncStatus: Workout['syncStatus']; /** Día del programa (0.7.0). */ trainingDayId?: string | null };

/** Elemento del historial unificado de atleta híbrido. */
export type HistoryItem = { kind: 'strength'; startedAt: string; workout: Workout } | { kind: 'cardio'; startedAt: string; cardio: CardioEntry };

// ---------- Programa híbrido (0.7.0) ----------
export type ProgramExercise = {
  id: string; exerciseId: string; exerciseName: string; modality: 'strength' | 'cardio'; loadType: string;
  sets: number | null; repsMin: number | null; repsMax: number | null; durationSeconds: number | null; distanceMeters: number | null;
  restSeconds: number | null; perSide: boolean; targetRpe: number | null; notes: string | null;
};
export type ProgramBlock = {
  id: string; name: string; kind: string; format: WorkoutBlock['format']; rounds: number | null; timeCapSeconds: number | null;
  restSeconds: number | null; targetRpe: number | null; notes: string | null; exercises: ProgramExercise[];
};
export type SessionModality = 'strength' | 'conditioning' | 'swim' | 'run' | 'bike' | 'row' | 'mobility' | 'rest';
export type ProgramDay = {
  id: string; name: string; weekday: number | null; modality: SessionModality | null; targetRpe: number | null;
  targetDurationMinutes: number | null; notes: string | null; blocks: ProgramBlock[];
};
/** `startedOn`: fecha local en que se empezó (para "Semana X de 6"). */
export type Program = { id: string; name: string; templateSlug: string | null; days: ProgramDay[]; startedOn?: string; /** Coach que lo asignó (0.9.0). */ coachName?: string | null };
/** Lo hecho esta semana (lunes a domingo) por cada día del programa. */
export type ProgramWeekStatus = Record<string, { workoutId?: string; cardioId?: string; active?: boolean }>;
export type WeeklyLoad = { weeks: Array<{ weekStart: string; total: number; byKind: { strength: number; conditioning: number; cardio: number }; sessions: number; missingRpe: number }>; trend: { ratio: number | null; status: 'low_data' | 'ok' | 'spike' } };
export type ProgramBlockInput = { name: string; format: WorkoutBlock['format']; rounds: number | null; timeCapSeconds: number | null; restSeconds: number | null; targetRpe: number | null; notes: string | null };
export type ProgramExercisePatch = Partial<{ exerciseId: string; sets: number | null; repsMin: number | null; repsMax: number | null; durationSeconds: number | null; distanceMeters: number | null; restSeconds: number | null; perSide: boolean; targetRpe: number | null; notes: string | null }>;
export type StreakSummary = {
  days: { current: number; best: number; todayDone: boolean; atRisk: boolean; daysSinceLast: number | null };
  /** Semanas seguidas cumpliendo ≥ 80 % del programa (null sin programa). */
  weeks: { current: number; best: number } | null;
  programName: string | null;
  /** Días distintos entrenados en total (fuerza y cardio): de aquí sale el nivel. */
  totalDays?: number;
};
export type ProgramWeekCount = { weekStart: string; done: number; planned: number };
export type BenchmarkItem = {
  key: string; name: string; dayName: string | null; format: string;
  points: Array<{ localDate: string; roundsCompleted: number | null; extraReps: number | null; durationSeconds: number | null }>;
  trend: 'up' | 'same' | 'down' | null;
};
