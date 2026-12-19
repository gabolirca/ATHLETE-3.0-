import { call } from '@/pro/proApi';
import { getActiveGymId } from './activeGym';

/** Datos del gym activo (athlete3.gym_info con p_gym_id). Mismas formas que en la app de Mundo Fit. */
export type DayHours = { open: string; close: string };
export type BranchHours = { weekdays?: DayHours; saturday?: DayHours; sunday?: DayHours };
export type Branch = { slug: string; name: string; instagramUrl: string | null; address: string | null; hours: BranchHours; photoUrl?: string | null; mapsUrl?: string | null };
export type MyMembership = { gymId?: string; branchSlug: string | null; planSlug: string | null; planName?: string | null; validUntil: string | null; active: boolean; appFull: boolean; inGrace?: boolean; graceDays?: number; allBranches: boolean; branches?: string[] };
export type GymBrand = { logoUrl?: string; phrase?: string; colors?: { primary?: string } } & Record<string, unknown>;
export type GymInfo = {
  gym: { id: string; slug: string; name: string; brand: GymBrand; graceDays: number; privacyUrl: string | null } | null;
  branches: Branch[]; nutritionist: { name: string | null; whatsapp: string | null } | null;
  me: MyMembership | null; isStaff: boolean; roles?: string[]; terms?: string | null;
};

export const EMPTY_GYM: GymInfo = { gym: null, branches: [], nutritionist: null, me: null, isStaff: false, roles: [] };

const TTL_MS = 30_000;
let cache: { at: number; gymId: string | null; info: GymInfo } | null = null;
const listeners = new Set<(r: { info: GymInfo; live: boolean }) => void>();
export function _resetGymCache() { cache = null; }
export function onGymInfo(l: (r: { info: GymInfo; live: boolean }) => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

export async function loadGymInfo(options: { force?: boolean; now?: number } = {}): Promise<{ info: GymInfo; live: boolean }> {
  const now = options.now ?? Date.now();
  const gymId = getActiveGymId();
  if (!options.force && cache && cache.gymId === gymId && now - cache.at < TTL_MS) return { info: cache.info, live: true };
  try {
    const info = { ...EMPTY_GYM, ...(await call<GymInfo>('gym_info', gymId ? { p_gym_id: gymId } : {})) };
    cache = { at: now, gymId, info };
    const r = { info, live: true };
    listeners.forEach((l) => l(r));
    return r;
  } catch {
    return { info: cache?.gymId === gymId ? cache.info : EMPTY_GYM, live: false };
  }
}

export function whatsappUrl(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** Color principal de la marca del gym, o null para usar el azul de ATHLETE. */
export function brandPrimary(brand: Record<string, unknown> | null | undefined): string | null {
  const c = (brand as GymBrand | null | undefined)?.colors?.primary;
  return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null;
}
