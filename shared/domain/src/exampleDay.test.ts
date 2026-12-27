import { describe, expect, it } from 'vitest';
import { estimateNutritionPlan } from './nutrition';
import { exampleDay } from './exampleDay';
import { macrosFromEquivalents, sumMacros } from './smae';

const target = (p: ReturnType<typeof estimateNutritionPlan>) => ({ kcal: p.energyKcal, proteinG: p.proteinG, carbsG: p.carbsG, fatG: p.fatG });

describe('día de ejemplo', () => {
  it('se acerca a la meta en personas comunes y la suma sale de sus propias raciones', () => {
    let made = 0, all = 0;
    for (const sex of ['male', 'female'] as const) for (const weightKg of [50, 60, 70, 80, 95]) for (const activity of ['sedentary', 'moderate', 'active'] as const) for (const goal of ['lose', 'maintain', 'gain'] as const) {
      const t = target(estimateNutritionPlan({ sex, ageYears: 30, heightCm: sex === 'male' ? 175 : 162, weightKg, activity, goal }));
      const d = exampleDay(t); all++;
      if (!d) continue;
      made++;
      expect(Math.abs(d.totals.kcal - t.kcal) / t.kcal).toBeLessThanOrEqual(0.05);
      expect(Math.abs(sumMacros(d.meals.map((m) => macrosFromEquivalents(m.equivalents))).kcal - d.totals.kcal)).toBeLessThanOrEqual(3);
      expect(d.meals).toHaveLength(5);
      for (const m of d.meals) expect(m.foods.length).toBeGreaterThan(0);
    }
    expect(made / all).toBeGreaterThan(0.85);
  });
  it('dice comida, no números sueltos', () => {
    const d = exampleDay({ kcal: 2200, proteinG: 140, carbsG: 270, fatG: 61 })!;
    expect(d.meals[0]!.foods[0]).toBe('2 huevos');
    const text = d.meals.flatMap((m) => m.foods).join(' | ');
    expect(text).toMatch(/pechuga de pollo/); expect(text).toMatch(/tortillas? de maíz/); expect(text).not.toMatch(/NaN|undefined|\b0 /);
  });
  it('con metas fuera de lo normal no inventa un ejemplo', () => {
    expect(exampleDay({ kcal: 6500, proteinG: 600, carbsG: 600, fatG: 180 })).toBeNull();
  });
});
