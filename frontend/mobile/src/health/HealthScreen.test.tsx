import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
const mockMine = jest.fn();
const mockSave = jest.fn();
jest.mock('@react-native-community/datetimepicker', () => require('@/test/datePickerMock'));
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useFocusEffect: () => undefined }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ auth: { status: 'signed_in', user: { id: 'u1' } } }) }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => undefined }));
jest.mock('@/health/healthApi', () => ({ healthApi: { mine: (...a: unknown[]) => mockMine(...a), save: (...a: unknown[]) => mockSave(...a) } }));

import HealthScreen from '../../app/health';
import { PARQ } from '@athlete/domain';

test('ficha de salud: tarjetas del PAR-Q, autorización si hay un "sí", dolor en el dibujo del cuerpo y fecha', async () => {
  mockMine.mockResolvedValue(null);
  mockSave.mockResolvedValue({});
  const screen = await render(<HealthScreen/>);
  await waitFor(() => expect(screen.getByText('Salud y lesiones')).toBeTruthy());
  await fireEvent.press(screen.getByText('Guardar'));
  expect(screen.getByText('En el paso 1, marca los que te aplican o toca «Ninguno me aplica».')).toBeTruthy();

  // Tocar una tarjeta = "sí" a esa pregunta; las demás quedan en "no".
  await fireEvent.press(screen.getByLabelText(PARQ.find((q) => q.id === 'bone_joint')!.text));
  expect(screen.getByText('¿Tu médico te autorizó a entrenar?')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Autorización médica: No'));
  await fireEvent.press(screen.getByLabelText('Rodilla derecha'));
  await fireEvent.press(screen.getByLabelText('Moderado'));
  await fireEvent.press(screen.getByLabelText('Ciática'));
  await fireEvent.press(screen.getByText('Agregar fecha de nacimiento y notas'));
  await fireEvent.press(screen.getByLabelText('Elegir fecha de nacimiento'));
  await fireEvent.press(screen.getByText('elegir 15/03/1998'));
  await fireEvent.press(screen.getByText('Listo'));
  await fireEvent.press(screen.getByText('Guardar'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  const [answers, birth] = mockSave.mock.calls[0]!;
  expect(birth).toBe('1998-03-15');
  expect(answers).toMatchObject({ parq: { bone_joint: true, heart: false, supervised: false }, medicalClearance: 'no', conditions: ['sciatica'], pains: [{ zone: 'knee', side: 'right', level: 2 }] });
  expect(screen.getByText('✓ Guardado.')).toBeTruthy();
});

test('"Ninguno me aplica" contesta "no" a las 7 y quita la autorización médica', async () => {
  mockMine.mockResolvedValue(null);
  mockSave.mockClear();
  mockSave.mockResolvedValue({});
  const screen = await render(<HealthScreen/>);
  await waitFor(() => expect(screen.getByText('Salud y lesiones')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText(PARQ[0]!.text));
  await fireEvent.press(screen.getByLabelText('Ninguno me aplica'));
  expect(screen.queryByText('¿Tu médico te autorizó a entrenar?')).toBeNull();
  await fireEvent.press(screen.getByText('Guardar'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  const [answers, birth] = mockSave.mock.calls[0]!;
  expect(birth).toBeNull();
  expect(Object.values(answers.parq)).toEqual(PARQ.map(() => false));
});
