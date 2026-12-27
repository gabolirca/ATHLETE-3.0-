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
import { yearlySaving } from '@/plan/planContent';

const own = (tier: string, period = 'month', more = {}) => ({ tier, period, endsAt: '2027-01-24T18:00:00Z', renews: true, next: null, ...more });
const free = { full: false, tier: 'free', source: null, expiresAt: null, trialUsed: true, loading: false, signedIn: true, uid: 'u-1', refresh: mockRefresh, startTrial: jest.fn() };
const offers = [
  { tier: 'pro', period: 'month', price: '$84.00', amount: 84, perMonth: '$84.00', pkg: {} }, { tier: 'pro', period: 'year', price: '$920.00', amount: 920, perMonth: '$76.67', pkg: {} },
  { tier: 'olimpico', period: 'month', price: '$179.00', amount: 179, perMonth: '$179.00', pkg: {} }, { tier: 'olimpico', period: 'year', price: '$1,800.00', amount: 1800, perMonth: '$150.00', pkg: {} },
];
beforeEach(() => { mockPlan = free; mockP.available = true; mockP.loadStore.mockResolvedValue({ offers, owned: null }); mockP.confirm.mockResolvedValue('pro'); mockP.buy.mockResolvedValue(true); mockRefresh.mockResolvedValue(null); });

test('compra el plan y periodo elegidos y avisa cuando el servidor lo activa', async () => {
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText(/\$84\.00/)).toBeTruthy());
  await fireEvent.press(v.getByText('Anual'));
  await fireEvent.press(v.getByText('Suscribirme a Pro'));
  await waitFor(() => expect(v.getByText('¡Listo! Tu plan Pro está activo.')).toBeTruthy());
  expect(mockP.buy).toHaveBeenCalledWith('u-1', offers[1], false); expect(mockRefresh).toHaveBeenCalled();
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
test('quien paga Pro abre en su plan, puede pasar a anual (después) o subir a Olímpico (al momento)', async () => {
  mockPlan = { ...free, full: true, tier: 'pro', source: 'store_subscription' };
  mockP.loadStore.mockResolvedValue({ offers, owned: own('pro') });
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText('Administrar o cancelar')).toBeTruthy());
  expect(v.getByText(/Tienes Pro mensual · se renueva el 24 de enero/)).toBeTruthy();
  expect(v.queryByText(/Suscribirme|Cambiar a/)).toBeNull();
  await fireEvent.press(v.getByText('Anual'));
  await fireEvent.press(v.getByText('Cambiar a pago anual'));
  await waitFor(() => expect(v.getByText(/Sigues con Pro hasta el 24 de enero de 2027 y después pasas a Pro anual/)).toBeTruthy());
  expect(mockP.buy).toHaveBeenLastCalledWith('u-1', offers[1], true);
  await fireEvent.press(v.getByText('Olímpico'));
  await fireEvent.press(v.getByText('Cambiar a Olímpico'));
  await waitFor(() => expect(mockP.buy).toHaveBeenLastCalledWith('u-1', offers[3], false));
});
test('quien paga Olímpico puede bajar a Pro al terminar lo pagado, o cancelar para volver a Gratis', async () => {
  mockPlan = { ...free, full: true, tier: 'olimpico', source: 'store_subscription' };
  mockP.loadStore.mockResolvedValue({ offers, owned: own('olimpico') });
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText('Administrar o cancelar')).toBeTruthy());
  await fireEvent.press(v.getByText('Pro'));
  expect(v.getByText(/Sigues con Olímpico hasta el 24 de enero de 2027. Después entra el cambio/)).toBeTruthy();
  await fireEvent.press(v.getByText('Cambiar a Pro'));
  await waitFor(() => expect(v.getByText(/después pasas a Pro mensual/)).toBeTruthy());
  expect(mockP.buy).toHaveBeenLastCalledWith('u-1', offers[0], true);
  expect(v.queryByText(/¡Listo!/)).toBeNull();
  await fireEvent.press(v.getByText('Gratis'));
  expect(v.getByText('Cancelar mi suscripción')).toBeTruthy(); expect(v.getByText(/no se borra nada/)).toBeTruthy();
});
test('si ya dejó contratado Pro para después, no se lo vuelve a vender', async () => {
  mockPlan = { ...free, full: true, tier: 'olimpico', source: 'store_subscription' };
  mockP.loadStore.mockResolvedValue({ offers, owned: own('olimpico', 'month', { next: 'pro' }) });
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText('Administrar o cancelar')).toBeTruthy());
  await fireEvent.press(v.getByText('Pro'));
  expect(v.queryByText(/Cambiar a/)).toBeNull(); expect(v.getByText(/Ya tienes Pro contratado/)).toBeTruthy();
});
test('si ya pagó y el servidor no lo tenía, lo revisa solo una vez al abrir', async () => {
  mockP.loadStore.mockResolvedValue({ offers, owned: own('pro') }); mockP.confirm.mockResolvedValue(null);
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText(/se activa en unos minutos/)).toBeTruthy());
  expect(mockP.confirm).toHaveBeenCalledTimes(1);
});
test('el ahorro anual sale de los precios reales y no se presume si es mínimo', async () => {
  const v = await render(<PlanScreen/>);
  await waitFor(() => expect(v.getByText('−9 %')).toBeTruthy());
  await fireEvent.press(v.getByText('Olímpico'));
  expect(v.getByText('−16 %')).toBeTruthy();
  expect(yearlySaving(84, 1000)).toBeNull();
});
test('al socio de un gimnasio y a una versión sin compras no se les ofrece pagar', async () => {
  mockPlan = { ...free, full: true, tier: 'olimpico', source: 'gym_membership' };
  const g = await render(<PlanScreen/>);
  expect(g.queryByText(/Suscribirme|Restaurar/)).toBeNull(); expect(mockP.loadStore).not.toHaveBeenCalled();
  mockPlan = free; mockP.available = false;
  const v = await render(<PlanScreen/>);
  expect(v.queryByText(/Suscribirme|Restaurar/)).toBeNull(); expect(v.getByText(/Todavía no puedes suscribirte/)).toBeTruthy();
});
