import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); },
  deleteItemAsync: async (k: string) => { mockStore.delete(k); },
}));
let mockAccount: unknown;
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => mockAccount }));
jest.mock('@/components/Loading', () => ({ AthleteDrawLoader: () => null }));
jest.mock('../../app/account/login', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onSkip }: { onSkip?: () => void }) => <T onPress={onSkip}>LOGIN</T> };
});

import { WelcomeGate } from './WelcomeGate';

const app = () => <WelcomeGate><Text>APP</Text></WelcomeGate>;
const out = { available: true, auth: { status: 'signed_out', reason: 'none' } };
const signedIn = { available: true, auth: { status: 'signed_in', user: { id: 'u1' } } };
beforeEach(() => mockStore.clear());

test('sin sesión abre en el inicio de sesión; "sin cuenta" entra y ya no pregunta', async () => {
  mockAccount = out;
  const view = await render(app());
  await waitFor(() => expect(view.getByText('LOGIN')).toBeTruthy());
  expect(view.queryByText('APP')).toBeNull();
  await fireEvent.press(view.getByText('LOGIN'));
  await waitFor(() => expect(view.getByText('APP')).toBeTruthy());
  const again = await render(app());
  await waitFor(() => expect(again.getByText('APP')).toBeTruthy());
});

test('con sesión entra directo; al cerrarla vuelve a salir el inicio de sesión', async () => {
  mockStore.set('athlete3.welcome.skipped.v1', '1');
  mockAccount = signedIn;
  const view = await render(app());
  expect(view.getByText('APP')).toBeTruthy();
  mockAccount = out;
  await view.rerender(app());
  await waitFor(() => expect(view.getByText('LOGIN')).toBeTruthy());
});

test('mientras revisa la sesión no parpadea ni el login ni la app; sin nube no pide cuenta', async () => {
  mockAccount = { available: true, auth: null };
  const view = await render(app());
  await waitFor(() => expect(view.getByTestId('welcome-loading')).toBeTruthy());
  expect(view.queryByText('LOGIN')).toBeNull();
  mockAccount = { available: false, auth: null };
  await view.rerender(app());
  expect(view.getByText('APP')).toBeTruthy();
});
