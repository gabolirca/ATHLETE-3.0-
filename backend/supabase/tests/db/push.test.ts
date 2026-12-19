import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(() => pool.end());

const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
const claim = async () => (await pool.query('select athlete3.claim_push_batch(500) as r')).rows[0].r as Array<{ to: string; title: string; body: string; data: { url: string } }>;
const token = (s: string) => `ExponentPushToken[${s.padEnd(22, 'x')}]`;

describe('notificaciones push', () => {
  test('registrar el teléfono, prueba a uno mismo y nadie más la ve', async () => {
    const [a, b] = [await createUser(), await createUser()];
    expect((await pgError(rpc(a, 'athlete3.register_push_token($1, $2)', ['no-es-token', 'ios']))).message).toContain('ATHLETE:VALIDATION_FAILED');
    await rpc(a, 'athlete3.register_push_token($1, $2)', [token('aaa'), 'ios']);
    await claim();
    expect(await rpc(a, 'athlete3.send_test_push()')).toEqual({ devices: 1 });
    expect(await rpc(b, 'athlete3.send_test_push()')).toEqual({ devices: 0 });
    const sent = await claim();
    expect(sent).toEqual([expect.objectContaining({ to: token('aaa'), title: 'Mundo Fit', data: { kind: 'push', url: '/settings' } })]);
    expect(await claim()).toEqual([]);
    // El mismo teléfono con otra cuenta: el token pasa a esa cuenta.
    await rpc(b, 'athlete3.register_push_token($1, $2)', [token('aaa'), 'ios']);
    await rpc(a, 'athlete3.send_test_push()');
    expect(await claim()).toEqual([]);
  });

  test('el socio recibe aviso de mensaje y de rutina asignada; las llamadas del servidor no son públicas', async () => {
    const [socio, coach] = [await createUser(), await createUser()];
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach')", [coach]);
    const invite = await rpc(coach, 'athlete3.coach_create_invite()');
    const link = await rpc(socio, 'athlete3.pro_accept_invite($1)', [invite.code]);
    await rpc(socio, 'athlete3.register_push_token($1, $2)', [token('socio'), 'android']);
    await claim();
    await rpc(coach, 'athlete3.chat_send($1, $2)', [link.linkId, '¡Bien hoy!']);
    await rpc(coach, 'athlete3.coach_assign_program($1, $2)', [socio, JSON.stringify({ name: 'Rutina CO', days: [{ name: 'Día 1', blocks: [{ exercises: [{ slug: 'back-squat', sets: 3 }] }] }] })]);
    const sent = await claim();
    expect(sent.map((m) => [m.body, m.data.url])).toEqual([
      ['¡Bien hoy!', `/chat/${link.linkId}`],
      [expect.stringContaining('«Rutina CO»'), '/train'],
    ]);
    expect((await pgError(rpc(socio, 'athlete3.claim_push_batch(10)'))).code).toBe('42501');
    expect((await pgError(rpc(socio, 'athlete3.drop_push_tokens($1)', [[token('socio')]]))).code).toBe('42501');
  });

  test('una sesión solo puede empujar la cola 30 veces por minuto', async () => {
    const u = await createUser();
    for (let i = 0; i < 30; i++) await rpc(u, 'athlete3.push_kick()');
    expect((await pgError(rpc(u, 'athlete3.push_kick()'))).message).toContain('ATHLETE:RATE_LIMITED');
    await rpc(await createUser(), 'athlete3.push_kick()'); // otra cuenta no se ve afectada
  });
});
