import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool, uuid } from './helpers';

afterAll(() => pool.end());
const TZ = 'America/Mexico_City';

describe('estadísticas del gym', () => {
  test('recepción: sesiones por día y hora, semana vs anterior, membresías y socios en riesgo (todo dentro de una transacción)', async () => {
    const db = await pool.connect();
    try {
      await db.query('begin');
      const q = (sql: string, p: unknown[] = []) => db.query(sql, p);
      const user = async (role?: string) => { const id = uuid(); await q('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@test.local`]); if (role) await q('insert into athlete3_private.user_roles (user_id, role) values ($1, $2)', [id, role]); return id; };
      const slug = `t-${uuid().slice(0, 8)}`;
      await q('insert into athlete3_private.gym_branches (slug, name, hours, position) values ($1, $2, $3, 99)', [slug, 'Sede prueba', '{}']);
      const member = (u: string, until: string) => q('insert into athlete3_private.gym_members (user_id, branch_slug, valid_until) values ($1, $2, $3)', [u, slug, until]);
      // 19:00 en CDMX = 01:00Z del día siguiente
      const train = (u: string, day: string, utc: string) => q(`insert into athlete3.workout_sessions (id, user_id, status, started_at, ended_at, time_zone, local_date)
        values ($1, $2, 'completed', $3, $3::timestamptz + interval '1 hour', $4, $5)`, [uuid(), u, utc, TZ, day]);
      const [a, b, quiet, gone, staff, coach, socio] = [await user(), await user(), await user(), await user(), await user('staff'), await user('coach'), await user()];
      await member(a, '2026-12-31'); await member(b, '2026-10-20'); await member(quiet, '2026-12-31'); await member(gone, '2026-10-01');
      await train(a, '2026-10-19', '2026-10-20T01:00:00Z'); await train(a, '2026-10-18', '2026-10-19T01:30:00Z'); await train(b, '2026-10-19', '2026-10-19T13:00:00Z');
      await train(quiet, '2026-09-20', '2026-09-20T18:00:00Z');
      // Cada llamada en su propio savepoint: si falla, se deshace solo eso y la transacción sigue viva.
      const asRole = async (u: string, sql: string, p: unknown[]) => {
        await q('savepoint call');
        try {
          await q('set local role authenticated');
          await q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u, role: 'authenticated' })]);
          const r = (await q(sql, p)).rows[0].r;
          await q('reset role'); await q('release savepoint call');
          return r;
        } catch (e) { await q('rollback to savepoint call'); throw e; }
      };
      const r = await asRole(staff, 'select athlete3.panel_stats($1, $2, $3) as r', [7, slug, '2026-10-19']);
      expect(r).toMatchObject({ sessionsToday: 2, sessionsYesterday: 1, sessionsWeek: 3, activeUsersWeek: 2, members: { active: 3, expiring: 1, expired: 1 } });
      expect(r.byDay).toHaveLength(7);
      expect(r.byDay.at(-1)).toEqual({ date: '2026-10-19', sessions: 2 });
      expect(r.byHour[19]).toBe(2); expect(r.byHour[7]).toBe(1);
      expect(r.atRisk.map((x: { userId: string; days: number | null }) => [x.userId, x.days])).toEqual([[quiet, 29]]);
      const c = await asRole(coach, 'select athlete3.panel_stats($1, $2, $3) as r', [7, slug, '2026-10-19']);
      expect(c.atRisk).toBeNull();
      await expect(asRole(socio, 'select athlete3.panel_stats() as r', [])).rejects.toThrow(/ATHLETE:FORBIDDEN/);
      // App: ocupación — una sesión abierta hace 1 h cuenta como "entrenando ahora".
      await q(`insert into athlete3.workout_sessions (id, user_id, status, started_at, time_zone, local_date) values ($1, $2, 'in_progress', '2026-10-20T00:30:00Z', $3, '2026-10-19')`, [uuid(), b, TZ]);
      const live = await asRole(socio, 'select athlete3.gym_live($1) as r', ['2026-10-20T01:30:00Z']);
      const mine = live.find((x: { slug: string }) => x.slug === slug);
      expect(mine.now).toBe(1);
      expect(mine.byHour).toHaveLength(24);
    } finally { await db.query('rollback'); db.release(); }
  });
});
