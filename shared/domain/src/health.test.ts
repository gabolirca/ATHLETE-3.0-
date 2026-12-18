import { describe, expect, it } from 'vitest';
import { EMPTY_HEALTH, ageOn, healthAlerts, painLabel, parseBirthDate, parqPositive } from './health';

describe('ficha de salud', () => {
  it('alertas para el coach: PAR-Q sin autorización primero, luego condiciones y dolores', () => {
    const a = { ...EMPTY_HEALTH, parq: { heart: true, chest_pain: false }, conditions: ['sciatica' as const], pains: [{ zone: 'knee' as const, side: 'right' as const, level: 2 as const }, { zone: 'lower_back' as const, side: null, level: 3 as const }] };
    expect(parqPositive(a)).toBe(true);
    const al = healthAlerts(a);
    expect(al.map((x) => [x.level, x.title])).toEqual([
      ['red', 'Contestó "sí" en 1 pregunta(s) del PAR-Q · sin autorización médica'],
      ['amber', 'Ciática'],
      ['red', 'Dolor: Espalda baja · fuerte'],
      ['amber', 'Dolor: Rodilla derecha · moderado'],
    ]);
    expect(al[1]!.hint).toContain('flexión con carga');
    expect(healthAlerts({ ...a, medicalClearance: 'yes' })[0]!.level).toBe('amber');
    expect(healthAlerts(EMPTY_HEALTH)).toEqual([]);
  });
  it('etiquetas en español con el lado correcto', () => {
    expect(painLabel({ zone: 'shoulder', side: 'left', level: 1 })).toBe('Hombro izquierdo · leve');
    expect(painLabel({ zone: 'hip', side: 'both', level: 3 })).toBe('Cadera ambos lados · fuerte');
  });
  it('fecha de nacimiento: dd/mm/aaaa, válida y con edad razonable', () => {
    expect(parseBirthDate('15/03/1998', '2026-12-03')).toBe('1998-03-15');
    expect(parseBirthDate('31/02/1998', '2026-12-03')).toBeNull();
    expect(parseBirthDate('01/01/2024', '2026-12-03')).toBeNull();
    expect(ageOn('1998-12-04', '2026-12-03')).toBe(27);
    expect(ageOn('1998-12-03', '2026-12-03')).toBe(28);
  });
});
