/**
 * Rendimiento real (node:sqlite): cuántas lecturas hace la app al abrir Inicio y Progreso con 80 entrenamientos
 * guardados. Antes del arreglo del N+1 eran cientos; debe quedarse en un número fijo que no crece con el historial.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createAthleteData, createUuidV7Generator, localOnlyTransport } from '@athlete/data';
import { openNodeSqlite } from '@athlete/data/node-sqlite';
import { OfficialTrainingRepository } from './OfficialTrainingRepository';

const USER = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const ids = createUuidV7Generator((n) => new Uint8Array(randomBytes(n)));
const newId = () => ids.newId();
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'athlete3-perf-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function counting<T extends object>(db: T, c: { reads: number }): T {
  return new Proxy(db, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === 'all' || prop === 'get') return (...a: unknown[]) => { c.reads++; return (v as (...b: unknown[]) => unknown).apply(target, a); };
      if (prop === 'transaction') return (fn: (tx: object) => Promise<unknown>) => (v as (f: unknown) => unknown).call(target, (tx: object) => fn(counting(tx, c)));
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

test('Inicio y Progreso con 80 entrenamientos: lecturas fijas, sin una por sesión', async () => {
  const c = { reads: 0 };
  const data = await createAthleteData({ db: counting(openNodeSqlite(join(dir, 'device.db')), c), userId: USER, ids, transport: localOnlyTransport });
  if (!(await data.profile.initialize('America/Mexico_City')).ok) throw new Error('perfil');
  const exercises: string[] = [];
  for (let e = 0; e < 4; e++) {
    const id = newId(); exercises.push(id);
    const r = await data.exercises.createCustom({ id, name: `Ejercicio ${e}`, modality: 'strength', loadType: 'external', primaryMuscleGroupIds: [], secondaryMuscleGroupIds: [], equipmentIds: [] });
    if (!r.ok) throw new Error(r.error.message);
  }
  const base = Date.now() - 90 * 86_400_000;
  for (let i = 0; i < 80; i++) {
    const at = new Date(base + i * 86_400_000).toISOString();
    const s = await data.sessions.start({ id: newId(), startedAt: at, timeZone: 'America/Mexico_City' });
    if (!s.ok) throw new Error(s.error.message);
    for (const exerciseId of exercises.slice(0, 3)) {
      const se = await data.sessions.addExercise({ id: newId(), sessionId: s.value.id, exerciseId });
      if (!se.ok) throw new Error(se.error.message);
      for (let k = 0; k < 4; k++) await data.sessions.logSet({ id: newId(), sessionExerciseId: se.value.id, weightKg: 50 + k, reps: 8, completedAt: at });
    }
    await data.sessions.complete({ sessionId: s.value.id, endedAt: new Date(Date.parse(at) + 3_600_000).toISOString() });
  }
  const repository = new OfficialTrainingRepository(data as never, newId);

  c.reads = 0; await repository.getOverview(); await repository.listHistory(); const inicio = c.reads;
  c.reads = 0; await repository.getProgress(); const progreso = c.reads;
  console.info(`[lecturas SQLite con 80 entrenamientos] Inicio: ${inicio} · Progreso: ${progreso}`);
  expect(inicio).toBeLessThan(40);
  expect(progreso).toBeLessThan(60);
});
