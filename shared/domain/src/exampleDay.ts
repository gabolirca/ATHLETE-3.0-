import { macrosFromEquivalents, type Equivalents, type Macros, type SmaeGroup } from './smae';

/**
 * Un día de EJEMPLO que suma parecido a la meta (kcal y macros), con raciones del SMAE y comida común en México.
 * No es una dieta: sirve para que la persona se dé una idea de cuánto es. La cuenta sale de las raciones, no al revés.
 */
export type ExampleMeal = { label: string; equivalents: Equivalents; foods: string[] };
export type ExampleDay = { meals: ExampleMeal[]; totals: Macros };

const MEALS = ['Desayuno', 'Colación', 'Comida', 'Colación de la tarde', 'Cena'] as const;
/** Más de esto en un solo tiempo ya no es un ejemplo útil. */
const MAX_PER_MEAL = 8;

/** Reparte n raciones enteras según los pesos (al que le falta más, primero). */
function split(n: number, weights: readonly number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (n * w) / total);
  const out = exact.map(Math.floor);
  const order = exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0, left = n - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k]!.i]! += 1;
  return out;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const HALVES = (n: number) => (n % 2 ? (n === 1 ? '½ taza' : `${(n - 1) / 2}½ tazas`) : plural(n / 2, 'taza', 'tazas'));
const THIRDS = (n: number) => { const w = Math.floor(n / 3), r = ['', '⅓', '⅔'][n % 3]!; return w ? `${w}${r} ${w === 1 && !r ? 'taza' : 'tazas'}` : `${r} de taza`; };
const AVOCADO = (n: number) => { const w = Math.floor(n / 3), r = ['', '⅓', '⅔'][n % 3]!; return w ? `${w}${r} ${w === 1 && !r ? 'aguacate' : 'aguacates'}` : `${r} de aguacate`; };

/** Las raciones dichas como comida. */
function foodsOf(meal: number, eq: Equivalents): string[] {
  const n = (g: SmaeGroup) => eq[g] ?? 0;
  const out: string[] = [];
  if (n('aoa_moderado')) out.push(plural(n('aoa_moderado'), 'huevo', 'huevos'));
  if (n('aoa_muy_bajo')) out.push(meal === 0 ? `${n('aoa_muy_bajo') * 2} claras de huevo` : `${n('aoa_muy_bajo') * 40} g de pechuga de pollo sin piel`);
  if (n('aoa_bajo')) out.push(`${n('aoa_bajo') * 30} g de bistec de res`);
  if (n('leguminosas')) out.push(`${HALVES(n('leguminosas'))} de frijoles cocidos`);
  if (n('cereales_sin_grasa')) out.push(meal === 2 ? `${THIRDS(n('cereales_sin_grasa'))} de arroz cocido` : plural(n('cereales_sin_grasa'), 'tortilla de maíz', 'tortillas de maíz'));
  if (n('verduras')) out.push(`${plural(n('verduras'), 'taza', 'tazas')} de verdura cruda`);
  if (n('frutas')) out.push(plural(n('frutas'), 'manzana chica', 'manzanas chicas') + ' u otra fruta');
  if (n('leche_descremada')) out.push(`${plural(n('leche_descremada'), 'taza', 'tazas')} de yogur natural light`);
  if (n('grasas_con_proteina')) out.push(`${n('grasas_con_proteina') * 14} almendras`);
  if (n('grasas_sin_proteina')) out.push(meal === 2 ? `${plural(n('grasas_sin_proteina'), 'cucharadita', 'cucharaditas')} de aceite` : AVOCADO(n('grasas_sin_proteina')));
  return out;
}

/** null = con esa meta no sale un ejemplo razonable (metas muy altas o muy bajas); entonces no se inventa uno. */
export function exampleDay(target: Macros): ExampleDay | null {
  const k = target.kcal;
  const verduras = k < 1700 ? 4 : 5, frutas = k < 1700 ? 2 : k < 2600 ? 3 : k < 3400 ? 4 : 5;
  const leguminosas = k < 1800 ? 1 : 2, leche = k < 2200 ? 1 : 2, nueces = k < 1700 ? 1 : 2;
  const fixed = macrosFromEquivalents({ verduras, frutas, leguminosas, leche_descremada: leche, grasas_con_proteina: nueces });

  const build = (protein: number, cereal: number, fat: number): ExampleDay => {
    const day: Equivalents[] = MEALS.map(() => ({}));
    const put = (g: SmaeGroup, counts: readonly number[]) => counts.forEach((c, i) => { if (c > 0) day[i]![g] = (day[i]![g] ?? 0) + c; });
    const p = split(protein, [3, 0, 4, 0, 3]);
    const eggs = Math.min(2, p[0]!);
    put('aoa_moderado', [eggs, 0, 0, 0, 0]);
    put('aoa_muy_bajo', [p[0]! - eggs, 0, p[2]!, 0, 0]);
    put('aoa_bajo', [0, 0, 0, 0, p[4]!]);
    put('cereales_sin_grasa', split(cereal, [3, 0, 4, 0, 3]));
    put('verduras', split(verduras, [1, 0, 2, 0, 2]));
    put('frutas', split(frutas, [1, 1.2, 0, 1.1, 0]));
    put('leguminosas', leguminosas > 1 ? [1, 0, leguminosas - 1, 0, 0] : [0, 0, 1, 0, 0]);
    put('leche_descremada', leche > 1 ? [0, 1, 0, 1, 0] : [0, 0, 0, 1, 0]);
    put('grasas_con_proteina', nueces > 1 ? [0, 1, 0, 1, 0] : [0, 1, 0, 0, 0]);
    put('grasas_sin_proteina', split(fat, [2, 0, 3, 0, 2]));
    const all: Equivalents = {};
    for (const eq of day) for (const [g, c] of Object.entries(eq) as Array<[SmaeGroup, number]>) all[g] = (all[g] ?? 0) + c;
    return { meals: day.map((equivalents, i) => ({ label: MEALS[i]!, equivalents, foods: foodsOf(i, equivalents) })), totals: macrosFromEquivalents(all) };
  };

  const off = (t: Macros) => Math.abs(t.kcal - k) / k + 0.5 * (Math.abs(t.proteinG - target.proteinG) / Math.max(1, target.proteinG)
    + Math.abs(t.carbsG - target.carbsG) / Math.max(1, target.carbsG) + Math.abs(t.fatG - target.fatG) / Math.max(1, target.fatG));
  const cereal0 = Math.round((target.carbsG - fixed.carbsG) / 15);
  let best: ExampleDay | null = null;
  for (let cereal = Math.max(2, cereal0 - 3); cereal <= Math.max(2, cereal0 + 3); cereal++) {
    const protein0 = Math.round((target.proteinG - fixed.proteinG - cereal * 2) / 7);
    for (let protein = Math.max(3, protein0 - 2); protein <= Math.max(3, protein0 + 2); protein++) for (let fat = 0; fat <= 14; fat++) {
      const day = build(protein, cereal, fat);
      if (!best || off(day.totals) < off(best.totals)) best = day;
    }
  }
  if (!best || Math.abs(best.totals.kcal - k) / k > 0.05 || Math.abs(best.totals.proteinG - target.proteinG) / target.proteinG > 0.15) return null;
  return best.meals.some((m) => Object.values(m.equivalents).some((c) => c > MAX_PER_MEAL)) ? null : best;
}
