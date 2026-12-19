import { afterAll, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });
const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

test('la foto solo la ven tu coach/nutriólogo (y tú); solo subes la tuya', async () => {
  const coach = await createUser(); const atleta = await createUser(); const extraño = await createUser();
  await pool.query("insert into athlete3_private.pro_links (professional_id, client_id, scope) values ($1, $2, 'training')", [coach, atleta]);
  await call(atleta, 'athlete3.set_my_avatar($1)', [`${atleta}/avatar-1795157112722.jpg`]);
  await call(coach, 'athlete3.set_my_avatar($1)', [`${coach}/avatar-1795157112999.jpg`]);
  await call(extraño, 'athlete3.set_my_avatar($1)', [`${extraño}/avatar-1795157112000.jpg`]);
  expect(await call(coach, 'athlete3.avatars_of($1)', [[atleta, extraño]])).toEqual({ [atleta]: `${atleta}/avatar-1795157112722.jpg` });
  expect(Object.keys(await call(atleta, 'athlete3.avatars_of($1)', [[coach, atleta]])).sort()).toEqual([atleta, coach].sort());
  expect(await call(extraño, 'athlete3.avatars_of($1)', [[atleta]])).toEqual({});
  expect((await pgError(call(atleta, 'athlete3.set_my_avatar($1)', [`${coach}/avatar-1795157112722.jpg`]))).message).toContain('ATHLETE:VALIDATION_FAILED');
  await call(atleta, 'athlete3.clear_my_avatar()');
  expect(await call(coach, 'athlete3.avatars_of($1)', [[atleta]])).toEqual({});
});
