import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ linkId: 'L1', name: 'Gabo Lira', role: 'coach', scope: 'training', ended: '0' }),
  useFocusEffect: (cb: () => void) => { const R = jest.requireActual('react'); R.useEffect(() => cb(), [cb]); },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('./chatApi', () => ({
  ...jest.requireActual('./chatApi'),
  chatApi: { threads: jest.fn(), page: jest.fn(), send: jest.fn(), markRead: jest.fn(), unread: jest.fn() },
  myUserId: async () => 'U1',
  subscribeChat: () => () => undefined,
}));

import ChatList from '../../app/chat/index';
import ChatScreen from '../../app/chat/[linkId]';

const mockApi = jest.requireMock('./chatApi').chatApi as Record<string, jest.Mock>;
beforeEach(() => { jest.clearAllMocks(); mockApi.markRead.mockResolvedValue(0); mockApi.unread.mockResolvedValue(0); });

test('lista: muestra coach con sus no leídos y abre la conversación', async () => {
  mockApi.threads.mockResolvedValue([{ linkId: 'L1', scope: 'training', peerId: 'P', peerName: 'Gabo Lira', peerRole: 'coach', ended: false, lastBody: 'Hoy pierna', lastAt: new Date().toISOString(), lastMine: false, unread: 2 }]);
  const view = await render(<ChatList/>);
  await waitFor(() => expect(view.getByText('Gabo Lira')).toBeTruthy());
  expect(view.getByText('Tu coach')).toBeTruthy();
  expect(view.getByText('2')).toBeTruthy();
  await fireEvent.press(view.getByLabelText(/Abrir conversación con Gabo Lira/));
  expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/chat/[linkId]', params: expect.objectContaining({ linkId: 'L1' }) }));
});

test('conversación: carga, marca leídos y lo que envías aparece al momento', async () => {
  mockApi.page.mockResolvedValue([{ id: 'm1', body: 'Hoy pierna', createdAt: '2026-11-20T10:00:00Z', mine: false, readAt: null }]);
  mockApi.send.mockResolvedValue({ id: 'm2', body: 'Va, voy', createdAt: '2026-11-20T10:01:00Z', mine: true, readAt: null });
  const view = await render(<ChatScreen/>);
  await waitFor(() => expect(view.getByText('Hoy pierna')).toBeTruthy());
  expect(mockApi.markRead).toHaveBeenCalledWith('L1');
  await fireEvent.changeText(view.getByLabelText('Mensaje'), 'Va, voy');
  await fireEvent.press(view.getByLabelText('Enviar'));
  await waitFor(() => expect(view.getByText('Va, voy')).toBeTruthy());
  expect(mockApi.send).toHaveBeenCalledWith('L1', 'Va, voy');
});
