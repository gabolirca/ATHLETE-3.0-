// =====================================================================================
// ATHLETE y Mundo Fit · Enviar avisos push pendientes (push_outbox → Expo Push → APNs / FCM)
//
// - La llama la app justo después de algo que genera un aviso. No recibe
//   destinatarios ni textos: solo "despierta" el envío. Los avisos los crea la base con textos fijos.
// - Las dos apps comparten esta función; cada una es otro proyecto de Expo, con su sonido y canal (ver envio.ts).
// - Con la llave de servicio (secreto del servidor) toma los pendientes, los manda a Expo y borra los tokens de
//   teléfonos que ya no existen (DeviceNotRegistered).
// - Opcional: EXPO_ACCESS_TOKEN si se activa "Enhanced security for push" en Expo.
// - CRON_SECRET: una tarea programada (recordatorios) puede entrar con este secreto en x-cron-secret.
//   Por eso la función se publica con verify_jwt = false (config.toml): ella misma revisa sesión o secreto.
// =====================================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { lotes, separar, type Aviso, type Mensaje } from './envio.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'METHOD' }, 405);
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  // Una tarea programada entra con un secreto compartido; la app, con la sesión del usuario.
  const cronSecret = Deno.env.get('CRON_SECRET')?.trim();
  const fromCron = Boolean(cronSecret) && req.headers.get('x-cron-secret') === cronSecret;
  if (!fromCron) {
    const auth = req.headers.get('Authorization') ?? '';
    if (!auth.startsWith('Bearer ')) return responder({ error: 'UNAUTHENTICATED' }, 401);
    const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      db: { schema: 'athlete3' }, auth: { persistSession: false }, global: { headers: { Authorization: auth } },
    });
    const { data } = await usuario.auth.getUser(auth.slice(7));
    if (!data?.user) return responder({ error: 'UNAUTHENTICATED' }, 401);
    // Una sesión solo puede empujar la cola unas cuantas veces por minuto (la tarea programada no tiene límite).
    const { error: limite } = await usuario.rpc('push_kick');
    if (limite) return responder({ error: /RATE_LIMITED/.test(limite.message) ? 'RATE_LIMITED' : 'NOT_READY' }, /RATE_LIMITED/.test(limite.message) ? 429 : 503);
  }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { db: { schema: 'athlete3' }, auth: { persistSession: false } });
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN')?.trim();
  let enviados = 0, fallidos = 0;
  for (let vuelta = 0; vuelta < 10; vuelta++) {
    const { data: lote, error } = await admin.rpc('claim_push_batch', { p_limit: 100 });
    if (error) { console.warn('enviar-avisos: claim', error.message.slice(0, 120)); return responder({ error: 'NOT_READY' }, 503); }
    const avisos = (lote ?? []) as Aviso[];
    if (!avisos.length) break;
    const cola: Array<{ parte: Mensaje[]; separado: boolean }> = lotes(avisos).map((parte) => ({ parte, separado: false }));
    while (cola.length) {
      const { parte, separado } = cola.shift()!;
      let r: Response;
      try {
        r = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(expoToken ? { Authorization: `Bearer ${expoToken}` } : {}) },
          body: JSON.stringify(parte),
        });
      } catch { fallidos += parte.length; console.warn('enviar-avisos: sin conexión con Expo'); continue; }
      const cuerpo = await r.json().catch(() => null) as { data?: Array<{ status: string; details?: { error?: string } }> } | null;
      if (!r.ok) {
        const grupos = separado ? null : separar(parte, cuerpo);
        if (grupos) { cola.unshift(...grupos.map((g) => ({ parte: g, separado: true }))); continue; }
        fallidos += parte.length; console.warn('enviar-avisos: Expo respondió', r.status); continue;
      }
      const muertos: string[] = [];
      (cuerpo?.data ?? []).forEach((t, k) => {
        if (t.status === 'ok') enviados++;
        else { fallidos++; if (t.details?.error === 'DeviceNotRegistered') muertos.push(parte[k]!.to); else console.warn('enviar-avisos: rechazado', t.details?.error ?? 'sin detalle'); }
      });
      if (muertos.length) await admin.rpc('drop_push_tokens', { p_tokens: muertos });
    }
  }
  return responder({ enviados, fallidos });
});
