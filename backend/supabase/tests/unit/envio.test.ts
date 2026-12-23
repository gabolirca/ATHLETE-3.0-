import { expect, test } from 'vitest';
import { lotes, separar, type Aviso } from '../../functions/enviar-avisos/envio';

const mf = (to: string): Aviso => ({ to, title: 't', body: 'b', data: { kind: 'push', url: '/' } });
const at = (to: string): Aviso => ({ ...mf(to), data: { kind: 'push', url: '/', app: 'athlete' } });

test('no mezcla apps y cada una lleva su sonido y canal', () => {
  const r = lotes([mf('a'), at('b'), mf('c')]);
  expect(r.map((l) => l.map((m) => m.to))).toEqual([['a', 'c'], ['b']]);
  expect(r[0]![0]).toMatchObject({ sound: 'mundofit.wav', channelId: 'avisos-mf', priority: 'high' });
  expect(r[1]![0]).toMatchObject({ sound: 'discos.wav', channelId: 'avisos' });
});
test('lotes de 100', () => {
  expect(lotes(Array.from({ length: 250 }, (_, i) => mf(String(i)))).map((l) => l.length)).toEqual([100, 100, 50]);
  expect(lotes([])).toEqual([]);
});
test('si Expo dice que hay dos proyectos, separa y corrige el sonido', () => {
  const [parte] = lotes([mf('viejo-athlete'), mf('mf')]);
  const r = separar(parte!, { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', details: { '@gabolirca/athlete': ['viejo-athlete'], '@gabolirca/mundo-fit': ['mf'] } }] });
  expect(r!.map((g) => [g[0]!.to, g[0]!.sound])).toEqual([['viejo-athlete', 'discos.wav'], ['mf', 'mundofit.wav']]);
  expect(separar(parte!, { errors: [{ code: 'OTRO' }] })).toBeNull();
  expect(separar(parte!, null)).toBeNull();
});
