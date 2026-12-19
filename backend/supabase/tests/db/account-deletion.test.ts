import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool, pull, seedSession } from './helpers';

afterAll(() => pool.end());

const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
const count = async (sql: string, id: string) => (await pool.query(`select count(*)::int as n from ${sql}`, [id])).rows[0].n;

describe('borrar mi cuenta', () => {
  test('borra la cuenta y todo lo suyo; a otros solo les queda el "asignado por" en blanco', async () => {
    const [socio, coach] = [await createUser(), await createUser()];
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach')", [coach]);
    const invite = await rpc(coach, 'athlete3.coach_create_invite()');
    await rpc(socio, 'athlete3.pro_accept_invite($1)', [invite.code]);
    await seedSession(socio);
    await rpc(coach, 'athlete3.coach_assign_program($1, $2)', [socio, JSON.stringify({ name: 'Rutina', days: [{ name: 'Día 1', blocks: [{ exercises: [{ slug: 'back-squat', sets: 3, reps: '10' }] }] }] })]);
    await pool.query("insert into athlete3_private.nutrition_plan_files (client_id, professional_id, path, title, effective_from) values ($1::uuid, $2::uuid, $3, 'Plan', current_date)", [socio, coach, `${socio}/11111111-1111-4111-8111-111111111111.pdf`]);

    const files = await rpc(socio, 'athlete3.delete_my_account()');
    expect(files['nutrition-plans']).toEqual([`${socio}/11111111-1111-4111-8111-111111111111.pdf`]);
    expect(files.avatars).toEqual([]);
    expect(await count('auth.users where id = $1', socio)).toBe(0);
    for (const t of ['athlete3.workout_sessions', 'athlete3.training_plans', 'athlete3.strength_sets']) expect(await count(`${t} where user_id = $1`, socio)).toBe(0);
    expect(await count('athlete3_private.pro_links where client_id = $1', socio)).toBe(0);
    expect(await count('athlete3_private.nutrition_plan_files where client_id = $1', socio)).toBe(0);
    // El coach sigue entero.
    expect(await count('auth.users where id = $1', coach)).toBe(1);
    expect((await asUser(coach, (db) => pull(db))).changes).toBeDefined();
  });

  test('un coach puede borrar su cuenta: los planes que asignó se quedan con sus atletas', async () => {
    const [socio, coach] = [await createUser(), await createUser()];
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach')", [coach]);
    const invite = await rpc(coach, 'athlete3.coach_create_invite()');
    await rpc(socio, 'athlete3.pro_accept_invite($1)', [invite.code]);
    const { planId } = await rpc(coach, 'athlete3.coach_assign_program($1, $2)', [socio, JSON.stringify({ name: 'Rutina', days: [{ name: 'Día 1', blocks: [{ exercises: [{ slug: 'back-squat', sets: 3 }] }] }] })]);
    await rpc(coach, 'athlete3.delete_my_account()');
    const { rows } = await pool.query('select assigned_by, assigned_by_name from athlete3.training_plans where id = $1', [planId]);
    expect(rows[0].assigned_by).toBeNull();
  });

  test('el dueño no puede borrarse desde la app', async () => {
    const owner = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'owner')", [owner]);
    expect((await pgError(rpc(owner, 'athlete3.delete_my_account()'))).message).toContain('ATHLETE:FORBIDDEN');
    expect(await count('auth.users where id = $1', owner)).toBe(1);
    // Pero sí puede solicitarlo desde la app: queda registrado para que LIRCA lo atienda (repetirlo no cambia la fecha).
    const first = await rpc(owner, 'athlete3.request_account_deletion()');
    expect(first.requestedAt).toEqual(expect.any(String));
    expect((await rpc(owner, 'athlete3.request_account_deletion()')).requestedAt).toBe(first.requestedAt);
    expect(await count('athlete3_private.deletion_requests where user_id = $1', owner)).toBe(1);
    expect((await pgError(asUser(owner, (db) => db.query('select * from athlete3_private.deletion_requests')))).code).toBe('42501');
  });
});

describe('consentimiento del aviso de privacidad', () => {
  test('se acepta con datos de salud, queda la fecha y se pide de nuevo si cambia la versión', async () => {
    const u = await createUser();
    expect(await rpc(u, 'athlete3.privacy_status($1)', ['privacidad-v1'])).toMatchObject({ accepted: false });
    expect((await pgError(rpc(u, 'athlete3.accept_privacy($1, $2)', ['privacidad-v1', false]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect(await rpc(u, 'athlete3.accept_privacy($1, $2)', ['privacidad-v1', true])).toMatchObject({ accepted: true, acceptedAt: expect.any(String) });
    expect(await rpc(u, 'athlete3.privacy_status($1)', ['privacidad-v1'])).toMatchObject({ accepted: true });
    expect(await rpc(u, 'athlete3.privacy_status($1)', ['privacidad-v2'])).toMatchObject({ accepted: false });
  });
});
