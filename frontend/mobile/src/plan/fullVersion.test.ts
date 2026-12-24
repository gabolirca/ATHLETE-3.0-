import { FREE, FREE_LIMITS, canCreateRoutine, fromCache, historyCutoff, mealsPerDay, tierOf } from './fullVersion';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-secure-store', () => ({}));
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => null }));
jest.mock('@/account/rpc', () => ({ call: jest.fn() }));

test('la versión gratis tiene límite de rutinas propias; la completa no', () => {
  expect(canCreateRoutine(false, FREE_LIMITS.routines - 1)).toBe(true);
  expect(canCreateRoutine(false, FREE_LIMITS.routines)).toBe(false);
  expect(canCreateRoutine(true, 99)).toBe(true);
});

test('historial: gratis muestra los últimos días; completa todo', () => {
  const now = new Date('2026-12-18T12:00:00Z');
  expect(historyCutoff(true, now)).toBeNull();
  expect(historyCutoff(false, now)!.toISOString()).toBe(new Date(now.getTime() - FREE_LIMITS.historyDays * 86_400_000).toISOString());
});

test('la caché respeta el vencimiento y aguanta basura', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  expect(fromCache(JSON.stringify({ full: true, source: 'trial', expiresAt: '2026-12-20T00:00:00Z', trialUsed: true }), now)?.full).toBe(true);
  expect(fromCache(JSON.stringify({ full: true, source: 'trial', expiresAt: '2026-12-10T00:00:00Z', trialUsed: true }), now)).toEqual({ full: false, source: null, expiresAt: '2026-12-10T00:00:00Z', trialUsed: true });
  expect(fromCache('{{', now)).toBeNull();
  expect(fromCache(null, now)).toBeNull();
});

test('planes: Pro registra 3 comidas; prueba, cortesía o un servidor sin planes dan todo', () => {
  expect([tierOf(FREE), tierOf({ full: true, plan: 'pro' }), tierOf({ full: true, plan: 'olimpico' }), tierOf({ full: true })]).toEqual(['free', 'pro', 'olimpico', 'olimpico']);
  expect([mealsPerDay('free'), mealsPerDay('pro'), mealsPerDay('olimpico')]).toEqual([0, 3, null]);
  expect(fromCache(JSON.stringify({ full: true, plan: 'pro', source: 'store_subscription', expiresAt: null, trialUsed: false }))).toMatchObject({ plan: 'pro' });
});
