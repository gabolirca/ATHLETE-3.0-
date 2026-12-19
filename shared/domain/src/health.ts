/**
 * Ficha de salud del usuario (solo la ve él).
 * Base: PAR-Q (cuestionario estándar de aptitud para la actividad física) + dolores por zona + condiciones.
 * La app NO diagnostica: las alertas son orientación general para entrenar con cuidado.
 * La base valida lo mismo (athlete3_private.clean_health); si cambias una lista aquí, cámbiala allá.
 */

export const PARQ = [
  { id: 'heart', text: '¿Algún médico te ha dicho que tienes un problema del corazón o de presión arterial?' },
  { id: 'chest_pain', text: '¿Sientes dolor en el pecho en reposo, en tu vida diaria o al hacer ejercicio?' },
  { id: 'dizziness', text: '¿Pierdes el equilibrio por mareo o te has desmayado en los últimos 12 meses?' },
  { id: 'chronic', text: '¿Te han diagnosticado otra enfermedad crónica (diabetes, asma, cáncer…)?' },
  { id: 'medication', text: '¿Tomas medicamentos para una enfermedad crónica?' },
  { id: 'bone_joint', text: '¿Tienes un problema de huesos, articulaciones o músculos que pueda empeorar con el ejercicio?' },
  { id: 'supervised', text: '¿Algún médico te ha dicho que solo hagas actividad física con supervisión?' },
] as const;
export type ParqId = (typeof PARQ)[number]['id'];

export const PAIN_ZONES = [
  { id: 'neck', label: 'Cuello' }, { id: 'shoulder', label: 'Hombro' }, { id: 'elbow', label: 'Codo' }, { id: 'wrist', label: 'Muñeca o mano' },
  { id: 'upper_back', label: 'Espalda alta' }, { id: 'lower_back', label: 'Espalda baja' }, { id: 'hip', label: 'Cadera' },
  { id: 'knee', label: 'Rodilla' }, { id: 'ankle', label: 'Tobillo o pie' },
] as const;
export type PainZone = (typeof PAIN_ZONES)[number]['id'];
export const PAIN_LEVELS = [{ id: 1, label: 'Leve' }, { id: 2, label: 'Moderado' }, { id: 3, label: 'Fuerte' }] as const;
export type PainLevel = 1 | 2 | 3;
export type PainSide = 'left' | 'right' | 'both' | null;
export const SIDED: ReadonlySet<PainZone> = new Set(['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']);

export const CONDITIONS = [
  { id: 'sciatica', label: 'Ciática' }, { id: 'herniated_disc', label: 'Hernia de disco' }, { id: 'scoliosis', label: 'Escoliosis' },
  { id: 'arthritis', label: 'Artritis o artrosis' }, { id: 'recent_surgery', label: 'Cirugía reciente (menos de 6 meses)' },
  { id: 'hypertension', label: 'Presión alta' }, { id: 'diabetes', label: 'Diabetes' }, { id: 'asthma', label: 'Asma' },
  { id: 'heart_condition', label: 'Condición del corazón' }, { id: 'pregnancy', label: 'Embarazo' }, { id: 'postpartum', label: 'Posparto (menos de 6 meses)' },
  { id: 'osteoporosis', label: 'Osteoporosis' },
] as const;
export type ConditionId = (typeof CONDITIONS)[number]['id'];

export type HealthPain = { zone: PainZone; side: PainSide; level: PainLevel };
export type HealthAnswers = {
  parq: Partial<Record<ParqId, boolean>>;
  pains: HealthPain[];
  conditions: ConditionId[];
  disability: string | null;
  /** ¿Su médico le autorizó entrenar? Solo se pregunta si contestó "sí" en el PAR-Q. */
  medicalClearance: 'yes' | 'no' | null;
  notes: string | null;
};
export type HealthProfile = { answers: HealthAnswers; birthDate: string | null; updatedAt: string | null };

export const EMPTY_HEALTH: HealthAnswers = { parq: {}, pains: [], conditions: [], disability: null, medicalClearance: null, notes: null };

export const parqPositive = (a: Pick<HealthAnswers, 'parq'>) => PARQ.some((q) => a.parq[q.id] === true);
export const parqComplete = (a: Pick<HealthAnswers, 'parq'>) => PARQ.every((q) => typeof a.parq[q.id] === 'boolean');

const ZONE = Object.fromEntries(PAIN_ZONES.map((z) => [z.id, z.label])) as Record<PainZone, string>;
const COND = Object.fromEntries(CONDITIONS.map((c) => [c.id, c.label])) as Record<ConditionId, string>;
const LEVEL = { 1: 'leve', 2: 'moderado', 3: 'fuerte' } as const;
const SIDE = { left: 'izquierda', right: 'derecha', both: 'ambos lados' } as const;

