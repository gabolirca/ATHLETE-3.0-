import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockPush = { getNewsEnabled: jest.fn(), pushPermission: jest.fn(), sendTestPush: jest.fn(), setNewsEnabled: jest.fn() };
jest.mock('@/push/push', () => ({
  getNewsEnabled: () => mockPush.getNewsEnabled(), pushPermission: () => mockPush.pushPermission(),
  sendTestPush: () => mockPush.sendTestPush(), setNewsEnabled: (v: boolean) => mockPush.setNewsEnabled(v),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));

import { NotificationsCard } from './NotificationsCard';

beforeEach(() => {
  jest.clearAllMocks();
  mockPush.getNewsEnabled.mockResolvedValue(true); mockPush.pushPermission.mockResolvedValue('granted'); mockPush.setNewsEnabled.mockResolvedValue(undefined);
});

test('probar: muestra el resultado real', async () => {
  mockPush.sendTestPush.mockResolvedValue({ ok: false, text: 'El servidor no pudo enviarla.' });
  const view = await render(<NotificationsCard/>);
  await fireEvent.press(view.getByLabelText('Probar notificaciones'));
  await waitFor(() => expect(view.getByText('El servidor no pudo enviarla.')).toBeTruthy());
});

test('avisos: si no se guarda, el interruptor regresa', async () => {
  mockPush.setNewsEnabled.mockRejectedValue(new Error('red'));
  const view = await render(<NotificationsCard/>);
  await waitFor(() => expect(view.getByLabelText('Avisos y novedades').props.value).toBe(true));
  await fireEvent(view.getByLabelText('Avisos y novedades'), 'valueChange', false);
  await waitFor(() => expect(view.getByText(/No se pudo guardar/)).toBeTruthy());
  expect(view.getByLabelText('Avisos y novedades').props.value).toBe(true);
});

test('permiso apagado: lleva a los ajustes del teléfono', async () => {
  mockPush.pushPermission.mockResolvedValue('denied');
  const view = await render(<NotificationsCard/>);
  await waitFor(() => expect(view.getByText('Abrir los ajustes del teléfono')).toBeTruthy());
});
