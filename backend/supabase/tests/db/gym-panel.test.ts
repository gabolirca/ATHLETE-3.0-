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
});
