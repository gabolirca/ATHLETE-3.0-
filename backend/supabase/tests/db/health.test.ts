import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(() => pool.end());

const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;
const consent = (u: string) => rpc(u, 'athlete3.accept_privacy($1, $2)', ['privacidad-v1', true]);
const ficha = (over: Record<string, unknown> = {}) => JSON.stringify({
  parq: { heart: false, bone_joint: true }, pains: [{ zone: 'lower_back', side: null, level: 3 }, { zone: 'knee', side: 'right', level: 1 }],
  conditions: ['sciatica'], disability: null, medicalClearance: 'no', notes: 'Me duele al cargar la barra', ...over,
});

describe('ficha de salud', () => {
  test('el socio la guarda y la lee; la base limpia y valida', async () => {
    const u = await createUser();
    expect(await rpc(u, 'athlete3.my_health()')).toBeNull();
    // Sin aceptar el aviso de privacidad (datos de salud) el servidor no la guarda, aunque la app lo intente.
    expect((await pgError(rpc(u, 'athlete3.save_my_health($1, $2)', [ficha(), null]))).message).toContain('ATHLETE:INVALID_STATE');
    await consent(u);
    const saved = await rpc(u, 'athlete3.save_my_health($1, $2)', [ficha({ extra: 'x', pains: [{ zone: 'knee', side: 'right', level: 1 }, { zone: 'knee', side: 'right', level: 2 }] }), '1998-03-15']);
    expect(saved).toMatchObject({ birthDate: '1998-03-15', answers: { parq: { heart: false, bone_joint: true }, pains: [{ zone: 'knee', side: 'right', level: 1 }], conditions: ['sciatica'], medicalClearance: 'no' } });
    expect(saved.answers.extra).toBeUndefined();
    expect((await rpc(u, 'athlete3.my_health()')).answers.notes).toBe('Me duele al cargar la barra');
    for (const bad of [ficha({ parq: { inventada: true } }), ficha({ pains: [{ zone: 'oreja', level: 1 }] }), ficha({ conditions: ['gripa'] }), ficha({ medicalClearance: 'tal vez' })]) {
      expect((await pgError(rpc(u, 'athlete3.save_my_health($1, $2)', [bad, null]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    }
    expect((await pgError(rpc(u, 'athlete3.save_my_health($1, $2)', [ficha(), '2024-01-01']))).message).toContain('ATHLETE:VALIDATION_FAILED');
  });

  test('solo la ven el coach o nutriólogo con vínculo vigente; recepción y extraños no', async () => {
    const [socio, coach, nutri, staff, otro] = [await createUser(), await createUser(), await createUser(), await createUser(), await createUser()];
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach'), ($2, 'nutritionist'), ($3, 'staff')", [coach, nutri, staff]);
    const inv = await rpc(coach, 'athlete3.coach_create_invite()');
    const link = await rpc(socio, 'athlete3.pro_accept_invite($1)', [inv.code]);
    const invN = await rpc(nutri, 'athlete3.pro_create_invite()');
    await rpc(socio, 'athlete3.pro_accept_invite($1)', [invN.code]);
    await consent(socio);
    await rpc(socio, 'athlete3.save_my_health($1, $2)', [ficha(), null]);

    expect((await rpc(coach, 'athlete3.pro_client_health($1)', [socio])).answers.conditions).toEqual(['sciatica']);
    expect((await rpc(nutri, 'athlete3.pro_client_health($1)', [socio])).answers.pains).toHaveLength(2);
    expect(await rpc(coach, 'athlete3.pro_health_flags()')).toEqual({ [socio]: expect.objectContaining({ parq: true, clearance: 'no', pains: 2, severe: true, conditions: 1 }) });
    for (const u of [staff, otro]) expect((await pgError(rpc(u, 'athlete3.pro_client_health($1)', [socio]))).message).toContain('ATHLETE:NOT_FOUND');
    expect(await rpc(otro, 'athlete3.pro_health_flags()')).toEqual({});
    expect((await pgError(asUser(socio, (db) => db.query('select * from athlete3_private.health_profiles')))).code).toBe('42501');

    // Al terminar el vínculo, el coach deja de verla.
    await rpc(socio, 'athlete3.pro_end_link($1)', [link.linkId]);
    expect((await pgError(rpc(coach, 'athlete3.pro_client_health($1)', [socio]))).message).toContain('ATHLETE:NOT_FOUND');
  });

  test('si el socio no tiene consentimiento vigente, el profesional no ve su ficha', async () => {
    const [socio, coach] = [await createUser(), await createUser()];
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'coach')", [coach]);
    const inv = await rpc(coach, 'athlete3.coach_create_invite()');
    await rpc(socio, 'athlete3.pro_accept_invite($1)', [inv.code]);
    await consent(socio);
    await rpc(socio, 'athlete3.save_my_health($1, $2)', [ficha(), null]);
    await pool.query('delete from athlete3_private.privacy_consents where user_id = $1', [socio]);
    expect(await rpc(coach, 'athlete3.pro_client_health($1)', [socio])).toBeNull();
    expect(await rpc(coach, 'athlete3.pro_health_flags()')).toEqual({});
  });
});
