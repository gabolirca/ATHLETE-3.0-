import { mockApi } from './mockApi';
import { createRealApi } from './realApi';
import { supabase, useMockApi } from './supabase';

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'No tienes permiso para realizar esta acción en este gimnasio.',
  NOT_FOUND: 'No se encontró el registro solicitado.',
  VALIDATION_FAILED: 'Revisa los campos capturados antes de guardar.',
  UNAUTHENTICATED: 'Tu sesión expiró. Inicia sesión nuevamente.',
  RATE_LIMITED: 'Demasiados intentos. Espera un momento y vuelve a intentar.',
  NOT_AVAILABLE: 'Esta función todavía no está disponible en el panel.',
};

export function formatApiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const m = /ATHLETE:([A-Z_]+)\s*(.*)/.exec(msg);
  if (m) {
    const detail = m[2]?.trim();
    // El detalle de la base ya viene en español y dice exactamente qué falló.
    if (detail) return detail.charAt(0).toUpperCase() + detail.slice(1);
    const known = m[1] ? MESSAGES[m[1]] : undefined;
    if (known) return known;
  }
  if (/fetch|network/i.test(msg)) return 'Sin conexión. Verifica tu red e intenta de nuevo.';
  return msg || 'Ocurrió un error inesperado.';
}

type Impl = typeof mockApi;
const impl: Impl = useMockApi || !supabase ? mockApi : createRealApi(supabase);

/**
 * Capa única de acceso a datos: modo demo (mockApi) o la base real de Supabase (realApi).
 * `features` dice qué partes ya escriben en la base real, para no mostrar botones que no guardan.
 */
export const api = {
  ...impl,
  isMock: useMockApi,
  features: {
    coachPrograms: useMockApi,
    nutriEditHealth: useMockApi,
    nutriUploadPlan: useMockApi,
  },
};
