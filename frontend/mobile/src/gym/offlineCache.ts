import * as SecureStore from 'expo-secure-store';
import { isLocalDate } from '@/lib/localDate';
import type { GymInfo, GymStatus, MyGym } from './gymApi';

const idPart = (userId: string) => userId.replace(/[^a-zA-Z0-9]/g, '');
const gymKey = (userId: string) => `athlete3.gym.last.${idPart(userId)}`;
const historyKey = (userId: string) => `athlete3.history.start.${idPart(userId)}`;
const promptKey = (userId: string) => `athlete3.gym-prompt.${idPart(userId)}`;

export type CachedGymSnapshot = { gyms: MyGym[]; infoById: Record<string, GymInfo> };

export async function readGymSnapshot(userId: string): Promise<CachedGymSnapshot | null> {
  try { const raw = await SecureStore.getItemAsync(gymKey(userId)); return raw ? JSON.parse(raw) as CachedGymSnapshot : null; }
  catch { return null; }
}

export async function writeGyms(userId: string, gyms: MyGym[]) {
  const current = await readGymSnapshot(userId);
  await SecureStore.setItemAsync(gymKey(userId), JSON.stringify({ gyms, infoById: current?.infoById ?? {} })).catch(() => undefined);
}

export async function writeGymStatus(userId: string, gymId: string, membership: GymStatus) {
  const current = await readGymSnapshot(userId);
  if (!current) return;
  await SecureStore.setItemAsync(gymKey(userId), JSON.stringify({
    ...current,
    gyms: current.gyms.map((gym) => gym.id === gymId ? { ...gym, membership } : gym),
  })).catch(() => undefined);
}

export async function writeGymInfo(userId: string, info: GymInfo) {
  const current = await readGymSnapshot(userId);
  if (!current) return;
  await SecureStore.setItemAsync(gymKey(userId), JSON.stringify({ ...current, infoById: { ...current.infoById, [info.id]: info } })).catch(() => undefined);
}

export async function readHistoryStartDate(userId: string): Promise<string | null> {
  try { const value = await SecureStore.getItemAsync(historyKey(userId)); return isLocalDate(value) ? value : null; } catch { return null; }
}

export async function writeHistoryStartDate(userId: string, startDate: string | null) {
  try {
    if (startDate) await SecureStore.setItemAsync(historyKey(userId), startDate);
    else await SecureStore.deleteItemAsync(historyKey(userId));
  } catch { /* cache best effort; server remains authoritative */ }
}

export const gymPromptStorageKey = promptKey;
