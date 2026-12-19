import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(() => pool.end());

const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

describe('caché de cifras del gym (10,000 socios)', () => {
  test('gym_live se calcula una vez y se reutiliza; al vencer, se recalcula', async () => {
    const u = await createUser();
    await pool.query("delete from athlete3_private.stats_cache where key = 'gym_live'");
    const a = await rpc(u, 'athlete3.gym_live()');
    expect(Array.isArray(a)).toBe(true);
    // Se marca un valor distinto en la caché: si se reutiliza, regresa ese.
    await pool.query("update athlete3_private.stats_cache set value = '[\"de-cache\"]' where key = 'gym_live'");
    expect(await rpc(u, 'athlete3.gym_live()')).toEqual(['de-cache']);
    await pool.query("update athlete3_private.stats_cache set computed_at = now() - interval '6 minutes' where key = 'gym_live'");
    expect(await rpc(u, 'athlete3.gym_live()')).toEqual(a);
    // Con p_now (pruebas) siempre al momento.
    expect(await rpc(u, "athlete3.gym_live('2026-10-20T01:30:00Z')")).not.toEqual(['de-cache']);
  });

  test('panel_stats: la caché no salta el permiso, separa recepción de coach y el coach solo ve su sede', async () => {
    const [staff, coach, sinSede, socio] = [await createUser(), await createUser(), await createUser(), await createUser()];
    const gym = (await pool.query('select id from athlete3.gyms order by created_at limit 1')).rows[0].id;
    const sede = (await pool.query('select slug from athlete3_private.gym_branches where gym_id = $1 order by position limit 1', [gym])).rows[0].slug;
    await pool.query("insert into athlete3_private.gym_staff (gym_id, user_id, role, branch_slug) values ($1, $2, 'staff', null), ($1, $3, 'coach', $5), ($1, $4, 'coach', null)", [gym, staff, coach, sinSede, sede]);
    await pool.query("delete from athlete3_private.stats_cache where key like 'panel_stats:%'");
    const s = await rpc(staff, 'athlete3.panel_stats(7)');
    const c = await rpc(coach, "athlete3.panel_stats(7, 'otra-sede')");
    expect(s.atRisk).not.toBeNull();
    expect(s.branchLocked).toBeNull();
    expect(c.atRisk).toBeNull();
    expect(c.branchLocked).toBe(sede);
    expect((await pgError(rpc(sinSede, 'athlete3.panel_stats(7)'))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(rpc(socio, 'athlete3.panel_stats(7)'))).message).toContain('ATHLETE:FORBIDDEN');
    const { rows } = await pool.query("select key from athlete3_private.stats_cache where key like 'panel_stats:%' order by key");
    expect(rows.map((r) => r.key).sort()).toEqual(['panel_stats:7:*:staff', `panel_stats:7:${sede}:coach`].sort());
    // Recepción asigna la sede; staff_list_team la muestra.
    await rpc(staff, 'athlete3.staff_set_staff_branch($1, $2)', [sinSede, sede]);
    expect((await rpc(sinSede, 'athlete3.panel_stats(7)')).branchLocked).toBe(sede);
    const team = await rpc(staff, 'athlete3.staff_list_team()');
    expect(team.find((t: { userId: string }) => t.userId === sinSede).branch).toBe(sede);
    expect((await pgError(rpc(staff, "athlete3.staff_set_staff_branch($1, 'no-existe')", [sinSede]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(rpc(coach, 'athlete3.staff_set_staff_branch($1, $2)', [sinSede, sede]))).message).toMatch(/FORBIDDEN|NOT_STAFF/);
  });

  test('reto del mes: la tabla por sede se cachea, pero "mine" y tus días son de quien pregunta', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const { rows: br } = await pool.query('select slug from athlete3_private.gym_branches where active order by position limit 2');
    await pool.query("insert into athlete3_private.gym_members (user_id, branch_slug, plan_slug, valid_until, app_full) select $1, $2, slug, current_date + 30, false from athlete3_private.gym_plans limit 1", [a, br[0].slug]);
    await pool.query("insert into athlete3_private.gym_members (user_id, branch_slug, plan_slug, valid_until, app_full) select $1, $2, slug, current_date + 30, false from athlete3_private.gym_plans limit 1", [b, br[1].slug]);
    const ra = await rpc(a, 'athlete3.challenge_status()');
    const rb = await rpc(b, 'athlete3.challenge_status()');
    expect(ra.branches.find((x: { mine: boolean }) => x.mine).slug).toBe(br[0].slug);
    expect(rb.branches.find((x: { mine: boolean }) => x.mine).slug).toBe(br[1].slug);
    const { rows } = await pool.query("select count(*)::int n from athlete3_private.stats_cache where key like 'challenge:%'");
    expect(rows[0].n).toBe(1);
  });
});
