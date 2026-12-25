import { pickKey } from './key';
import { purchaseMessage } from './purchases';

jest.mock('@/account/cloud', () => ({ getCloud: () => null }));

test('la llave de prueba solo sirve en desarrollo; publicada usa la de su tienda o ninguna', () => {
  const keys = { test: 'test_a', ios: 'appl_b', android: 'goog_c' };
  expect(pickKey(keys, 'ios', true)).toEqual({ key: 'test_a', test: true });
  expect(pickKey(keys, 'ios', false)).toEqual({ key: 'appl_b', test: false });
  expect(pickKey(keys, 'android', false)).toEqual({ key: 'goog_c', test: false });
  expect(pickKey({ test: 'test_a' }, 'ios', false)).toBeNull();
});
test('una llave en el lugar equivocado (secreta o de prueba) nunca se usa', () => {
  expect(pickKey({ ios: 'test_a' }, 'ios', false)).toBeNull();
  expect(pickKey({ ios: 'sk_x', test: 'sk_y' }, 'ios', true)).toBeNull();
  expect(pickKey({ ios: 'appl_b' }, 'web', false)).toBeNull();
});
test('sin conexión no afirma que no hubo cobro: manda a restaurar antes de reintentar', () => {
  expect(purchaseMessage('10')).toMatch(/Restaurar compras" antes/);
  expect(purchaseMessage()).toMatch(/Restaurar compras/);
});
