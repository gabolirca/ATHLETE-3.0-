import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
const mockRpc = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ auth: { status: 'signed_in', user: { email: 'ana@correo.mx' } } }) }));
jest.mock('@/account/cloud', () => ({ getCloud: () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }) }));

import DeleteAccountScreen from '../../app/account/delete';

beforeEach(() => { mockRpc.mockReset(); mockRouter.replace.mockReset(); });

test('eliminar mi cuenta: explica qué se borra, pide escribir BORRAR y luego limpia el teléfono', async () => {
  mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
  const screen = await render(<DeleteAccountScreen/>);
  expect(screen.getByText('ana@correo.mx')).toBeTruthy();
  expect(screen.getByText(/Tus entrenamientos/)).toBeTruthy();
  expect(screen.getByText(/ficha de salud/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Eliminar mi cuenta para siempre'));
  expect(mockRpc).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Escribe BORRAR para confirmar'), 'borrar');
  await fireEvent.press(screen.getByText('Eliminar mi cuenta para siempre'));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('delete_my_account', undefined));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/erase'));
});

test('si el servidor no deja (dueño del panel), lo dice, no borra el teléfono y permite solicitarlo', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'ATHLETE:FORBIDDEN' } });
  const screen = await render(<DeleteAccountScreen/>);
  await fireEvent.changeText(screen.getByLabelText('Escribe BORRAR para confirmar'), 'BORRAR');
  await fireEvent.press(screen.getByText('Eliminar mi cuenta para siempre'));
  await waitFor(() => expect(screen.getByText(/no se borra con un toque/)).toBeTruthy());
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockRpc.mockResolvedValueOnce({ data: { requestedAt: '2026-12-18T19:00:00Z' }, error: null });
  await fireEvent.press(screen.getByText('Solicitar el borrado de mi cuenta'));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('request_account_deletion', undefined));
  expect(screen.getByText(/Recibimos tu solicitud/)).toBeTruthy();
});
