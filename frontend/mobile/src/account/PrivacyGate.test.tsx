import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockCall = jest.fn();
const mockStore: Record<string, string> = {};
const mockSignOut = jest.fn();
let mockAuth: unknown = { status: 'signed_in', user: { id: 'u-1', email: 'ana@correo.mx' } };
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/account/rpc', () => ({ call: (...a: unknown[]) => mockCall(...a) }));
jest.mock('@/push/PushRegistrar', () => ({ PushRegistrar: () => null }));
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ auth: mockAuth, signOut: mockSignOut }) }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockStore[k] = v; },
}));

import { PRIVACY_VERSION, PrivacyGate } from './PrivacyGate';

beforeEach(() => { mockCall.mockReset(); for (const k of Object.keys(mockStore)) delete mockStore[k]; mockAuth = { status: 'signed_in', user: { id: 'u-1', email: 'ana@correo.mx' } }; });

test('con cuenta y sin aceptar: pide las dos casillas, guarda en el servidor y deja pasar', async () => {
  mockCall.mockImplementation(async (fn: string) => (fn === 'privacy_status' ? { accepted: false } : { accepted: true }));
  const screen = await render(<PrivacyGate><Text>APP</Text></PrivacyGate>);
  await waitFor(() => expect(screen.getByText('Tu privacidad')).toBeTruthy());
  expect(screen.queryByText('APP')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Leí y acepto el aviso de privacidad'));
  await fireEvent.press(screen.getByText('Aceptar y continuar'));
  expect(mockCall).not.toHaveBeenCalledWith('accept_privacy', expect.anything());
  await fireEvent.press(screen.getByLabelText(/Autorizo que se guarden mis datos de salud/));
  await fireEvent.press(screen.getByText('Aceptar y continuar'));
  await waitFor(() => expect(screen.getByText('APP')).toBeTruthy());
  expect(mockCall).toHaveBeenCalledWith('accept_privacy', { p_version: PRIVACY_VERSION, p_health_data: true });
});

test('ya aceptado (o sin cuenta): entra directo', async () => {
  mockCall.mockResolvedValue({ accepted: true });
  const screen = await render(<PrivacyGate><Text>APP</Text></PrivacyGate>);
  await waitFor(() => expect(screen.getByText('APP')).toBeTruthy());
  mockAuth = { status: 'signed_out' };
  const other = await render(<PrivacyGate><Text>LOCAL</Text></PrivacyGate>);
  await waitFor(() => expect(other.getByText('LOCAL')).toBeTruthy());
});
