import { getCloud } from './cloud';

/** Error con un mensaje listo para mostrar y el código del servidor (ATHLETE:XXX) si lo hubo. */
export class RpcError extends Error {
  constructor(message: string, readonly code = '') { super(message); }
}

const BY_CODE: Record<string, string> = {
  FORBIDDEN: 'Tu cuenta no tiene permiso para esto.',
  NOT_FOUND: 'No se encontró. Revisa el dato e intenta de nuevo.',
  VALIDATION_FAILED: 'Los datos no son válidos.',
  RATE_LIMITED: 'Demasiados intentos. Espera un momento.',
  UNAUTHENTICATED: 'Inicia sesión en tu cuenta para usar esta función.',
};

export function rpcErrorMessage(error: { message?: string } | null | undefined, byCode: Record<string, string> = {}): { message: string; code: string } {
  const msg = error?.message ?? '';
  const code = /ATHLETE:([A-Z_]+)/.exec(msg)?.[1] ?? (/JWT|not authenticated|401/i.test(msg) ? 'UNAUTHENTICATED' : '');
  if (code && (byCode[code] || BY_CODE[code])) return { message: byCode[code] ?? BY_CODE[code]!, code };
  if (/fetch|network|Failed to/i.test(msg)) return { message: 'Sin conexión. Intenta cuando tengas red.', code: 'NETWORK' };
  return { message: 'No se pudo completar. Intenta de nuevo.', code };
}

/** Llama una función RPC del esquema athlete3 con la sesión del usuario. */
export async function call<T>(fn: string, args?: Record<string, unknown>, byCode?: Record<string, string>): Promise<T> {
  const cloud = getCloud();
  if (!cloud) throw new RpcError('La nube no está configurada en esta compilación.', 'NO_CLOUD');
  let res: { data: unknown; error: { message?: string } | null };
  try { res = await cloud.supabase.rpc(fn as never, args as never) as never; }
  catch (cause) { const e = rpcErrorMessage(cause as { message?: string }, byCode); throw new RpcError(e.message, e.code); }
  if (res.error) { const e = rpcErrorMessage(res.error, byCode); throw new RpcError(e.message, e.code); }
  return res.data as T;
}
