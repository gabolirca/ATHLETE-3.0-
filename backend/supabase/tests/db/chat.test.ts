import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

async function link(pro: string, client: string, scope: 'training' | 'nutrition' = 'training') {
  const r = await pool.query('insert into athlete3_private.pro_links (professional_id, client_id, scope) values ($1, $2, $3) returning id', [pro, client, scope]);
  return r.rows[0].id as string;
}

describe('mini chat', () => {
  test('coach y atleta se escriben; cada quien ve sus no leídos y al abrir se marcan como leídos', async () => {
    const coach = await createUser(); const atleta = await createUser();
    const id = await link(coach, atleta);
    await call(coach, 'athlete3.chat_send($1, $2)', [id, '  Hoy toca pierna 💪  ']);
    await call(coach, 'athlete3.chat_send($1, $2)', [id, '¿Cómo te fue?']);
    expect(await call(atleta, 'athlete3.chat_unread_count()')).toBe(2);
    const threads = await call(atleta, 'athlete3.chat_threads()');
    expect(threads[0]).toMatchObject({ linkId: id, peerRole: 'coach', unread: 2, lastBody: '¿Cómo te fue?', lastMine: false, ended: false });
    const page = await call(atleta, 'athlete3.chat_messages_page($1)', [id]);
    expect(page.map((m: { body: string }) => m.body)).toEqual(['¿Cómo te fue?', 'Hoy toca pierna 💪']);
    expect(await call(atleta, 'athlete3.chat_mark_read($1)', [id])).toBe(2);
    expect(await call(atleta, 'athlete3.chat_unread_count()')).toBe(0);
    await call(atleta, 'athlete3.chat_send($1, $2)', [id, 'Bien, subí 5 kg']);
    expect((await call(coach, 'athlete3.chat_threads()'))[0]).toMatchObject({ peerRole: 'client', unread: 1 });
  });

  test('nadie de fuera lee ni escribe; la tabla solo muestra tus propios mensajes', async () => {
    const coach = await createUser(); const atleta = await createUser(); const intruso = await createUser();
    const id = await link(coach, atleta);
    await call(coach, 'athlete3.chat_send($1, $2)', [id, 'privado']);
    expect((await pgError(call(intruso, 'athlete3.chat_send($1, $2)', [id, 'hola']))).message).toContain('ATHLETE:NOT_FOUND');
    expect((await pgError(call(intruso, 'athlete3.chat_messages_page($1)', [id]))).message).toContain('ATHLETE:NOT_FOUND');
    const direct = await asUser(intruso, (db) => db.query('select count(*)::int as n from athlete3.chat_messages'));
    expect(direct.rows[0].n).toBe(0);
    const mine = await asUser(atleta, (db) => db.query('select count(*)::int as n from athlete3.chat_messages where link_id = $1', [id]));
    expect(mine.rows[0].n).toBe(1);
    expect((await pgError(asUser(atleta, (db) => db.query("insert into athlete3.chat_messages (link_id, sender_id, recipient_id, body) values ($1, $2, $3, 'x')", [id, atleta, coach])))).code).toBe('42501');
  });

  test('mensaje vacío o muy largo se rechaza; al terminar el vínculo queda de solo lectura', async () => {
    const nutri = await createUser(); const paciente = await createUser();
    const id = await link(nutri, paciente, 'nutrition');
    expect((await pgError(call(paciente, 'athlete3.chat_send($1, $2)', [id, '   ']))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(call(paciente, 'athlete3.chat_send($1, $2)', [id, 'x'.repeat(1001)]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    await call(paciente, 'athlete3.chat_send($1, $2)', [id, 'Gracias por el plan']);
    await pool.query('update athlete3_private.pro_links set ended_at = now() where id = $1', [id]);
    expect((await pgError(call(nutri, 'athlete3.chat_send($1, $2)', [id, 'hola']))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await call(paciente, 'athlete3.chat_threads()'))[0]).toMatchObject({ ended: true, peerRole: 'nutritionist' });
  });

  test('reportar: se guarda y solo participantes pueden; bloquear termina el vínculo y deja la conversación de solo lectura', async () => {
    const coach = await createUser(); const atleta = await createUser(); const intruso = await createUser();
    const id = await link(coach, atleta);
    const msg = await call(coach, 'athlete3.chat_send($1, $2)', [id, 'mensaje feo']);
    const rep = await call(atleta, 'athlete3.chat_report($1, $2, $3, $4)', [id, 'abuse', 'me insultó', msg.id]);
    expect(rep.id).toBeTruthy();
    const row = (await pool.query('select reporter_id, reported_id, reason, message_id, blocked from athlete3_private.chat_reports where id = $1', [rep.id])).rows[0];
    expect(row).toMatchObject({ reporter_id: atleta, reported_id: coach, reason: 'abuse', message_id: msg.id, blocked: false });
    expect((await pgError(call(intruso, 'athlete3.chat_report($1, $2)', [id, 'spam']))).message).toContain('ATHLETE:NOT_FOUND');
    expect((await pgError(call(atleta, 'athlete3.chat_report($1, $2)', [id, 'xyz']))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(call(intruso, 'athlete3.chat_block($1)', [id]))).message).toContain('ATHLETE:NOT_FOUND');
    await call(atleta, 'athlete3.chat_block($1)', [id]);
    expect((await pool.query('select ended_at from athlete3_private.pro_links where id = $1', [id])).rows[0].ended_at).not.toBeNull();
    expect((await pgError(call(coach, 'athlete3.chat_send($1, $2)', [id, 'hola?']))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pool.query('select count(*)::int n from athlete3_private.chat_reports where link_id = $1 and blocked', [id])).rows[0].n).toBe(1);
    const direct = await asUser(atleta, (db) => db.query('select count(*)::int as n from athlete3_private.chat_reports').catch(() => ({ rows: [{ n: -1 }] })));
    expect(direct.rows[0].n).toBeLessThanOrEqual(0);
  });

  test('sugerencias: cualquier usuario manda; solo el equipo del gym las ve, junto con los reportes, y las marca como atendidas', async () => {
    const socio = await createUser(); const staff = await createUser(); const coach = await createUser();
    const gym = (await pool.query('select id from athlete3.gyms order by created_at limit 1')).rows[0].id;
    await pool.query("insert into athlete3_private.gym_staff (gym_id, user_id, role) values ($1, $2, 'staff')", [gym, staff]);
    expect((await pgError(call(socio, 'athlete3.send_suggestion($1, $2)', ['idea', 'x']))).message).toContain('ATHLETE:VALIDATION_FAILED');
    const sug = await call(socio, 'athlete3.send_suggestion($1, $2)', ['idea', 'Pongan más horarios de clase']);
    await pool.query('update athlete3_private.suggestions set gym_id = $1 where id = $2', [gym, sug.id]);
    expect((await pgError(call(socio, 'athlete3.staff_suggestions()'))).message).toContain('ATHLETE:FORBIDDEN');
    const list = await call(staff, 'athlete3.staff_suggestions()');
    expect(list.find((x: { id: string }) => x.id === sug.id)).toMatchObject({ kind: 'idea', body: 'Pongan más horarios de clase' });
    const id = await link(coach, socio);
    await pool.query('update athlete3_private.pro_links set gym_id = $1 where id = $2', [gym, id]);
    await call(socio, 'athlete3.chat_report($1, $2)', [id, 'spam']);
    const reps = await call(staff, 'athlete3.staff_chat_reports()');
    expect(reps.some((r: { reason: string }) => r.reason === 'spam')).toBe(true);
    await call(staff, 'athlete3.staff_resolve_suggestion($1)', [sug.id]);
    expect((await call(staff, 'athlete3.staff_suggestions()')).find((x: { id: string }) => x.id === sug.id)).toBeUndefined();
    expect((await call(staff, 'athlete3.staff_suggestions(true)')).find((x: { id: string }) => x.id === sug.id).resolvedAt).toBeTruthy();
  });

  test('límite de 20 mensajes por minuto', async () => {
    const coach = await createUser(); const atleta = await createUser();
    const id = await link(coach, atleta);
    for (let i = 0; i < 20; i++) await call(atleta, 'athlete3.chat_send($1, $2)', [id, `m${i}`]);
    expect((await pgError(call(atleta, 'athlete3.chat_send($1, $2)', [id, 'otro']))).message).toContain('ATHLETE:RATE_LIMITED');
  });
});
