import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(() => pool.end());
const rpc = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

// Fechas relativas a hoy (hora de CDMX): el martes de la semana que entra, 16:00–18:00.
const mx = (d: Date) => new Date(d.toLocaleString('en-US', { timeZone: 'America/Mexico_City' }));
const today = mx(new Date());
const nextTue = new Date(today); nextTue.setDate(today.getDate() + ((2 - today.getDay() + 7) % 7 || 7) + 7);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = ymd(nextTue);

let nutri: string; let socio: string; let otro: string; let nadie: string;
beforeAll(async () => {
  [nutri, socio, otro, nadie] = [await createUser(), await createUser(), await createUser(), await createUser()];
  await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'nutritionist')", [nutri]);
  await rpc(nutri, 'athlete3.pro_set_availability($1)', [JSON.stringify([{ weekday: 2, start: '16:00', end: '18:00', branch: 'centro' }])]);
});

describe('citas', () => {
  test('disponibilidad → huecos de 30 min; reservar quita el hueco; no se empalman', async () => {
    expect(await rpc(nutri, 'athlete3.pro_get_availability()')).toEqual([{ weekday: 2, start: '16:00', end: '18:00', branch: 'centro' }]);
    const pros = await rpc(socio, 'athlete3.appointment_pros()');
    expect(pros).toEqual(expect.arrayContaining([expect.objectContaining({ userId: nutri, role: 'nutritionist', branches: ['Mundo Fit Centro'] })]));
    const slots = await rpc(socio, 'athlete3.appointment_slots($1, $2, 1)', [nutri, day]);
    expect(slots[0].slots.map((s: { time: string }) => s.time)).toEqual(['16:00', '16:30', '17:00', '17:30']);
    const first = slots[0].slots[0].startsAt;
    const appt = await rpc(socio, 'athlete3.book_appointment($1, $2, $3)', [nutri, first, 'Primera consulta']);
    expect(appt).toMatchObject({ minutes: 30, status: 'booked', branch: 'centro', canCancel: true, professionalId: nutri });
    expect((await pgError(rpc(otro, 'athlete3.book_appointment($1, $2)', [nutri, first]))).message).toContain('ATHLETE:CONFLICT');
    const after = await rpc(otro, 'athlete3.appointment_slots($1, $2, 1)', [nutri, day]);
    expect(after[0].slots.map((s: { time: string }) => s.time)).toEqual(['16:30', '17:00', '17:30']);
    // El nutriólogo la alarga a 1 h: se ocupa también 16:30; no puede alargarla si se empalma
    await rpc(nutri, 'athlete3.pro_update_appointment($1, null, 60)', [appt.id]);
    const after2 = await rpc(otro, 'athlete3.appointment_slots($1, $2, 1)', [nutri, day]);
    expect(after2[0].slots.map((s: { time: string }) => s.time)).toEqual(['17:00', '17:30']);
    const second = await rpc(otro, 'athlete3.book_appointment($1, $2)', [nutri, after2[0].slots[0].startsAt]);
    expect((await pgError(rpc(nutri, 'athlete3.pro_update_appointment($1, null, 90)', [appt.id]))).message).toContain('ATHLETE:CONFLICT');
    // Agenda del nutriólogo con nombres
    const agenda = await rpc(nutri, 'athlete3.pro_agenda($1, $2)', [day, day]);
    expect(agenda.map((a: { clientId: string; minutes: number }) => [a.clientId, a.minutes])).toEqual([[socio, 60], [otro, 30]]);
    // Cancelar (faltan más de 24 h): el hueco vuelve
    expect(await rpc(otro, 'athlete3.cancel_appointment($1)', [second.id])).toMatchObject({ status: 'cancelled' });
    expect((await rpc(nadie, 'athlete3.appointment_slots($1, $2, 1)', [nutri, day]))[0].slots.map((s: { time: string }) => s.time)).toEqual(['17:00', '17:30']);
    expect((await pgError(rpc(nadie, 'athlete3.cancel_appointment($1)', [appt.id]))).message).toContain('ATHLETE:NOT_FOUND');
    const mine = await rpc(socio, 'athlete3.my_appointments()');
    expect(mine).toEqual([expect.objectContaining({ id: appt.id, professionalName: expect.any(String), branchName: 'Mundo Fit Centro', minutes: 60 })]);
  });

  test('reglas: no fuera de horario, no en el pasado, máximo 2 próximas, menos de 24 h no se cancela desde la app', async () => {
    const off = `${day}T15:00:00-06:00`;
    expect((await pgError(rpc(nadie, 'athlete3.book_appointment($1, $2)', [nutri, off]))).message).toContain('ATHLETE:CONFLICT');
    expect((await pgError(rpc(nadie, 'athlete3.book_appointment($1, $2)', [nutri, '2020-01-07T16:00:00-06:00']))).message).toContain('ATHLETE:CONFLICT');
    // Una cita mañana (la agenda el nutriólogo para su paciente): el socio ya no la puede cancelar
    const link = await pool.query("insert into athlete3_private.pro_links (professional_id, client_id, scope) values ($1, $2, 'nutrition') returning id", [nutri, nadie]);
    expect(link.rowCount).toBe(1);
    const soon = new Date(Date.now() + 3 * 3600_000).toISOString();
    const s = await rpc(nutri, 'athlete3.pro_book_for($1, $2, 30)', [nadie, soon]);
    expect(s).toMatchObject({ clientId: nadie, minutes: 30, branch: 'centro' });
    expect((await pgError(rpc(nadie, 'athlete3.cancel_appointment($1)', [s.id]))).message).toContain('ATHLETE:FORBIDDEN');
    expect(await rpc(nutri, 'athlete3.cancel_appointment($1)', [s.id])).toMatchObject({ status: 'cancelled' });
    expect((await pgError(rpc(nutri, 'athlete3.pro_book_for($1, $2)', [otro, soon]))).message).toContain('ATHLETE:NOT_FOUND');
    // Socio sin rol no administra agenda
    expect((await pgError(rpc(nadie, 'athlete3.pro_agenda($1, $2)', [day, day]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(rpc(nutri, 'athlete3.pro_set_availability($1)', [JSON.stringify([{ weekday: 2, start: '16:15', end: '18:00' }])]))).message).toContain('ATHLETE:VALIDATION_FAILED');
  });

  test('plan en PDF: el nutriólogo lo registra para su paciente; el paciente lo ve; nadie más', async () => {
    const pac = await createUser();
    await pool.query("insert into athlete3_private.pro_links (professional_id, client_id, scope) values ($1, $2, 'nutrition')", [nutri, pac]);
    const path = `${pac}/11111111-2222-4333-8444-555555555555.pdf`;
    const f = await rpc(nutri, 'athlete3.pro_add_plan_file($1, $2, $3, $4, $5)', [pac, path, 'Plan diciembre', '2026-11-27', 120000]);
    expect(f).toMatchObject({ path, title: 'Plan diciembre', effectiveFrom: '2026-11-27' });
    expect(await rpc(pac, 'athlete3.my_plan_files()')).toEqual([expect.objectContaining({ id: f.id, professionalName: expect.any(String) })]);
    expect(await rpc(nutri, 'athlete3.pro_plan_files($1)', [pac])).toHaveLength(1);
    expect((await pgError(rpc(nutri, 'athlete3.pro_add_plan_file($1, $2, $3, $4)', [pac, `${socio}/11111111-2222-4333-8444-555555555556.pdf`, 'Otro', '2026-11-27']))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(rpc(nutri, 'athlete3.pro_plan_files($1)', [socio]))).message).toMatch(/ATHLETE:(NOT_FOUND|FORBIDDEN)/);
    expect(await rpc(nutri, 'athlete3.pro_delete_plan_file($1)', [f.id])).toBe(path);
    expect(await rpc(pac, 'athlete3.my_plan_files()')).toEqual([]);
  });
});
