/**
 * "Tu forma griega": compara PROPORCIONES del cuerpo con las de cada dios. No califica, no mira el peso ni sugiere bajarlo.
 * Todo se normaliza contra una referencia por sexo, para que cualquiera pueda elegir a cualquier dios como meta.
 */
export type FormSex = 'm' | 'f';
export type GodId = 'hercules' | 'poseidon' | 'apolo' | 'hermes' | 'eros' | 'atenea' | 'artemisa' | 'afrodita';
/** Medidas en cm. Cadera y pantorrilla son opcionales. */
export type FormMeasures = { height: number; shoulders: number; chest: number; waist: number; arm: number; thigh: number; hips?: number | null; calf?: number | null };
type Form = { shoulders: number; chest: number; waist: number; hips: number; arm: number; thigh: number; calf: number };
export type FormPart = 'shoulders' | 'chest' | 'arm' | 'thigh';
export type PartStatus = { part: FormPart; name: string; value: number; word: string };
/** Medio ancho o grosor de cada parte en el dibujo. */
export type FigureShape = { sh: number; lat: number; wa: number; hip: number; arm: number; th: number; calf: number };

export const GODS: ReadonlyArray<{ id: GodId; name: string; sex: FormSex; line: string; work: string; body: readonly [height: number, shoulders: number, chest: number, waist: number, hips: number, arm: number, thigh: number, calf: number] }> = [
  { id: 'hercules', name: 'Hércules', sex: 'm', line: 'Fuerza y volumen de pies a cabeza.', work: 'pecho, brazos y pierna con pesos altos.', body: [175, 137, 120, 90, 104, 43, 66, 42] },
  { id: 'poseidon', name: 'Poseidón', sex: 'm', line: 'Espalda ancha y cintura firme, de nadador.', work: 'espalda, hombros y abdomen.', body: [175, 132, 112, 80, 97, 38, 59, 39] },
  { id: 'apolo', name: 'Apolo', sex: 'm', line: 'Equilibrio: nada sobra, nada falta.', work: 'cuerpo completo, parejo cada semana.', body: [175, 124, 105, 79, 96, 35.5, 57, 38] },
  { id: 'hermes', name: 'Hermes', sex: 'm', line: 'Ligero, rápido y con aguante.', work: 'pierna, carrera e intervalos.', body: [175, 117, 97, 76, 93, 32, 55, 38] },
  { id: 'eros', name: 'Eros', sex: 'm', line: 'Delgado, ágil y definido.', work: 'tu propio peso, hombros y abdomen.', body: [175, 113, 94, 73, 90, 30.5, 52, 36] },
  { id: 'atenea', name: 'Atenea', sex: 'f', line: 'Fuerte y estratega: hombros firmes.', work: 'hombros, espalda y pierna.', body: [162, 107, 93, 70, 98, 30.5, 58, 37] },
  { id: 'artemisa', name: 'Artemisa', sex: 'f', line: 'Cazadora: atlética y resistente.', work: 'pierna, carrera y abdomen.', body: [162, 102, 88, 67, 94, 27.5, 55.5, 36.5] },
  { id: 'afrodita', name: 'Afrodita', sex: 'f', line: 'Curvas fuertes y buena postura.', work: 'glúteo, pierna y espalda.', body: [162, 100, 92, 69, 103, 28.5, 61, 36.5] },
];
export const godById = (id: GodId) => GODS.find((g) => g.id === id)!;

