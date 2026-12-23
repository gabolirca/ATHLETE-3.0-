import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { isDismissed, planMoment, rememberClaim, takeClaim, trialDaysLeft } from './planMoment';
import { FREE } from './fullVersion';

const mockPush = jest.fn();
let mockFocus: Array<() => void> = [];
jest.mock('expo-router', () => {
  const R = require('react');
  return { router: { push: jest.fn() }, useRouter: () => ({ push: mockPush }),
    useFocusEffect: (cb: () => void | (() => void)) => { mockFocus = [() => { cb(); }]; R.useEffect(cb, [cb]); } };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockStore: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore[k] ?? null, setItemAsync: async (k: string, v: string) => { mockStore[k] = v; }, deleteItemAsync: async () => undefined,
}));
let mockAuth: unknown = { status: 'signed_out' };
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ available: true, auth: mockAuth }) }));
const mockCall = jest.fn();
jest.mock('@/account/rpc', () => ({ call: (...a: unknown[]) => mockCall(...a) }));
let mockOnboarded = true;
jest.mock('@/settings/devicePrefs', () => ({ getOnboardingDone: async () => mockOnboarded }));

import { PlanCard } from './PlanCard';

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY - 1000).toISOString();
const user = { status: 'signed_in', user: { id: 'u-1', email: 'a@b.c' } };
const refocus = () => act(async () => { mockFocus.forEach((f) => f()); });

beforeEach(() => {
  Object.keys(mockStore).forEach((k) => delete mockStore[k]);
  mockAuth = { status: 'signed_out' }; mockOnboarded = true; mockPush.mockClear(); mockCall.mockReset(); takeClaim();
  mockCall.mockImplementation(async (fn: string) => (fn === 'start_trial' ? { full: true, source: 'trial', expiresAt: inDays(7), trialUsed: true } : FREE));
});

test('momento del plan: a un socio de gimnasio no se le ofrece nada', () => {
  expect(planMoment({ ...FREE, signedIn: false })).toBe('guest');
  expect(planMoment({ ...FREE, signedIn: true })).toBe('free');
  expect(planMoment({ ...FREE, trialUsed: true, signedIn: true })).toBe('ended');
  expect(planMoment({ full: true, source: 'trial', expiresAt: inDays(3), trialUsed: true, signedIn: true })).toBe('trial');
  expect(planMoment({ full: true, source: 'gym_membership', expiresAt: null, trialUsed: false, signedIn: true })).toBe('none');
  expect(trialDaysLeft(inDays(7))).toBe(7);
  expect(trialDaysLeft(inDays(-1))).toBe(0);
});

test('"Ahora no" regresa a los 7 días; el fin de la prueba no', () => {
  const at = String(Date.now() - 8 * DAY);
  expect(isDismissed('free', at)).toBe(false);
  expect(isDismissed('ended', at)).toBe(true);
  expect(isDismissed('guest', String(Date.now()))).toBe(true);
});

test('sin sesión: tarjeta al entrar, aviso grande hasta que regresa a Inicio, y una sola vez', async () => {
  const ui = await render(<PlanCard/>);
  await waitFor(() => expect(ui.getByText('Reclama 7 días gratis')).toBeTruthy());
  expect(ui.queryByText('Reclama tu prueba gratis')).toBeNull();
  await refocus();
  await waitFor(() => expect(ui.getByText('Reclama tu prueba gratis')).toBeTruthy());
  await fireEvent.press(ui.getByText('Seguir sin cuenta'));
  await refocus();
  expect(ui.queryByText('Reclama tu prueba gratis')).toBeNull();
  await fireEvent.press(ui.getByText('Crear cuenta o entrar'));
  expect(mockPush).toHaveBeenCalledWith('/account/login');
});

test('no interrumpe la bienvenida ni un entrenamiento', async () => {
  mockOnboarded = false;
  const a = await render(<PlanCard/>);
  await refocus(); await refocus();
  expect(a.queryByText('Reclama tu prueba gratis')).toBeNull();
  await a.unmount(); mockOnboarded = true;
  const b = await render(<PlanCard quiet/>);
  await refocus(); await refocus();
  expect(b.queryByText('Reclama tu prueba gratis')).toBeNull();
});

test('con cuenta nueva: plan gratuito activo y reclama su prueba', async () => {
  mockAuth = user;
  const ui = await render(<PlanCard/>);
  await waitFor(() => expect(ui.getByText('Tu plan gratuito está activo')).toBeTruthy());
  await fireEvent.press(ui.getByText('Reclamar mis 7 días'));
  await waitFor(() => expect(ui.getByText('Te quedan 7 días de prueba')).toBeTruthy());
});

test('reclamó sin sesión y luego entró: se activa sola, una vez', async () => {
  rememberClaim(); mockAuth = user;
  const ui = await render(<PlanCard/>);
  await waitFor(() => expect(ui.getByText('Te quedan 7 días de prueba')).toBeTruthy());
  expect(mockCall.mock.calls.filter((c) => c[0] === 'start_trial')).toHaveLength(1);
});

test('socio de gimnasio que reclamó antes de entrar: no gasta su prueba', async () => {
  rememberClaim(); mockAuth = user;
  mockCall.mockResolvedValue({ full: true, source: 'gym_membership', expiresAt: null, trialUsed: false });
  const ui = await render(<PlanCard/>);
  await refocus();
  expect(ui.toJSON()).toBeNull();
  expect(mockCall.mock.calls.some((c) => c[0] === 'start_trial')).toBe(false);
});
