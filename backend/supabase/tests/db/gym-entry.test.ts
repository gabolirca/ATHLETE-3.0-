import { createHmac } from 'node:crypto';
import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool } from './helpers';

const gyms: string[] = [];
afterAll(async () => {
  for (const t of ['gym_entries', 'gym_members', 'gym_member_exits', 'gym_staff', 'gym_plans', 'gym_branches']) await pool.query(`delete from athlete3_private.${t} where gym_id = any($1)`, [gyms]);
  await pool.query('delete from athlete3.gyms where id = any($1)', [gyms]); await pool.end();
});
const rpc = async (u: string, sql: string, p: unknown[] = []) => (await asUser(u, (db) => db.query(`select athlete3.${sql} as r`, p))).rows[0].r;
async function gym(on = true) {
  const id = (await pool.query("insert into athlete3.gyms (slug, name, status) values ('gym-' || substr(md5(random()::text), 1, 8), 'Gym entrada', 'active') returning id")).rows[0].id as string; gyms.push(id);
  await pool.query("insert into athlete3_private.gym_branches (gym_id, slug, name) values ($1, 'centro', 'Centro'), ($1, 'norte', 'Norte')", [id]);
  await pool.query("insert into athlete3_private.gym_plans (gym_id, slug, name, price_mxn) values ($1, 'mensual', 'Mensual', 500)", [id]);
  const owner = await createUser(); await pool.query("insert into athlete3_private.gym_staff (gym_id, user_id, role) values ($1, $2, 'owner')", [id, owner]);
  if (on) await rpc(owner, 'owner_set_entry($1, true)', [id]);
  return { id, owner };
}
const day = async (n: number) => (await pool.query("select ((now() at time zone 'America/Mexico_City')::date + $1::int)::text as d", [n])).rows[0].d as string;
const join = async (g: string, until: string) => { const u = await createUser(); await pool.query("insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug, valid_until) values ($1, $2, 'centro', 'mensual', $3)", [g, u, until]); return u; };
/** Lo mismo que hace el teléfono, con otra implementación de HMAC. */
type Pass = { id: string; secret: string; now: number; stepSeconds: number };
const code = (p: Pass, shift = 0) => { const b = `ATH1.${p.id}.${Math.floor(p.now / 1000 / p.stepSeconds) + shift}`; return `${b}.${createHmac('sha256', Buffer.from(p.secret, 'hex')).update(b).digest('hex').slice(0, 16).toUpperCase()}`; };

