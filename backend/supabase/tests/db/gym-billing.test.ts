import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool } from './helpers';

const gyms: string[] = [];
afterAll(async () => {
  for (const t of ['gym_members', 'gym_member_exits', 'gym_plans', 'gym_branches']) await pool.query(`delete from athlete3_private.${t} where gym_id = any($1)`, [gyms]);
  await pool.query('delete from athlete3.gyms where id = any($1)', [gyms]);
  await pool.end();
});
const rpc = async (u: string, sql: string, p: unknown[] = []) => (await asUser(u, (db) => db.query(`select ${sql} as r`, p))).rows[0].r;
const plan = (u: string) => rpc(u, 'athlete3.my_entitlement()');
async function admin() { const a = await createUser(); await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'admin')", [a]); return a; }
async function gym(full = true) {
  const id = (await pool.query("insert into athlete3.gyms (slug, name, status) values ('gym-' || substr(md5(random()::text), 1, 8), 'Gym corte', 'active') returning id")).rows[0].id as string; gyms.push(id);
  await pool.query("insert into athlete3_private.gym_branches (gym_id, slug, name) values ($1, 'centro', 'Centro')", [id]);
  await pool.query("insert into athlete3_private.gym_plans (gym_id, slug, name, price_mxn, includes_app_full) values ($1, 'mensual', 'Mensual', 500, $2)", [id, full]);
  return id;
}
const join = (g: string, u: string, until: string) => pool.query("insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug, valid_until) values ($1, $2, 'centro', 'mensual', $3)", [g, u, until]);
const run = (d: string) => pool.query('select athlete3_private.run_gym_billing($1)', [d]);
type Status = { gyms: Array<{ gymId: string; members: number; amount: number | null }>; invoices: Array<{ gymId: string; month: string; members: number; amount: number; dueOn: string; paidOn: string | null; overdue: boolean }> };
const inv = (s: Status, g: string) => s.invoices.filter((i) => i.gymId === g);

