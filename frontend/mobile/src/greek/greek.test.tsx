import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { GODS, godById } from '@athlete/domain';
import { figureSvg, godBody } from './figure';
import { cleanName, duelCard, duelScore, firstName, latestMeasures, myFigure, parsePrefs, rivalColor, type GreekPrefs } from './greek';
import { cleanDuelCode } from './duelApi';
import type { BodyMeasurement } from '@/data/trainingTypes';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: () => null, getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); }, deleteItemAsync: async (k: string) => { mockStore.delete(k); },
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => { const R = require('react'); return { useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }), useFocusEffect: (cb: () => void) => R.useEffect(cb, [cb]) }; });
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
let mockAuth: string = 'signed_in';
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ auth: { status: mockAuth } }) }));
const mockCall = jest.fn();
jest.mock('@/account/rpc', () => ({ call: (...a: unknown[]) => mockCall(...a) }));
let mockList: BodyMeasurement[] = [];
const mockRepo = {
  listBodyMeasurements: jest.fn(async () => mockList), getAthleteProfile: jest.fn(async () => ({ displayName: 'Gabo Lira', heightCm: 175 })),
  getStreak: jest.fn(async () => ({ days: { current: 21 }, totalDays: 96 })), saveHeight: jest.fn(async () => undefined),
  addBodyMeasurement: jest.fn(async (m: { type: BodyMeasurement['type']; value: number; measuredAt: string }) => { mockList = [{ id: m.type, unit: 'cm', localVersion: null, serverVersion: null, syncStatus: 'pending', ...m }, ...mockList]; return m.type; }),
};
jest.mock('@/data/MobileTrainingContext', () => ({ useTrainingRepository: () => mockRepo }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn().mockResolvedValue('file:///x.png') }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn().mockResolvedValue(true), shareAsync: jest.fn() }));

import GreekScreen from '../../app/greek/index';
import DuelScreen from '../../app/greek/duel';

const prefs: GreekPrefs = { adult: true, sex: 'm', goal: null, color: 'gold', name: 'Gabo' };
const [height, shoulders, chest, waist, hips, arm, thigh, calf] = godById('poseidon').body;
const m = { height, shoulders, chest, waist, hips, arm, thigh, calf };
beforeEach(() => { mockStore.clear(); mockList = []; mockAuth = 'signed_in'; jest.clearAllMocks(); mockCall.mockResolvedValue(null); });

