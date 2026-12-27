import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });
const plan = async (u: string) => (await asUser(u, (db) => db.query('select athlete3.my_entitlement() as r'))).rows[0].r;
const sync = (u: string, tier: string | null, days: number | null, test = false) =>
  pool.query("select athlete3.sync_store_subscription($1, $2, now() + make_interval(days => $3::int), 'app_store', $4)", [u, tier, days, test]);

describe('suscripciones de la tienda', () => {
  test('compra Pro, sube a Olímpico y vence', async () => {
    const u = await createUser();
    await sync(u, 'pro', 30); expect(await plan(u)).toMatchObject({ full: true, plan: 'pro', source: 'store_subscription' });
    await sync(u, 'olimpico', 30); expect((await plan(u)).plan).toBe('olimpico');
    await sync(u, 'pro', 10); expect((await plan(u)).plan).toBe('pro');
    await sync(u, null, null); expect((await plan(u)).full).toBe(false);
  });
  test('no toca un pago registrado a mano ni la prueba', async () => {
    const u = await createUser(), admin = await createUser();
    await pool.query("insert into athlete3_private.entitlements (user_id, source, expires_at, granted_by) values ($1, 'store_subscription', now() + interval '60 days', $2)", [u, admin]);
    await sync(u, null, null); expect((await plan(u)).full).toBe(true);
    await sync(u, 'pro', 90); expect((await plan(u)).plan).toBe('olimpico');
    const t = await createUser(); await pool.query("insert into athlete3_private.entitlements (user_id, source, expires_at) values ($1, 'trial', now() + interval '3 days')", [t]);
    await sync(t, null, null); expect((await plan(t)).source).toBe('trial');
  });
  test('una cuenta ya borrada no da error; un plan inventado sí', async () => {
    await sync('00000000-0000-4000-8000-000000000001', 'pro', 30);
    const u = await createUser();
    expect(await pgError(sync(u, 'gratis', 30))).toBeTruthy();
  });
  test('una compra de prueba abre el plan pero no genera comisión', async () => {
    const u = await createUser();
    const c = (await pool.query("insert into athlete3_private.referral_codes (code, owner_name, commission_mxn) values ('P' || upper(substr(md5(random()::text), 1, 7)), 'Prueba', 50) returning id")).rows[0].id;
    await pool.query('insert into athlete3_private.referral_redemptions (user_id, code_id) values ($1, $2)', [u, c]);
    const due = async () => Number((await pool.query('select athlete3_private.referral_json(x) as r from athlete3_private.referral_codes x where id = $1', [c])).rows[0].r.commissionDueMxn);
    await sync(u, 'pro', 30, true); expect((await plan(u)).full).toBe(true); expect(await due()).toBe(0);
    await sync(u, 'pro', 30, false); expect(await due()).toBe(50);
    await pool.query('delete from athlete3_private.referral_redemptions where code_id = $1', [c]); await pool.query('delete from athlete3_private.referral_codes where id = $1', [c]);
  });
  test('nadie desde la app puede darse un plan', async () => {
    const u = await createUser();
    const q = "select athlete3.sync_store_subscription($1, 'olimpico', now() + interval '1 year', 'x', false)";
    expect(await pgError(asUser(u, (db) => db.query(q, [u])))).toMatchObject({ code: '42501' });
    expect(await pgError(asAnon((db) => db.query(q, [u])))).toMatchObject({ code: '42501' });
    expect(await pgError(asAnon((db) => db.query('select athlete3.subscription_kick()')))).toMatchObject({ code: '42501' });
  });
});