describe('gimnasios asociados', () => {
  test('el alta prende la versión completa, dura la gracia y se apaga; sin incluirla no se prende', async () => {
    const [a, b, c, d] = [await createUser(), await createUser(), await createUser(), await createUser()]; const [g, sin] = [await gym(), await gym(false)];
    expect((await plan(a)).full).toBe(false);
    await join(g, a, '2999-01-01'); expect(await plan(a)).toMatchObject({ full: true, source: 'gym_membership' });
    await pool.query('delete from athlete3_private.gym_members where user_id = $1', [a]); expect((await plan(a)).full).toBe(false);
    const day = async (n: number) => (await pool.query("select ((now() at time zone 'America/Mexico_City')::date + $1::int)::text as d", [n])).rows[0].d as string;
    const grace = (await pool.query('select grace_days from athlete3.gyms where id = $1', [g])).rows[0].grace_days as number;
    await join(g, b, await day(-grace)); expect((await plan(b)).full).toBe(true);
    await join(g, c, await day(-grace - 1)); expect((await plan(c)).full).toBe(false);
    await join(sin, d, '2999-01-01'); expect((await plan(d)).full).toBe(false);
  });
  test('Mundo Fit no prende la versión completa de ATHLETE', async () => {
    const u = await createUser(); const mf = (await pool.query('select athlete3_private.mundo_fit_id() as id')).rows[0].id;
    const p = (await pool.query('select slug from athlete3_private.gym_plans where gym_id = $1 and includes_app_full limit 1', [mf])).rows[0].slug; const s = (await pool.query('select slug from athlete3_private.gym_branches where gym_id = $1 limit 1', [mf])).rows[0].slug;
    await pool.query("insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug, valid_until, app_full) values ($1, $2, $3, $4, '2999-01-01', true)", [mf, u, s, p]);
    expect((await plan(u)).full).toBe(false);
    await pool.query('delete from athlete3_private.gym_members where user_id = $1', [u]);
  });
});
describe('corte mensual', () => {
  test('cuenta a quien entró cualquier día y a quien se fue antes del corte; el cierre queda fijo', async () => {
    const lirca = await admin(); const g = await gym(); const [a, b, c, d] = [await createUser(), await createUser(), await createUser(), await createUser()];
    await rpc(lirca, 'athlete3.platform_save_billing_terms($1, $2, $3)', [g, 25, 0]);
    await join(g, a, '2030-12-31'); await run('2030-03-03');
    await join(g, b, '2030-12-31'); await run('2030-03-20');
    await pool.query('delete from athlete3_private.gym_members where user_id = $1', [a]);
    await join(g, c, '2030-04-15'); await run('2030-03-31'); await run('2030-03-31');
    await join(g, d, '2030-12-31'); await run('2030-04-01');
    let s = (await rpc(lirca, 'athlete3.platform_billing_status()')) as Status;
    expect(inv(s, g)).toMatchObject([{ month: '2030-03', members: 3, amount: 75, dueOn: '2030-04-07', paidOn: null, overdue: false }]);
    await rpc(lirca, 'athlete3.platform_save_billing_terms($1, $2, $3)', [g, 40, 500]); await run('2030-04-02'); await run('2030-05-01');
    s = await rpc(lirca, 'athlete3.platform_billing_status()');
    expect(inv(s, g).map((i) => [i.month, i.members, i.amount])).toEqual([['2030-04', 3, 500], ['2030-03', 3, 75]]);
    expect(await rpc(lirca, 'athlete3.platform_billing_people($1, $2)', [g, '2030-03'])).toHaveLength(3);
  });
  test('pago: se marca, se deshace y se valida; vencido después del día 7', async () => {
    const lirca = await admin(); const g = await gym(); const a = await createUser(); await join(g, a, '2025-12-31');
    await rpc(lirca, 'athlete3.platform_save_billing_terms($1, $2)', [g, 30]); await run('2025-10-05'); await run('2025-11-01');
    const mark = (on: string | null, how: string | null) => rpc(lirca, 'athlete3.platform_mark_invoice($1, $2, $3, $4, $5)', [g, '2025-10', on, how, 'recibo 12']);
    expect(inv(await rpc(lirca, 'athlete3.platform_billing_status()'), g)[0]).toMatchObject({ overdue: true });
    expect(inv(await mark('2025-11-04', 'cash'), g)[0]).toMatchObject({ paidOn: '2025-11-04', overdue: false });
    expect(inv(await mark(null, null), g)[0]).toMatchObject({ paidOn: null, overdue: true });
    for (const bad of [['2999-01-01', 'cash'], ['2025-11-04', 'bitcoin'], ['2025-11-04', null]] as const) expect((await pgError(mark(...bad))).message).toContain('ATHLETE:VALIDATION_FAILED');
  });
  test('solo LIRCA ve y cambia los cobros', async () => {
    const u = await createUser(); const g = await gym();
    for (const [sql, p] of [['athlete3.platform_billing_status()', []], ['athlete3.platform_save_billing_terms($1, 1)', [g]], ["athlete3.platform_mark_invoice($1, '2025-10', null)", [g]], ["athlete3.platform_billing_people($1, '2025-10')", [g]]] as Array<[string, unknown[]]>) {
      expect((await pgError(rpc(u, sql, p))).message).toContain('ATHLETE:FORBIDDEN');
      expect((await pgError(asAnon((db) => db.query(`select ${sql}`, p)))).code).toBe('42501');
    }
    expect((await pgError(asUser(u, (db) => db.query('select * from athlete3_private.gym_invoices')))).code).toBe('42501');
  });
  test('el código de atleta solo registra quién invitó: no desbloquea nada', async () => {
    const u = await createUser(); const code = `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    await pool.query("insert into athlete3_private.referral_codes (code, owner_name, trial_days, discount_percent) values ($1, 'Ana', 14, 20)", [code]);
    expect(await rpc(u, 'athlete3.redeem_referral_code($1)', [code])).toEqual({ code, discountPercent: 0, trialDays: 0, by: 'Ana', gift: null });
    expect((await plan(u)).full).toBe(false);
    await pool.query('delete from athlete3_private.referral_codes where code = $1', [code]);
  });
});
