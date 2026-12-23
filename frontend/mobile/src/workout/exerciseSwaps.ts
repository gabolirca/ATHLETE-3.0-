import * as SecureStore from 'expo-secure-store';
import { createChunkedStore } from '@/account/chunkedSecureStore';

/**
 * "Mi gym no tiene esta máquina": en este teléfono, tal ejercicio se cambia siempre por tal otro. La rutina no se
 * modifica (si la asignó un coach, sigue igual); el cambio se hace al abrir la sesión.
 */
export type ExerciseSwap = { to: string; fromName: string; toName: string };
export type ExerciseSwaps = Record<string, ExerciseSwap>;
const KEY = 'athlete3.exercise.swaps.v1';
const store = createChunkedStore({
  getItem: (k) => SecureStore.getItemAsync(k), setItem: (k, v) => SecureStore.setItemAsync(k, v), removeItem: (k) => SecureStore.deleteItemAsync(k),
});

export async function getSwaps(): Promise<ExerciseSwaps> {
  try { const raw = await store.getItem(KEY); return raw ? JSON.parse(raw) as ExerciseSwaps : {}; } catch { return {}; }
}

/** Guarda "from → to". Sin cadenas ni vueltas: lo que antes iba a `from` ahora va a `to`, y `to` ya no se cambia. */
export function withSwap(all: ExerciseSwaps, from: { id: string; name: string }, to: { id: string; name: string }): ExerciseSwaps {
  const out: ExerciseSwaps = {};
  for (const [id, s] of Object.entries(all)) if (id !== to.id && id !== from.id) out[id] = s.to === from.id ? { ...s, to: to.id, toName: to.name } : s;
  if (from.id !== to.id) out[from.id] = { to: to.id, fromName: from.name, toName: to.name };
  return out;
}
export async function saveSwap(from: { id: string; name: string }, to: { id: string; name: string }): Promise<void> {
  await store.setItem(KEY, JSON.stringify(withSwap(await getSwaps(), from, to)));
}
export async function removeSwap(fromId: string): Promise<void> {
  const { [fromId]: _gone, ...rest } = await getSwaps();
  await store.setItem(KEY, JSON.stringify(rest));
}

type Item = { id: string; exerciseId: string; exerciseName: string; sets: ReadonlyArray<{ reps: number | null; durationSeconds?: number | null; distanceMeters?: number | null }> };
/** Qué cambiar al abrir la sesión: solo ejercicios sin nada registrado y cuyo reemplazo no esté ya en la sesión. */
export function pendingSwaps(exercises: readonly Item[], swaps: ExerciseSwaps): Array<{ sessionExerciseId: string; swap: ExerciseSwap }> {
  const present = new Set(exercises.map((e) => e.exerciseId));
  const out: Array<{ sessionExerciseId: string; swap: ExerciseSwap }> = [];
  for (const e of exercises) {
    const swap = swaps[e.exerciseId];
    if (!swap || present.has(swap.to) || e.sets.some((x) => x.reps !== null || x.durationSeconds || x.distanceMeters)) continue;
    present.add(swap.to);
    out.push({ sessionExerciseId: e.id, swap });
  }
  return out;
}
