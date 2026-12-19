import React from 'react';
import { render, waitFor } from '@testing-library/react-native';

const mockThreads = jest.fn();
jest.mock('./chatApi', () => ({
  ...jest.requireActual('./chatApi'),
  chatApi: { threads: () => mockThreads() },
  myUserId: jest.fn().mockResolvedValue(null),
  subscribeChat: jest.fn(() => () => undefined),
}));
jest.mock('@/profile/cloudAvatar', () => ({ usePeerAvatars: () => ({}) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock('expo-router', () => {
  const R = require('react');
  return { useRouter: () => ({ push: jest.fn() }), useFocusEffect: (cb: () => void) => R.useEffect(cb, [cb]) };
});
import { ChatCard } from './ChatCard';

const t = (over: Record<string, unknown>) => ({ linkId: 'l1', scope: 'training', peerId: 'p1', peerName: 'Carlos Rodríguez Pérez', peerRole: 'coach', ended: false, lastBody: 'Hoy toca pierna', lastAt: new Date().toISOString(), lastMine: false, unread: 2, ...over });

test('Inicio: tu coach con el último mensaje, el puntito y cuántos nuevos', async () => {
  mockThreads.mockResolvedValue([t({}), t({ linkId: 'l2', peerRole: 'nutritionist', scope: 'nutrition', peerName: 'Ana', unread: 0, lastBody: null })]);
  const screen = await render(<ChatCard/>);
  await waitFor(() => expect(screen.getByText('Hoy toca pierna')).toBeTruthy());
  expect(screen.getByText('2 nuevos')).toBeTruthy();
  expect(screen.getAllByLabelText('Sin leer')).toHaveLength(1);
  expect(screen.getByText('Carlos Rodríguez')).toBeTruthy();
  expect(screen.getByText('Escríbele a tu nutriólogo')).toBeTruthy();
});

test('sin coach ni nutriólogo (o vínculos terminados): invita a vincularse; sin cuenta no se muestra', async () => {
  mockThreads.mockResolvedValue([t({ ended: true })]);
  const screen = await render(<ChatCard/>);
  await waitFor(() => expect(screen.getByText('Vincúlate con tu coach o nutriólogo y escríbele aquí.')).toBeTruthy());
  mockThreads.mockRejectedValue(new Error('sin sesión'));
  const anon = await render(<ChatCard/>);
  await waitFor(() => expect(mockThreads).toHaveBeenCalled());
  expect(anon.queryByText('Mensajes')).toBeNull();
});
