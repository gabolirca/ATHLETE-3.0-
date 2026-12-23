import { describe, expect, it } from 'vitest';
import { athleteLevel, leveledUp } from './athleteLevels';

describe('niveles por días entrenados', () => {
  it('sube en 30, 60, 90, 120 y 180 días', () => {
    expect(athleteLevel(0)).toMatchObject({ level: { name: 'Mortal' }, next: { name: 'Espartano' }, toNext: 30, progress: 0 });
    expect(athleteLevel(29)).toMatchObject({ level: { name: 'Mortal' }, toNext: 1 });
    expect(athleteLevel(30).level.name).toBe('Espartano');
    expect(athleteLevel(75)).toMatchObject({ level: { name: 'Héroe' }, progress: 0.5 });
    expect(athleteLevel(150)).toMatchObject({ level: { name: 'Titán' }, toNext: 30, progress: 0.5 });
    expect(athleteLevel(400)).toMatchObject({ level: { name: 'Olímpico' }, next: null, toNext: 0, progress: 1 });
    expect(athleteLevel(Number.NaN).level.name).toBe('Mortal');
  });
  it('festeja solo al subir', () => {
    expect(leveledUp(null, 2)).toBe(false);
    expect(leveledUp(1, 2)).toBe(true);
    expect(leveledUp(2, 2)).toBe(false);
  });
});
