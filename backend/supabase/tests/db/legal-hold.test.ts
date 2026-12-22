import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });

async function chat(pro: string, client: string) {
  const link = (await pool.query("insert into athlete3_private.pro_links (professional_id, client_id, scope) values ($1, $2, 'training') returning id", [pro, client])).rows[0].id;
  const msg = (await pool.query("insert into athlete3.chat_messages (link_id, sender_id, recipient_id, body) values ($1, $2, $3, 'mensaje inapropiado') returning id", [link, client, pro])).rows[0].id;
  await pool.query("insert into athlete3_private.chat_reports (link_id, message_id, reporter_id, reported_id, reason) values ($1, $2, $3, $4, 'abuse')", [link, msg, pro, client]);
  return { link, msg };
}
const held = async (id: string) => (await pool.query('select * from athlete3_private.legal_hold_messages where message_id = $1', [id])).rows[0];

describe('retención legal de chats (6 meses)', () => {
  test('al borrar la cuenta, sus mensajes y reportes quedan guardados con el correo y por 6 meses', async () => {
    const coach = await createUser(); const atleta = await createUser();
    const { msg } = await chat(coach, atleta);
    const email = (await pool.query('select email from auth.users where id = $1', [atleta])).rows[0].email;
    await asUser(atleta, (db) => db.query('select athlete3.delete_my_account()'));
    expect((await pool.query('select 1 from athlete3.chat_messages where id = $1', [msg])).rowCount).toBe(0);
    const h = await held(msg);
    expect(h).toMatchObject({ body: 'mensaje inapropiado', sender_email: email, reason: 'account_deleted' });
    const months = (new Date(h.purge_after).getTime() - new Date(h.held_at).getTime()) / (30.4 * 86400000);
    expect(Math.round(months)).toBe(6);
    expect((await pool.query('select reported_email from athlete3_private.legal_hold_reports where reported_id = $1', [atleta])).rows[0].reported_email).toBe(email);
  });

  test('nadie de la app la puede leer; solo LIRCA, y queda registrado', async () => {
    const coach = await createUser(); const atleta = await createUser(); const admin = await createUser();
    await chat(coach, atleta);
    const email = (await pool.query('select email from auth.users where id = $1', [atleta])).rows[0].email;
    await asUser(atleta, (db) => db.query('select athlete3.delete_my_account()'));
    expect((await pgError(asUser(coach, (db) => db.query('select * from athlete3_private.legal_hold_messages')))).code).toBe('42501');
    expect((await pgError(asAnon((db) => db.query('select * from athlete3_private.legal_hold_messages')))).code).toBe('42501');
    expect((await pgError(asUser(coach, (db) => db.query('select athlete3.platform_legal_hold($1)', [email])))).message).toMatch(/FORBIDDEN/);
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'admin')", [admin]);
    const r = (await asUser(admin, (db) => db.query('select athlete3.platform_legal_hold($1) r', [email]))).rows[0].r;
    expect(r.messages[0].body).toBe('mensaje inapropiado');
    expect((await pool.query('select results from athlete3_private.legal_hold_access_log where viewer_id = $1', [admin])).rows[0].results).toBe(1);
  });

  test('se borra sola al vencer, pero no mientras haya un reporte abierto', async () => {
    const coach = await createUser(); const atleta = await createUser();
    const { msg } = await chat(coach, atleta);
    await asUser(atleta, (db) => db.query('select athlete3.delete_my_account()'));
    await pool.query("update athlete3_private.legal_hold_messages set purge_after = now() - interval '1 day' where message_id = $1", [msg]);
    await pool.query('select athlete3_private.purge_legal_hold()');
    expect(await held(msg)).toBeTruthy(); // el reporte sigue abierto
    await pool.query("update athlete3_private.legal_hold_reports set resolved_at = now(), purge_after = now() - interval '1 day' where message_id = $1", [msg]);
    await pool.query('select athlete3_private.purge_legal_hold()');
    expect(await held(msg)).toBeUndefined();
  });

  test('el dueño de un gym solo puede borrar a socios de SU gym (no a cualquier usuario de ATHLETE)', async () => {
    const owner = await createUser(); const libre = await createUser(); const gym = (await pool.query("insert into athlete3.gyms (slug, name, status) values ('gym-' || substr(md5(random()::text), 1, 8), 'Gym de prueba', 'active') returning id")).rows[0].id;
    await pool.query("insert into athlete3_private.gym_staff (user_id, gym_id, role) values ($1, $2, 'owner')", [owner, gym]);
    expect((await pgError(asUser(owner, (db) => db.query('select athlete3.staff_delete_member($1)', [libre])))).message).toMatch(/NOT_FOUND/);
    expect((await pool.query('select 1 from auth.users where id = $1', [libre])).rowCount).toBe(1);
  });
});
