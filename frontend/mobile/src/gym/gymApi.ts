/** Adaptador temporal con datos falsos. Conserva la forma del contrato RPC provisional. */
export type PublicGym = { id: string; name: string; city: string; logo: string | null; color: string };
export type GymJoinState = { gymId: string; status: 'pending' | 'active'; requestedAt: string };

const SAMPLE_GYMS: PublicGym[] = [
  { id: 'gym-power-strength', name: 'Power Strength', city: 'Ciudad de México', logo: null, color: '#1769FF' },
  { id: 'gym-power-milk', name: 'Power Milk', city: 'Guadalajara', logo: null, color: '#8B5CF6' },
  { id: 'gym-iron-house', name: 'Iron House', city: 'Monterrey', logo: null, color: '#E54646' },
];

export interface GymApi {
  publicGyms(query: string): Promise<PublicGym[]>;
  requestJoin(gymId: string): Promise<GymJoinState>;
  joinState(): Promise<GymJoinState | null>;
}

// TODO: sustituir por public_gyms(p_query), request_gym_join(p_gym_id) y my_gym_status(p_gym_id).
export const mockGymApi: GymApi = {
  async publicGyms(query) {
    const normalized = query.trim().toLocaleLowerCase('es-MX');
    return SAMPLE_GYMS.filter((gym) => !normalized || `${gym.name} ${gym.city}`.toLocaleLowerCase('es-MX').includes(normalized));
  },
  async requestJoin(gymId) {
    if (!SAMPLE_GYMS.some((gym) => gym.id === gymId)) throw new Error('GYM_NOT_FOUND');
    const state = { gymId, status: 'pending' as const, requestedAt: new Date().toISOString() };
    return state;
  },
  async joinState() { return null; },
};
