import { DEMO, supabase } from './supabase';

/**
 * Qué gimnasio es este panel. Un solo build sirve a todos los gyms:
 *  - En producción, por el subdominio: trainingclub.lirca.com.mx → "trainingclub".
 *  - En pruebas o sin subdominio: ?gym=trainingclub (se recuerda en esta pestaña).
 * El slug es el mismo que se da al crear el gym en el panel ATHLETE → Gimnasios.
 */
const RESERVED = new Set(['www', 'panel', 'mundofit', 'athlete', 'gimnasios', 'mail']);
const KEY = 'athlete.gym.slug';

export function slugFromLocation(loc: { hostname: string; search: string } = window.location): string | null {
  if (DEMO) return 'demo';
  const q = new URLSearchParams(loc.search).get('gym');
  if (q) { try { sessionStorage.setItem(KEY, q.toLowerCase()); } catch { /* sin almacenamiento */ } return q.toLowerCase(); }
  const host = loc.hostname.toLowerCase();
  const m = /^([a-z0-9-]+)\.lirca\.com\.mx$/.exec(host);
  if (m && !RESERVED.has(m[1]!)) return m[1]!;
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}

export type GymBrand = { logoUrl: string | null; primaryColor: string; accentColor: string | null; tagline: string | null };
export type ActiveGym = { id: string; slug: string; name: string; roles: string[]; brand: GymBrand; rawBrand: Record<string, unknown> };

const ATHLETE_BLUE = '#1769FF';
let current: ActiveGym | null = null;

/** El gym activo (lo usa api.ts para mandar p_gym_id en cada llamada). */
export function activeGym(): ActiveGym | null { return current; }

export function brandFrom(raw: unknown): GymBrand {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  return {
    logoUrl: typeof b.logoUrl === 'string' && (/^https:\/\//.test(b.logoUrl) || (DEMO && b.logoUrl.startsWith('blob:'))) ? b.logoUrl : null,
    primaryColor: color(b.primaryColor) ?? ATHLETE_BLUE,
    accentColor: color(b.accentColor),
    tagline: typeof b.tagline === 'string' ? b.tagline : typeof b.phrase === 'string' ? b.phrase : null,
  };
}

/**
 * Tras entrar: busca el gym del subdominio entre los gyms donde trabaja esta cuenta (panel_me).
 * Si no trabaja en ese gym, no entra (el permiso real lo vuelve a revisar cada función de la base).
 */
export async function resolveGym(slug: string | null): Promise<ActiveGym> {
  if (!supabase) throw new Error('Panel sin configurar');
  const { data, error } = await supabase.rpc('panel_me');
  if (error) throw new Error('No se pudo cargar tu cuenta. Intenta de nuevo.');
  const gyms = (Array.isArray((data as { gyms?: unknown })?.gyms) ? (data as { gyms: Array<Record<string, unknown>> }).gyms : []);
  const pick = slug ? gyms.find((g) => g.slug === slug) : gyms.length === 1 ? gyms[0] : undefined;
  if (!pick) throw new Error(slug ? 'Tu cuenta no tiene acceso a este gimnasio. Pide al dueño que te agregue a su equipo.' : 'Abre el panel desde la dirección de tu gimnasio (por ejemplo tugym.lirca.com.mx).');
  current = { id: String(pick.id), slug: String(pick.slug), name: String(pick.name ?? ''), roles: Array.isArray(pick.roles) ? pick.roles.map(String) : [], brand: brandFrom(pick.brand), rawBrand: (pick.brand && typeof pick.brand === 'object' ? pick.brand : {}) as Record<string, unknown> };
  applyBrand(current);
  return current;
}

/** Pinta el panel con los colores del gym (variables CSS) y pone su nombre en la pestaña. */
export function applyBrand(g: ActiveGym): void {
  const root = document.documentElement.style;
  root.setProperty('--gym', g.brand.primaryColor);
  document.title = `${g.name} · Panel`;
}

/** Nombre bonito a partir del slug, para la pantalla de entrada antes de iniciar sesión. */
export function prettySlug(slug: string | null): string {
  return slug ? slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 'tu gimnasio';
}

export function resetGym(): void { current = null; }

/** Quita el nombre del gym al inicio del nombre de una sede ("Training Club Centro" → "Centro"). */
export function gymPrefix(): RegExp {
  const n = current?.name.trim();
  return n ? new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i') : /^(?!)/;
}

/** Logo para hojas impresas (rutinas, dietas): el del gym si lo subió; si no, el de ATHLETE. */
export function printLogo(base: string, dark: boolean): string {
  return current?.brand.logoUrl ?? `${base}brand/${dark ? 'lockup.png' : 'lockup-light.png'}`;
}

export function gymName(): string { return current?.name || 'tu gimnasio'; }

// ---------- Marca pública (antes de iniciar sesión) ----------
let publicGym: ActiveGym | null = null;
const listeners = new Set<() => void>();

/** Pide a la base el nombre, logo y color del gym del subdominio (función pública, sin datos privados). */
export async function loadPublicBrand(slug: string | null): Promise<ActiveGym | null> {
  if (!supabase || !slug) return null;
  const { data, error } = await supabase.rpc('gym_public_brand', { p_slug: slug });
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  publicGym = { id: '', slug: String(d.slug), name: String(d.name ?? ''), roles: [], brand: brandFrom(d), rawBrand: {} };
  if (!current) applyBrand(publicGym);
  listeners.forEach((l) => l());
  return publicGym;
}
export function getPublicGym(): ActiveGym | null { return publicGym; }
export function onPublicGym(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

/** Tras guardar en Configuración: el panel cambia de color y logo al momento. */
export function updateActiveBrand(raw: Record<string, unknown>): ActiveGym | null {
  if (!current) return null;
  current = { ...current, rawBrand: raw, brand: brandFrom(raw) };
  applyBrand(current);
  listeners.forEach((l) => l());
  return current;
}
export function getActiveGym(): ActiveGym | null { return current; }
