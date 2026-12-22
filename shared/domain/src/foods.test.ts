import { describe, expect, it } from 'vitest';
import { FOOD_ICONS, FOODS, foodsOfGroup, GROUP_ICON } from './foods';
import { SMAE_GROUP_IDS } from './smae';

describe('banco de imágenes de alimentos', () => {
  it('cada grupo del SMAE tiene ícono y al menos un alimento', () => {
    for (const g of SMAE_GROUP_IDS) {
      expect(FOOD_ICONS).toContain(GROUP_ICON[g]);
      expect(foodsOfGroup(g).length).toBeGreaterThan(0);
    }
  });
  it('todos los alimentos usan un ícono que existe y no se repiten', () => {
    for (const f of FOODS) expect(FOOD_ICONS).toContain(f.icon);
    expect(new Set(FOODS.map((f) => f.name)).size).toBe(FOODS.length);
  });
});
