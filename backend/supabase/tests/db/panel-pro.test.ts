import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool, pull } from './helpers';

afterAll(() => pool.end());

const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

let coach: string; let athlete: string; let stranger: string; let socio: string;
const routine = (over: Record<string, unknown> = {}) => JSON.stringify({
  name: 'Pierna A', notes: 'Sube peso si sales con 2 en reserva',
  exercises: [{ slug: 'back-squat', sets: 4, reps: 6, restSeconds: 150 }, { slug: 'leg-press', sets: 3, reps: 12, restSeconds: 90 }], ...over,
});

beforeAll(async () => {
  [coach, athlete, stranger, socio] = [await createUser(), await createUser(), await createUser(), await createUser()];
  await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach')", [coach]);
  const invite = await rpc(coach, 'athlete3.coach_create_invite()');
  await rpc(athlete, 'athlete3.pro_accept_invite($1)', [invite.code]);
});

describe('coach desde el panel', () => {
  test('plantillas: crea, edita, lista y borra; solo el coach dueño', async () => {
    const { id } = await rpc(coach, 'athlete3.coach_save_template($1)', [routine()]);
    await rpc(coach, 'athlete3.coach_save_template($1)', [routine({ id, name: 'Pierna B' })]);
    const list = await rpc(coach, 'athlete3.coach_list_templates()');
    expect(list).toEqual([expect.objectContaining({ id, name: 'Pierna B', exercises: expect.arrayContaining([expect.objectContaining({ slug: 'back-squat', sets: 4 })]) })]);
    expect((await pgError(rpc(socio, 'athlete3.coach_list_templates()'))).message).toContain('ATHLETE:FORBIDDEN');
    expect(await rpc(coach, 'athlete3.coach_delete_template($1)', [id])).toBe(true);
    expect(await rpc(coach, 'athlete3.coach_list_templates()')).toEqual([]);
  });

  test('asigna una rutina armada en el panel: le llega al atleta por su sync, con el nombre del coach', async () => {
    const { planId } = await rpc(coach, 'athlete3.coach_assign_routine($1, $2)', [athlete, routine()]);
    const plans = await rpc(coach, 'athlete3.coach_list_client_plans($1)', [athlete]);
    expect(plans).toEqual(expect.arrayContaining([expect.objectContaining({ id: planId, name: 'Pierna A', kind: 'routine', assignedByMe: true, days: 1 })]));
    const changes = (await asUser(athlete, (db) => pull(db))).changes;
    const p = changes.find((c) => c.entity === 'training_plan' && c.entityId === planId);
    expect(p?.record).toMatchObject({ name: 'Pierna A', kind: 'routine', status: 'active', assigned_by_name: expect.any(String) });
    const day = changes.find((c) => c.entity === 'training_day' && c.record?.plan_id === planId)!;
    const ex = changes.filter((c) => c.entity === 'training_day_exercise' && c.record?.training_day_id === day.entityId);
    expect(ex.map((c) => [c.record?.position, c.record?.target_sets, c.record?.target_reps_min, c.record?.target_rest_seconds])).toEqual(expect.arrayContaining([[0, 4, 6, 150], [1, 3, 12, 90]]));
  });

  test('no asigna a quien no es su atleta ni con ejercicios fuera del catálogo', async () => {
    expect((await pgError(rpc(coach, 'athlete3.coach_assign_routine($1, $2)', [stranger, routine()]))).message).toContain('ATHLETE:NOT_FOUND');
    expect((await pgError(rpc(coach, 'athlete3.coach_assign_routine($1, $2)', [athlete, routine({ exercises: [{ slug: 'inventado', sets: 3, reps: 10, restSeconds: 60 }] })]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(rpc(socio, 'athlete3.coach_assign_routine($1, $2)', [athlete, routine()]))).message).toContain('ATHLETE:FORBIDDEN');
  });
});
