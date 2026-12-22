// =====================================================================================
// ATHLETE · Invitar a seguir en ATHLETE a quien su gimnasio dio de baja (o dejó de pagar).
//
// POST (panel ATHLETE, solo LIRCA): { userIds: string[] } con la sesión del admin.
//   La base decide a quién sí (platform_invite_targets: exige admin, salta a quien pidió no recibir
//   mensajes y deja registrado que se invitó). Aquí solo se manda el correo con Resend.
// GET ?baja=<token>: liga del correo para no recibir más mensajes (sin sesión; el token es secreto).
//
// Secretos del proyecto: RESEND_API_KEY. Opcionales: INVITE_FROM (por defecto ATHLETE <no-reply@lirca.com.mx>).
// SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase; nunca salen de aquí.
// Se despliega con --no-verify-jwt (la liga de baja no lleva sesión); el POST valida la sesión en la base.
// =====================================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const URL_BASE = Deno.env.get('SUPABASE_URL') ?? '';
const FROM = Deno.env.get('INVITE_FROM') ?? 'ATHLETE <no-reply@lirca.com.mx>';
const LOGO = 'https://lirca.com.mx/athlete-email-logo.png';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const html = (body: string, status = 200) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ATHLETE</title>
<body style="margin:0;background:#141414;color:#fff;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;display:grid;place-items:center;min-height:100vh">
<div style="max-width:420px;padding:32px;text-align:center"><img src="${LOGO}" width="240" alt="ATHLETE"><p style="font-size:17px;line-height:1.5">${body}</p></div></body>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function correo(nombre: string, gym: string, ligaBaja: string): string {
  const n = esc(nombre.split(' ')[0] || 'Hola');
  return `<!doctype html><html><body style="margin:0;background:#0a0a0a;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#fff">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:32px 12px"><tr><td align="center">
<table width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#141414;border-radius:18px;padding:32px">
<tr><td align="center"><img src="${LOGO}" width="300" height="46" alt="ATHLETE" style="display:block;border:0"></td></tr>
<tr><td style="padding-top:24px;font-size:20px;font-weight:700">${n}, tu progreso sigue aquí</td></tr>
<tr><td style="padding-top:12px;font-size:15px;line-height:1.6;color:#d4d4d4">
Vimos que ya no estás con <b>${esc(gym)}</b>. Tu cuenta, tus rutinas y tu historial de entrenamiento siguen guardados en ATHLETE.
Si quieres seguir entrenando con la app por tu cuenta, entra con este mismo correo y elige un plan individual.
</td></tr>
<tr><td style="padding-top:22px"><div style="border:1px solid #1769FF;border-radius:12px;padding:14px 16px;font-size:14px;color:#fff">
Abre la app <b>ATHLETE</b> → <b>Mi plan</b> para ver las opciones.</div></td></tr>
<tr><td style="padding-top:26px;font-size:12px;color:#8a8a8a;line-height:1.6">
Te escribimos porque tu gimnasio usaba ATHLETE. Si no quieres recibir más mensajes, <a href="${ligaBaja}" style="color:#8ab4ff">da clic aquí</a>.<br>ATHLETE · by LIRCA
</td></tr></table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const token = url.searchParams.get('baja') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(token)) return html('La liga no es válida.', 400);
    const admin = createClient(URL_BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { db: { schema: 'athlete3' } });
    const { data, error } = await admin.rpc('athlete_invite_opt_out', { p_token: token });
    if (error) return html('No pudimos registrar tu solicitud. Intenta más tarde.', 500);
    return html(data ? 'Listo: ya no te mandaremos más mensajes de ATHLETE.' : 'La liga ya no es válida.');
  }

  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const llave = Deno.env.get('RESEND_API_KEY');
  if (!llave) return json({ error: 'Falta configurar RESEND_API_KEY en Supabase.' }, 500);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'ATHLETE:UNAUTHENTICATED' }, 401);

  let ids: string[] = [];
  try {
    const body = await req.json();
    ids = Array.isArray(body?.userIds) ? body.userIds.filter((x: unknown) => typeof x === 'string') : [];
  } catch {
    return json({ error: 'ATHLETE:VALIDATION_FAILED' }, 400);
  }
  if (ids.length === 0 || ids.length > 200) return json({ error: 'ATHLETE:VALIDATION_FAILED de 1 a 200 personas por envío' }, 400);

  const sb = createClient(URL_BASE, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    db: { schema: 'athlete3' }, global: { headers: { Authorization: auth } },
  });
  const { data: targets, error } = await sb.rpc('platform_invite_targets', { p_user_ids: ids });
  if (error) return json({ error: error.message }, /FORBIDDEN/.test(error.message) ? 403 : 400);

  const lista = (targets ?? []) as Array<{ email: string; name: string; gymName: string; optOutToken: string }>;
  let enviados = 0;
  const fallos: string[] = [];
  // Resend acepta hasta 100 correos por llamada en /emails/batch.
  for (let i = 0; i < lista.length; i += 100) {
    const lote = lista.slice(i, i + 100).map((t) => ({
      from: FROM,
      to: [t.email],
      subject: 'Tu progreso sigue en ATHLETE',
      html: correo(t.name ?? '', t.gymName ?? 'tu gimnasio', `${URL_BASE}/functions/v1/invitar-athlete?baja=${t.optOutToken}`),
      headers: { 'List-Unsubscribe': `<${URL_BASE}/functions/v1/invitar-athlete?baja=${t.optOutToken}>` },
    }));
    const r = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(lote),
    });
    if (r.ok) enviados += lote.length;
    else fallos.push(`Resend ${r.status}`);
  }
  return json({ pedidos: ids.length, enviados, omitidos: ids.length - lista.length, fallos });
});
