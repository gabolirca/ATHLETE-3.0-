import { afterAll, expect, test } from 'vitest';
import { asUser, createUser, pool } from './helpers';

afterAll(async () => { await pool.end(); });

test('catálogo de 180: 73 gratis y 107 de paga, con los 7 cambios de plan', async () => {
  const u = await createUser();
  const all = await asUser(u, async (c) => (await c.query('select athlete3.catalog_snapshot() as r')).rows[0].r.exercises as Array<{ slug: string; access_tier: string }>);
  const slugs = (tier: string) => all.filter((e) => e.access_tier === tier).map((e) => e.slug);
  expect([slugs('free').length, slugs('pro').length]).toEqual([73, 107]);
  expect(slugs('free')).toEqual(expect.arrayContaining(['wrist-curl', 'hip-adduction-machine', 'single-leg-glute-bridge', 'inverted-row', 'side-plank', 'reverse-lunge']));
  expect(slugs('pro')).toEqual(expect.arrayContaining(['wall-ball', 'turkish-get-up']));
});
