import { getCloud } from '@/account/cloud';
import { call } from '@/pro/proApi';

/** Citas y planes en PDF (migraciones 20261127000300 y 0400). */
export type ApptPro = { userId: string; name: string; role: 'nutritionist' | 'coach'; branches: string[] | null };
export type Slot = { startsAt: string; time: string; branch: string | null };
export type SlotDay = { date: string; slots: Slot[] };
export type MyAppointment = {
  id: string; startsAt: string; endsAt: string; minutes: number; status: 'booked' | 'done' | 'no_show' | 'cancelled';
  branch: string | null; branchName: string | null; note: string | null; professionalId: string; professionalName: string; canCancel: boolean;
};
export type PlanFile = { id: string; path: string; title: string; effectiveFrom: string; sizeBytes: number | null; createdAt: string; professionalName: string | null };

export const apptApi = {
  pros: () => call<ApptPro[]>('appointment_pros'),
  slots: (pro: string, days = 21) => call<SlotDay[]>('appointment_slots', { p_pro: pro, p_days: days }),
  book: (pro: string, startsAt: string, note: string) => call<MyAppointment>('book_appointment', { p_pro: pro, p_starts_at: startsAt, p_note: note.trim() || null },
    'Ese horario ya no está disponible.', 'Revisa tu cita: ya tienes 2 próximas con este profesional o la nota es muy larga.'),
  cancel: (id: string) => call<MyAppointment>('cancel_appointment', { p_id: id }, 'Esa cita ya no existe.'),
  mine: () => call<MyAppointment[]>('my_appointments'),
  planFiles: () => call<PlanFile[]>('my_plan_files'),
};

/** Enlace temporal (10 min) para abrir tu PDF. */
export async function planPdfUrl(path: string): Promise<string> {
  const cloud = getCloud();
  if (!cloud) throw new Error('Sin conexión a la nube.');
  const { data, error } = await cloud.supabase.storage.from('nutrition-plans').createSignedUrl(path, 600);
  if (error || !data) throw new Error('No se pudo abrir el PDF. Intenta de nuevo.');
  return data.signedUrl;
}

const TZ = 'America/Mexico_City';
export const apptDay = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
export const apptTime = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
export const isUpcoming = (a: MyAppointment, now = Date.now()) => a.status === 'booked' && Date.parse(a.endsAt) > now;
