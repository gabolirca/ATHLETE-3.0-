import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });
const name = () => `R${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
const plan = async (u: string) => (await asUser(u, (db) => db.query('select athlete3.my_entitlement() as r'))).rows[0].r;
const redeem = async (u: string, code: string) => (await asUser(u, (db) => db.query('select athlete3.redeem_referral_code($1) as r', [code]))).rows[0].r;
const add = async (code: string, gift: [string | null, string | null, boolean], max: number | null = null) =>
  (await pool.query("insert into athlete3_private.referral_codes (code, owner_name, commission_mxn, gift_plan, gift_period, gift_ready, max_uses) values ($1, 'Ana', 50, $2, $3, $4, $5) returning id", [code, ...gift, max])).rows[0].id as string;
const drop = (...codes: string[]) => pool.query('delete from athlete3_private.referral_codes where code = any($1)', [codes]);

describe('regalo por código', () => {
  test('dice qué regalo ofrecer solo si ya existe en Apple, y nunca abre el plan', async () => {
    const a = name(), b = name(); await add(a, ['pro', 'P1M', true]); await add(b, ['olimpico', 'P1W', false]);
    const u = await createUser(), v = await createUser();
    expect((await redeem(u, a)).gift).toEqual({ plan: 'pro', period: 'P1M' }); expect((await plan(u)).full).toBe(false);
    expect((await redeem(v, b)).gift).toBeNull();
    await drop(a, b);
  });
  test('se puede repetir el mismo código si no terminó de canjear, pero no cambiar a otro; respeta el límite', async () => {
    const a = name(), b = name(); const id = await add(a, ['pro', 'P1W', true], 1); await add(b, [null, null, false]);
    const u = await createUser(), v = await createUser();
    await redeem(u, a); expect((await redeem(u, a)).gift).toEqual({ plan: 'pro', period: 'P1W' });
    expect((await pool.query('select count(*)::int n from athlete3_private.referral_redemptions where code_id = $1', [id])).rows[0].n).toBe(1);
    expect(await pgError(redeem(u, b))).toBeTruthy(); expect(await pgError(redeem(v, a))).toBeTruthy();
    await drop(a, b);
  });
  test('durante el regalo no hay comisión; al primer pago, sí', async () => {
    const a = name(); const id = await add(a, ['pro', 'P1M', true]); const u = await createUser(); await redeem(u, a);
    const due = async () => Number((await pool.query('select athlete3_private.referral_json(x) r from athlete3_private.referral_codes x where id = $1', [id])).rows[0].r.commissionDueMxn);
    const sync = (extra: string) => pool.query(`select athlete3.sync_store_subscription($1, 'pro', now() + interval '30 days', 'app_store', false${extra})`, [u]);
    await sync(', true'); expect((await plan(u)).plan).toBe('pro'); expect(await due()).toBe(0);
    await sync(''); expect(await due()).toBe(50); // también prueba la llamada de la función ya publicada
    await drop(a);
  });
  test('la base rechaza regalos a medias', async () => {
    expect(await pgError(add(name(), ['pro', null, false]))).toBeTruthy(); expect(await pgError(add(name(), [null, null, true]))).toBeTruthy();
    expect(await pgError(add(name(), ['pro', 'P9M', true]))).toBeTruthy();
  });
});
