import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { Exercise, SessionExercise } from '@/data/trainingTypes';

const ex = (id: string, name: string, tier: 'free' | 'pro') => ({ id, name, tier, muscleGroup: 'Espalda', muscles: ['Espalda'], equipment: 'Polea', equipmentList: ['Polea'], movementPattern: 'vertical_pull', mechanics: 'compound', isCustom: false, modality: 'strength' }) as unknown as Exercise;
const mockRepo = { searchExercises: jest.fn() };
jest.mock('@/data/MobileTrainingContext', () => ({ useTrainingRepository: () => mockRepo }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
import { ExercisePicker } from '@/components/ExercisePicker';
import { BusyMachineSheet } from './BusyMachineSheet';

beforeEach(() => mockRepo.searchExercises.mockResolvedValue([ex('1', 'Jalón al pecho', 'free'), ex('2', 'Jalón a una mano', 'pro'), ex('3', 'Jalón agarre cerrado', 'pro')]));

test('sesión libre en el plan gratuito: lo de paga avisa y no se agrega; lo gratis sí', async () => {
  const onSelect = jest.fn(); const onLocked = jest.fn();
  const ui = await render(<ExercisePicker lockFull onSelect={onSelect} onLocked={onLocked}/>);
  await waitFor(() => expect(ui.getByText('Jalón a una mano')).toBeTruthy());
  await fireEvent.press(ui.getByText('Jalón a una mano'));
  expect(onLocked).toHaveBeenCalledWith(expect.objectContaining({ id: '2' })); expect(onSelect).not.toHaveBeenCalled();
  await fireEvent.press(ui.getByText('Jalón al pecho'));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
});

test('máquina ocupada: la variante de paga no entra por ahí en el plan gratuito', async () => {
  const onPick = jest.fn().mockResolvedValue(undefined); const onLocked = jest.fn();
  const current = { id: 's1', exerciseId: '1', exerciseName: 'Jalón al pecho' } as unknown as SessionExercise;
  const ui = await render(<BusyMachineSheet lockFull onLocked={onLocked} exercise={current} onClose={jest.fn()} onPick={onPick} replaces={null}/>);
  await fireEvent.changeText(ui.getByLabelText('Buscar otra'), 'una mano');
  await waitFor(() => expect(ui.getAllByLabelText('Cambiar por Jalón a una mano').length).toBeGreaterThan(0));
  await fireEvent.press(ui.getAllByLabelText('Cambiar por Jalón a una mano')[0]!);
  expect(onLocked).toHaveBeenCalled(); expect(onPick).not.toHaveBeenCalled();
});
