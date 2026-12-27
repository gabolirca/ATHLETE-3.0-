import { NativeModules, Platform } from 'react-native';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import { getCloud } from '@/account/cloud';
import { pickKey } from './key';

/**
 * Compras dentro de la app (App Store / Google Play) por medio de RevenueCat.
 * La librería va fija en 11.1.1: desde la 12 ya no se instala con CocoaPods, que es lo que usa este proyecto en iPhone.
 * La app compra; el servidor decide el plan: después de comprar se le pide revisar la cuenta (función `suscripciones`).
 */
export type Period = 'month' | 'year';
export type PaidTier = 'pro' | 'olimpico';
/** `amount` y `perMonth` vienen de la tienda: sirven para decir cuánto se ahorra al pagar el año. */
export type Offer = { tier: PaidTier; period: Period; price: string; amount: number; perMonth: string | null; pkg: PurchasesPackage };

/** Lo que paga hoy. `next`: plan más bajo ya contratado para cuando termine este. */
export type Owned = { tier: PaidTier; period: Period | null; endsAt: string | null; renews: boolean; next: PaidTier | null };

const OFFERING = 'planes';
const PACKAGES: Record<string, { tier: PaidTier; period: Period }> = {
  pro_mensual: { tier: 'pro', period: 'month' }, pro_anual: { tier: 'pro', period: 'year' },
  olimpico_mensual: { tier: 'olimpico', period: 'month' }, olimpico_anual: { tier: 'olimpico', period: 'year' },
};

const storeKey = () => pickKey({
  test: process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY,
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
}, Platform.OS, __DEV__);

/** Las versiones instaladas antes de los pagos no traen el módulo nativo: ahí no se ofrece comprar. */
export const purchasesAvailable = () => Boolean(NativeModules.RNPurchases) && storeKey() !== null;
export const isTestStore = () => storeKey()?.test === true;

// Se carga hasta que hace falta, para no tocar el arranque de la app.
const sdk = () => (require('react-native-purchases') as typeof import('react-native-purchases')).default;
let configuredFor: string | null = null;

/** La compra siempre queda a nombre de la cuenta de ATHLETE con sesión, nunca anónima. */
async function connect(uid: string) {
  const key = storeKey();
  if (!key || !purchasesAvailable()) throw new Error('Las compras no están disponibles en esta versión.');
  const P = sdk();
  if (configuredFor === null) P.configure({ apiKey: key.key, appUserID: uid });
  else if (configuredFor !== uid) await P.logIn(uid);
  configuredFor = uid;
  return P;
}

/** Los planes a la venta con el precio de la tienda, y cuál ya paga esta persona (aunque su prueba gratis siga activa). */
export async function loadStore(uid: string): Promise<{ offers: Offer[]; owned: Owned | null }> {
  const P = await connect(uid);
  const [offerings, info] = await Promise.all([P.getOfferings(), P.getCustomerInfo()]);
  const offers = (offerings.all[OFFERING]?.availablePackages ?? []).flatMap((pkg) => {
    const kind = PACKAGES[pkg.identifier];
    return kind ? [{ ...kind, price: pkg.product.priceString, amount: pkg.product.price, perMonth: pkg.product.pricePerMonthString ?? null, pkg }] : [];
  });
  const tier = ownedTier(info);
  if (!tier) return { offers, owned: null };
  const active = info.entitlements.active[tier]!;
  const period = offers.find((o) => o.tier === tier && baseId(o.pkg.product.identifier) === baseId(active.productIdentifier))?.period ?? null;
  return { offers, owned: { tier, period, endsAt: active.expirationDate, renews: active.willRenew, next: tier === 'olimpico' && info.entitlements.active.pro ? 'pro' : null } };
}

/** En Google Play el identificador puede traer el plan base: `athlete_pro_mensual:mensual`. */
const baseId = (id: string) => id.split(':')[0]!;

/**
 * true = comprado; false = la persona cerró la ventana de pago.
 * `later`: bajar de plan o cambiar de mensual a anual entra cuando termina lo ya pagado; subir de plan, al momento.
 */
export async function buy(uid: string, offer: Offer, later = false): Promise<boolean> {
  const P = await connect(uid);
  try {
    // En Android hay que decir qué plan se reemplaza y cuándo; en iPhone lo resuelve Apple por el grupo de suscripción.
    const old = Platform.OS === 'android' && !isTestStore()
      ? (await P.getCustomerInfo()).activeSubscriptions.map(baseId).find((id) => id !== baseId(offer.pkg.product.identifier)) : undefined;
    const mode = P.STORE_REPLACEMENT_MODE;
    await P.purchasePackage(offer.pkg, null, old ? { oldProductIdentifier: old, replacementMode: later ? mode.DEFERRED : mode.WITH_TIME_PRORATION } : null);
    return true;
  } catch (e) {
    if ((e as { userCancelled?: boolean | null }).userCancelled) return false;
    throw new Error(purchaseMessage((e as { code?: string }).code));
  }
}

/** true = la cuenta de la tienda tenía una suscripción vigente. */
export async function restore(uid: string): Promise<boolean> {
  const P = await connect(uid);
  try { return ownedTier(await P.restorePurchases()) !== null; }
  catch (e) { throw new Error(purchaseMessage((e as { code?: string }).code)); }
}
/** Al volver de canjear un código en la App Store: trae lo que se activó fuera de la app. */
export async function syncStore(uid: string): Promise<{ offers: Offer[]; owned: Owned | null }> {
  const P = await connect(uid);
  try { await P.syncPurchasesForResult(); }
  catch { throw new Error('No pudimos revisar tu regalo. Revisa tu conexión e intenta de nuevo.'); }
  return loadStore(uid);
}
const ownedTier = (info: CustomerInfo): PaidTier | null => (info.entitlements.active.olimpico ? 'olimpico' : info.entitlements.active.pro ? 'pro' : null);

export async function manage(uid: string) { await (await connect(uid)).showManageSubscriptions(); }

/** Códigos de RevenueCat (PURCHASES_ERROR_CODE) que le sirven a la persona; lo demás, un mensaje general. */
export function purchaseMessage(code?: string): string {
  switch (code) {
    case '3': return 'Este teléfono o cuenta no permite hacer compras.';
    case '6': return 'Ya tienes esta suscripción. Toca "Restaurar compras".';
    case '7': return 'Esta suscripción está ligada a otra cuenta de ATHLETE. Entra con esa cuenta.';
    case '10': case '35': return 'Se perdió la conexión. Cuando tengas red, toca "Restaurar compras" antes de volver a intentar.';
    case '20': return 'Tu pago está pendiente de aprobación. Tu plan se activa en cuanto se apruebe.';
    default: return 'No se pudo completar la compra. Si ves un cobro, toca "Restaurar compras".';
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Pide al servidor revisar la suscripción y dice qué plan guardó. null = todavía no aparece (llega sola en unos minutos). */
export async function confirmWithServer(pause = 2000, tries = 4): Promise<PaidTier | null> {
  for (let i = 0; i < tries; i++) {
    if (i) await wait(pause);
    const cloud = getCloud();
    if (!cloud) return null;
    try {
      const { data, error } = await cloud.supabase.functions.invoke('suscripciones', { body: {} });
      const tier = (data as { plan?: PaidTier | null } | null)?.plan;
      if (!error && tier) return tier;
    } catch { /* sin red: se intenta otra vez */ }
  }
  return null;
}
