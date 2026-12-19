import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { CATALOG_EXERCISE_ID } from '@athlete/data';
import type { TrainingRepository } from '@/data/TrainingRepository';
import { call } from '@/pro/proApi';
import { ZONES, type Tone, type Zone } from '@/brand/vibe';
import { getActiveGymId } from './activeGym';

/** Rutinas que el gym publica en el panel (athlete3.gym_routines del gym activo). Ejercicios por `slug` del catálogo. */
export type PresetExercise = { slug: string; sets: number; reps: number; restSeconds: number };
export type PresetRoutine = {
  key: string; name: string; focus: string; minutes: number; exercises: PresetExercise[];
  zone: Zone; tags: Array<{ label: string; tone: Tone }>;
  /** Cambia cada vez que el gym edita la rutina. */
  version?: number;
};

// ---------- Rutinas del gimnasio (las edita recepción en el panel; migración 20261121000200) ----------
type ServerRoutine = { id: string; name: string; focus: string | null; minutes: number; zone: string; tags: Array<{ label: string; tone: Tone }>; exercises: PresetExercise[]; version: number };

export function routineFromServer(r: ServerRoutine): PresetRoutine {
  return {
    key: r.id, name: r.name, focus: r.focus ?? '', minutes: r.minutes, zone: (r.zone in ZONES ? r.zone : 'libre') as Zone,
    tags: (r.tags ?? []).filter((t) => t.tone === 'red' || t.tone === 'green' || t.tone === 'amber'), exercises: r.exercises, version: r.version,
  };
}

const file = (gymId: string | null) => `${FileSystem.documentDirectory ?? ''}athlete3-rutinas-${(gymId ?? 'none').replace(/[^A-Za-z0-9-]/g, '')}.json`;
let memory: { at: number; gymId: string | null; list: PresetRoutine[] } | null = null;
const listeners = new Set<(list: PresetRoutine[]) => void>();
export function _resetGymRoutines() { memory = null; }

/**
 * Rutinas del gym: del servidor si hay red (y se guardan en el teléfono); sin red, la última copia guardada;
 * si nunca se han descargado, las 4 de prueba incluidas en la app. Nunca falla.
 */
export async function loadGymRoutines(options: { force?: boolean; now?: number } = {}): Promise<PresetRoutine[]> {
  const now = options.now ?? Date.now();
  const gymId = getActiveGymId();
  if (!options.force && memory && memory.gymId === gymId && now - memory.at < 60_000) return memory.list;
  try {
    const rows = await call<ServerRoutine[]>('gym_routines');
    const list = rows.map(routineFromServer);
    memory = { at: now, gymId, list };
    listeners.forEach((l) => l(list));
    if (FileSystem.documentDirectory) void FileSystem.writeAsStringAsync(file(gymId), JSON.stringify(list)).catch(() => undefined);
    return list;
  } catch {
    if (memory && memory.gymId === gymId) return memory.list;
    try {
      const raw = FileSystem.documentDirectory ? await FileSystem.readAsStringAsync(file(gymId)) : '';
      const list = raw ? JSON.parse(raw) as PresetRoutine[] : null;
      if (Array.isArray(list)) { memory = { at: 0, gymId, list }; return list; }
    } catch { /* sin copia guardada */ }
    return [];
  }
}

/** Lista para pantallas: empieza con lo que haya en memoria y se actualiza sola. */
export function useGymRoutines(): PresetRoutine[] {
  const [list, setList] = useState<PresetRoutine[]>(() => memory?.list ?? []);
  useEffect(() => {
    let active = true;
    listeners.add(setList);
    void loadGymRoutines().then((l) => { if (active) setList(l); });
    return () => { active = false; listeners.delete(setList); };
  }, []);
  return list;
}

const LAST_KEY = 'athlete3.gymroutine.last';
export async function getLastPresetKey(): Promise<string | null> {
  try { return await SecureStore.getItemAsync(LAST_KEY); } catch { return null; }
}

/**
 * Empieza una rutina del gym con un toque: la primera vez la guarda como rutina del socio (para que el
 * entrenamiento guiado, la carga sugerida y el historial funcionen igual que con cualquier rutina) y la inicia.
 */
export async function startPreset(repository: TrainingRepository, preset: PresetRoutine): Promise<string> {
  const routines = await repository.listRoutines();
  let planId = routines.find((r) => r.name === preset.name && !r.coachName)?.id;
  // Si recepción editó la rutina, la copia del socio se rehace (el historial de sesiones se conserva).
  const versionKey = `athlete3.gymroutine.v.${preset.key.replace(/[^A-Za-z0-9._-]/g, '')}`;
  if (planId && preset.version) {
    let seen: string | null = null;
    try { seen = await SecureStore.getItemAsync(versionKey); } catch { seen = null; }
    if (seen !== null && seen !== String(preset.version)) { await repository.tombstoneRoutine(planId); planId = undefined; }
  }
  if (!planId) {
    const exercises = preset.exercises.map((e) => {
      const exerciseId = CATALOG_EXERCISE_ID[e.slug];
      if (!exerciseId) throw new Error('CATALOG_OUTDATED');
      return { exerciseId, sets: e.sets, reps: e.reps, restSeconds: e.restSeconds };
    });
    planId = await repository.createRoutine({ name: preset.name, exercises } as never);
  }
  const sessionId = await repository.startWorkout(planId);
  try { await SecureStore.setItemAsync(LAST_KEY, preset.key); } catch { /* solo afecta cuál se sugiere mañana */ }
  if (preset.version) { try { await SecureStore.setItemAsync(versionKey, String(preset.version)); } catch { /* se revisa la próxima vez */ } }
  return sessionId;
}
