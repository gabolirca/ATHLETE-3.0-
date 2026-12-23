import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool } from './helpers';

const gyms: string[] = [];
afterAll(async () => {
  for (const t of ['gym_members', 'gym_member_exits', 'gym_plans', 'gym_branches']) await pool.query(`delete from athlete3_private.${t} where gym_id = any($1)`, [gyms]);
  await pool.query('delete from athlete3.gyms where id = any($1)', [gyms]);
  await pool.end();
});
type Push = { to: string; title: string; body: string; data: { url: string; app?: string } };
const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
const claim = async () => (await pool.query('select athlete3.claim_push_batch(500) as r')).rows[0].r as Push[];
let n = 0;
const token = () => `ExponentPushToken[${`app${Date.now()}${n++}`.padEnd(24, 'x')}]`;
async function phone(user: string, app: 'athlete' | 'mundofit') {
  const t = token();
  await rpc(user, app === 'athlete' ? 'athlete3.register_athlete_push_token($1, $2)' : 'athlete3.register_push_token($1, $2)', [t, 'ios']);
  return t;
}
async function admin() {
  const a = await createUser();
  await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'admin')", [a]);
  return a;
}
const gym = async () => { const id = (await pool.query("insert into athlete3.gyms (slug, name, status) values ('gym-' || substr(md5(random()::text), 1, 8), 'Gym de prueba', 'active') returning id")).rows[0].id as string; gyms.push(id); return id; };
async function member(user: string, gymId: string) {
  const s = `x${Math.random().toString(36).slice(2, 9)}`;
  await pool.query("insert into athlete3_private.gym_branches (gym_id, slug, name) values ($1, $2, 'Centro')", [gymId, s]);
  await pool.query("insert into athlete3_private.gym_plans (gym_id, slug, name, price_mxn) values ($1, $2, 'Mensual', 500)", [gymId, s]);
  await pool.query("insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug, valid_until) values ($1, $2, $3, $3, current_date + 60)", [gymId, user, s]);
}
async function birthday(user: string, date: string) {
  await pool.query("insert into athlete3_private.health_profiles (user_id, answers, birth_date) values ($1, '{}'::jsonb, $2)", [user, date]);
}

describe('avisos por app', () => {
  test('con las dos apps en la misma cuenta, la prueba de ATHLETE solo llega a ATHLETE y la de MF queda igual', async () => {
    const u = await createUser(); const mf = await phone(u, 'mundofit'); const at = await phone(u, 'athlete');
    await claim();
    expect(await rpc(u, 'athlete3.send_athlete_test_push()')).toEqual({ devices: 1 });
    const sent = await claim();
    expect(sent.map((m) => m.to)).toEqual([at]);
    expect(sent[0]!.data.app).toBe('athlete');
    await rpc(u, 'athlete3.send_test_push()');
    const both = await claim();
    expect(both.find((m) => m.to === mf)!.data).toEqual({ kind: 'push', url: '/settings' });
  });

  test('avisos del panel: solo LIRCA; llegan a ATHLETE, respetan el interruptor y no se duplican', async () => {
    const [lirca, a, apagado, soloMf] = [await admin(), await createUser(), await createUser(), await createUser()];
    const ta = await phone(a, 'athlete'); const tOff = await phone(apagado, 'athlete'); const tMf = await phone(soloMf, 'mundofit');
    expect(await rpc(apagado, 'athlete3.my_push_prefs()')).toEqual({ news: true });
    await rpc(apagado, 'athlete3.set_push_news(false)');
    expect(await rpc(apagado, 'athlete3.my_push_prefs()')).toEqual({ news: false });
    await claim();
    const send = 'athlete3.platform_send_announcement($1, $2, $3)';
    expect((await pgError(rpc(a, send, ['Hola', 'Mensaje', null]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(asAnon((db) => db.query(`select ${send}`, ['Hola', 'Mensaje', null])))).code).toBe('42501');
    expect((await pgError(rpc(lirca, send, ['', 'Mensaje', null]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    const reach = await rpc(lirca, 'athlete3.platform_announcement_reach(null)');
    const r = await rpc(lirca, send, ['Nueva función', 'Ya puedes canjear códigos.', null]);
    expect(r.recipients).toBe(reach);
    const to = (await claim()).map((m) => m.to);
    expect(to).toContain(ta); expect(to).not.toContain(tOff); expect(to).not.toContain(tMf);
    expect((await pgError(rpc(lirca, send, ['Nueva función', 'Ya puedes canjear códigos.', null]))).message).toMatch(/VALIDATION_FAILED/);
    expect((await rpc(lirca, 'athlete3.platform_list_announcements()'))[0]).toMatchObject({ title: 'Nueva función', recipients: r.recipients });
  });

  test('aviso a un gimnasio: solo sus socios; Mundo Fit no se puede elegir', async () => {
    const [lirca, socio, otro] = [await admin(), await createUser(), await createUser()]; const g = await gym();
    await member(socio, g);
    const ts = await phone(socio, 'athlete'); await phone(otro, 'athlete'); await claim();
    expect((await rpc(lirca, 'athlete3.platform_send_announcement($1, $2, $3)', ['Cerramos el lunes', 'Es día festivo.', g])).recipients).toBe(1);
    expect((await claim()).map((m) => m.to)).toEqual([ts]);
    const mf = (await pool.query('select athlete3_private.mundo_fit_id() id')).rows[0].id;
    expect((await pgError(rpc(lirca, 'athlete3.platform_send_announcement($1, $2, $3)', ['Hola a todos', 'Mensaje', mf]))).message).toMatch(/VALIDATION_FAILED/);
  });

  test('cumpleaños: ATHLETE felicita a quien no tiene gym, una sola vez y sin texto de Mundo Fit', async () => {
    const [solo, socio, apagado] = [await createUser(), await createUser(), await createUser()];
    await member(socio, await gym());
    const t = await phone(solo, 'athlete'); const tMf = await phone(solo, 'mundofit'); await phone(socio, 'athlete'); await phone(apagado, 'athlete');
    await rpc(apagado, 'athlete3.set_push_news(false)');
    for (const u of [solo, socio, apagado]) await birthday(u, '1999-08-17');
    await claim();
    await pool.query("select athlete3_private.athlete_birthdays('2027-08-17')");
    await pool.query("select athlete3_private.athlete_birthdays('2027-08-17')");
    const sent = await claim();
    expect(sent.map((m) => m.to)).toEqual([t]);
    expect(sent[0]!.title).toMatch(/^¡Feliz cumpleaños/);
    // El aviso diario de Mundo Fit va solo a la app Mundo Fit.
    await pool.query("select athlete3_private.daily_notices('2027-08-17')");
    const mf = (await claim()).filter((m) => m.to === t || m.to === tMf);
    expect(mf.map((m) => m.to)).toEqual([tMf]);
  });

  test('29 de febrero: se felicita el 28 solo en años no bisiestos', async () => {
    const u = await createUser(); const t = await phone(u, 'athlete'); await birthday(u, '2000-02-29'); await claim();
    const hits = async (d: string) => { await pool.query('select athlete3_private.athlete_birthdays($1)', [d]); return (await claim()).filter((m) => m.to === t).length; };
    expect(await hits('2027-02-28')).toBe(1);
    expect(await hits('2028-02-28')).toBe(0);
    expect(await hits('2028-02-29')).toBe(1);
  });
});
