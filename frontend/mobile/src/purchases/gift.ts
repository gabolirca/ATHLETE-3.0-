import type { PaidTier } from './purchases';

/** Regalo que trae el código de un atleta. Lo activa Apple con una oferta del mismo nombre; la app solo lo ofrece. */
export type Gift = { plan: PaidTier; period: string };

const PERIODS: Record<string, string> = { P3D: '3 días', P1W: '7 días', P2W: '14 días', P1M: '1 mes', P2M: '2 meses', P3M: '3 meses', P6M: '6 meses', P1Y: '1 año' };
export const giftTime = (period: string) => PERIODS[period] ?? null;

/** Número de ATHLETE en la App Store (App Store Connect → Información de la app). */
const APP_STORE_ID = '6849704534';
/** Página de canje de Apple con el código ya escrito. */
export const redeemUrl = (code: string) => `https://apps.apple.com/redeem?ctx=offercodes&id=${APP_STORE_ID}&code=${encodeURIComponent(code)}`;
