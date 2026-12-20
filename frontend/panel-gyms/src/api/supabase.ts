import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (key && /^sb_secret_|service_role/.test(key)) {
  throw new Error('Usa únicamente la llave PUBLICABLE de Supabase, nunca service_role ni sb_secret_.');
}

export const supabase =
  url && key
    ? createClient(url, key, {
        db: { schema: 'athlete3' },
        auth: { persistSession: true, autoRefreshToken: true },
      })
    : null;

export const useMockApi =
  import.meta.env.VITE_USE_MOCK_API !== 'false' || !supabase;
