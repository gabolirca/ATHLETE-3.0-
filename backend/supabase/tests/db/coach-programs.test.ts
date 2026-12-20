import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool, pull } from './helpers';

afterAll(() => pool.end());

const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

let coach: string; let athlete: string; let stranger: string;
// La hoja de Carlos: Día 1 pecho y brazo con biserie y triserie, Día 2 pierna.
const program = (over: Record<string, unknown> = {}) => JSON.stringify({
  name: 'Rutina CO', notes: 'Calienta 10 min',
  days: [
    { name: 'Día 1 · Pecho y brazo', blocks: [
      { restSeconds: 120, exercises: [{ slug: 'bench-press', sets: 4, reps: '10-12', weightKg: 40 }] },
      { restSeconds: 90, exercises: [{ slug: 'incline-dumbbell-press', sets: 4, reps: '12' }, { slug: 'dumbbell-fly', sets: 4, reps: 'al fallo', notes: 'Drop set en la última' }] },
      { restSeconds: 60, exercises: [{ slug: 'barbell-curl', sets: 3, reps: '12/10/8' }, { slug: 'triceps-pushdown', sets: 3, reps: '15' }, { slug: 'dumbbell-curl', sets: 3, reps: '10' }] },
    ] },
    { name: 'Día 2 · Pierna', blocks: [{ restSeconds: 150, exercises: [{ slug: 'back-squat', sets: 5, reps: '5' }] }] },
  ], ...over,
});

beforeAll(async () => {
  [coach, athlete, stranger] = [await createUser(), await createUser(), await createUser()];
  await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach')", [coach]);
  const invite = await rpc(coach, 'athlete3.coach_create_invite()');
  await rpc(athlete, 'athlete3.pro_accept_invite($1)', [invite.code]);
});

describe('rutinas por días y bloques', () => {
  test('asigna el programa: días, biserie y triserie con vueltas, reps libres y descanso al cerrar la vuelta', async () => {
    const { planId } = await rpc(coach, 'athlete3.coach_assign_program($1, $2)', [athlete, program()]);
    const changes = (await asUser(athlete, (db) => pull(db))).changes;
    expect(changes.find((c) => c.entity === 'training_plan' && c.entityId === planId)?.record).toMatchObject({ name: 'Rutina CO', kind: 'program' });
    const days = changes.filter((c) => c.entity === 'training_day' && c.record?.plan_id === planId).sort((a, b) => Number(a.record?.position) - Number(b.record?.position));
    expect(days.map((d) => d.record?.name)).toEqual(['Día 1 · Pecho y brazo', 'Día 2 · Pierna']);
    const day1 = days[0]!.entityId;
    const blocks = changes.filter((c) => c.entity === 'training_block' && c.record?.training_day_id === day1).sort((a, b) => Number(a.record?.position) - Number(b.record?.position));
    expect(blocks.map((b) => [b.record?.name, b.record?.format, b.record?.rounds, b.record?.rest_seconds])).toEqual([
      ['1', 'sets', null, 120], ['2 · Biserie', 'sets', 4, 90], ['3 · Triserie', 'sets', 3, 60]]);
    const ex = changes.filter((c) => c.entity === 'training_day_exercise' && c.record?.training_day_id === day1)
      .sort((a, b) => Number(a.record?.position) - Number(b.record?.position)).map((c) => c.record!);
    expect(ex.map((e) => [e.target_sets, e.target_reps_min, e.target_reps_max, e.target_rest_seconds, e.notes])).toEqual([
      [4, 10, 12, 120, null], [4, 12, 12, 0, null], [4, null, null, 90, 'al fallo · Drop set en la última'],
      [3, null, null, 0, '12/10/8'], [3, 15, 15, 0, null], [3, 10, 10, 60, null]]);
    expect(Number(ex[0]!.target_weight_kg)).toBe(40);
    expect(ex[1]!.block_id).toBe(ex[2]!.block_id);
  });

  test('plantilla de programa: guarda, edita y lista; valida series y ejercicios', async () => {
    const { id } = await rpc(coach, 'athlete3.coach_save_program($1, $2)', [null, program()]);
    await rpc(coach, 'athlete3.coach_save_program($1, $2)', [id, program({ name: 'Rutina CO v2' })]);
    const list = await rpc(coach, 'athlete3.coach_list_templates()');
    expect(list).toEqual([expect.objectContaining({ id, name: 'Rutina CO v2', program: expect.objectContaining({ days: expect.any(Array) }) })]);
    const bad = (days: unknown) => pgError(rpc(coach, 'athlete3.coach_save_program($1, $2)', [null, program({ days })]));
    expect((await bad([{ name: 'X', blocks: [{ exercises: [{ slug: 'bench-press', reps: '10' }] }] }])).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await bad([{ name: 'X', blocks: [{ exercises: [{ slug: 'inventado', sets: 3 }] }] }])).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await bad([])).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(rpc(coach, 'athlete3.coach_assign_program($1, $2)', [stranger, program()]))).message).toContain('ATHLETE:NOT_FOUND');
  });
});
