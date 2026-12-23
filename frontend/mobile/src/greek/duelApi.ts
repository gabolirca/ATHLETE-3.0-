import { call } from '@/account/rpc';
import type { DuelCard } from './greek';

export type Duel = { code: string; expiresAt: string; mine: boolean; me: DuelCard; rival: DuelCard | null };
const ERRORS = {
  NOT_FOUND: 'Ese código no existe, ya venció o ya lo usó otra persona. Pide uno nuevo.',
  INVALID_STATE: 'Ese es tu propio código. Compártelo con tu rival.',
  FORBIDDEN: 'El duelo es solo para mayores de 18 años.',
  VALIDATION_FAILED: 'No se pudo usar tu figura. Revisa tus medidas y tu nombre.',
};
export const cleanDuelCode = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6);
export const duelApi = {
  create: (card: DuelCard) => call<Duel>('create_duel', { p_card: card }, ERRORS),
  accept: (code: string, card: DuelCard) => call<Duel>('accept_duel', { p_code: code, p_card: card }, ERRORS),
  mine: () => call<Duel | null>('my_duel'),
  close: (code: string) => call<boolean>('close_duel', { p_code: code }),
};
