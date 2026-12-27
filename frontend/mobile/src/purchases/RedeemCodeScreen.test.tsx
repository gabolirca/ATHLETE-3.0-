import React from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockRouter = { push: jest.fn(), canGoBack: () => true, back: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useRouter: () => mockRouter }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));
let mockPlan: Record<string, unknown> = {};
jest.mock('@/plan/fullVersion', () => ({ ...jest.requireActual('@/plan/fullVersion'), useFullVersion: () => mockPlan }));
const mockCall = jest.fn();
jest.mock('@/account/rpc', () => ({ call: (...a: unknown[]) => mockCall(...a) }));
const mockP = { available: true, sync: jest.fn(), confirm: jest.fn() };
jest.mock('@/purchases/purchases', () => ({
  purchasesAvailable: () => mockP.available, isTestStore: () => false,
  syncStore: (...a: unknown[]) => mockP.sync(...a), confirmWithServer: () => mockP.confirm(),
}));

import RedeemCodeScreen from '../../app/redeem-code';

const mockRefresh = jest.fn();
const free = { full: false, tier: 'free', source: null, loading: false, uid: 'u-1', refresh: mockRefresh };
const offers = [{ tier: 'pro', period: 'month', price: '$84.00', pkg: {} }];
const owned = { tier: 'pro', period: 'month', endsAt: '2027-01-26T18:00:00Z', renews: false, next: null };
let back: (state: string) => void = () => undefined;
beforeEach(() => {
  jest.clearAllMocks(); Platform.OS = 'ios'; mockPlan = free; mockP.available = true;
  mockCall.mockResolvedValue({ code: 'ANAFIT', by: 'Ana', gift: { plan: 'pro', period: 'P1M' } });
  mockP.sync.mockResolvedValue({ offers, owned }); mockP.confirm.mockResolvedValue('pro');
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: (s: string) => void) => { back = f; return { remove: jest.fn() }; }) as never);
});
async function write() {
  const v = await render(<RedeemCodeScreen/>);
  await fireEvent.changeText(v.getByLabelText('Código'), 'anafit');
  await fireEvent.press(v.getByText('Continuar'));
  return v;
}

test('con regalo: lleva a Apple con el código escrito y, al volver, confirma hasta cuándo y que no cobra', async () => {
  const v = await write();
  await waitFor(() => expect(v.getByText('1 mes')).toBeTruthy());
  expect(v.getByText('de Pro gratis')).toBeTruthy();
  expect(mockCall).toHaveBeenCalledWith('redeem_referral_code', { p_code: 'ANAFIT' }, expect.anything());
  await fireEvent.press(v.getByText('Activar mi regalo'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://apps.apple.com/redeem?ctx=offercodes&id=6849704534&code=ANAFIT');
  expect(mockP.sync).not.toHaveBeenCalled();
  await act(async () => { back('active'); });
  await waitFor(() => expect(v.getByText('Tu regalo está activo')).toBeTruthy());
  expect(v.getByText('hasta el 26 de enero de 2027')).toBeTruthy(); expect(v.getByText(/No se cobra nada/)).toBeTruthy();
  expect(mockRefresh).toHaveBeenCalled();
});
test('si se renueva, dice cuánto cuesta; si el servidor tarda, no lo oculta', async () => {
  mockP.sync.mockResolvedValue({ offers, owned: { ...owned, renews: true } }); mockP.confirm.mockResolvedValue(null);
  const v = await write();
  await fireEvent.press(await v.findByText('Activar mi regalo'));
  await fireEvent.press(await v.findByText('Ya lo canjeé'));
  await waitFor(() => expect(v.getByText(/se renueva por \$84.00 al mes/)).toBeTruthy());
  expect(v.getByText(/puede tardar unos minutos/)).toBeTruthy();
});
test('si volvió sin canjear, no afirma que está activo', async () => {
  mockP.sync.mockResolvedValue({ offers, owned: null });
  const v = await write();
  await fireEvent.press(await v.findByText('Activar mi regalo'));
  await act(async () => { back('active'); });
  await waitFor(() => expect(v.getByText(/Todavía no vemos tu regalo/)).toBeTruthy());
  expect(v.queryByText('Tu regalo está activo')).toBeNull(); expect(mockP.confirm).not.toHaveBeenCalled();
});
test('sin regalo solo guarda quién invitó; un socio de gimnasio no necesita activarlo', async () => {
  mockCall.mockResolvedValueOnce({ code: 'ANAFIT', by: 'Ana', gift: null });
  const a = await write();
  await waitFor(() => expect(a.getByText(/Ya quedó guardado/)).toBeTruthy()); expect(a.queryByText('Activar mi regalo')).toBeNull();
  await a.unmount();
  mockPlan = { ...free, full: true, tier: 'olimpico', source: 'gym_membership' };
  const b = await write();
  await waitFor(() => expect(b.getByText(/no necesitas activar este regalo/)).toBeTruthy()); expect(b.queryByText('Activar mi regalo')).toBeNull();
});
test('en Android o sin compras en esta versión no se ofrece canjear', async () => {
  mockP.available = false;
  const v = await write();
  await waitFor(() => expect(v.getByText(/versión más reciente/)).toBeTruthy()); expect(v.queryByText('Activar mi regalo')).toBeNull();
});
