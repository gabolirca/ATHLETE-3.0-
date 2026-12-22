import { afterAll, describe, expect, test } from 'vitest';
import { asAnon, asUser, createUser, pgError, pool, uuid } from './helpers';

afterAll(async () => { await pool.end(); });

/** Un gym nuevo con su dueño (además de Mundo Fit). */
async function newGym(brand: Record<string, unknown> = {}) {
  const id = uuid(); const slug = `gym-${id.slice(0, 8)}`; const owner = await createUser();
  await pool.query("insert into athlete3.gyms (id, slug, name, brand, status) values ($1, $2, $3, $4, 'active')", [id, slug, `Gym ${slug}`, brand]);
  await pool.query("insert into athlete3_private.gym_staff (user_id, gym_id, role) values ($1, $2, 'owner')", [owner, id]);
  return { id, slug, owner };
}
const brandOf = async (slug: string) => (await asAnon((db) => db.query('select athlete3.gym_public_brand($1) r', [slug]))).rows[0].r;
const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await asUser(user, (db) => db.query(`select ${sql} as r`, params))).rows[0].r;

describe('panel de cada gimnasio', () => {
  test('sin sesión se ve solo el nombre, logo, color y frase del gym; nada peligroso pasa', async () => {
    const ok = await newGym({ primaryColor: '#123456', logoUrl: 'https://cdn.x/logo.png', tagline: 'Fuerza', ownerPhone: '5551234' });
    expect(await brandOf(ok.slug.toUpperCase())).toEqual({ slug: ok.slug, name: `Gym ${ok.slug}`, logoUrl: 'https://cdn.x/logo.png', primaryColor: '#123456', tagline: 'Fuerza' });
    const bad = await newGym({ primaryColor: 'red;background:url(x)', logoUrl: 'javascript:alert(1)' });
    expect(await brandOf(bad.slug)).toMatchObject({ logoUrl: null, primaryColor: null });
    expect(await brandOf('mundo-fit')).toBeNull();
    expect(await brandOf("x' or '1'='1")).toBeNull();
  });

  test('las sugerencias de un gym no las ve el dueño de otro, ni las de usuarios sin gym', async () => {
    const a = await newGym(); const b = await newGym(); const socio = await createUser();
    await pool.query(`insert into athlete3_private.suggestions (gym_id, user_id, kind, body) values
      ($1, $3, 'idea', 'de A'), ($2, $3, 'idea', 'de B'), (null, $3, 'idea', 'sin gym')`, [a.id, b.id, socio]);
    const bodies = (r: Array<{ body: string }>) => r.map((x) => x.body);
    expect(bodies(await call(a.owner, 'athlete3.staff_suggestions(false, $1)', [a.id]))).toEqual(['de A']);
    expect(bodies(await call(a.owner, 'athlete3.staff_suggestions()'))).toEqual(['de A']);
    expect((await pgError(call(a.owner, 'athlete3.staff_suggestions(false, $1)', [b.id]))).message).toContain('ATHLETE:FORBIDDEN');
    const idB = (await pool.query("select id from athlete3_private.suggestions where body = 'de B' and gym_id = $1", [b.id])).rows[0].id;
    await call(a.owner, 'athlete3.staff_resolve_suggestion($1)', [idB]);
    expect((await pool.query('select resolved_at from athlete3_private.suggestions where id = $1', [idB])).rows[0].resolved_at).toBeNull();
    expect((await pgError(call(a.owner, 'athlete3.staff_chat_reports(false, $1)', [b.id]))).message).toContain('ATHLETE:FORBIDDEN');
  });

  test('sin sesión no se puede pedir sugerencias ni reportes', async () => {
    for (const sql of ['athlete3.staff_suggestions()', 'athlete3.staff_chat_reports()']) {
      const e = await pgError(asAnon((db) => db.query(`select ${sql}`)));
      expect(e.message).toMatch(/permission denied/);
    }
  });

  test('solo el dueño cambia la marca de SU gym, y solo con datos válidos', async () => {
    const a = await newGym(); const b = await newGym(); const recep = await createUser();
    await pool.query("insert into athlete3_private.gym_staff (user_id, gym_id, role) values ($1, $2, 'staff')", [recep, a.id]);
    const logo = `https://abc123.supabase.co/storage/v1/object/public/gym-logos/${a.id}/logo-1.png`;
    const ok = await call(a.owner, 'athlete3.owner_save_brand($1, $2)', [a.id, { primaryColor: '#E11D48', logoUrl: logo, tagline: 'Entrena' }]);
    expect(ok.brand).toMatchObject({ primaryColor: '#E11D48', logoUrl: logo });
    const bad = async (who: string, gym: string, brand: Record<string, unknown>) => (await pgError(call(who, 'athlete3.owner_save_brand($1, $2)', [gym, brand]))).message;
    expect(await bad(a.owner, b.id, { primaryColor: '#000000' })).toMatch(/FORBIDDEN/);
    expect(await bad(recep, a.id, { primaryColor: '#000000' })).toMatch(/FORBIDDEN/);
    expect(await bad(a.owner, a.id, { primaryColor: 'red' })).toMatch(/VALIDATION_FAILED/);
    expect(await bad(a.owner, a.id, { logoUrl: 'https://malo.com/x.png' })).toMatch(/VALIDATION_FAILED/);
    expect(await bad(a.owner, a.id, { logoUrl: `https://abc123.supabase.co/storage/v1/object/public/gym-logos/${b.id}/logo.png` })).toMatch(/VALIDATION_FAILED/);
    expect(await bad(a.owner, a.id, { tagline: 'x'.repeat(121) })).toMatch(/VALIDATION_FAILED/);
  });

  test('carpeta de logos: el dueño escribe solo en la carpeta de su gym', async () => {
    const a = await newGym(); const b = await newGym(); const recep = await createUser();
    await pool.query("insert into athlete3_private.gym_staff (user_id, gym_id, role) values ($1, $2, 'staff')", [recep, a.id]);
    const owns = async (who: string, folder: string) => (await pool.query('select athlete3_private.owns_gym_folder($1, $2) r', [who, folder])).rows[0].r;
    expect(await owns(a.owner, a.id)).toBe(true);
    expect(await owns(a.owner, b.id)).toBe(false);
    expect(await owns(recep, a.id)).toBe(false);
    expect(await owns(a.owner, '../' + a.id)).toBe(false);
    expect(await owns(a.owner, "x'; drop table athlete3.gyms; --")).toBe(false);
  });

  test('redes sociales y botones de WhatsApp del equipo: solo enlaces y números válidos', async () => {
    const a = await newGym();
    const save = (brand: Record<string, unknown>) => call(a.owner, 'athlete3.owner_save_brand($1, $2)', [a.id, brand]);
    const ok = await save({ social: { instagram: 'https://www.instagram.com/gym_a', facebook: 'https://facebook.com/gyma', tiktok: 'https://www.tiktok.com/@gyma', web: 'https://gyma.mx', whatsapp: '527711234567' },
      contacts: [{ role: 'nutritionist', name: 'Nutrición', whatsapp: '527719998877' }, { role: 'coach', name: 'Coach Beto', whatsapp: '527710001122' }] });
    expect(ok.brand.contacts).toHaveLength(2);
    const bad = async (brand: Record<string, unknown>) => (await pgError(save(brand))).message;
    expect(await bad({ social: { instagram: 'javascript:alert(1)' } })).toMatch(/VALIDATION_FAILED/);
    expect(await bad({ social: { instagram: 'https://instagram.com.evil.com/x' } })).toMatch(/VALIDATION_FAILED/);
    expect(await bad({ social: { web: 'http://inseguro.mx' } })).toMatch(/VALIDATION_FAILED/);
    expect(await bad({ social: { whatsapp: '+52 771 123' } })).toMatch(/VALIDATION_FAILED/);
    expect(await bad({ social: { snapchat: 'https://snap.com/x' } })).toMatch(/VALIDATION_FAILED/);
    expect(await bad({ contacts: [{ role: 'nutritionist', name: 'N', whatsapp: 'abc' }] })).toMatch(/VALIDATION_FAILED/);
    expect(await bad({ contacts: [{ role: 'hacker', name: 'N', whatsapp: '527711234567' }] })).toMatch(/VALIDATION_FAILED/);
  });

  test('sedes y membresías: el dueño las edita con datos válidos; otro gym no', async () => {
    const a = await newGym(); const b = await newGym();
    const hours = { weekdays: { open: '06:00', close: '22:00' }, saturday: { open: '07:00', close: '14:00' } };
    const br = await call(a.owner, 'athlete3.owner_save_branch($1, $2, $3, $4, $5, $6)', [a.id, 'centro', 'Centro', 'Av. 1', hours, 'https://www.instagram.com/gym_a_centro']);
    expect(br).toMatchObject({ slug: 'centro', name: 'Centro', hours });
    const bad = async (sql: string, params: unknown[]) => (await pgError(call(a.owner, sql, params))).message;
    expect(await bad('athlete3.owner_save_branch($1, $2, $3, null, $4)', [a.id, 'centro', 'Centro', { weekdays: { open: '25:00', close: '22:00' } }])).toMatch(/VALIDATION_FAILED/);
    expect(await bad('athlete3.owner_save_branch($1, $2, $3, null, $4, $5)', [a.id, 'centro', 'Centro', {}, 'javascript:alert(1)'])).toMatch(/VALIDATION_FAILED/);
    expect(await bad('athlete3.owner_save_branch($1, $2, $3)', [a.id, '../x', 'X'])).toMatch(/VALIDATION_FAILED/);
    expect(await bad('athlete3.owner_save_branch($1, $2, $3)', [b.id, 'centro', 'Ajena'])).toMatch(/FORBIDDEN/);
    expect(await call(a.owner, 'athlete3.owner_save_plan($1, $2, $3, $4)', [a.id, 'mensual', 'Mensual', 550])).toMatchObject({ slug: 'mensual' });
    expect(await bad('athlete3.owner_save_plan($1, $2, $3, $4)', [a.id, 'mensual', 'Mensual', -1])).toMatch(/VALIDATION_FAILED/);
    expect(await bad('athlete3.owner_save_plan($1, $2, $3, $4)', [b.id, 'mensual', 'Mensual', 1])).toMatch(/FORBIDDEN/);
  });
});
