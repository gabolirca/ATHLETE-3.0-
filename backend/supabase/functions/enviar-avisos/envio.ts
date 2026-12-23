/**
 * Arma los envíos a Expo. ATHLETE y Mundo Fit son dos proyectos de Expo distintos y comparten esta función:
 * - Expo rechaza TODO el lote si trae teléfonos de dos proyectos (PUSH_TOO_MANY_EXPERIENCE_IDS), por eso va separado.
 * - Cada app tiene su sonido y su canal de Android.
 */
export type Aviso = { to: string; title: string; body: string; data: Record<string, unknown> };
export type Mensaje = Aviso & { sound: string; priority: 'high'; channelId: string };

const APPS = {
  athlete: { sound: 'discos.wav', channelId: 'avisos' },
  mundofit: { sound: 'mundofit.wav', channelId: 'avisos-mf' },
} as const;
type App = keyof typeof APPS;

const mensaje = (a: Aviso, app: App): Mensaje => ({ ...a, ...APPS[app], priority: 'high' });

/** Lotes de hasta 100, sin mezclar apps. Los de ATHLETE vienen marcados por la base (data.app = 'athlete'). */
export function lotes(avisos: Aviso[]): Mensaje[][] {
  const out: Mensaje[][] = [];
  for (const app of ['mundofit', 'athlete'] as const) {
    const suyos = avisos.filter((a) => (a.data?.app === 'athlete' ? 'athlete' : 'mundofit') === app).map((a) => mensaje(a, app));
    for (let i = 0; i < suyos.length; i += 100) out.push(suyos.slice(i, i + 100));
  }
  return out;
}

/**
 * Un teléfono con una versión anterior de ATHLETE todavía puede estar registrado como Mundo Fit. Si Expo avisa que el
 * lote mezcla proyectos, dice qué teléfonos son de cuál: se separa con eso y se manda otra vez. null = otro error.
 */
export function separar(parte: Mensaje[], respuesta: unknown): Mensaje[][] | null {
  const errores = (respuesta as { errors?: Array<{ code?: string; details?: Record<string, unknown> }> } | null)?.errors;
  const e = errores?.find((x) => x.code === 'PUSH_TOO_MANY_EXPERIENCE_IDS');
  if (!e?.details) return null;
  const grupos: Mensaje[][] = [];
  for (const [proyecto, tokens] of Object.entries(e.details)) {
    if (!Array.isArray(tokens)) continue;
    const app: App = proyecto.endsWith('/athlete') ? 'athlete' : 'mundofit';
    const suyos = parte.filter((m) => tokens.includes(m.to)).map((m) => ({ ...m, ...APPS[app] }));
    if (suyos.length) grupos.push(suyos);
  }
  return grupos.length > 1 ? grupos : null;
}
