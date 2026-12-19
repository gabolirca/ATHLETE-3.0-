import { call } from '@/account/rpc';

export type GymState = 'active' | 'grace' | 'expired' | 'pending' | 'none';
export type PublicGym = { id: string; name: string; city: string; brand: Record<string, unknown> | null };
export type GymStatus = { state: GymState; graceDaysLeft: number | null; startDate?: string | null };
export type GymInfo = { id: string; name: string; brand: Record<string, unknown> | null; graceDays: number; privacyUrl: string | null };
export type HistoryOrigin = { needsChoice: boolean; startDate: string | null; choice?: 'import' | 'fresh' | null };
export type MyGym = { id: string; name: string; brand: Record<string, unknown> | null; membership: GymStatus };

export interface GymApi {
  publicGyms(query: string): Promise<PublicGym[]>;
  requestJoin(gymId: string): Promise<unknown>;
  cancelJoin(gymId: string): Promise<unknown>;
  myGyms(): Promise<MyGym[]>;
  status(gymId: string): Promise<GymStatus>;
  info(gymId: string): Promise<GymInfo>;
  historyOrigin(): Promise<HistoryOrigin>;
  chooseHistory(choice: 'import' | 'fresh', privacyVersion: string): Promise<HistoryOrigin>;
}

/** Implementación real del contrato de docs/agentes/contrato-base.md. */
export const gymApi: GymApi = {
  async publicGyms(query) { return (await call<PublicGym[]>('public_gyms', { p_query: query.trim() || null })) ?? []; },
  requestJoin(gymId) { return call('request_gym_join', { p_gym_id: gymId }); },
  cancelJoin(gymId) { return call('cancel_gym_join', { p_gym_id: gymId }); },
  async myGyms() { return (await call<MyGym[]>('my_gyms')) ?? []; },
  status(gymId) { return call('my_gym_status', { p_gym_id: gymId }); },
  async info(gymId) { const result = await call<{ gym: GymInfo }>('gym_info', { p_gym_id: gymId }); return result.gym; },
  historyOrigin() { return call('history_origin_status'); },
  chooseHistory(choice, privacyVersion) { return call('choose_history', { p_choice: choice, p_privacy_version: privacyVersion }); },
};

/** Datos falsos disponibles para pruebas de UI; nunca se seleccionan en una compilación de la app. */
export function createMockGymApi(scenario: { state?: GymStatus; history?: HistoryOrigin } = {}): GymApi {
  return {
  async publicGyms(query) {
    const gyms: PublicGym[] = [
      { id: 'gym-power-strength', name: 'Power Strength', city: 'Ciudad de México', brand: null },
      { id: 'gym-power-milk', name: 'Power Milk', city: 'Guadalajara', brand: null },
      { id: 'gym-iron-house', name: 'Iron House', city: 'Monterrey', brand: null },
    ];
    const normalized = query.trim().toLocaleLowerCase('es-MX');
    return gyms.filter((g) => !normalized || `${g.name} ${g.city}`.toLocaleLowerCase('es-MX').includes(normalized));
  },
  async requestJoin(gymId) { return { gymId, state: 'pending' }; },
  async cancelJoin() { return { ok: true }; },
  async myGyms() {
    const state = scenario.state;
    return state && state.state !== 'none' ? [{ id: 'gym-power-strength', name: 'Power Strength', brand: null, membership: state }] : [];
  },
  async status() { return scenario.state ?? { state: 'none', graceDaysLeft: null }; },
  async info(gymId) { return { id: gymId, name: 'Power Strength', brand: null, graceDays: 5, privacyUrl: null }; },
  async historyOrigin() { return scenario.history ?? { needsChoice: false, startDate: null }; },
  async chooseHistory(choice) { return { needsChoice: false, choice, startDate: choice === 'fresh' ? new Date().toISOString() : null }; },
  };
}

export const mockGymApi = createMockGymApi();
