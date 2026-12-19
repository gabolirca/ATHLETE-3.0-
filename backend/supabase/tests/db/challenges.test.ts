import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool, uuid } from './helpers';

afterAll(async () => { await pool.end(); });

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

const TZ = 'America/Mexico_City';
/** Sesión de fuerza terminada (o cardio) el día dado, a mediodía en Pachuca. */
async function trainOn(user: string, day: string, kind: 'workout' | 'cardio' = 'workout', opts: { discarded?: boolean } = {}) {
  const started = `${day}T18:00:00Z`;
  if (kind === 'workout') {
    await pool.query(`insert into athlete3.workout_sessions (id, user_id, status, started_at, ended_at, time_zone, local_date)
      values ($1, $2, $6, $3, $3::timestamptz + interval '1 hour', $4, $5)`, [uuid(), user, started, TZ, day, opts.discarded ? 'discarded' : 'completed']);
  } else {
    await pool.query(`insert into athlete3.cardio_sessions (id, user_id, activity, started_at, time_zone, local_date, duration_seconds)
      values ($1, $2, 'run', $3, $4, $5, 1800)`, [uuid(), user, started, TZ, day]);
  }
}


describe('retos mensuales por sede', () => {
  test('cuenta días distintos (fuerza + cardio, sin descartadas) y marca el reto cumplido', async () => {
    const yo = await createUser();
    await trainOn(yo, '2026-10-01'); await trainOn(yo, '2026-10-01', 'cardio'); // mismo día: cuenta 1
    await trainOn(yo, '2026-10-02', 'cardio'); await trainOn(yo, '2026-10-03', 'workout', { discarded: true });
    await trainOn(yo, '2026-09-30'); // otro mes
    const r = await call(yo, 'athlete3.challenge_status($1)', ['2026-10-20']);
    expect(r).toMatchObject({ month: '2026-10-01', goal: 12, title: 'Entrena 12 días este mes', myDays: 2, done: false, daysLeft: 11, myBranch: null });
  });

  test('recepción define el reto del mes; el socio lo ve y lo cumple; los meses cumplidos se cuentan', async () => {
    const staff = await createUser(); const socio = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [staff]);
    await call(staff, 'athlete3.staff_set_challenge($1, $2, $3)', ['2026-08-15', 2, 'Reto agosto: 2 días']);
    await trainOn(socio, '2026-08-04'); await trainOn(socio, '2026-08-05');
    const ago = await call(socio, 'athlete3.challenge_status($1)', ['2026-08-31']);
    expect(ago).toMatchObject({ title: 'Reto agosto: 2 días', goal: 2, myDays: 2, done: true, daysLeft: 0 });
    expect((await call(socio, 'athlete3.challenge_status($1)', ['2026-09-10'])).completedMonths).toBeGreaterThanOrEqual(1);
    expect((await pgError(call(socio, 'athlete3.staff_set_challenge($1, $2)', ['2026-08-01', 5]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(staff, 'athlete3.staff_set_challenge($1, $2)', ['2026-08-01', 40]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    await call(staff, 'athlete3.staff_set_challenge($1, null)', ['2026-08-01']);
    expect((await call(socio, 'athlete3.challenge_status($1)', ['2026-08-31'])).goal).toBe(12);
  });

  test('las sedes compiten por promedio de días por socio vigente; solo totales, sin nombres', async () => {
    // Todo dentro de una transacción que se deshace: las sedes de prueba no deben verse en otras pruebas.
    const db = await pool.connect();
    try {
      await db.query('begin');
      const q = (sql: string, params: unknown[] = []) => db.query(sql, params);
      const user = async () => { const id = uuid(); await q('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@test.local`]); return id; };
      const train = (u: string, day: string) => q(`insert into athlete3.workout_sessions (id, user_id, status, started_at, ended_at, time_zone, local_date)
        values ($1, $2, 'completed', $3, $3::timestamptz + interval '1 hour', $4, $5)`, [uuid(), u, `${day}T18:00:00Z`, TZ, day]);
      const a = `t-${uuid().slice(0, 8)}`; const b = `t-${uuid().slice(0, 8)}`;
      for (const slug of [a, b]) await q('insert into athlete3_private.gym_branches (slug, name, hours, position) values ($1, $2, $3, 99)', [slug, `Sede ${slug}`, '{}']);
      const [a1, a2, b1, vencido] = [await user(), await user(), await user(), await user()];
      const member = (u: string, slug: string, until = '2026-12-31') => q('insert into athlete3_private.gym_members (user_id, branch_slug, valid_until) values ($1, $2, $3)', [u, slug, until]);
      await member(a1, a); await member(a2, a); await member(b1, b); await member(vencido, b, '2026-06-30');
      for (const d of ['2026-07-01', '2026-07-02', '2026-07-03']) await train(a1, d);
      for (const d of ['2026-07-01', '2026-07-02']) await train(b1, d);
      for (const d of ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04']) await train(vencido, d); // membresía vencida: no cuenta
      await q('set local role authenticated');
      await q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: a1, role: 'authenticated' })]);
      const r = (await q('select athlete3.challenge_status($1) as r', ['2026-07-15'])).rows[0].r;
      const ranks = r.branches.filter((x: { slug: string }) => [a, b].includes(x.slug));
      expect(ranks).toEqual([
        { slug: b, name: `Sede ${b}`, members: 1, participants: 1, finishers: 0, totalDays: 2, avgDays: 2, mine: false },
        { slug: a, name: `Sede ${a}`, members: 2, participants: 1, finishers: 0, totalDays: 3, avgDays: 1.5, mine: true },
      ]);
      expect(r.myBranch).toBe(a);
      expect(JSON.stringify(r)).not.toContain(a1);
    } finally {
      await db.query('rollback'); db.release();
    }
  });

  test('sin sesión no hay reto', async () => {
    const e = await pgError(asAnon((db) => db.query('select athlete3.challenge_status()')));
    expect(e.message).toMatch(/permission denied|ATHLETE/);
  });
});
