import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { HistoryOriginGate } from './HistoryOriginGate';
import { createMockGymApi } from './gymApi';
import { getHistoryStartDate } from './historyVisibility';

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
});
