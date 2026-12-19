import { render, waitFor, fireEvent } from '@testing-library/react-native';
import { GymWelcomeScreen } from './GymWelcomeScreen';
import { createMockGymApi } from './gymApi';

jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn(), back: jest.fn() }), useFocusEffect: (callback: () => void | (() => void)) => require('react').useEffect(callback, [callback]) }));
jest.mock('@/account/rpc', () => ({ call: jest.fn(async () => []) }));

describe('modo gym con el adaptador falso', () => {
  it.each([
    ['active', 'Power Strength'],
    ['grace', /Te quedan/],
    ['expired', 'MEMBRESÍA VENCIDA'],
    ['pending', 'SOLICITUD PENDIENTE'],
    ['none', '¿Tu gym está asociado?'],
  ] as const)('muestra el estado %s', async (state, expected) => {
    const api = createMockGymApi({ state: { state, graceDaysLeft: state === 'grace' ? 3 : null } });
    const view = await render(<GymWelcomeScreen api={api}/>);
    await waitFor(() => expect(view.getByText(expected)).toBeTruthy());
  });

  it('busca gyms públicos y manda una solicitud de alta', async () => {
    const api = createMockGymApi();
    const requestJoin = jest.spyOn(api, 'requestJoin');
    const view = await render(<GymWelcomeScreen api={api}/>);
    await fireEvent.changeText(view.getByLabelText('Buscar gimnasios'), 'Power Milk');
    await waitFor(() => expect(view.getByText('Power Milk')).toBeTruthy());
    await fireEvent.press(view.getByLabelText('Seleccionar Power Milk, Guadalajara'));
    await fireEvent.press(view.getByText('Solicitar alta'));
    await waitFor(() => expect(requestJoin).toHaveBeenCalledWith('gym-power-milk'));
  });
});
