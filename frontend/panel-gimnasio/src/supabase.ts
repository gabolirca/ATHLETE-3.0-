import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { demoClient } from './demo';

/** Compilación de demostración (VITE_DEMO=true): datos inventados, nada toca la base real. */
export const DEMO = import.meta.env.VITE_DEMO === 'true';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
if (key && /^sb_secret_|service_role/.test(key)) throw new Error('Usa la clave PUBLICABLE (sb_publishable_…), nunca la secreta.');

/** Cliente de Supabase del panel. Solo la clave publicable: todo lo protege RLS y los permisos de cada función. */
export const supabase: SupabaseClient<any, any, any> | null = DEMO
  ? (demoClient as unknown as SupabaseClient<any, any, any>)
  : url && key ? createClient(url, key, { db: { schema: 'athlete3' }, auth: { persistSession: true, autoRefreshToken: true } }) : null;
export const configError = supabase ? null : 'Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY en frontend/panel-gimnasio/.env';
