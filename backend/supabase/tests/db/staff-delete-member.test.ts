import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

describe('panel: eliminar socio', () => {
  test('solo el dueño borra a un socio de su gym; nunca a alguien del equipo ni a sí mismo', async () => {
    const gym = (await pool.query('select id from athlete3.gyms order by created_at limit 1')).rows[0].id;
    const dueno = await createUser(); const recep = await createUser(); const socio = await createUser();
    await pool.query("insert into athlete3_private.gym_staff (gym_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'staff')", [gym, dueno, recep]);
    const branch = (await pool.query('select slug from athlete3_private.gym_branches where gym_id = $1 limit 1', [gym])).rows[0].slug;
    const plan = (await pool.query('select slug from athlete3_private.gym_plans where gym_id = $1 limit 1', [gym])).rows[0].slug;
    await pool.query('insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug, valid_until) values ($1, $2, $3, $4, current_date + 30)', [gym, socio, branch, plan]);

    expect((await pgError(call(recep, 'athlete3.staff_delete_member($1)', [socio]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(dueno, 'athlete3.staff_delete_member($1)', [recep]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(dueno, 'athlete3.staff_delete_member($1)', [dueno]))).message).toContain('ATHLETE:FORBIDDEN');

    const files = await call(dueno, 'athlete3.staff_delete_member($1)', [socio]);
    expect(files).toMatchObject({ avatars: [], 'nutrition-plans': [] });
    expect((await pool.query('select count(*)::int n from auth.users where id = $1', [socio])).rows[0].n).toBe(0);
    expect((await pool.query('select count(*)::int n from athlete3_private.gym_members where user_id = $1', [socio])).rows[0].n).toBe(0);
  });
});