/** "Rodilla derecha · moderado" */
export const painLabel = (p: HealthPain) => `${ZONE[p.zone]}${p.side ? ` ${p.zone === 'shoulder' || p.zone === 'elbow' || p.zone === 'wrist' || p.zone === 'ankle' ? (p.side === 'left' ? 'izquierdo' : p.side === 'right' ? 'derecho' : 'ambos lados') : SIDE[p.side]}` : ''} · ${LEVEL[p.level]}`;
export const conditionLabel = (c: ConditionId) => COND[c];

// Precauciones generales por zona o condición: orientación para el coach, no indicaciones médicas.
const ZONE_HINT: Partial<Record<PainZone, string>> = {
  lower_back: 'Cuida la carga en la columna y la flexión con peso (sentadilla con barra, peso muerto, remo inclinado).',
  upper_back: 'Cuida la carga sobre los hombros y la columna torácica.',
  neck: 'Evita carga directa sobre el cuello (barra en la espalda alta, encogimientos pesados).',
  shoulder: 'Cuida el press por encima de la cabeza, los fondos y las aperturas con rango amplio.',
  elbow: 'Cuida extensiones de tríceps pesadas y agarres que fuercen el codo.',
  wrist: 'Usa agarres neutros y evita apoyos con la muñeca doblada.',
  hip: 'Cuida la flexión profunda de cadera y las cargas asimétricas.',
  knee: 'Cuida la flexión profunda con carga, los saltos y el impacto.',
  ankle: 'Evita impacto y saltos; prefiere máquinas y bicicleta.',
};
const CONDITION_HINT: Partial<Record<ConditionId, string>> = {
  sciatica: 'Evita la flexión con carga y el impacto; prefiere máquinas con espalda apoyada.',
  herniated_disc: 'Evita la carga axial y la flexión con peso; prioriza estabilidad del core.',
  hypertension: 'Evita aguantar la respiración (Valsalva) y los esfuerzos máximos.',
  heart_condition: 'Intensidad moderada y progresiva; necesita autorización médica.',
  pregnancy: 'Sin ejercicios boca abajo ni impacto; evita aguantar la respiración. Con autorización médica.',
  postpartum: 'Progresión gradual del abdomen y el piso pélvico.',
  recent_surgery: 'Confirma con su médico qué movimientos están permitidos.',
  osteoporosis: 'Evita la flexión de columna con carga y el impacto alto.',
  diabetes: 'Que traiga algo dulce y cuide entrenar en ayunas.',
  asthma: 'Calentamiento progresivo; que tenga su inhalador a la mano.',
};

export type HealthAlert = { level: 'red' | 'amber' | 'info'; title: string; hint: string | null };

/** Alertas para la tarjeta del coach, de la más importante a la menos. */
export function healthAlerts(a: HealthAnswers): HealthAlert[] {
  const out: HealthAlert[] = [];
  if (parqPositive(a)) {
    const yes = PARQ.filter((q) => a.parq[q.id]).length;
    out.push({
      level: a.medicalClearance === 'yes' ? 'amber' : 'red',
      title: a.medicalClearance === 'yes' ? `Contestó "sí" en ${yes} pregunta(s) del PAR-Q · tiene autorización médica` : `Contestó "sí" en ${yes} pregunta(s) del PAR-Q · sin autorización médica`,
      hint: a.medicalClearance === 'yes' ? null : 'Pídele una autorización de su médico antes de subir la intensidad.',
    });
  }
  for (const c of a.conditions) out.push({ level: c === 'heart_condition' || c === 'pregnancy' ? 'red' : 'amber', title: COND[c], hint: CONDITION_HINT[c] ?? null });
  for (const p of [...a.pains].sort((x, y) => y.level - x.level)) out.push({ level: p.level === 3 ? 'red' : 'amber', title: `Dolor: ${painLabel(p)}`, hint: ZONE_HINT[p.zone] ?? null });
  if (a.disability) out.push({ level: 'info', title: `Discapacidad o movilidad: ${a.disability}`, hint: null });
  return out;
}

/** Edad cumplida a una fecha (YYYY-MM-DD). */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** "15/03/1998" → "1998-03-15" (o null si no es una fecha válida entre 10 y 100 años). */
export function parseBirthDate(text: string, today: string): string | null {
  const m = /^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})\s*$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const age = ageOn(iso, today);
  return age >= 10 && age <= 100 ? iso : null;
}
export const formatBirthDate = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
