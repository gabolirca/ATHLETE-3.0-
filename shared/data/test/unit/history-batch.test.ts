import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createAthleteData } from '../../src/factory';
import { openNodeSqlite } from '../../src/sql/node-sqlite';
import type { SqlDatabase } from '../../src/sql/types';
import { FakeTransport, SQUAT, TestClock, expectOk, ids, newId, tempDir } from '../support';

/**
 * Rendimiento del historial: el teléfono no debe hacer una consulta por sesión ni por serie (N+1).
 * Se cuentan las lecturas a SQLite con 60 sesiones de 2 ejercicios × 4 series.
 */
const USER = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
let tmp: ReturnType<typeof tempDir>;
beforeEach(() => { tmp = tempDir(); });
afterEach(() => tmp.cleanup());

function counting(db: SqlDatabase) {
  const c = { reads: 0 };
  const wrap = <T extends object>(x: T): T => new Proxy(x, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === 'all' || prop === 'get') return (...a: unknown[]) => { c.reads++; return (v as (...b: unknown[]) => unknown).apply(target, a); };
      if (prop === 'transaction') return (fn: (tx: unknown) => Promise<unknown>) => (v as (f: unknown) => unknown).call(target, (tx: object) => fn(wrap(tx)));
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  return { db: wrap(db), c };
}

describe('historial sin N+1', () => {
  it('listHistory, getDetails y listSetsForExercise leen en lote', async () => {
    const { db, c } = counting(openNodeSqlite(join(tmp.dir, 'd.db')));
    const d = await createAthleteData({ db, userId: USER, ids, transport: new FakeTransport(), clock: new TestClock() });
    expectOk(await d.sync.syncNow());
    for (let i = 0; i < 60; i++) {
      const day = String(1 + (i % 28)).padStart(2, '0');
      const s = expectOk(await d.sessions.start({ id: newId(), startedAt: `2026-10-${day}T18:00:00-06:00`, timeZone: 'America/Mexico_City' }));
      for (let e = 0; e < 2; e++) {
        const se = expectOk(await d.sessions.addExercise({ id: newId(), sessionId: s.id, exerciseId: SQUAT }));
        for (let k = 0; k < 4; k++) expectOk(await d.sessions.logSet({ id: newId(), sessionExerciseId: se.id, weightKg: 60 + k, reps: 8, completedAt: `2026-10-${day}T${String(18 + e).padStart(2, '0')}:${String(10 + k)}:00-06:00` }));
      }
      expectOk(await d.sessions.complete({ sessionId: s.id, endedAt: `2026-10-${day}T20:00:00-06:00` }));
    }

    c.reads = 0;
    const page = expectOk(await d.sessions.listHistory({}, { limit: 50 }));
    const historyReads = c.reads;
    expect(page.items).toHaveLength(50);
    expect(page.items[0]).toMatchObject({ exerciseCount: 2, workingSetCount: 8 });

    c.reads = 0;
    const details = expectOk(await d.sessions.getDetails(page.items.map((x) => x.sessionId)));
    const detailsReads = c.reads;
    expect(details.map((x) => x.id)).toEqual(page.items.map((x) => x.sessionId));
    const one = expectOk(await d.sessions.getDetail(page.items[3]!.sessionId));
    expect(details[3]).toEqual(one);

    c.reads = 0;
    const sets = expectOk(await d.sessions.listSetsForExercise(SQUAT));
    const setsReads = c.reads;
    expect(sets).toHaveLength(480);

    console.info(`[lecturas SQLite] historial(50): ${historyReads} · detalles(50): ${detailsReads} · series de un ejercicio (480): ${setsReads}`);
    expect(historyReads).toBeLessThanOrEqual(4);
    expect(detailsReads).toBeLessThanOrEqual(4);
    expect(setsReads).toBeLessThanOrEqual(3);
  });
});
