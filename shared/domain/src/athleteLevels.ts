/**
 * Niveles de ATHLETE por días entrenados EN TOTAL (no seguidos): descansar o enfermarse no los baja. Del Mortal al Olímpico.
 * Distinto de la racha, que premia no fallar. Los nombres son rangos, no dioses: los dioses quedan para el tipo de cuerpo.
 */
export const ATHLETE_LEVELS = [
  { id: 'mortal', name: 'Mortal', at: 0, color: null, phrase: 'Todo héroe empieza aquí.' },
  { id: 'spartan', name: 'Espartano', at: 30, color: '#D0603A', phrase: 'Disciplina antes que ganas.' },
  { id: 'hero', name: 'Héroe', at: 60, color: '#C8963F', phrase: 'Tu constancia ya cuenta una historia.' },
  { id: 'demigod', name: 'Semidiós', at: 90, color: '#9B7BFF', phrase: 'Mitad humano, mitad costumbre.' },
  { id: 'titan', name: 'Titán', at: 120, color: '#3CC8E6', phrase: 'Ya cargas el mundo.' },
  { id: 'olympian', name: 'Olímpico', at: 180, color: '#FFD447', phrase: 'Bienvenido al Olimpo.' },
] as const;
export type AthleteLevel = (typeof ATHLETE_LEVELS)[number];
export type AthleteLevelStatus = {
  level: AthleteLevel; index: number; next: AthleteLevel | null;
  /** Días entrenados que faltan para el siguiente nivel (0 en el último). */
  toNext: number;
  /** Avance dentro del nivel actual, de 0 a 1 (1 en el último). */
  progress: number;
};

export function athleteLevel(trainedDays: number): AthleteLevelStatus {
  const days = Math.max(0, Math.floor(trainedDays || 0));
  let index = 0;
  ATHLETE_LEVELS.forEach((l, i) => { if (days >= l.at) index = i; });
  const level = ATHLETE_LEVELS[index]!;
  const next = ATHLETE_LEVELS[index + 1] ?? null;
  return { level, index, next, toNext: next ? next.at - days : 0, progress: next ? (days - level.at) / (next.at - level.at) : 1 };
}

/** ¿Subió de nivel desde la última vez que lo vio? La primera vez (null) solo se guarda, no se festeja. */
export const leveledUp = (seenIndex: number | null, now: number) => seenIndex !== null && now > seenIndex;