const REF: Record<FormSex, readonly number[]> = { m: [175, 118, 100, 84, 97, 33, 56, 37], f: [162, 101, 90, 72, 97, 27.5, 56, 35.5] };
const BASE: Record<FormSex, FigureShape> = {
  m: { sh: 46, lat: 37.5, wa: 27.5, hip: 30, arm: 19, th: 31, calf: 22 },
  f: { sh: 36.5, lat: 28.5, wa: 22, hip: 33.5, arm: 14.6, th: 34.5, calf: 22.5 },
};
/** Rangos posibles de cada medida (cm): fuera de esto es un error de dedo. */
export const FORM_RANGES: Record<keyof FormMeasures, readonly [number, number]> = {
  height: [130, 220], shoulders: [75, 180], chest: [60, 170], waist: [45, 170], hips: [60, 180], arm: [17, 60], thigh: [32, 95], calf: [22, 60],
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Cada medida entre la estatura, comparada con la referencia (1 = igual a la referencia). */
function normalize(b: readonly (number | null | undefined)[], sex: FormSex): Form {
  const ref = REF[sex]; const k = b[0]! / ref[0]!;
  const r = (i: number) => (b[i] ? b[i]! / k / ref[i]! : 1);
  return { shoulders: r(1), chest: r(2), waist: r(3), hips: r(4), arm: r(5), thigh: r(6), calf: r(7) };
}
const formOf = (m: FormMeasures, sex: FormSex) => normalize([m.height, m.shoulders, m.chest, m.waist, m.hips, m.arm, m.thigh, m.calf], sex);
const godForm = (id: GodId) => { const g = godById(id); return normalize(g.body, g.sex); };

export function measuresError(m: Partial<Record<keyof FormMeasures, number | null>>): keyof FormMeasures | null {
  for (const key of Object.keys(FORM_RANGES) as Array<keyof FormMeasures>) {
    const v = m[key]; const optional = key === 'hips' || key === 'calf';
    if (v === null || v === undefined) { if (!optional) return key; continue; }
    if (!Number.isFinite(v) || v < FORM_RANGES[key][0] || v > FORM_RANGES[key][1]) return key;
  }
  return null;
}

/** El dios de tu mismo grupo cuyas proporciones se parecen más a las tuyas. */
export function closestGod(m: FormMeasures, sex: FormSex): GodId {
  const u = formOf(m, sex);
  const distance = (id: GodId) => {
    const g = godForm(id);
    const d = [[u.shoulders / u.waist - g.shoulders / g.waist, 1.5], [u.chest / u.waist - g.chest / g.waist, 1], [u.arm - g.arm, 1], [u.thigh - g.thigh, 1], [u.waist - g.waist, 0.7]] as const;
    return d.reduce((n, [x, w]) => n + w * x * x, 0);
  };
  return GODS.filter((g) => g.sex === sex).reduce((best, g) => (distance(g.id) < distance(best.id) ? g : best)).id;
}

const word = (v: number) => (v >= 0.97 ? '¡Lo tienes!' : v >= 0.8 ? 'Muy cerca' : v >= 0.55 ? 'Cerca' : 'Lo que sigue');

/** Qué tan cerca está cada parte de la meta (0 a 1). Pasarse de la meta cuenta como lograda; nunca se muestra el número. */
export function partsToGod(m: FormMeasures, sex: FormSex, god: GodId): PartStatus[] {
  const u = formOf(m, sex), g = godForm(god);
  const near = (a: number, b: number) => clamp(1 - Math.max(0, 1 - a / b) / 0.35, 0.08, 1);
  const list: Array<[FormPart, string, number]> = [
    ['shoulders', 'Hombros', near(u.shoulders / u.waist, g.shoulders / g.waist)], ['chest', 'Pecho', near(u.chest / u.waist, g.chest / g.waist)],
    ['arm', 'Brazos', near(u.arm, g.arm)], ['thigh', 'Pierna', near(u.thigh, g.thigh)],
  ];
  return list.map(([part, name, value]) => ({ part, name, value: Math.round(value * 100) / 100, word: word(value) }));
}

/** Tus medidas convertidas en el cuerpo del dibujo: exagera un poco las diferencias (es una figura heroica, no una foto). */
export function figureShape(m: FormMeasures, sex: FormSex): FigureShape {
  const u = formOf(m, sex), b = BASE[sex];
  const s = (base: number, r: number, gain: number) => base * clamp(r ** gain, 0.74, 1.42);
  const lat = s(b.lat, u.chest, 1.3);
  const wa = Math.min(s(b.wa, u.waist, 1), lat * 0.98);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { sh: r1(Math.max(s(b.sh, u.shoulders, 1.3), lat * 1.1)), lat: r1(lat), wa: r1(wa), hip: r1(Math.max(s(b.hip, u.hips, 1), wa * 0.98)), arm: r1(s(b.arm, u.arm, 1.3)), th: r1(s(b.th, u.thigh, 1.2)), calf: r1(s(b.calf, u.calf, 1.2)) };
}
