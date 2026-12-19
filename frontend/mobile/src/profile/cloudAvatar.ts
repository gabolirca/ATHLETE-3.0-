import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { getCloud } from '@/account/cloud';

/**
 * Foto de perfil en la nube (bucket privado `avatars`): la ven tú y tu coach / nutriólogo (o tus atletas/pacientes).
 * La copia del teléfono sigue mandando para ti; esto solo la comparte con quienes trabajas.
 */
const UPLOADED_KEY = 'athlete3.avatar.uploaded';

function base64ToBytes(b64: string): Uint8Array {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function session() {
  const cloud = getCloud();
  if (!cloud) return null;
  try { const s = (await cloud.supabase.auth.getSession()).data.session; return s ? { cloud, uid: s.user.id } : null; } catch { return null; }
}

/** Sube la foto local si cambió desde la última vez. Sin sesión o sin red no hace nada (se reintenta después). */
export async function syncAvatarToCloud(localUri: string | null): Promise<void> {
  const s = await session();
  if (!s) return;
  const marker = `${s.uid}|${localUri ?? ''}`;
  if ((await SecureStore.getItemAsync(UPLOADED_KEY).catch(() => null)) === marker) return;
  if (!localUri) {
    await s.cloud.supabase.rpc('clear_my_avatar');
  } else {
    const b64 = await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 });
    const path = `${s.uid}/avatar-${Date.now()}.jpg`;
    const up = await s.cloud.supabase.storage.from('avatars').upload(path, base64ToBytes(b64), { contentType: 'image/jpeg', upsert: true });
    if (up.error) return;
    const r = await s.cloud.supabase.rpc('set_my_avatar', { p_path: path });
    if (r.error) return;
  }
  await SecureStore.setItemAsync(UPLOADED_KEY, marker).catch(() => undefined);
}

// ---- Fotos de otras personas (con enlace temporal en memoria ~50 min) ----
const cache = new Map<string, { url: string | null; at: number }>();
const TTL = 50 * 60_000;
/** Si alguien aún no tenía foto, se vuelve a preguntar pronto (pudo subirla hace un momento desde su teléfono). */
const TTL_EMPTY = 60_000;

export async function peerAvatarUrls(ids: string[]): Promise<Record<string, string | null>> {
  const now = Date.now();
  const missing = [...new Set(ids)].filter((id) => { const c = cache.get(id); return !c || now - c.at > (c.url ? TTL : TTL_EMPTY); });
  if (missing.length) {
    const s = await session();
    if (s) {
      try {
        const r = await s.cloud.supabase.rpc('avatars_of', { p_ids: missing });
        const paths = (r.data ?? {}) as Record<string, string>;
        const list = Object.values(paths);
        const signed = list.length ? await s.cloud.supabase.storage.from('avatars').createSignedUrls(list, 3600) : { data: [] as Array<{ path: string | null; signedUrl: string }> };
        const byPath = new Map((signed.data ?? []).map((x) => [x.path, x.signedUrl]));
        missing.forEach((id) => cache.set(id, { url: paths[id] ? byPath.get(paths[id]!) ?? null : null, at: now }));
      } catch { /* sin red: se muestran iniciales */ }
    }
  }
  return Object.fromEntries(ids.map((id) => [id, cache.get(id)?.url ?? null]));
}

export function usePeerAvatars(ids: string[]): Record<string, string | null> {
  const key = [...new Set(ids)].sort().join(',');
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  // Se vuelve a pedir cada vez que la pantalla toma el foco (la otra persona pudo cambiar su foto).
  useFocusEffect(useCallback(() => {
    if (!key) return;
    let alive = true;
    void peerAvatarUrls(key.split(',')).then((u) => { if (alive) setUrls(u); });
    return () => { alive = false; };
  }, [key]));
  return urls;
}
