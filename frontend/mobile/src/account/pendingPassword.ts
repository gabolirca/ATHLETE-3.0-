/**
 * Tras entrar con código desde la pantalla inicial, la app todavía no tiene pantallas montadas: aquí se recuerda que
 * falta crear (o renovar) la contraseña, y el Inicio la abre en cuanto se monta, antes de la bienvenida.
 */
export type PendingPasswordMode = 'create' | 'reset';
let pending: PendingPasswordMode | null = null;

export function setPendingPassword(mode: PendingPasswordMode) { pending = mode; }
export function takePendingPassword(): PendingPasswordMode | null { const m = pending; pending = null; return m; }
