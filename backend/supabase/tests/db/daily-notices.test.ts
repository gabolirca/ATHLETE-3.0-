import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pool } from './helpers';

afterAll(() => pool.end());

const token = (s: string) => `ExponentPushToken[${s.padEnd(22, 'x')}]`;
const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
const claim = async () => (await pool.query('select athlete3.claim_push_batch(500) as r')).rows[0].r as Array<{ to: string; title: string; body: string }>;
const run = async (day: string) => (await pool.query('select athlete3_private.daily_notices($1) as r', [day])).rows[0].r;

describe('avisos diarios', () => {
  test('mensualidad 3 días antes, el día y al vencer; cumpleaños; sin repetir', async () => {
    const [a, b, c, d] = [await createUser(), await createUser(), await createUser(), await createUser()];
    const plan = (await pool.query('select slug from athlete3_private.gym_plans limit 1')).rows[0].slug;
    const branch = (await pool.query('select slug from athlete3_private.gym_branches where active limit 1')).rows[0].slug;
    for (const [u, until] of [[a, '2027-03-13'], [b, '2027-03-10'], [c, '2027-03-09'], [d, '2027-04-30']] as const) {
      await pool.query('insert into athlete3_private.gym_members (user_id, branch_slug, plan_slug, valid_until) values ($1, $2, $3, $4)', [u, branch, plan, until]);
      await rpc(u, 'athlete3.register_push_token($1, $2)', [token(u.slice(0, 8)), 'ios']);
    }
    await rpc(d, 'athlete3.accept_privacy($1, $2)', ['privacidad-v1', true]);
    await rpc(d, 'athlete3.save_my_health($1, $2)', [JSON.stringify({ parq: {} }), '1998-03-10']);
    await claim();

    expect(await run('2027-03-10')).toEqual({ today: '2027-03-10', notices: 4 });
    const sent = await claim();
    const by = (u: string) => sent.find((m) => m.to === token(u.slice(0, 8)))!.title;
    expect(by(a)).toBe('Tu mensualidad vence en 3 días');
    expect(by(b)).toBe('Tu mensualidad vence hoy');
    expect(by(c)).toBe('Tu mensualidad venció');
    expect(by(d)).toMatch(/^¡Feliz cumpleaños/);

    expect(await run('2027-03-10')).toEqual({ today: '2027-03-10', notices: 0 });
    expect(await claim()).toEqual([]);
  });

  test('último día de gracia (7 días después de vencer): aviso de que hoy termina su acceso', async () => {
    const u = await createUser();
    const plan = (await pool.query('select slug from athlete3_private.gym_plans limit 1')).rows[0].slug;
    const branch = (await pool.query('select slug from athlete3_private.gym_branches where active limit 1')).rows[0].slug;
    await pool.query('insert into athlete3_private.gym_members (user_id, branch_slug, plan_slug, valid_until) values ($1, $2, $3, $4)', [u, branch, plan, '2027-05-01']);
    await rpc(u, 'athlete3.register_push_token($1, $2)', [token('gracia' + u.slice(0, 2)), 'ios']);
    await claim();
    await run('2027-05-07');
    expect((await claim()).find((m) => m.to === token('gracia' + u.slice(0, 2)))).toBeUndefined();
    await run('2027-05-08');
    const mine = (await claim()).find((m) => m.to === token('gracia' + u.slice(0, 2)))!;
    expect(mine.title).toBe('Hoy es tu último día en la app');
    expect(mine.body).toMatch(/quedan guardados/);
  });

  test('29 de febrero se festeja el 28 en años no bisiestos', async () => {
    const u = await createUser();
    await rpc(u, 'athlete3.register_push_token($1, $2)', [token('feb29' + u.slice(0, 4)), 'android']);
    await rpc(u, 'athlete3.accept_privacy($1, $2)', ['privacidad-v1', true]);
    await rpc(u, 'athlete3.save_my_health($1, $2)', [JSON.stringify({ parq: {} }), '2000-02-29']);
    await claim();
    await run('2027-02-28');
    expect((await claim()).map((m) => m.to)).toContain(token('feb29' + u.slice(0, 4)));
  });
});
