import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { localDateOfDevice } from './mealForm';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
const today = localDateOfDevice(new Date());
const mockNutrition = {
  getPlan: jest.fn().mockResolvedValue(null),
  savePlan: jest.fn(),
  loadDay: jest.fn(),
  getMeal: jest.fn(),
  logMeal: jest.fn().mockResolvedValue({}),
  updateMeal: jest.fn(),
  deleteMeal: jest.fn(),
  getTarget: jest.fn().mockResolvedValue(null),
  setTarget: jest.fn().mockResolvedValue({}),
};

const mockPlan = { full: true, tier: 'olimpico', olimpico: true, loading: false, source: 'courtesy', expiresAt: null, trialUsed: false, signedIn: true, refresh: jest.fn(), startTrial: jest.fn() };
jest.mock('@/plan/fullVersion', () => ({ ...jest.requireActual('@/plan/fullVersion'), useFullVersion: () => mockPlan }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => mockRouter,
    useLocalSearchParams: () => ({}),
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock('@/nutrition/mobileNutrition', () => ({ useNutrition: () => mockNutrition }));

import NutritionScreen from '../../app/nutrition/index';
import NewMealScreen from '../../app/nutrition/new';

const meal = (over: Record<string, unknown>) => ({
  id: 'm1', userId: 'u', createdAt: '', updatedAt: '', deletedAt: null, revision: 1, consumedAt: new Date().toISOString(),
  timeZone: 'UTC', localDate: today, mealType: 'lunch', description: 'Pollo con arroz', energyKcal: 600, proteinG: 45, carbsG: 70, fatG: 15,
  source: 'manual', notes: null, ...over,
});

beforeEach(() => { jest.clearAllMocks(); mockNutrition.getTarget.mockResolvedValue(null); });

test('muestra el total del día, avisa si es un mínimo y agrupa por tipo', async () => {
  mockNutrition.loadDay.mockResolvedValue({
    meals: [meal({}), meal({ id: 'm2', mealType: 'snack', description: 'Manzana', energyKcal: null, proteinG: null, carbsG: null, fatG: null })],
    summary: { localDate: today, entryCount: 2, energyKcal: 600, proteinG: 45, carbsG: 70, fatG: 15, entriesMissingEnergy: 1 },
  });
  const screen = await render(<NutritionScreen />);
  await waitFor(() => expect(screen.getByText('Pollo con arroz')).toBeTruthy());
  expect(screen.getByText('600')).toBeTruthy();
  expect(screen.getByText('Al menos: 1 comida no tiene calorías.')).toBeTruthy();
  expect(screen.getByText('Comida')).toBeTruthy();
  expect(screen.getByText('Colación')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Editar Manzana'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/nutrition/[mealId]', params: { mealId: 'm2', date: today } });
});

test('día vacío: sin totales inventados; se puede ir al día anterior pero no al futuro', async () => {
  mockNutrition.loadDay.mockResolvedValue({ meals: [], summary: { localDate: today, entryCount: 0, energyKcal: null, proteinG: null, carbsG: null, fatG: null, entriesMissingEnergy: 0 } });
  const screen = await render(<NutritionScreen />);
  await waitFor(() => expect(screen.getByText('Aún no registras comidas hoy')).toBeTruthy());
  expect(screen.queryByText('TOTAL DEL DÍA')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Día siguiente'));
  expect(mockNutrition.loadDay).toHaveBeenLastCalledWith(today);
  await fireEvent.press(screen.getByLabelText('Día anterior'));
  await waitFor(() => expect(screen.getByText('Ayer')).toBeTruthy());
});

test('registrar comida: guarda lo escrito y sugiere kcal desde macros', async () => {
  const screen = await render(<NewMealScreen />);
  await fireEvent.changeText(screen.getByLabelText('¿Qué comiste?'), 'Huevos con frijoles');
  await fireEvent.changeText(screen.getByLabelText('Proteína (g)'), '20');
  await fireEvent.changeText(screen.getByLabelText('Carbos (g)'), '30');
  await fireEvent.changeText(screen.getByLabelText('Grasa (g)'), '10');
  await fireEvent.press(screen.getByText('Usar 290 kcal (calculado de tus macros)'));
  await fireEvent.press(screen.getByText('Guardar comida'));
  await waitFor(() => expect(mockNutrition.logMeal).toHaveBeenCalledTimes(1));
  expect(mockNutrition.logMeal.mock.calls[0][0]).toMatchObject({ description: 'Huevos con frijoles', energyKcal: 290, proteinG: 20, carbsG: 30, fatG: 10, source: 'manual' });
  expect(mockRouter.back).toHaveBeenCalled();
});

test('sin descripción no guarda', async () => {
  const screen = await render(<NewMealScreen />);
  await fireEvent.press(screen.getByText('Guardar comida'));
  await waitFor(() => expect(screen.getByText('Describe qué comiste.')).toBeTruthy());
  expect(mockNutrition.logMeal).not.toHaveBeenCalled();
});

test('pasada la medianoche ofrece guardar la cena en ayer', async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 7, 0, 30), doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'nextTick'] });
  try {
    const screen = await render(<NewMealScreen />);
    await fireEvent.changeText(screen.getByLabelText('¿Qué comiste?'), 'Pizza');
    await fireEvent.changeText(screen.getByLabelText('Hora (HH:MM, vacío = ahora)'), '21:45');
    await fireEvent.press(screen.getByText('Guardar comida'));
    await waitFor(() => expect(screen.getByText('Guardar en ayer a las 21:45')).toBeTruthy());
    await fireEvent.press(screen.getByText('Guardar en ayer a las 21:45'));
    await waitFor(() => expect(mockNutrition.logMeal).toHaveBeenCalledTimes(1));
    expect(new Date(mockNutrition.logMeal.mock.calls[0][0].consumedAt).getDate()).toBe(6);
  } finally {
    jest.useRealTimers();
  }
});

