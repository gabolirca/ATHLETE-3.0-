import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
async function staff() {
  const id = await createUser();
  await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [id]);
  return id;
}
const routine = (over: Record<string, unknown> = {}) => ({
  name: 'Glúteo de prueba', focus: 'Glúteo y femoral', minutes: 40, zone: 'pierna',
  tags: [{ label: 'Glúteo', tone: 'amber' }], exercises: [{ slug: 'hip-thrust', sets: 4, reps: 10, restSeconds: 90 }], ...over,
});

describe('rutinas del gimnasio', () => {
  test('vienen sembradas las 4 de prueba y cualquier socio las ve', async () => {
    const socio = await createUser();
    const list = await call(socio, 'athlete3.gym_routines()');
    expect(list.map((r: { name: string }) => r.name)).toEqual(expect.arrayContaining(['Pierna', 'Pecho y tríceps', 'Espalda y bíceps', 'Hombro y abdomen']));
    expect(list[0].exercises[0]).toMatchObject({ slug: expect.any(String), sets: expect.any(Number) });
  });

  test('recepción crea, edita (cambia la versión), oculta y borra; el socio ve solo las activas', async () => {
    const r = await staff(); const socio = await createUser();
    const made = await call(r, 'athlete3.staff_save_routine($1)', [JSON.stringify(routine())]);
    expect(made).toMatchObject({ name: 'Glúteo de prueba', zone: 'pierna', active: true });
    await new Promise((ok) => setTimeout(ok, 5));
    const edited = await call(r, 'athlete3.staff_save_routine($1)', [JSON.stringify(routine({ id: made.id, name: 'Glúteo pro', active: false }))]);
    expect(edited.version).toBeGreaterThan(made.version);
    expect((await call(socio, 'athlete3.gym_routines()')).some((x: { id: string }) => x.id === made.id)).toBe(false);
    expect((await call(r, 'athlete3.staff_list_routines()')).some((x: { id: string; name: string }) => x.id === made.id && x.name === 'Glúteo pro')).toBe(true);
    expect(await call(r, 'athlete3.staff_delete_routine($1)', [made.id])).toBe(true);
  });

  test('valida ejercicios del catálogo, números y etiquetas; un socio no puede editar', async () => {
    const r = await staff(); const socio = await createUser();
    const bad = async (over: Record<string, unknown>) => (await pgError(call(r, 'athlete3.staff_save_routine($1)', [JSON.stringify(routine(over))]))).message;
    expect(await bad({ exercises: [{ slug: 'no-existe', sets: 3, reps: 10, restSeconds: 60 }] })).toContain('ATHLETE:VALIDATION_FAILED');
    expect(await bad({ exercises: [{ slug: 'hip-thrust', sets: 30, reps: 10, restSeconds: 60 }] })).toContain('ATHLETE:VALIDATION_FAILED');
    expect(await bad({ exercises: [] })).toContain('ATHLETE:VALIDATION_FAILED');
    expect(await bad({ tags: [{ label: 'x', tone: 'pink' }] })).toContain('ATHLETE:VALIDATION_FAILED');
    expect(await bad({ zone: 'cocina' })).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(call(socio, 'athlete3.staff_save_routine($1)', [JSON.stringify(routine())]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(socio, 'athlete3.staff_list_routines()'))).message).toContain('ATHLETE:FORBIDDEN');
  });
});