describe('entrada con QR', () => {
  test('el código del teléfono abre a un socio vigente, lo cuenta una vez y avisa si se repite', async () => {
    const g = await gym(); const u = await join(g.id, await day(20)); const p: Pass = await rpc(u, 'my_entry_pass()');
    const r = await rpc(g.owner, 'staff_check_in($1, $2, $3)', [g.id, ` ${code(p).toLowerCase()}\n`, 'centro']);
    expect(r).toMatchObject({ result: 'ok', allowed: true, repeatedAt: null, userId: u, planName: 'Mensual' });
    const again = await rpc(g.owner, 'staff_check_in($1, $2, $3)', [g.id, code(p), 'centro']);
    expect(again.allowed).toBe(true); expect(again.repeatedAt).toBeTruthy();
    expect(await rpc(g.owner, 'staff_entries_today($1)', [g.id])).toMatchObject({ enabled: true, people: 1, lastHour: 1, recent: [{ result: 'ok', method: 'qr' }] });
  });
  test('una captura vieja, un código inventado o alterado no abren', async () => {
    const g = await gym(); const u = await join(g.id, await day(20)); const p: Pass = await rpc(u, 'my_entry_pass()');
    const scan = (c: string) => rpc(g.owner, 'staff_check_in($1, $2)', [g.id, c]).then((r) => r.result);
    expect(await scan(code(p, -5))).toBe('old_code'); expect(await scan(code(p, 5))).toBe('old_code'); expect(await scan(code(p, -2))).toBe('ok');
    const c = code(p); expect(await scan(c.slice(0, -1) + (c.endsWith('A') ? 'B' : 'A'))).toBe('invalid');
    expect(await scan('hola')).toBe('invalid'); expect(await scan(code({ ...p, secret: '00'.repeat(32) }))).toBe('invalid');
  });
  test('vencido, en gracia, otra sede y socio de otro gimnasio', async () => {
    const g = await gym(), h = await gym();
    const grace = (await pool.query('select grace_days from athlete3.gyms where id = $1', [g.id])).rows[0].grace_days as number;
    const [late, soft, other] = [await join(g.id, await day(-grace - 1)), await join(g.id, await day(-1)), await join(h.id, await day(20))];
    const scan = async (u: string, branch = 'centro') => rpc(g.owner, 'staff_check_in($1, $2, $3)', [g.id, code(await rpc(u, 'my_entry_pass()')), branch]);
    expect(await scan(late)).toMatchObject({ result: 'expired', allowed: false });
    expect(await scan(soft, 'norte')).toMatchObject({ result: 'other_branch', allowed: false });
    expect(await scan(soft)).toMatchObject({ result: grace > 0 ? 'grace' : 'expired' });
    const stranger = await scan(other); expect(stranger).toEqual({ result: 'not_member', allowed: false });
  });
  test('sin teléfono, recepción lo registra a mano', async () => {
    const g = await gym(); const u = await join(g.id, await day(5));
    expect(await rpc(g.owner, 'staff_check_in_person($1, $2, $3)', [g.id, u, 'centro'])).toMatchObject({ result: 'ok', allowed: true });
    expect((await rpc(g.owner, 'staff_entries_today($1, $2)', [g.id, 'norte'])).people).toBe(0);
  });
  test('apagado no da credencial ni deja registrar; solo el dueño lo prende y Mundo Fit no puede', async () => {
    const g = await gym(false); const u = await join(g.id, await day(5));
    expect(await rpc(u, 'my_entry_pass()')).toEqual({ gyms: [] });
    expect((await pgError(rpc(g.owner, 'staff_check_in_person($1, $2)', [g.id, u]))).message).toMatch(/INVALID_STATE/);
    const staff = await createUser(); await pool.query("insert into athlete3_private.gym_staff (gym_id, user_id, role) values ($1, $2, 'staff')", [g.id, staff]);
    expect((await pgError(rpc(staff, 'owner_set_entry($1, true)', [g.id]))).code).toBe('42501');
    const mf = (await pool.query('select athlete3_private.mundo_fit_id() as id')).rows[0].id; const admin = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'admin')", [admin]);
    expect((await pgError(rpc(admin, 'owner_set_entry($1, true)', [mf]))).code).toBe('42501');
  });
  test('un socio, un coach o recepción de otro gimnasio no registran entradas ni ven fotos; nadie lee los secretos', async () => {
    const g = await gym(), h = await gym(); const u = await join(g.id, await day(5)); const coach = await createUser();
    await pool.query("insert into athlete3_private.gym_staff (gym_id, user_id, role) values ($1, $2, 'coach')", [g.id, coach]);
    for (const x of [u, coach, h.owner]) {
      expect((await pgError(rpc(x, 'staff_check_in_person($1, $2)', [g.id, u]))).code).toBe('42501');
      expect((await pgError(rpc(x, 'staff_entries_today($1)', [g.id]))).code).toBe('42501');
      expect((await asUser(x, (db) => db.query('select athlete3_private.can_see_entry_photo($1, $2) as r', [x, u]))).rows[0].r).toBe(false);
    }
    expect((await asUser(g.owner, (db) => db.query('select athlete3_private.can_see_entry_photo($1, $2) as r', [g.owner, u]))).rows[0].r).toBe(true);
    for (const t of ['entry_credentials', 'gym_entries']) expect((await pgError(asUser(g.owner, (db) => db.query(`select * from athlete3_private.${t}`)))).code).toBe('42501');
    expect((await pgError(asAnon((db) => db.query('select athlete3.my_entry_pass()')))).code).toBe('42501');
  });
});
