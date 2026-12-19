import { withGym } from './proApi';
import { _resetActiveGym, setActiveGymId } from '@/gym/activeGym';

jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));

describe('gym activo en las llamadas', () => {
  afterEach(() => _resetActiveGym());
  it('sin gym activo no agrega nada (la base usa los gyms del usuario)', () => {
    expect(withGym('chat_threads', undefined)).toBeUndefined();
  });
  it('agrega p_gym_id solo a funciones del gym y no pisa uno explícito', async () => {
    await setActiveGymId('g-1');
    expect(withGym('chat_send', { p_link_id: 'l' })).toEqual({ p_link_id: 'l', p_gym_id: 'g-1' });
    expect(withGym('gym_info', { p_gym_id: 'g-2' })).toEqual({ p_gym_id: 'g-2' });
    expect(withGym('save_my_health', { p_answers: {} })).toEqual({ p_answers: {} });
  });
});
