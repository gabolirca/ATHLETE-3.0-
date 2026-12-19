import { call } from '@/account/rpc';
import { gymApi } from './gymApi';

jest.mock('@/account/rpc', () => ({ call: jest.fn() }));
const mockedCall = jest.mocked(call);

describe('RPCs de ATHLETE gym según contrato-base', () => {
  beforeEach(() => mockedCall.mockReset());

  it('busca gyms con p_query', async () => {
    mockedCall.mockResolvedValueOnce([]);
    await gymApi.publicGyms('Power');
    expect(mockedCall).toHaveBeenCalledWith('public_gyms', { p_query: 'Power' });
  });

  it('solicita y cancela unirse con p_gym_id', async () => {
    mockedCall.mockResolvedValue({});
    await gymApi.requestJoin('g-1');
    await gymApi.cancelJoin('g-1');
    expect(mockedCall.mock.calls).toEqual([
      ['request_gym_join', { p_gym_id: 'g-1' }],
      ['cancel_gym_join', { p_gym_id: 'g-1' }],
    ]);
  });

  it('lee mis gyms y estado por p_gym_id', async () => {
    mockedCall.mockResolvedValueOnce([]).mockResolvedValueOnce({ state: 'active', graceDaysLeft: null });
    await gymApi.myGyms();
    await gymApi.status('g-2');
    expect(mockedCall.mock.calls).toEqual([['my_gyms', undefined], ['my_gym_status', { p_gym_id: 'g-2' }]]);
  });

  it('extrae el gimnasio de gym_info', async () => {
    const gym = { id: 'g-3', name: 'Power Strength', brand: {}, graceDays: 5, privacyUrl: null };
    mockedCall.mockResolvedValueOnce({ gym });
    await expect(gymApi.info('g-3')).resolves.toEqual(gym);
    expect(mockedCall).toHaveBeenCalledWith('gym_info', { p_gym_id: 'g-3' });
  });

  it('lee y guarda la decisión del historial con su versión de privacidad', async () => {
    mockedCall.mockResolvedValueOnce({ needsChoice: true, startDate: null }).mockResolvedValueOnce({ needsChoice: false, startDate: '2026-12-18' });
    await gymApi.historyOrigin();
    await gymApi.chooseHistory('fresh', 'athlete-v1');
    expect(mockedCall.mock.calls).toEqual([
      ['history_origin_status', undefined],
      ['choose_history', { p_choice: 'fresh', p_privacy_version: 'athlete-v1' }],
    ]);
  });
});
