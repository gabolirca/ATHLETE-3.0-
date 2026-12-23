import type { Entitlement } from './fullVersion';

/**
 * En qué momento está la persona respecto a su plan, para saber qué decirle en Inicio:
 *  guest = sin cuenta · free = plan gratuito con la prueba sin usar · trial = en prueba · ended = ya usó su prueba
 *  none = no hay nada que ofrecer (gimnasio, cortesía o suscripción).
 */
export type PlanMoment = 'guest' | 'free' | 'trial' | 'ended' | 'none';

export function planMoment(p: Entitlement & { signedIn: boolean }, now = Date.now()): PlanMoment {
  if (!p.signedIn) return 'guest';
  if (p.full && p.source === 'trial') return p.expiresAt && Date.parse(p.expiresAt) <= now ? 'ended' : 'trial';
  if (p.full) return 'none';
  return p.trialUsed ? 'ended' : 'free';
}

/** Días que quedan, contando el de hoy (nunca 0 mientras siga activa). */
export function trialDaysLeft(expiresAt: string | null, now = Date.now()): number {
  return expiresAt ? Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 86_400_000)) : 0;
}

/** "Ahora no" vuelve a los 7 días; el aviso de que terminó la prueba se cierra para siempre. */
export function isDismissed(moment: PlanMoment, dismissedAt: string | null, now = Date.now()): boolean {
  if (!dismissedAt) return false;
  return moment === 'ended' || now - Number(dismissedAt) < 7 * 86_400_000;
}

/**
 * Quien toca "Reclamar" sin sesión primero entra a su cuenta. Se recuerda (solo mientras la app siga abierta, 30 min)
 * para activar la prueba al volver, sin pedirle otro toque.
 */
let claimedAt: number | null = null;
export const rememberClaim = (now = Date.now()) => { claimedAt = now; };
export function takeClaim(now = Date.now()): boolean {
  const ok = claimedAt !== null && now - claimedAt < 30 * 60_000;
  claimedAt = null;
  return ok;
}
