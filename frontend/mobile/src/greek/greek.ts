import * as SecureStore from 'expo-secure-store';
import { closestGod, figureShape, GODS, measuresError, partsToGod, type FigureShape, type FormMeasures, type FormPart, type FormSex, type GodId, type PartStatus } from '@athlete/domain';
import type { BodyMeasurement } from '@/data/trainingTypes';
import { FIGURE_COLORS, type FigureColor } from './figure';

export const GREEK_KEY = 'athlete3.greek.v1';
export const NAME_MAX = 14;
/** Cómo quiere su figura cada quien. Se guarda en el teléfono. `goal` null = el dios al que más se parece. */
export type GreekPrefs = { adult: true; sex: FormSex; goal: GodId | null; color: FigureColor; name: string };

export function parsePrefs(raw: string | null): GreekPrefs | null {
  try {
    const p = JSON.parse(raw ?? 'null') as Partial<GreekPrefs> | null;
    if (!p || p.adult !== true || (p.sex !== 'm' && p.sex !== 'f')) return null;
    return { adult: true, sex: p.sex, goal: GODS.some((g) => g.id === p.goal) ? p.goal! : null, color: FIGURE_COLORS.some((c) => c.id === p.color) ? p.color! : 'gold', name: cleanName(p.name ?? '') };
  } catch { return null; }
}
export async function getPrefs(): Promise<GreekPrefs | null> { try { return parsePrefs(await SecureStore.getItemAsync(GREEK_KEY)); } catch { return null; } }
export const savePrefs = (p: GreekPrefs) => SecureStore.setItemAsync(GREEK_KEY, JSON.stringify(p));

export const cleanName = (v: string) => Array.from(v.replace(/[<>\n\r\t]/g, '')).slice(0, NAME_MAX).join('').trim();
/** Primer nombre para la figura. */
export const firstName = (full: string) => cleanName(full.trim().split(/\s+/)[0] ?? '');

export type MeasureKey = keyof FormMeasures;
export const MEASURE_FIELDS: ReadonlyArray<{ key: MeasureKey; type: BodyMeasurement['type'] | null; label: string; how: string; optional?: boolean }> = [
  { key: 'height', type: null, label: 'Estatura', how: 'Sin zapatos.' },
  { key: 'shoulders', type: 'shoulders_cm', label: 'Hombros', how: 'La cinta rodea todo el cuerpo por la parte más ancha de los hombros, con los brazos abajo.' },
  { key: 'chest', type: 'chest_cm', label: 'Pecho', how: 'Por la parte más ancha, soltando el aire.' },
  { key: 'waist', type: 'waist_cm', label: 'Cintura', how: 'A la altura del ombligo, sin meter el abdomen.' },
  { key: 'arm', type: 'arm_cm', label: 'Brazo', how: 'Derecho, flexionado, por la parte más gruesa.' },
  { key: 'thigh', type: 'thigh_cm', label: 'Muslo', how: 'Derecho, por la parte más gruesa.' },
  { key: 'hips', type: 'hip_cm', label: 'Cadera', how: 'Por la parte más ancha.', optional: true },
  { key: 'calf', type: 'calf_cm', label: 'Pantorrilla', how: 'Derecha, por la parte más gruesa.', optional: true },
];

/** La medida más reciente de cada tipo (la lista ya viene de la más nueva a la más vieja). */
export function latestMeasures(list: readonly BodyMeasurement[], heightCm: number | null): Partial<Record<MeasureKey, number | null>> {
  const out: Partial<Record<MeasureKey, number | null>> = { height: heightCm };
  for (const f of MEASURE_FIELDS) if (f.type) out[f.key] = list.find((m) => m.type === f.type)?.value ?? null;
  return out;
}

export type MyFigure = { measures: FormMeasures; shape: FigureShape; closest: GodId; god: GodId; parts: PartStatus[]; next: PartStatus | null };
/** null si falta alguna medida obligatoria. `next` = la parte más lejana de la meta; null si ya están todas. */
export function myFigure(m: Partial<Record<MeasureKey, number | null>>, prefs: Pick<GreekPrefs, 'sex' | 'goal'>): MyFigure | null {
  if (measuresError(m) !== null) return null;
  const measures = m as FormMeasures; const closest = closestGod(measures, prefs.sex); const god = prefs.goal ?? closest;
  const parts = partsToGod(measures, prefs.sex, god);
  const low = parts.reduce((a, b) => (b.value < a.value ? b : a));
  return { measures, shape: figureShape(measures, prefs.sex), closest, god, parts, next: low.value >= 0.97 ? null : low };
}

/** Lo que se comparte en un duelo: el dibujo y la constancia. Nunca centímetros ni peso. */
export type DuelCard = { name: string; god: GodId; color: FigureColor; sex: FormSex; shape: FigureShape; parts: Record<FormPart, number>; days: number; streak: number };
export function duelCard(prefs: GreekPrefs, f: MyFigure, totals: { days: number; streak: number }): DuelCard {
  return { name: prefs.name || 'Atleta', god: f.god, color: prefs.color, sex: prefs.sex, shape: f.shape, parts: Object.fromEntries(f.parts.map((p) => [p.part, p.value])) as Record<FormPart, number>, ...totals };
}
export const DUEL_PARTS: ReadonlyArray<readonly [FormPart, string]> = [['shoulders', 'Hombros'], ['arm', 'Brazos'], ['thigh', 'Pierna']];
export type DuelRow = { key: string; me: number; rival: number; winner: 'me' | 'rival' | null };
export type DuelScore = { rows: Record<string, DuelRow>; me: number; rival: number; winner: 'me' | 'rival' | null };
/**
 * Quién va ganando: un punto por racha, días entrenados, hombros, brazos y pierna. El cuerpo se mide contra la meta de
 * cada quien, así compiten parejo dos cuerpos distintos. El nivel no da punto: ya sale de los días. Empate = sin punto.
 */
export function duelScore(me: DuelCard, rival: DuelCard): DuelScore {
  const pairs: Array<[string, number, number]> = [['streak', me.streak, rival.streak], ['days', me.days, rival.days], ...DUEL_PARTS.map(([p]): [string, number, number] => [p, me.parts[p], rival.parts[p]])];
  const rows = Object.fromEntries(pairs.map(([key, a, b]): [string, DuelRow] => [key, { key, me: a, rival: b, winner: a > b ? 'me' : b > a ? 'rival' : null }]));
  const count = (w: 'me' | 'rival') => Object.values(rows).filter((r) => r.winner === w).length;
  const [a, b] = [count('me'), count('rival')];
  return { rows, me: a, rival: b, winner: a > b ? 'me' : b > a ? 'rival' : null };
}

/** Colores del duelo: si los dos eligieron el mismo, el rival cambia para que se distingan. */
export const rivalColor = (me: FigureColor, rival: FigureColor): FigureColor => (me !== rival ? rival : me === 'blue' ? 'gold' : 'blue');
