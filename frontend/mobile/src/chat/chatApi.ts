import { getCloud } from '@/account/cloud';
import { kickPush } from '@/push/push';
import { call } from '@/pro/proApi';

/** Mini chat socio ↔ coach / nutriólogo (migración 20261120000100). Escribir por RPC; recibir al instante por Realtime. */
export type ChatRole = 'coach' | 'nutritionist' | 'client';
export type ChatThread = {
  linkId: string; scope: 'training' | 'nutrition'; peerId: string; peerName: string; peerRole: ChatRole; ended: boolean;
  lastBody: string | null; lastAt: string | null; lastMine: boolean | null; unread: number;
};
export type ChatMessage = { id: string; body: string; createdAt: string; mine: boolean; readAt: string | null; pending?: boolean };
type Row = { id: string; link_id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };

export type ReportReason = 'spam' | 'abuse' | 'inappropriate' | 'other';
export const REPORT_REASONS: ReadonlyArray<{ id: ReportReason; label: string }> = [
  { id: 'abuse', label: 'Acoso u ofensas' },
  { id: 'inappropriate', label: 'Contenido inapropiado' },
  { id: 'spam', label: 'Spam o publicidad' },
  { id: 'other', label: 'Otro motivo' },
];

export const chatApi = {
  threads: () => call<ChatThread[]>('chat_threads'),
  page: (linkId: string, before?: string) => call<ChatMessage[]>('chat_messages_page', { p_link_id: linkId, p_before: before ?? null }, 'Esta conversación ya no existe.'),
  // Después de guardar, despierta el envío del aviso push a la otra persona.
  send: (linkId: string, body: string) => call<ChatMessage>('chat_send', { p_link_id: linkId, p_body: body }, 'Esta conversación ya no existe.', 'El mensaje debe tener de 1 a 1000 caracteres.')
    .then((m) => { kickPush(); return m; }),
  markRead: (linkId: string) => call<number>('chat_mark_read', { p_link_id: linkId }),
  unread: () => call<number>('chat_unread_count'),
  // Apple 1.2: reportar (la conversación o un mensaje) y bloquear (termina el vínculo; queda de solo lectura).
  report: (linkId: string, reason: ReportReason, details?: string, messageId?: string) =>
    call<{ id: string }>('chat_report', { p_link_id: linkId, p_reason: reason, p_details: details ?? null, p_message_id: messageId ?? null }, 'Esta conversación ya no existe.', 'No se pudo enviar el reporte.'),
  block: (linkId: string) => call<void>('chat_block', { p_link_id: linkId }, 'Esta conversación ya no existe.'),
};

export async function myUserId(): Promise<string | null> {
  const cloud = getCloud();
  if (!cloud) return null;
  try { return (await cloud.supabase.auth.getSession()).data.session?.user.id ?? null; } catch { return null; }
}

/**
 * Escucha mensajes nuevos al instante. `filter`: 'link_id=eq.<id>' (una conversación) o 'recipient_id=eq.<uid>' (todo lo que me llega).
 * Devuelve la función para dejar de escuchar.
 */
export function subscribeChat(name: string, filter: string, uid: string, onMessage: (m: ChatMessage & { linkId: string }) => void): () => void {
  const cloud = getCloud();
  if (!cloud) return () => undefined;
  const channel = cloud.supabase.channel(`chat:${name}:${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes' as never, { event: 'INSERT', schema: 'athlete3', table: 'chat_messages', filter } as never, (payload: { new: Row }) => {
      const r = payload.new;
      onMessage({ id: r.id, linkId: r.link_id, body: r.body, createdAt: r.created_at, mine: r.sender_id === uid, readAt: r.read_at });
    })
    .subscribe();
  return () => { void cloud.supabase.removeChannel(channel); };
}

/** "10:42", "Ayer" o "12 nov" para la lista y las burbujas. */
export function chatTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

export const ROLE_LABEL: Record<ChatRole, (scope: ChatThread['scope']) => string> = {
  coach: () => 'Tu coach',
  nutritionist: () => 'Tu nutriólogo',
  client: (scope) => (scope === 'training' ? 'Atleta' : 'Paciente'),
};