test('el dibujo es válido para cualquier dios, cuerpo y color', () => {
  for (const g of GODS) for (const sex of ['m', 'f'] as const) {
    const xml = figureSvg({ god: g.id, color: 'fire', body: { sex, shape: godBody(sex === 'm' ? 'eros' : 'atenea').shape }, ghost: godBody(g.id) });
    expect(xml).not.toMatch(/NaN|undefined|Infinity/); expect(xml.match(/<g /g)?.length ?? 0).toBe(xml.match(/<\/g>/g)?.length ?? 0);
  }
});
test('figura propia: medidas más recientes, dios parecido y tarjeta sin centímetros', () => {
  const list = [{ type: 'waist_cm', value: 80 }, { type: 'waist_cm', value: 95 }] as BodyMeasurement[];
  expect(latestMeasures(list, 175)).toMatchObject({ height: 175, waist: 80, arm: null });
  expect(myFigure({ ...m, arm: null }, prefs)).toBeNull();
  const f = myFigure(m, prefs)!;
  expect(f).toMatchObject({ closest: 'poseidon', god: 'poseidon', next: null });
  expect(myFigure(m, { ...prefs, goal: 'hercules' })!.next?.part).toBe('arm');
  const card = duelCard(prefs, f, { days: 96, streak: 21 });
  expect(Object.keys(card).sort()).toEqual(['color', 'days', 'god', 'name', 'parts', 'sex', 'shape', 'streak']);
});
test('marcador del duelo: un punto por renglón; los empates no suman', () => {
  const a = duelCard(prefs, myFigure(m, prefs)!, { days: 96, streak: 21 }); const parts = { shoulders: .5, chest: 1, arm: 1, thigh: .4 };
  expect(duelScore(a, { ...a, days: 131, parts })).toMatchObject({ me: 2, rival: 1, winner: 'me', rows: { arm: { winner: null }, days: { winner: 'rival' } } });
  expect(duelScore(a, a)).toMatchObject({ me: 0, rival: 0, winner: null });
});
test('preferencias y textos se limpian', () => {
  expect(parsePrefs('no json')).toBeNull(); expect(parsePrefs('{"sex":"m"}')).toBeNull();
  expect(parsePrefs('{"adult":true,"sex":"f","goal":"zeus","color":"x"}')).toEqual({ adult: true, sex: 'f', goal: null, color: 'gold', name: '' });
  expect(firstName('José Gabriel Lira')).toBe('José'); expect(cleanName('<b>Nombre muy largo')).toBe('bNombre muy la');
  expect(cleanDuelCode('k7p-4qx9')).toBe('K7P4QX'); expect(rivalColor('gold', 'gold')).toBe('blue'); expect(rivalColor('blue', 'blue')).toBe('gold');
});
test('primera vez: pide las medidas y ser mayor de 18; luego muestra la figura', async () => {
  const screen = await render(<GreekScreen/>);
  await waitFor(() => screen.getByText('Empezar')); await fireEvent.press(screen.getByText('Empezar'));
  await fireEvent.press(screen.getByLabelText('Cuerpo: Hombre'));
  await fireEvent.press(screen.getByText('Crear mi figura')); expect(screen.getByText('Esta función es para mayores de 18 años.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Tengo 18 años o más'));
  await fireEvent.press(screen.getByText('Crear mi figura')); expect(screen.getByText('Falta hombros.')).toBeTruthy();
  for (const [label, v] of [['Hombros', '132'], ['Pecho', '112'], ['Cintura', '80'], ['Brazo', '38,0'], ['Muslo', '59']]) await fireEvent.changeText(screen.getByLabelText(`${label} (cm)`), v);
  await fireEvent.press(screen.getByText('Crear mi figura'));
  await waitFor(() => screen.getByText(/se parece a la de Poseidón/));
  expect(mockRepo.addBodyMeasurement).toHaveBeenCalledTimes(5); expect(mockRepo.saveHeight).not.toHaveBeenCalled();
  expect(screen.getByText('Gabo')).toBeTruthy(); expect(screen.queryByText(/132/)).toBeNull();
});
test('duelo: crea el código y, al aceptarlo, muestra a los dos', async () => {
  mockStore.set('athlete3.greek.v1', JSON.stringify(prefs));
  mockList = ([['shoulders_cm', 132], ['chest_cm', 112], ['waist_cm', 80], ['arm_cm', 38], ['thigh_cm', 59]] as const).map(([type, value]) => ({ id: type, type, value, unit: 'cm', measuredAt: 'x', localVersion: null, serverVersion: null, syncStatus: 'synced' }));
  const me = duelCard(prefs, myFigure(m, prefs)!, { days: 96, streak: 21 });
  const open = { code: 'K7P4QX', expiresAt: 'x', mine: true, me, rival: null };
  mockCall.mockImplementation(async (fn: string) => (fn === 'create_duel' ? open : fn === 'my_duel' ? null : null));
  const screen = await render(<DuelScreen/>);
  await waitFor(() => screen.getByText('Crear código'));
  mockCall.mockImplementation(async (fn: string) => (fn === 'create_duel' ? open : fn === 'my_duel' ? { ...open, rival: { ...me, name: 'Ana', god: 'atenea', sex: 'f', days: 131 } } : null));
  await fireEvent.press(screen.getByText('Crear código'));
  await waitFor(() => screen.getByText('Va ganando'));
  expect(screen.getByText('Atenea · Titán')).toBeTruthy(); expect(screen.getByLabelText('Ana va ganando 1 a 0')).toBeTruthy(); expect(screen.getByText('Gabo, ¿te vas a dejar?')).toBeTruthy(); expect(screen.getByText('Compartir imagen')).toBeTruthy();
});
test('duelo sin sesión: pide entrar', async () => {
  mockAuth = 'signed_out'; const screen = await render(<DuelScreen/>);
  expect(screen.getByText('Iniciar sesión')).toBeTruthy(); expect(mockCall).not.toHaveBeenCalled();
});
