import { createHmac } from 'node:crypto';
import { render, waitFor } from '@testing-library/react-native';
import { EntryPassCard, qrPath } from './EntryPassCard';
import { entryCode, entryWindow, readEntryPass, refreshEntryPass } from './entryPass';

const mockStore = new Map<string, string>();
const mockCall = jest.fn();
jest.mock('expo-router', () => ({ useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]) }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); }, deleteItemAsync: async (k: string) => { mockStore.delete(k); } }));
jest.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digest: async (_: string, d: Uint8Array) => { const b = require('node:crypto').createHash('sha256').update(d).digest(); return Uint8Array.from(b).buffer; } }));
jest.mock('@/account/rpc', () => ({ call: (...a: unknown[]) => mockCall(...a) }));

const secret = '0f'.repeat(32), id = 'A1'.repeat(16);
beforeEach(() => { mockStore.clear(); mockCall.mockReset(); });

it('arma el código igual que la base y corrige un reloj atrasado', async () => {
  const pass = { gyms: ['g1'], id, secret, stepSeconds: 20, skewMs: 60_000 };
  expect(entryWindow(pass, 1_000_000_000)).toBe(50_003);
  const base = `ATH1.${id}.50003`;
  expect(await entryCode(pass, 50003)).toBe(`${base}.${createHmac('sha256', Buffer.from(secret, 'hex')).update(base).digest('hex').slice(0, 16).toUpperCase()}`);
  expect(qrPath(`${base}.0123456789ABCDEF`).size).toBeGreaterThan(20);
});

it('sin conexión usa la credencial guardada; si el gym la apaga, la borra', async () => {
  mockCall.mockResolvedValueOnce({ gyms: ['g1'], id, secret, stepSeconds: 20, now: Date.now() });
  expect(await refreshEntryPass('u1')).toMatchObject({ id });
  mockCall.mockRejectedValueOnce(new Error('network'));
  expect(await refreshEntryPass('u1')).toMatchObject({ id });
  mockCall.mockResolvedValueOnce({ gyms: [] });
  expect(await refreshEntryPass('u1')).toBeNull();
  expect(await readEntryPass('u1')).toBeNull();
});

it('solo sale en el gimnasio que tiene la entrada prendida', async () => {
  mockCall.mockResolvedValue({ gyms: ['g1'], id, secret, stepSeconds: 20, now: Date.now() });
  const on = await render(<EntryPassCard userId="u1" gymId="g1"/>);
  await waitFor(() => expect(on.getByText('Tu entrada')).toBeTruthy());
  const off = await render(<EntryPassCard userId="u1" gymId="g2"/>);
  await waitFor(() => expect(mockCall).toHaveBeenCalledTimes(2));
  expect(off.queryByText('Tu entrada')).toBeNull();
});
