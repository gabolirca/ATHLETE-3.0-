import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { HistoryOriginGate } from './HistoryOriginGate';
import { createMockGymApi } from './gymApi';
import { getHistoryStartDate } from './historyVisibility';

const mockSecureStorage = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockSecureStorage.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockSecureStorage.set(key, value); },
  deleteItemAsync: async (key: string) => { mockSecureStorage.delete(key); },
}));

jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ auth: { status: 'signed_in', user: { id: 'u1' } } }) }));

describe('decisión del historial de Mundo Fit', () => {
  it('ofrece elegir cuando needsChoice es true y guarda la versión del aviso', async () => {
    const api = createMockGymApi({ history: { needsChoice: true, startDate: null } });
    const choose = jest.spyOn(api, 'chooseHistory');
    render(<HistoryOriginGate api={api}><Text>Inicio</Text></HistoryOriginGate>);
    await waitFor(() => expect(screen.getByText('Traer mi historial')).toBeTruthy());
    await fireEvent.press(screen.getByText('Empezar de cero'));
    await waitFor(() => expect(choose).toHaveBeenCalledWith('fresh', expect.any(String)));
    expect(getHistoryStartDate()).toBeTruthy();
    expect(screen.getByText('Inicio')).toBeTruthy();
  });

  it('si falla history_origin_status sigue en ATHLETE y aplica la startDate guardada', async () => {
    mockSecureStorage.set('athlete3.history.start.u1', '2026-12-18');
    const api = createMockGymApi();
    jest.spyOn(api, 'historyOrigin').mockRejectedValue(new Error('offline'));
    const view = await render(<HistoryOriginGate api={api}><Text>ATHLETE disponible</Text></HistoryOriginGate>);
    await waitFor(() => expect(view.getByText('ATHLETE disponible')).toBeTruthy());
    expect(view.queryByText('Traer mi historial')).toBeNull();
    await waitFor(() => expect(getHistoryStartDate()).toBe('2026-12-18'));
  });
});
