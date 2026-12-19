import { call } from '@/pro/proApi';

/** Reto del mes por sede (migración 20261121000100). Solo totales por sede: nunca datos de otra persona. */
export type BranchStanding = {
  slug: string; name: string; members: number; participants: number; finishers: number; totalDays: number; avgDays: number; mine: boolean;
};
export type ChallengeStatus = {
  month: string; title: string; goal: number; detail: string | null; daysLeft: number; myDays: number; done: boolean;
  myBranch: string | null; completedMonths: number; branches: BranchStanding[];
};

let cache: { at: number; value: ChallengeStatus } | null = null;
export function _resetChallengeCache() { cache = null; }

/** Estado del reto (cache de 60 s). null si no hay nube o sesión: la app simplemente no muestra el reto. */
export async function loadChallenge(options: { force?: boolean; now?: number } = {}): Promise<ChallengeStatus | null> {
  const now = options.now ?? Date.now();
  if (!options.force && cache && now - cache.at < 60_000) return cache.value;
  try {
    const value = await call<ChallengeStatus>('challenge_status');
    cache = { at: now, value };
    return value;
  } catch { return cache?.value ?? null; }
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** "2026-11-01" → "noviembre". */
export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? '';

/** Días entrenados: lo que diga la nube o lo de este teléfono si va adelante (aún sin sincronizar). */
export function myDaysWithLocal(status: ChallengeStatus, localDates: readonly string[]): number {
  const prefix = status.month.slice(0, 7);
  const local = new Set(localDates.filter((d) => d.startsWith(prefix))).size;
  return Math.max(status.myDays, local);
}

/** Lugar de tu sede (1 = primero). null si no tienes sede. */
export function myRank(status: ChallengeStatus): number | null {
  const i = status.branches.findIndex((b) => b.mine);
  return i < 0 ? null : i + 1;
}

export const ordinal = (n: number) => `${n}º`;
export const MEDALS = ['#F5B841', '#C9CFDA', '#D08A4E'] as const;
