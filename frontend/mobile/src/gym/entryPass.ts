import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { call } from '@/account/rpc';

/** Credencial de entrada. `skewMs`: cuánto difiere el reloj del teléfono del reloj del servidor. */
export type EntryPass = { gyms: string[]; id: string; secret: string; stepSeconds: number; skewMs: number };
const key = (userId: string) => `athlete3.entry.${userId.replace(/[^a-zA-Z0-9]/g, '')}`;

/** Credencial guardada en el teléfono (cifrada): el código sale aunque en el gym no haya señal. */
export async function readEntryPass(userId: string): Promise<EntryPass | null> {
  try { const raw = await SecureStore.getItemAsync(key(userId)); return raw ? JSON.parse(raw) as EntryPass : null; } catch { return null; }
}

/** Pide la credencial al servidor. Sin conexión (o si falla) se queda con la guardada. */
export async function refreshEntryPass(userId: string): Promise<EntryPass | null> {
  try {
    const r = await call<{ gyms: string[]; id?: string; secret?: string; stepSeconds?: number; now?: number }>('my_entry_pass');
    if (!r?.id || !r.secret || !r.gyms?.length) { await SecureStore.deleteItemAsync(key(userId)).catch(() => undefined); return null; }
    const pass: EntryPass = { gyms: r.gyms, id: r.id, secret: r.secret, stepSeconds: r.stepSeconds ?? 20, skewMs: r.now ? r.now - Date.now() : 0 };
    await SecureStore.setItemAsync(key(userId), JSON.stringify(pass)).catch(() => undefined);
    return pass;
  } catch { return readEntryPass(userId); }
}

const ascii = (t: string) => Uint8Array.from(t, (c) => c.charCodeAt(0));
const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const concat = (a: Uint8Array, b: Uint8Array) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
const sha256 = async (d: Uint8Array) => new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, d as Uint8Array<ArrayBuffer>));

export async function hmacSha256(secretHex: string, message: string): Promise<string> {
  const block = new Uint8Array(64); block.set(fromHex(secretHex));
  const inner = await sha256(concat(block.map((b) => b ^ 0x36), ascii(message)));
  return Array.from(await sha256(concat(block.map((b) => b ^ 0x5c), inner)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const entryWindow = (pass: EntryPass, now: number) => Math.floor((now + pass.skewMs) / 1000 / pass.stepSeconds);
/** Mismo formato que athlete3_private.entry_code en la base. */
export async function entryCode(pass: EntryPass, window: number): Promise<string> {
  const base = `ATH1.${pass.id}.${window}`;
  return `${base}.${(await hmacSha256(pass.secret, base)).slice(0, 16).toUpperCase()}`;
}
