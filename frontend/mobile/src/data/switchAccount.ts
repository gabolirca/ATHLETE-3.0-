import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { Directory, File } from 'expo-file-system';
import type { OpenedAthleteData } from '@athlete/data';
import { forgetAvatarLocally } from '@/profile/avatar';
import { PERSONAL_KEYS, eraseDevice } from './eraseDevice';

/**
 * Entró una cuenta distinta a la dueña de los datos de este teléfono (otra persona, o la misma persona con una cuenta
 * nueva tras borrar la anterior): se borra lo local de la cuenta anterior (base, identidad, bienvenida, foto) para
 * empezar limpio; lo de la cuenta nueva baja de la nube al sincronizar. La sesión NO se cierra.
 */
export async function resetLocalForAccountSwitch(data: OpenedAthleteData | null): Promise<string[]> {
  const dir = new Directory(SQLite.defaultDatabaseDirectory);
  const r = await eraseDevice({
    signOut: async () => undefined,
    closeData: async () => { await data?.close(); },
    listFiles: async () => (dir.exists ? dir.list().filter((e): e is File => e instanceof File).map((f) => f.name) : []),
    deleteFile: async (name) => { new File(dir, name).delete(); },
    deleteKey: (key) => SecureStore.deleteItemAsync(key),
  }, PERSONAL_KEYS);
  await forgetAvatarLocally().catch(() => undefined);
  return r.failed;
}
