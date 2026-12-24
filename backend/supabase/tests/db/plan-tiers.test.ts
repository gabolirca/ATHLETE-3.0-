import { afterAll, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });
const mine = async (u: string) => (await asUser(u, (c) => c.query('select athlete3.my_entitlement() as r'))).rows[0].r;
const photo = (u: string) => asUser(u, (c) => c.query('select athlete3.consume_food_photo_quota(2)'));
const grant = (u: string, source: string, tier: string, until = "now() + interval '30 days'") =>
  pool.query(`insert into athlete3_private.entitlements (user_id, source, tier, expires_at) values ($1, $2, $3, ${until})`, [u, source, tier]);

test('gratis: sin plan y sin foto con IA', async () => {
  const u = await createUser();
  expect(await mine(u)).toMatchObject({ full: false, plan: null, trialUsed: false });
  expect((await pgError(photo(u))).message).toContain('ATHLETE:FORBIDDEN');
});

test('la prueba trae todo, con foto y su tope diario', async () => {
  const u = await createUser();
  await asUser(u, (c) => c.query('select athlete3.start_trial()'));
  expect(await mine(u)).toMatchObject({ full: true, plan: 'olimpico', source: 'trial', trialUsed: true });
  await photo(u); await photo(u);
  expect((await pgError(photo(u))).message).toContain('RATE_LIMITED');
});

test('Pro es de paga pero sin foto; si además tiene Olímpico vigente, gana Olímpico; vencido no cuenta', async () => {
  const u = await createUser();
  await grant(u, 'store_subscription', 'pro');
  expect(await mine(u)).toMatchObject({ full: true, plan: 'pro', source: 'store_subscription' });
  expect((await pgError(photo(u))).message).toContain('ATHLETE:FORBIDDEN');
  await grant(u, 'trial', 'olimpico', "now() - interval '1 day'");
  expect(await mine(u)).toMatchObject({ plan: 'pro' });
  await grant(u, 'courtesy', 'olimpico');
  expect(await mine(u)).toMatchObject({ plan: 'olimpico', source: 'courtesy' });
});
