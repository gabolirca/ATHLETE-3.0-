import { getCloud } from '@/account/cloud';
import { getActiveGymId } from '@/gym/activeGym';

/**
 * Vínculos con coach/nutriólogo del lado del socio (RPC `athlete3.pro_*`) y el `call` común para las RPC.
 * Lo del profesional (sus atletas/pacientes, asignar rutinas y planes) vive en el panel web.
 */
export type ProLink = { linkId: string; name: string; since: string };
/** `professional` = nutriólogo (alcance nutrición); `coach` = coach (alcance entrenamiento). */
export type ProStatus = { isNutritionist: boolean; isCoach?: boolean; isOwner?: boolean; isStaff?: boolean; professional: ProLink | null; coach?: ProLink | null };
export class ProError extends Error {}

const BY_CODE: Record<string, string> = {
  FORBIDDEN: 'Tu cuenta no tiene permiso para esto.',
  NOT_FOUND: 'No se encontró. Revisa el dato e intenta de nuevo.',
  VALIDATION_FAILED: 'Los datos no son válidos.',
  RATE_LIMITED: 'Demasiados intentos. Espera un momento.',
  UNAUTHENTICATED: 'Inicia sesión en tu cuenta (Perfil → Cuenta) para usar esta función.',
};

export function proErrorMessage(error: { message?: string; code?: string } | null | undefined, notFound?: string): string {
  const msg = error?.message ?? '';
  const code = /ATHLETE:([A-Z_]+)/.exec(msg)?.[1];
  if (code === 'NOT_FOUND' && notFound) return notFound;
  if (code && BY_CODE[code]) return BY_CODE[code]!;
  if (error?.code === '23514') return 'El plan tiene datos no válidos.';
  if (/JWT|not authenticated|401/i.test(msg)) return BY_CODE.UNAUTHENTICATED!;
  if (/fetch|network|Failed to/i.test(msg)) return 'Sin conexión. Intenta cuando tengas red.';
  return 'No se pudo completar. Intenta de nuevo.';
}

/** Funciones del gym que reciben p_gym_id (contrato-base.md). Las demás son de la persona y no lo llevan. */
const GYM_RPCS = new Set([
  'appointment_pros', 'appointment_slots', 'book_appointment', 'cancel_appointment', 'my_appointments', 'my_plan_files',
  'challenge_status', 'chat_mark_read', 'chat_messages_page', 'chat_send', 'chat_threads', 'chat_unread_count',
  'gym_info', 'gym_live', 'gym_routines', 'pro_accept_invite', 'pro_end_link', 'pro_status', 'pro_client_health', 'pro_health_flags',
]);

/** Agrega el gym activo a las funciones del gym (sin pisar un p_gym_id explícito). */
export function withGym(fn: string, args?: Record<string, unknown>): Record<string, unknown> | undefined {
  const gymId = getActiveGymId();
  if (!gymId || !GYM_RPCS.has(fn) || (args && 'p_gym_id' in args)) return args;
  return { ...(args ?? {}), p_gym_id: gymId };
}

export async function call<T>(fn: string, args?: Record<string, unknown>, notFound?: string, invalid?: string, byCode?: Record<string, string>): Promise<T> {
  args = withGym(fn, args);
  const cloud = getCloud();
  if (!cloud) throw new ProError('La nube no está configurada en esta compilación.');
  let res: { data: unknown; error: { message?: string; code?: string } | null };
  try {
    res = await cloud.supabase.rpc(fn, args);
  } catch (cause) {
    throw new ProError(proErrorMessage(cause as { message?: string }, notFound));
  }
  if (res.error) {
    if (invalid && /ATHLETE:VALIDATION_FAILED/.test(res.error.message ?? '')) throw new ProError(invalid);
    const code = /ATHLETE:([A-Z_]+)/.exec(res.error.message ?? '')?.[1];
    if (code && byCode?.[code]) throw new ProError(byCode[code]!);
    throw new ProError(proErrorMessage(res.error, notFound));
  }
  return res.data as T;
}

/** null si no hay nube o no hay sesión (sin error: la pantalla simplemente no muestra el modo). */
export async function fetchProStatus(): Promise<ProStatus | null> {
  const cloud = getCloud();
  if (!cloud) return null;
  try {
    const { data } = await cloud.supabase.auth.getSession();
    if (!data.session) return null;
  } catch { return null; }
  return call<ProStatus>('pro_status');
}

export const proApi = {
  status: () => call<ProStatus>('pro_status'),
  acceptInvite: (code: string) => call<{ linkId: string; name: string; scope?: 'nutrition' | 'training' }>('pro_accept_invite', { p_code: code.trim().toUpperCase() },
    'El código no es válido, ya se usó o venció. Pídele uno nuevo a tu nutriólogo.'),
  endLink: (linkId: string) => call<void>('pro_end_link', { p_link_id: linkId }),
};
