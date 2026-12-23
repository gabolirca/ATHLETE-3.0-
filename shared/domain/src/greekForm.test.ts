import { describe, expect, it } from 'vitest';
import { closestGod, figureShape, GODS, godById, measuresError, partsToGod, type FormMeasures } from './greekForm';

const of = (id: Parameters<typeof godById>[0], scale = 1): FormMeasures => {
  const [height, shoulders, chest, waist, hips, arm, thigh, calf] = godById(id).body.map((v) => v * scale) as [number, number, number, number, number, number, number, number];
  return { height, shoulders, chest, waist, hips, arm, thigh, calf };
};

describe('forma griega', () => {
  it('cada dios se parece a sí mismo, sin importar la estatura', () => {
    for (const g of GODS) for (const k of [0.92, 1, 1.1]) expect(closestGod(of(g.id, k), g.sex)).toBe(g.id);
  });
  it('compara contra la meta: igualarla o pasarla es "lo tienes"', () => {
    expect(partsToGod(of('poseidon'), 'm', 'poseidon').every((p) => p.word === '¡Lo tienes!')).toBe(true);
    const eros = partsToGod(of('eros'), 'm', 'hercules');
    expect(eros.find((p) => p.part === 'arm')!.value).toBeLessThan(0.5);
    expect(eros.every((p) => p.value >= 0.08 && p.value <= 1)).toBe(true);
  });
  it('se puede elegir una meta del otro grupo', () => {
    expect(partsToGod(of('atenea'), 'f', 'apolo').every((p) => p.value > 0.7)).toBe(true);
  });
  it('el dibujo cambia con las medidas y siempre es válido', () => {
    const a = figureShape(of('apolo'), 'm'), h = figureShape(of('hercules'), 'm');
    expect(h.sh).toBeGreaterThan(a.sh); expect(h.arm).toBeGreaterThan(a.arm);
    for (const waist of [50, 84, 120, 165]) for (const chest of [65, 100, 165]) {
      const f = figureShape({ ...of('apolo'), waist, chest, hips: null, calf: null }, 'm');
      expect(f.wa).toBeLessThanOrEqual(f.lat); expect(f.hip).toBeGreaterThanOrEqual(f.wa * 0.97); expect(f.sh).toBeGreaterThan(f.lat);
      expect(Object.values(f).every(Number.isFinite)).toBe(true);
    }
  });
  it('señala la medida que falta o tiene un error de dedo', () => {
    expect(measuresError(of('eros'))).toBeNull();
    expect(measuresError({ ...of('eros'), hips: null, calf: null })).toBeNull();
    expect(measuresError({ ...of('eros'), arm: null })).toBe('arm');
    expect(measuresError({ ...of('eros'), waist: 8 })).toBe('waist');
  });
});
