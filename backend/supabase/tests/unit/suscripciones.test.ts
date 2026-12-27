import { expect, test } from 'vitest';
import { cuentasDe, estadoDe, mismoSecreto, type Suscripcion } from '../../functions/suscripciones/estado';

const AHORA = Date.parse('2027-01-10T12:00:00Z');
const DIA = 86_400_000;
const sub = (clave: string, dias: number, mas: Partial<Suscripcion> = {}): Suscripcion => ({
  gives_access: true, status: 'active', store: 'app_store', environment: 'production', current_period_ends_at: AHORA + dias * DIA,
  entitlements: { items: [{ lookup_key: clave }] }, ...mas,
});

test('sin compras, vencidas o de otro permiso: no hay plan', () => {
  expect(estadoDe([], AHORA).tier).toBeNull();
  expect(estadoDe([sub('pro', 5, { gives_access: false })], AHORA).tier).toBeNull();
  expect(estadoDe([sub('athlete_pro', 5)], AHORA).tier).toBeNull();
  expect(estadoDe([sub('pro', -1, { environment: 'sandbox', store: 'test_store' })], AHORA).tier).toBeNull();
});
test('gana Olímpico aunque Pro dure más; a igual plan, la pagada antes que la de prueba', () => {
  expect(estadoDe([sub('pro', 300), sub('olimpico', 10)], AHORA)).toEqual({ tier: 'olimpico', expiresAt: '2027-01-20T12:00:00.000Z', reference: 'app_store', isTest: false, isFree: false });
  expect(estadoDe([sub('pro', 300, { environment: 'sandbox' }), sub('pro', 10)], AHORA)).toMatchObject({ isTest: false });
  expect(estadoDe([sub('pro', 3, { environment: undefined })], AHORA).isTest).toBe(true);
  // regalo: abre el plan sin haber pagado; en cuanto paga algo, ya cuenta
  expect(estadoDe([sub('pro', 30, { total_revenue_in_usd: { gross: 0 } })], AHORA)).toMatchObject({ tier: 'pro', isFree: true });
  expect(estadoDe([sub('pro', 30, { total_revenue_in_usd: { gross: 4.9 } })], AHORA).isFree).toBe(false);
});
test('cancelada pero vigente sigue; si falló el cobro y la tienda reintenta, da unos días', () => {
  expect(estadoDe([sub('pro', 4)], AHORA).expiresAt).toBe('2027-01-14T12:00:00.000Z');
  expect(estadoDe([sub('pro', -1, { status: 'in_grace_period' })], AHORA).expiresAt).toBe('2027-01-13T12:00:00.000Z');
});
test('de un aviso solo salen cuentas de ATHLETE, sin repetir, también en una transferencia', () => {
  const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222';
  expect(cuentasDe({ app_user_id: a, original_app_user_id: '$RCAnonymousID:abc', aliases: [a.toUpperCase(), 'x'] })).toEqual([a]);
  expect(cuentasDe({ type: 'TRANSFER', transferred_from: [a], transferred_to: [b] })).toEqual([a, b]);
  expect(cuentasDe(null)).toEqual([]);
});
test('un secreto vacío nunca abre', () => {
  expect(mismoSecreto('', '')).toBe(false); expect(mismoSecreto('abc', 'abd')).toBe(false); expect(mismoSecreto('abc', 'abc')).toBe(true);
});
