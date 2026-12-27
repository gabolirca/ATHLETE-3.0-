import { call, RpcError } from './rpc';

export const PRIVACY_URL = 'https://lirca.com.mx/athlete/privacidad/';
export const TERMS_URL = 'https://lirca.com.mx/athlete/terminos/';
export const DELETE_ACCOUNT_URL = 'https://lirca.com.mx/athlete/privacidad/#borrar-cuenta';

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'Esta cuenta administra el panel de ATHLETE y no se borra con un toque. Solicita el borrado y lo hacemos contigo.',
  RATE_LIMITED: 'Ya lo intentaste varias veces. Espera una hora y vuelve a intentar.',
  UNAUTHENTICATED: 'Tu sesión expiró. Vuelve a entrar y repite el borrado.',
  NETWORK: 'Sin conexión. Conéctate a internet para borrar tu cuenta.',
};

export { RpcError as DeleteAccountError };

/**
 * Borra la cuenta en el servidor (athlete3.delete_my_account: todo lo del usuario cae en cascada).
 * Después la pantalla limpia el teléfono (/erase).
 */
export async function deleteAccount(): Promise<void> {
  await call('delete_my_account', undefined, MESSAGES);
}

/** Cuentas que no se borran solas (el dueño del panel): deja la solicitud para que LIRCA la atienda. */
export const requestAccountDeletion = () => call<{ requestedAt: string }>('request_account_deletion', undefined, MESSAGES);
