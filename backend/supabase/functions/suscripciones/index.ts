// =====================================================================================
// ATHLETE · Suscripciones (RevenueCat → base)
//
// Entra de dos formas:
//  - RevenueCat avisa (compra, renovación, cancelación, vencimiento…) con su secreto en Authorization.
//  - La app, justo después de comprar o restaurar, con la sesión de la persona (solo revisa SU cuenta).
// En los dos casos NO se confía en lo que llega: se le pregunta a RevenueCat qué está vigente y eso se guarda.
// Así da igual si un aviso llega repetido, tarde o en desorden.
//
// Secretos (Supabase → Edge Functions → Secrets):
//  REVENUECAT_SECRET_KEY     llave secreta v2, solo con permiso de leer suscripciones de clientes
//  REVENUECAT_PROJECT_ID     projf632c13b
//  REVENUECAT_WEBHOOK_SECRET lo que RevenueCat manda en Authorization
// Se publica con verify_jwt = false (config.toml): ella misma revisa sesión o secreto.
// =====================================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { cuentasDe, estadoDe, mismoSecreto, type Suscripcion } from './estado.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
const API = 'https://api.revenuecat.com';

async function suscripcionesDe(uid: string, proyecto: string, llave: string): Promise<Suscripcion[]> {
  const todas: Suscripcion[] = [];
  let ruta: string | null = `/v2/projects/${encodeURIComponent(proyecto)}/customers/${encodeURIComponent(uid)}/subscriptions?limit=50`;
  for (let i = 0; ruta && i < 5; i++) {
    const r: Response = await fetch(API + ruta, { headers: { Authorization: `Bearer ${llave}` }, signal: AbortSignal.timeout(10_000) });
    if (r.status === 404) return []; // nunca ha comprado
    if (!r.ok) throw new Error(`RevenueCat respondió ${r.status}`);
    const pagina = await r.json() as { items?: Suscripcion[]; next_page?: string | null };
    todas.push(...(pagina.items ?? []));
    ruta = pagina.next_page?.startsWith('/v2/') ? pagina.next_page : null;
  }
  return todas;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'METHOD' }, 405);
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const llave = Deno.env.get('REVENUECAT_SECRET_KEY')?.trim() ?? '';
  const proyecto = Deno.env.get('REVENUECAT_PROJECT_ID')?.trim() ?? '';
  const secreto = Deno.env.get('REVENUECAT_WEBHOOK_SECRET')?.trim() ?? '';
  const auth = req.headers.get('Authorization') ?? '';

  let cuentas: string[];
  if (mismoSecreto(auth, secreto)) {
    const cuerpo = await req.json().catch(() => null) as { event?: Record<string, unknown> } | null;
    cuentas = cuentasDe(cuerpo?.event);
    if (!cuentas.length) return responder({ ok: true, cuentas: 0 }); // aviso de prueba o persona sin cuenta
  } else {
    if (!auth.startsWith('Bearer ')) return responder({ error: 'UNAUTHENTICATED' }, 401);
    const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      db: { schema: 'athlete3' }, auth: { persistSession: false }, global: { headers: { Authorization: auth } },
    });
    const { data } = await usuario.auth.getUser(auth.slice(7));
    if (!data?.user) return responder({ error: 'UNAUTHENTICATED' }, 401);
    const { error: limite } = await usuario.rpc('subscription_kick');
    if (limite) return responder({ error: /RATE_LIMITED/.test(limite.message) ? 'RATE_LIMITED' : 'NOT_READY' }, /RATE_LIMITED/.test(limite.message) ? 429 : 503);
    cuentas = [data.user.id];
  }
  if (!llave || !proyecto) return responder({ error: 'NOT_CONFIGURED' }, 503);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { db: { schema: 'athlete3' }, auth: { persistSession: false } });
  let plan: string | null = null;
  try {
    for (const uid of cuentas) {
      const e = estadoDe(await suscripcionesDe(uid, proyecto, llave));
      const { error } = await admin.rpc('sync_store_subscription', { p_user_id: uid, p_tier: e.tier, p_expires_at: e.expiresAt, p_reference: e.reference, p_is_test: e.isTest, p_is_free: e.isFree });
      if (error) throw new Error(error.message.slice(0, 120));
      plan = e.tier;
    }
  } catch (e) {
    // Con error, RevenueCat vuelve a intentar solo.
    console.warn('suscripciones:', e instanceof Error ? e.message : 'error');
    return responder({ error: 'NOT_READY' }, 503);
  }
  return responder({ ok: true, cuentas: cuentas.length, plan });
});
