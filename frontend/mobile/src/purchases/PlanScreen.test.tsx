import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useRouter: () => ({ push: mockPush, canGoBack: () => true, back: jest.fn(), replace: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/greek/GreekFigure', () => ({ GreekFigure: () => null }));
jest.mock('@/components/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));
const mockRefresh = jest.fn();
let mockPlan: Record<string, unknown> = {};
jest.mock('@/plan/fullVersion', () => ({ ...jest.requireActual('@/plan/fullVersion'), useFullVersion: () => mockPlan }));
const mockP = { available: true, loadStore: jest.fn(), buy: jest.fn(), confirm: jest.fn(), restore: jest.fn() };
jest.mock('@/purchases/purchases', () => ({
  purchasesAvailable: () => mockP.available, isTestStore: () => true, manage: jest.fn(),
  loadStore: (...a: unknown[]) => mockP.loadStore(...a), buy: (...a: unknown[]) => mockP.buy(...a),
  confirmWithServer: () => mockP.confirm(), restore: (...a: unknown[]) => mockP.restore(...a),
}));

import PlanScreen from '../../app/plan';

const free = { full: false, tier: 'free', source: null, expiresAt: null, trialUsed: true, loading: false, signedIn: true, uid: 'u-1', refresh: mockRefresh, startTrial: jest.fn() };
const offers = [
  { tier: 'pro', period: 'month', price: '$84.00', amount: 84, perMonth: '$84.00', pkg: {} }, { tier: 'pro', period: 'year', price: '$1,000.00', amount: 1000, perMonth: '$83.33', pkg: {} },
  { tier: 'olimpico', period: 'month', price: '$179.00', amount: 179, perMonth: '$179.00', pkg: {} }, { tier: 'olimpico', period: 'year', price: '$1,800.00', amount: 1800, perMonth: '$150.00', pkg: {} },
];
beforeEach(() => { mockPlan = free; mockP.available = true; mockP.loadStore.mockResolvedValue({ offers, owned: null }); mockP.confirm.mockResolvedValue('pro'); mockP.buy.mockResolvedValue(true); mockRefresh.mockResolvedValue(null); });

test('compra el plan y periodo elegidos y avisa cuando el servidor lo activa', async () => {
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText(/\$84\.00/)).toBeTruthy());
  await fireEvent.press(v.getByText('Anual'));
  await fireEvent.press(v.getByText('Suscribirme a Pro'));
  await waitFor(() => expect(v.getByText('¡Listo! Tu plan Pro está activo.')).toBeTruthy());
  expect(mockP.buy).toHaveBeenCalledWith('u-1', offers[1]); expect(mockRefresh).toHaveBeenCalled();
});
test('si cierra la ventana de pago no pasa nada; si el servidor tarda, lo dice sin afirmar que está activo', async () => {
  mockP.buy.mockResolvedValueOnce(false);
  const v = await render(<PlanScreen/>);
  await fireEvent.press(v.getByText('Olímpico'));
  await waitFor(() => expect(v.getByText('Suscribirme a Olímpico')).toBeTruthy());
  await fireEvent.press(v.getByText('Suscribirme a Olímpico'));
  expect(mockP.confirm).not.toHaveBeenCalled();
  mockP.confirm.mockResolvedValueOnce(null);
  await fireEvent.press(v.getByText('Suscribirme a Olímpico'));
  await waitFor(() => expect(v.getByText(/se activa en unos minutos/)).toBeTruthy());
});
test('quien ya paga Pro abre en Olímpico y solo puede subir; quien paga Olímpico no ve compras', async () => {
  mockPlan = { ...free, full: true, tier: 'pro', source: 'store_subscription' };
  mockP.loadStore.mockResolvedValue({ offers, owned: 'pro' });
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText('Cambiar a Olímpico')).toBeTruthy());
  await fireEvent.press(v.getByText('Pro'));
  expect(v.queryByText(/Suscribirme|Cambiar a/)).toBeNull(); expect(v.getByText('TU PLAN')).toBeTruthy();
  mockPlan = { ...free, full: true, tier: 'olimpico', source: 'store_subscription' };
  mockP.loadStore.mockResolvedValue({ offers, owned: 'olimpico' });
  const o = await render(<PlanScreen/>);
  await waitFor(() => expect(o.getByText(/179\.00/)).toBeTruthy());
  expect(o.queryByText(/Suscribirme|Cambiar a/)).toBeNull(); expect(mockP.confirm).not.toHaveBeenCalled();
});
test('si ya pagó y el servidor no lo tenía, lo revisa solo una vez al abrir', async () => {
  mockP.loadStore.mockResolvedValue({ offers, owned: 'pro' }); mockP.confirm.mockResolvedValue(null);
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText(/se activa en unos minutos/)).toBeTruthy());
  expect(mockP.confirm).toHaveBeenCalledTimes(1);
});
test('solo presume el ahorro anual cuando de verdad existe', async () => {
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText(/84\.00/)).toBeTruthy());
  expect(v.queryByText(/−/)).toBeNull();
  await fireEvent.press(v.getByText('Olímpico'));
  expect(v.getByText('−16 %')).toBeTruthy();
});
test('al socio de un gimnasio y a una versión sin compras no se les ofrece pagar', async () => {
  mockPlan = { ...free, full: true, tier: 'olimpico', source: 'gym_membership' };
  const g = await render(<PlanScreen/>);
  expect(g.queryByText(/Suscribirme|Restaurar/)).toBeNull(); expect(mockP.loadStore).not.toHaveBeenCalled();
  mockPlan = free; mockP.available = false;
  const v = await render(<PlanScreen/>);
  expect(v.queryByText(/Suscribirme|Restaurar/)).toBeNull(); expect(v.getByText(/Todavía no puedes suscribirte/)).toBeTruthy();
});
