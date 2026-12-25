/**
 * Llave pública de RevenueCat para esta compilación.
 * - En desarrollo se prefiere la de la tienda de prueba (test_…): compras simuladas, sin cobro.
 * - En una compilación publicada nunca se usa la de prueba: RevenueCat cierra la app a propósito si la encuentra.
 * Sin llave, la app funciona igual y solo no ofrece comprar.
 */
export type StoreKeys = { test?: string; ios?: string; android?: string };
export type StoreKey = { key: string; test: boolean };

export function pickKey(keys: StoreKeys, os: string, dev: boolean): StoreKey | null {
  const clean = (v?: string) => v?.trim() ?? '';
  const test = clean(keys.test);
  if (dev && test.startsWith('test_')) return { key: test, test: true };
  const store = os === 'ios' ? clean(keys.ios) : os === 'android' ? clean(keys.android) : '';
  const prefix = os === 'ios' ? 'appl_' : 'goog_';
  return store.startsWith(prefix) ? { key: store, test: false } : null;
}