test('el calendario elige un día pasado y no deja elegir días futuros', async () => {
  mockNutrition.loadDay.mockResolvedValue({ meals: [], summary: { localDate: today, entryCount: 0, energyKcal: null, proteinG: null, carbsG: null, fatG: null, entriesMissingEnergy: 0 } });
  const screen = await render(<NutritionScreen />);
  await fireEvent.press(screen.getByLabelText('Elegir día en el calendario'));
  expect(screen.getByLabelText('Mes siguiente')).toBeDisabled(); // no hay meses futuros
  await fireEvent.press(screen.getByLabelText('Mes anterior'));
  const firstOfPrev = screen.getAllByRole('button').find((b) => /^\S+ 1 \S+/.test(String(b.props.accessibilityLabel ?? '')));
  expect(firstOfPrev).toBeTruthy();
  await fireEvent.press(firstOfPrev!);
  await waitFor(() => expect(mockNutrition.loadDay.mock.calls.at(-1)?.[0]).not.toBe(today));
});

test('versión gratis: Nutrición muestra el candado y lleva a la versión completa', async () => {
  mockPlan.full = false;
  try {
    const screen = await render(<NutritionScreen />);
    expect(screen.getByText('Lleva tu nutrición con Pro u Olímpico')).toBeTruthy();
    expect(screen.getByText('Probar 7 días gratis')).toBeTruthy();
  } finally { mockPlan.full = true; }
});

test('Pro: con 3 comidas del día ya no abre el registro ni la foto; Olímpico sí', async () => {
  const { Alert } = jest.requireActual('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const meal = (id: string) => ({ id, mealType: 'lunch', description: `Comida ${id}`, consumedAt: new Date().toISOString(), localDate: today, energyKcal: 100, proteinG: null, carbsG: null, fatG: null, source: 'manual' });
  mockNutrition.loadDay.mockResolvedValue({ meals: [meal('a'), meal('b'), meal('c')], summary: { localDate: today, entryCount: 3, energyKcal: 300, proteinG: null, carbsG: null, fatG: null, entriesMissingEnergy: 0 } });
  Object.assign(mockPlan, { tier: 'pro', olimpico: false });
  try {
    const screen = await render(<NutritionScreen />);
    await waitFor(() => expect(screen.getByText('3 de 3 este día')).toBeTruthy());
    mockRouter.push.mockClear();
    await fireEvent.press(screen.getByLabelText('Registrar a mano'));
    await fireEvent.press(screen.getByLabelText('Comida por foto'));
    expect(alert).toHaveBeenCalledTimes(2);
    expect(alert.mock.calls[0]![0]).toBe('Ya registraste 3 comidas');
    expect(mockRouter.push).not.toHaveBeenCalled();
    Object.assign(mockPlan, { tier: 'olimpico', olimpico: true });
    const top = await render(<NutritionScreen />);
    await waitFor(() => expect(top.getByText('Escríbela tú')).toBeTruthy());
    await fireEvent.press(top.getByLabelText('Registrar a mano'));
    expect(mockRouter.push).toHaveBeenCalled();
  } finally { Object.assign(mockPlan, { tier: 'olimpico', olimpico: true }); alert.mockRestore(); }
});
