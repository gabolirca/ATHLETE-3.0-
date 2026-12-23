import type { Exercise } from '@/data/trainingTypes';
import { freeAlternatives } from './busyMachine';
import { pendingSwaps, withSwap } from './exerciseSwaps';

jest.mock('expo-secure-store', () => ({}));
const smith = { id: 'smith', name: 'Sentadilla en Smith' }; const goblet = { id: 'goblet', name: 'Sentadilla goblet' }; const hack = { id: 'hack', name: 'Hack squat' };
const ex = (id: string, name: string, equipment: string[]): Exercise => ({
  id, name, muscleGroup: 'Pierna', equipment: equipment.join(', ') || null, origin: 'sample', equipmentList: equipment, movementPattern: 'squat', modality: 'strength', muscleRoles: { primary: [], secondary: [] },
});

test('sin la máquina: primero las variantes con peso libre', () => {
  const all = [ex('smith', smith.name, ['Máquina Smith']), ex('hack', hack.name, ['Máquina hack']), ex('goblet', goblet.name, ['Mancuerna']), ex('air', 'Sentadilla al aire', [])];
  expect(freeAlternatives(all[0], all).map((e) => e.id)).toEqual(['air', 'goblet', 'hack']);
});

test('los cambios guardados no forman cadenas ni vueltas', () => {
  const one = withSwap({}, smith, goblet);
  expect(one).toEqual({ smith: { to: 'goblet', fromName: smith.name, toName: goblet.name } });
  expect(withSwap(one, goblet, hack)).toEqual({ smith: { to: 'hack', fromName: smith.name, toName: hack.name }, goblet: { to: 'hack', fromName: goblet.name, toName: hack.name } });
  expect(withSwap(one, goblet, smith)).toEqual({ goblet: { to: 'smith', fromName: goblet.name, toName: smith.name } });
});

test('solo se cambia lo que no tiene series y sin repetir un ejercicio que ya está', () => {
  const swaps = withSwap({}, smith, goblet);
  const item = (id: string, exerciseId: string, reps: number | null) => ({ id, exerciseId, exerciseName: exerciseId, sets: [{ reps }] });
  expect(pendingSwaps([item('1', 'smith', null)], swaps).map((x) => x.sessionExerciseId)).toEqual(['1']);
  expect(pendingSwaps([item('1', 'smith', 8)], swaps)).toEqual([]);
  expect(pendingSwaps([item('1', 'smith', null), item('2', 'goblet', null)], swaps)).toEqual([]);
});
