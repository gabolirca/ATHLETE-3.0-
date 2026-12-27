// Lógica pura (con pruebas en tests/unit): de lo que responde RevenueCat a lo que se guarda en la base.

export type Suscripcion = {
  gives_access?: boolean; status?: string; store?: string; environment?: string;
  current_period_ends_at?: number | null; ends_at?: number | null;
  entitlements?: { items?: Array<{ lookup_key?: string }> };
  total_revenue_in_usd?: { gross?: number } | null;
};
export type Estado = { tier: 'pro' | 'olimpico' | null; expiresAt: string | null; reference: string | null; isTest: boolean; /** Todavía no ha pagado nada (regalo o prueba): no genera comisión. */ isFree: boolean };

const DIA = 86_400_000;
const NADA: Estado = { tier: null, expiresAt: null, reference: null, isTest: false, isFree: false };

/** La mejor suscripción vigente: Olímpico antes que Pro, pagada antes que de prueba, y la que dure más. */
export function estadoDe(subs: Suscripcion[], ahora = Date.now()): Estado {
  const vigentes = subs.flatMap((s) => {
    if (!s.gives_access) return [];
    const claves = (s.entitlements?.items ?? []).map((e) => e.lookup_key);
    const tier = claves.includes('olimpico') ? 'olimpico' as const : claves.includes('pro') ? 'pro' as const : null;
    if (!tier) return [];
    const fin = s.current_period_ends_at ?? s.ends_at ?? 0;
    // Falló el cobro y la tienda sigue reintentando: el acceso sigue unos días; el aviso de vencimiento lo corta antes si toca.
    const hasta = s.status === 'in_grace_period' ? Math.max(fin, ahora + 3 * DIA) : fin;
    // La tienda de prueba puede seguir diciendo "con acceso" ya vencida: manda la fecha.
    if (hasta <= ahora) return [];
    return [{ tier, hasta, isTest: s.environment !== 'production', reference: s.store ?? 'tienda', isFree: s.total_revenue_in_usd?.gross === 0 }];
  });
  vigentes.sort((a, b) => Number(b.tier === 'olimpico') - Number(a.tier === 'olimpico') || Number(a.isTest) - Number(b.isTest) || b.hasta - a.hasta);
  const m = vigentes[0];
  return m ? { tier: m.tier, expiresAt: new Date(m.hasta).toISOString(), reference: m.reference, isTest: m.isTest, isFree: m.isFree } : NADA;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cuentas de ATHLETE que toca un aviso (en una transferencia son dos). Los identificadores anónimos se ignoran. */
export function cuentasDe(evento: Record<string, unknown> | null | undefined): string[] {
  if (!evento) return [];
  const lista = (v: unknown) => (Array.isArray(v) ? v : [v]);
  const ids = [evento.app_user_id, evento.original_app_user_id, ...lista(evento.aliases), ...lista(evento.transferred_from), ...lista(evento.transferred_to)];
  return [...new Set(ids.filter((v): v is string => typeof v === 'string' && UUID.test(v)).map((v) => v.toLowerCase()))].slice(0, 10);
}

/** Compara secretos sin revelar por tiempo en qué letra difieren. */
export function mismoSecreto(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
