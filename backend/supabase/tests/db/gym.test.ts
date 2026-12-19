import { afterAll, describe, expect, test } from 'vitest';
import { asUser, createUser, pgError, pool } from './helpers';

afterAll(async () => { await pool.end(); });

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

describe('Mundo Fit: sedes, membresías y socios', () => {
  test('cualquier socio ve las 3 sedes con horario e Instagram, los precios y el WhatsApp del nutriólogo', async () => {
    const socio = await createUser();
    const info = await call(socio, 'athlete3.gym_info()');
    expect(info.branches.map((b: { name: string }) => b.name)).toEqual(['Mundo Fit Centro', 'Mundo Fit Punta Norte', 'Mundo Fit Calzada']);
    expect(info.branches[0].hours).toEqual({ weekdays: { open: '05:00', close: '23:00' }, saturday: { open: '06:00', close: '18:00' }, sunday: { open: '08:00', close: '16:00' } });
    expect(info.branches[1].instagramUrl).toBe('https://www.instagram.com/mundo_fit_pn');
    expect(Object.fromEntries(info.plans.map((p: { slug: string; priceMxn: number }) => [p.slug, Number(p.priceMxn)])))
      .toEqual({ individual: 490, pareja: 940, estudiante: 440, bimestre: 880, trimestre: 1190, semestre: 2300, anualidad: 4400,
        multipass: 580, 'multipass-bimestre': 1150, 'multipass-trimestre': 1500, 'multipass-semestre': 2900, 'multipass-anual': 5000,
        gold: 900, inscripcion: 150 });
    const gold = info.plans.find((p: { slug: string }) => p.slug === 'gold');
    expect(gold).toMatchObject({ name: 'Golden Pass', branches: ['centro', 'calzada'], requiresFee: false, durationMonths: 1, family: 'golden' });
    expect(info.plans.find((p: { slug: string }) => p.slug === 'trimestre')).toMatchObject({ durationMonths: 3, requiresFee: true, branches: null, branchPrices: {} });
    expect(info.terms).toContain('no son transferibles');
    expect(info.nutritionist.whatsapp).toBe('527751083972');
    expect(info.me).toBeNull();
    expect(info.isStaff).toBe(false);
  });

  test('un socio normal no puede buscar ni activar membresías', async () => {
    const socio = await createUser();
    const otro = await createUser();
    expect((await pgError(call(socio, 'athlete3.staff_find_member($1)', [`${otro}@test.local`]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(socio, "athlete3.staff_set_member($1, 'centro', 'gold', current_date + 30, true)", [socio]))).message).toContain('ATHLETE:FORBIDDEN');
  });

  test('recepción registra Gold con versión completa; al vencer, la versión completa se apaga sola', async () => {
    const staff = await createUser();
    const socio = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [staff]);
    const found = await call(staff, 'athlete3.staff_find_member($1)', [`${socio}@TEST.local`]);
    expect(found).toMatchObject({ userId: socio, membership: null });
    await call(staff, "athlete3.staff_set_member($1, 'calzada', 'gold', current_date + 30, true)", [socio]);
    expect((await call(socio, 'athlete3.gym_info()')).me).toMatchObject({ branchSlug: 'calzada', planSlug: 'gold', planName: 'Golden Pass', active: true, appFull: true, branches: ['centro', 'calzada'] });
    // Multipass / Golden solo con sede principal dentro de las que cubre; un plan de una sede cubre solo la suya.
    expect((await pgError(call(staff, "athlete3.staff_set_member($1, 'punta-norte', 'multipass', current_date + 30, false)", [socio]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    await call(staff, "athlete3.staff_set_member($1, 'punta-norte', 'trimestre', current_date + 90, false)", [socio]);
    expect((await call(socio, 'athlete3.gym_info()')).me).toMatchObject({ planName: 'Trimestre', branches: ['punta-norte'] });
    expect((await pgError(call(staff, "athlete3.staff_set_member($1, 'centro', 'grupo', current_date + 30, false)", [socio]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    await call(staff, "athlete3.staff_set_member($1, 'calzada', 'gold', current_date + 30, true)", [socio]);
    await pool.query("update athlete3_private.gym_members set valid_until = current_date - 2 where user_id = $1", [socio]);
    expect((await call(socio, 'athlete3.gym_info()')).me).toMatchObject({ active: false, appFull: false });
    expect((await pgError(call(staff, "athlete3.staff_set_member($1, 'centro', 'inscripcion', current_date + 30, false)", [socio]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect((await pgError(call(staff, 'athlete3.staff_find_member($1)', ['nadie@test.local']))).message).toContain('ATHLETE:NOT_FOUND');
  });

  test('Golden y Multipass traen la versión completa incluida; una mensualidad no (salvo cortesía de recepción)', async () => {
    const staff = await createUser();
    const socio = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [staff]);
    const info = await call(socio, 'athlete3.gym_info()');
    const incl = Object.fromEntries(info.plans.map((p: { slug: string; includesAppFull: boolean }) => [p.slug, p.includesAppFull]));
    expect(incl).toMatchObject({ gold: true, multipass: true, 'multipass-anual': true, individual: false, trimestre: false });
    await call(staff, "athlete3.staff_set_member($1, 'centro', 'multipass', current_date + 30, false)", [socio]);
    expect((await call(socio, 'athlete3.gym_info()')).me).toMatchObject({ appFull: true });
    await call(staff, "athlete3.staff_set_member($1, 'centro', 'individual', current_date + 30, false)", [socio]);
    expect((await call(socio, 'athlete3.gym_info()')).me).toMatchObject({ appFull: false });
    await call(staff, "athlete3.staff_set_member($1, 'centro', 'individual', current_date + 30, true)", [socio]);
    expect((await call(socio, 'athlete3.gym_info()')).me).toMatchObject({ appFull: true });
  });

  test('recepción busca personas por nombre o correo; un socio no puede', async () => {
    const staff = await createUser();
    const socio = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [staff]);
    await pool.query("insert into athlete3.profiles (id, user_id, display_name, time_zone) values ($1, $1, 'Mariana Zúñiga', 'America/Mexico_City') on conflict (id) do update set display_name = excluded.display_name", [socio]);
    const byName = await call(staff, 'athlete3.staff_search_people($1)', ['mariana']);
    expect(byName).toEqual(expect.arrayContaining([expect.objectContaining({ userId: socio, name: 'Mariana Zúñiga' })]));
    const byMail = await call(staff, 'athlete3.staff_search_people($1)', [socio.slice(0, 8)]);
    expect(byMail.map((x: { userId: string }) => x.userId)).toContain(socio);
    expect(await call(staff, 'athlete3.staff_search_people($1)', ['m'])).toEqual([]);
    expect(await call(staff, 'athlete3.staff_search_people($1)', ['%'])).toEqual([]);
    expect((await pgError(call(socio, 'athlete3.staff_search_people($1)', ['mariana']))).message).toContain('ATHLETE:FORBIDDEN');
  });

  test('las tablas del gimnasio no se pueden leer directo', async () => {
    const socio = await createUser();
    expect((await pgError(asUser(socio, (db) => db.query('select * from athlete3_private.gym_members')))).code).toBe('42501');
  });
});

describe('recepción: lista de socios', () => {
  test('staff ve vigentes, por vencer y vencidos; un socio no puede', async () => {
    const staff = await createUser();
    const a = await createUser(); const b = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [staff]);
    await call(staff, "athlete3.staff_set_member($1, 'centro', 'individual', current_date + 3, false)", [a]);
    await call(staff, "athlete3.staff_set_member($1, 'calzada', 'gold', current_date + 60, true)", [b]);
    const expiring = await call(staff, "athlete3.staff_list_members('expiring', null)");
    expect(expiring.map((m: { userId: string }) => m.userId)).toContain(a);
    expect(expiring.map((m: { userId: string }) => m.userId)).not.toContain(b);
    const calzada = await call(staff, "athlete3.staff_list_members('all', 'calzada')");
    expect(calzada.every((m: { branchSlug: string }) => m.branchSlug === 'calzada')).toBe(true);
    expect((await pgError(call(a, "athlete3.staff_list_members('all', null)"))).message).toContain('ATHLETE:FORBIDDEN');
  });
});

describe('roles desde recepción', () => {
  const grant = (uid: string, role: string) => pool.query('insert into athlete3_private.user_roles (user_id, role) values ($1, $2)', [uid, role]);

  test('recepción hace coach y nutriólogo a una cuenta y se lo puede quitar; el socio lo ve en pro_status', async () => {
    const staff = await createUser(); const cuenta = await createUser();
    await grant(staff, 'staff');
    expect(await call(staff, "athlete3.staff_set_roles($1, array['coach','nutritionist'])", [cuenta])).toEqual(['coach', 'nutritionist']);
    expect(await call(cuenta, 'athlete3.pro_status()')).toMatchObject({ isCoach: true, isNutritionist: true, isOwner: false, isStaff: false });
    expect((await call(staff, 'athlete3.staff_find_member($1)', [`${cuenta}@test.local`])).roles).toEqual(['coach', 'nutritionist']);
    expect(await call(staff, "athlete3.staff_set_roles($1, array['coach'])", [cuenta])).toEqual(['coach']);
    expect(await call(staff, "athlete3.staff_set_roles($1, '{}')", [cuenta])).toEqual([]);
    const team = await call(staff, 'athlete3.staff_list_team()');
    expect(team.map((t: { userId: string }) => t.userId)).toContain(staff);
    expect(team.map((t: { userId: string }) => t.userId)).not.toContain(cuenta);
  });

  test('solo el dueño da o quita recepción; nadie toca al dueño', async () => {
    const owner = await createUser(); const staff = await createUser(); const cuenta = await createUser();
    await grant(owner, 'owner'); await grant(owner, 'nutritionist'); await grant(staff, 'staff');
    expect((await pgError(call(staff, "athlete3.staff_set_roles($1, array['staff'])", [cuenta]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(staff, "athlete3.staff_set_roles($1, '{}')", [owner]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(owner, "athlete3.staff_set_roles($1, '{}')", [owner]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(owner, "athlete3.staff_set_roles($1, array['owner'])", [cuenta]))).message).toContain('ATHLETE:VALIDATION_FAILED');
    expect(await call(owner, "athlete3.staff_set_roles($1, array['staff','coach'])", [cuenta])).toEqual(['coach', 'staff']);
    // Recepción puede cambiar coach/nutri de otra recepcionista sin quitarle recepción.
    expect(await call(staff, "athlete3.staff_set_roles($1, array['staff'])", [cuenta])).toEqual(['staff']);
    expect((await call(owner, 'athlete3.gym_info()'))).toMatchObject({ isStaff: true, isOwner: true });
    expect((await call(owner, 'athlete3.staff_list_team()'))[0]).toMatchObject({ userId: expect.any(String) });
    expect(await call(owner, "athlete3_private.roles_of($1)", [owner]).catch(() => 'denied')).toBe('denied');
  });

  test('un socio no puede cambiar roles ni ver al equipo', async () => {
    const socio = await createUser();
    expect((await pgError(call(socio, "athlete3.staff_set_roles($1, array['coach'])", [socio]))).message).toContain('ATHLETE:FORBIDDEN');
    expect((await pgError(call(socio, 'athlete3.staff_list_team()'))).message).toContain('ATHLETE:FORBIDDEN');
  });
});

describe('altas desde el panel', () => {
  test('una cuenta creada con nombre (metadata full_name) se ve con ese nombre hasta que la persona ponga el suyo', async () => {
    const staff = await createUser();
    await pool.query("insert into athlete3_private.user_roles (user_id, role) values ($1, 'staff')", [staff]);
    const r = await pool.query("insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), $1, $2) returning id",
      [`nueva.${Date.now()}@test.local`, JSON.stringify({ full_name: 'Mariana López' })]);
    const email = (await pool.query('select email from auth.users where id = $1', [r.rows[0].id])).rows[0].email;
    const found = (await asUser(staff, (db) => db.query('select athlete3.staff_find_member($1) as r', [email]))).rows[0].r;
    expect(found).toMatchObject({ userId: r.rows[0].id, name: 'Mariana López' });
  });
});
