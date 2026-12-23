import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool } from './helpers';

afterAll(() => pool.end());
const rpc = async (user: string, sql: string, params: unknown[] = []) => (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
const card = (name: string, over: Record<string, unknown> = {}) => ({
  name, god: 'poseidon', color: 'gold', sex: 'm', shape: { sh: 50, lat: 40, wa: 28, hip: 30, arm: 20, th: 32, calf: 22 },
  parts: { shoulders: .9, chest: .8, arm: .5, thigh: .7 }, days: 96, streak: 21, ...over,
});
const create = (u: string, c: unknown) => rpc(u, 'athlete3.create_duel($1)', [JSON.stringify(c)]);
const accept = (u: string, code: string, c: unknown) => rpc(u, 'athlete3.accept_duel($1, $2)', [code, JSON.stringify(c)]);

describe('duelo', () => {
  test('uno crea, otro acepta y cada quien ve al otro; un tercero no entra', async () => {
    const [a, b, c] = [await createUser(), await createUser(), await createUser()];
    const d = await create(a, card('Luis', { waistCm: 82, email: 'x@y.z' }));
    expect(d.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/); expect(d.rival).toBeNull();
    expect(JSON.stringify(d)).not.toMatch(/waistCm|x@y/); // lo que sobra se descarta
    const seen = await accept(b, d.code.toLowerCase(), card('Ana', { god: 'atenea', sex: 'f', color: 'blue' }));
    expect(seen).toMatchObject({ mine: false, me: { name: 'Ana' }, rival: { name: 'Luis', days: 96 } });
    expect(await rpc(a, 'athlete3.my_duel()')).toMatchObject({ mine: true, me: { name: 'Luis' }, rival: { name: 'Ana', god: 'atenea' } });
    expect((await pgError(accept(c, d.code, card('Eva')))).message).toContain('ATHLETE:NOT_FOUND');
    expect(await rpc(c, 'athlete3.close_duel($1)', [d.code])).toBe(false);
    expect(await rpc(b, 'athlete3.close_duel($1)', [d.code])).toBe(true);
    expect(await rpc(a, 'athlete3.my_duel()')).toBeNull();
  });
  test('no se acepta el propio, ni vencidos, ni datos inválidos, ni sin sesión', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const d = await create(a, card('Luis'));
    expect((await pgError(accept(a, d.code, card('Luis')))).message).toContain('ATHLETE:INVALID_STATE');
    for (const bad of [card(''), card('Nombre demasiado largo'), card('X', { god: 'zeus' }), card('X', { shape: { sh: 500 } }), card('X', { days: -1 }), card('X', { days: 'mil' }), null, []])
      expect((await pgError(create(b, bad))).message).toContain('ATHLETE:VALIDATION_FAILED');
    await pool.query("update athlete3_private.duels set expires_at = now() - interval '1 minute' where code = $1", [d.code]);
    expect((await pgError(accept(b, d.code, card('Ana')))).message).toContain('ATHLETE:NOT_FOUND');
    await pool.query('select athlete3_private.purge_duels()');
    expect((await pool.query('select 1 from athlete3_private.duels where code = $1', [d.code])).rowCount).toBe(0);
    expect((await pgError(asAnon((db) => db.query('select athlete3.my_duel()')))).code).toBe('42501');
    expect((await pgError(asUser(a, (db) => db.query('select * from athlete3_private.duels')))).code).toBe('42501');
  });
  test('un código nuevo reemplaza al anterior y un menor de edad no puede participar', async () => {
    const [a, joven] = [await createUser(), await createUser()];
    const first = await create(a, card('Luis')); const second = await create(a, card('Luis'));
    expect(second.code).not.toBe(first.code);
    expect((await pool.query('select count(*)::int as n from athlete3_private.duels where owner_id = $1', [a])).rows[0].n).toBe(1);
    await pool.query("insert into athlete3_private.health_profiles (user_id, answers, birth_date) values ($1, '{}'::jsonb, current_date - 6000)", [joven]);
    expect((await pgError(create(joven, card('Teo')))).message).toContain('ATHLETE:FORBIDDEN');
  });
});
