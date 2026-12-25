import { supabase } from './supabase';
import { activeGym } from './gym';
import type { HealthProfile } from '../../../shared/domain/src/health';

export type DayHours = { open: string; close: string };
export type Branch = { slug: string; name: string; hours: { weekdays?: DayHours; saturday?: DayHours; sunday?: DayHours } };
export type Plan = {
  slug: string; name: string; kind: 'membership' | 'fee'; priceMxn: number; allBranches: boolean; note: string | null;
  /** Meses que dura (null en la inscripción). */
  durationMonths?: number | null;
  /** Sedes que cubre (Multipass / Golden). null = solo la sede del socio. */
  branches?: string[] | null;
  requiresFee?: boolean;
  family?: 'single' | 'multipass' | 'golden' | 'fee';
  /** Precio distinto por sede, si algún día lo hay: { centro: 520 }. Vacío = mismo precio en todas. */
  branchPrices?: Record<string, number>;
  /** La membresía trae la versión completa de la app (Golden Pass, Multipass). */
  includesAppFull?: boolean;
};
export type Membership = { branchSlug: string | null; planSlug: string | null; planName?: string | null; validUntil: string | null; active: boolean; appFull: boolean; allBranches: boolean; branches?: string[] };
export type GymInfo = { branches: Branch[]; plans: Plan[]; isStaff: boolean; isOwner?: boolean; terms?: string | null; roles?: Role[] };
export type Role = 'owner' | 'staff' | 'coach' | 'nutritionist' | 'admin';
/** Roles que se pueden cambiar desde el panel (el dueño nunca). */
export type EditableRole = 'coach' | 'nutritionist' | 'staff';
export type TeamRow = { userId: string; name: string; email: string; roles: Role[]; owner: boolean; branch?: string | null };
export type FoundMember = { userId: string; name: string; email: string; membership: Membership | null; roles?: Role[] };
export type MemberRow = { userId: string; name: string; email: string; branchSlug: string | null; planSlug: string | null; validUntil: string | null; appFull: boolean; active: boolean; updatedAt: string; roles?: Role[] };
export type Filter = 'all' | 'active' | 'expiring' | 'expired';
export type PersonHit = { userId: string; name: string; email: string };

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'Tu cuenta no tiene acceso de recepción en este gimnasio. Pide al dueño que te agregue a su equipo.',
  NOT_FOUND: 'No hay ninguna cuenta con ese correo. El socio debe crear su cuenta en la app primero (Perfil → Cuenta).',
  VALIDATION_FAILED: 'Revisa los datos: sede, membresía y fecha de vencimiento.',
  UNAUTHENTICATED: 'Tu sesión terminó. Vuelve a entrar.',
};

/** Mensaje claro a partir del error de la base (`ATHLETE:CODIGO`). */
export function errorMessage(error: { message?: string; details?: string | null } | null | undefined): string {
  const code = /ATHLETE:([A-Z_]+)/.exec(error?.message ?? '')?.[1];
  // Reglas de roles: la base explica el motivo (p. ej. "la cuenta del dueño no se puede modificar").
  if (code === 'FORBIDDEN' && error?.details && /dueño|recepción/.test(error.details) && !/se requiere/.test(error.details)) {
    return error.details.charAt(0).toUpperCase() + error.details.slice(1) + '.';
  }
  if (code === 'VALIDATION_FAILED' && error?.details) return `Revisa: ${error.details}.`;
  if (code && MESSAGES[code]) return MESSAGES[code]!;
  if (/fetch|network/i.test(error?.message ?? '')) return 'Sin conexión. Revisa el internet de recepción.';
  return 'No se pudo completar. Intenta de nuevo.';
}

/** Error con el código de la base (`NOT_FOUND`, `FORBIDDEN`…) para decidir qué ofrecer en pantalla. */
export class ApiError extends Error { constructor(message: string, readonly code: string | null) { super(message); } }

/** Funciones de la base que no son de un gym (el catálogo de ejercicios es el mismo para todos). */
export const NO_GYM_ARG = new Set(['catalog_snapshot']);

/** Toda llamada lleva el gym del subdominio: un mismo panel sirve a todos los gimnasios sin mezclar datos. */
export function withGym(fn: string, args?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (NO_GYM_ARG.has(fn)) return args;
  const gym = activeGym();
  if (!gym) throw new ApiError('Primero elige el gimnasio.', 'NO_GYM');
  return { ...(args ?? {}), p_gym_id: gym.id };
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Panel sin configurar');
  const { data, error } = await supabase.rpc(fn, withGym(fn, args));
  if (error) throw new ApiError(errorMessage(error), /ATHLETE:([A-Z_]+)/.exec(error.message ?? '')?.[1] ?? null);
  return data as T;
}

/**
 * Da de alta una cuenta con nombre y correo (sin tocar la sesión de quien está en el panel). Supabase le manda
 * a esa persona un correo con su código; para entrar a la app usa «Primera vez: entrar con código» y crea su contraseña.
 */
export async function createAccount(email: string, fullName: string): Promise<void> {
  if (!supabase) throw new Error('Panel sin configurar');
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true, data: { full_name: fullName.trim() } } });
  if (error) throw new Error(/rate|seconds|too many/i.test(error.message) ? 'Espera un minuto antes de volver a intentarlo con ese correo.' : /invalid/i.test(error.message) ? 'Revisa el correo: no es válido.' : 'No se pudo crear la cuenta. Intenta de nuevo.');
}

/** Despierta el envío de avisos push pendientes (los crea la base). Nunca falla ni bloquea. */
export function kickPush(): void {
  void supabase?.functions.invoke('enviar-avisos', { body: {} }).catch(() => undefined);
}
const kicked = <T,>(p: Promise<T>): Promise<T> => p.then((v) => { kickPush(); return v; });

export type EntryResult = { result: 'ok' | 'grace' | 'expired' | 'pending' | 'other_branch' | 'not_member' | 'old_code' | 'invalid'; allowed: boolean; repeatedAt?: string | null;
  userId?: string; name?: string; photo?: string | null; planName?: string | null; validUntil?: string | null; graceDaysLeft?: number | null; branchName?: string | null };
export type EntriesToday = { enabled: boolean; people: number; lastHour: number; recent: Array<{ id: number; at: string; name: string; result: string; allowed: boolean; method: 'qr' | 'manual' }> };
export type ChatReport = { id: string; createdAt: string; reason: 'spam' | 'abuse' | 'inappropriate' | 'other'; details: string | null; blocked: boolean; reporter: string; reported: string; message: string | null; resolvedAt: string | null };
export type Suggestion = { id: string; createdAt: string; kind: 'idea' | 'problem' | 'other'; body: string; name: string; email: string | null; resolvedAt: string | null };

export const api = {
  gymInfo: () => rpc<GymInfo>('gym_info').then((g) => ({ ...g, plans: g.plans.map((p) => ({ ...p, priceMxn: Number(p.priceMxn) })) })),
  findMember: (email: string) => rpc<FoundMember>('staff_find_member', { p_email: email.trim() }),
  /** Sugerencias por nombre o correo (mínimo 2 letras, hasta 8 personas). */
  searchPeople: (query: string) => rpc<PersonHit[]>('staff_search_people', { p_query: query.trim() }),
  setMember: (userId: string, input: { branchSlug: string; planSlug: string; validUntil: string; appFull: boolean }) =>
    rpc<Membership>('staff_set_member', { p_user_id: userId, p_branch_slug: input.branchSlug, p_plan_slug: input.planSlug, p_valid_until: input.validUntil, p_app_full: input.appFull }),
  listMembers: (filter: Filter, branch: string | null) => rpc<MemberRow[]>('staff_list_members', { p_filter: filter, p_branch: branch }),
  // ---------- Entrada con QR ----------
  checkIn: (code: string, branch: string | null) => rpc<EntryResult>('staff_check_in', { p_code: code, p_branch: branch }),
  checkInPerson: (userId: string, branch: string | null) => rpc<EntryResult>('staff_check_in_person', { p_user_id: userId, p_branch: branch }),
  entriesToday: (branch: string | null) => rpc<EntriesToday>('staff_entries_today', { p_branch: branch }).then((t): EntriesToday => ({ enabled: t.enabled, people: t.people ?? 0, lastHour: t.lastHour ?? 0, recent: t.recent ?? [] })),
  setEntry: (on: boolean) => rpc<{ enabled: boolean }>('owner_set_entry', { p_enabled: on }),
  listTeam: () => rpc<TeamRow[]>('staff_list_team'),
  setStaffBranch: (userId: string, branch: string | null) => rpc<void>('staff_set_staff_branch', { p_user_id: userId, p_branch: branch }),
  chatReports: (all = false) => rpc<ChatReport[]>('staff_chat_reports', { p_include_resolved: all }),
  resolveReport: (id: string) => rpc<void>('staff_resolve_chat_report', { p_id: id }),
  suggestions: (all = false) => rpc<Suggestion[]>('staff_suggestions', { p_include_resolved: all }),
  resolveSuggestion: (id: string) => rpc<void>('staff_resolve_suggestion', { p_id: id }),
  // Solo el dueño: borra la cuenta del socio y todos sus datos (la función del servidor también limpia sus archivos).
  deleteMember: async (userId: string) => {
    if (!supabase) throw new Error('Panel sin configurar');
    const { data, error } = await supabase.functions.invoke('borrar-cuenta', { body: { userId } });
    if (error) {
      let code = '';
      try { code = (await (error as { context?: Response }).context?.json())?.error ?? ''; } catch { /* sin detalle */ }
      throw new Error(code === 'FORBIDDEN' ? 'Solo el dueño puede eliminar socios, y no a alguien del equipo.' : code === 'NOT_FOUND' ? 'Ese socio ya no existe.' : 'No se pudo eliminar. Intenta de nuevo.');
    }
    return data;
  },
  panelStats: (days: number, branch: string | null) => rpc<PanelStats>('panel_stats', { p_days: days, p_branch: branch }),
  // ---------- Coach ----------
  coachInvite: () => rpc<{ code: string; expiresAt: string }>('coach_create_invite'),
  athletes: () => rpc<Athlete[]>('coach_list_clients'),
  athleteSummary: (clientId: string) => rpc<AthleteSummary>('coach_client_summary', { p_client_id: clientId, p_days: 28 }),
  athletePlans: (clientId: string) => rpc<AthletePlan[]>('coach_list_client_plans', { p_client_id: clientId }),
  assignRoutine: (clientId: string, r: { name: string; notes: string; exercises: RoutineExercise[] }) => kicked(rpc<{ planId: string }>('coach_assign_routine', { p_client_id: clientId, p_routine: r })),
  removePlan: (clientId: string, planId: string) => rpc<void>('coach_remove_plan', { p_client_id: clientId, p_plan_id: planId }),
  templates: () => rpc<CoachTemplate[]>('coach_list_templates'),
  saveTemplate: (t: { id?: string; name: string; notes: string; exercises: RoutineExercise[] }) => rpc<{ id: string }>('coach_save_template', { p_template: t }),
  deleteTemplate: (id: string) => rpc<boolean>('coach_delete_template', { p_id: id }),
  saveProgram: (id: string | null, program: CoachProgram) => rpc<{ id: string }>('coach_save_program', { p_id: id, p_program: program }),
  assignProgram: (clientId: string, program: CoachProgram) => kicked(rpc<{ planId: string }>('coach_assign_program', { p_client_id: clientId, p_program: program })),
  comments: (clientId: string) => rpc<CoachComment[]>('coach_list_comments', { p_client_id: clientId }),
  addComment: (clientId: string, body: string) => kicked(rpc<{ id: string }>('coach_add_comment', { p_client_id: clientId, p_target_type: 'general', p_target_id: null, p_body: body })),
  deleteComment: (id: string) => rpc<void>('coach_delete_comment', { p_comment_id: id }),
  endLink: (linkId: string) => rpc<void>('pro_end_link', { p_link_id: linkId }),
  // ---------- Ficha de salud (coach y nutriólogo vinculados) ----------
  clientHealth: (clientId: string) => rpc<HealthProfile | null>('pro_client_health', { p_client_id: clientId }),
  healthFlags: () => rpc<Record<string, HealthFlag>>('pro_health_flags'),
  // ---------- Nutriólogo ----------
  nutriInvite: () => rpc<{ code: string; expiresAt: string }>('pro_create_invite'),
  patients: () => rpc<Patient[]>('pro_list_clients'),
  patientPlan: (clientId: string) => rpc<PatientPlan | null>('pro_get_client_plan', { p_client_id: clientId }),
  assignDiet: (clientId: string, plan: DietInput) => rpc<{ planId: string }>('pro_assign_plan', { p_client_id: clientId, p_plan: plan }),
  planFiles: (clientId: string) => rpc<PlanFile[]>('pro_plan_files', { p_client_id: clientId }),
  addPlanFile: (clientId: string, path: string, title: string, effectiveFrom: string, size: number) =>
    kicked(rpc<PlanFile>('pro_add_plan_file', { p_client_id: clientId, p_path: path, p_title: title, p_effective_from: effectiveFrom, p_size: size })),
  deletePlanFile: (id: string) => rpc<string>('pro_delete_plan_file', { p_id: id }),
  // ---------- Agenda (nutriólogo y coach) ----------
  agenda: (from: string, to: string) => rpc<Appointment[]>('pro_agenda', { p_from: from, p_to: to }),
  availability: () => rpc<AvailabilityRule[]>('pro_get_availability'),
  setAvailability: (rules: AvailabilityRule[]) => rpc<AvailabilityRule[]>('pro_set_availability', { p_rules: rules }),
  updateAppointment: (id: string, patch: { status?: AppointmentStatus; minutes?: number; proNote?: string }) =>
    kicked(rpc<Appointment>('pro_update_appointment', { p_id: id, p_status: patch.status ?? null, p_minutes: patch.minutes ?? null, p_pro_note: patch.proNote ?? null })),
  cancelAppointment: (id: string) => kicked(rpc<Appointment>('cancel_appointment', { p_id: id })),
  bookFor: (clientId: string, startsAt: string, minutes: number) => kicked(rpc<Appointment>('pro_book_for', { p_client_id: clientId, p_starts_at: startsAt, p_minutes: minutes })),
  // ---------- Recepción ----------
  listRoutines: () => rpc<GymRoutine[]>('staff_list_routines'),
  saveRoutine: (r: RoutineDraft) => rpc<GymRoutine>('staff_save_routine', { p_routine: r }),
  deleteRoutine: (id: string) => rpc<boolean>('staff_delete_routine', { p_id: id }),
  orderRoutines: (ids: string[]) => rpc<boolean>('staff_order_routines', { p_ids: ids }),
  catalog: () => rpc<{ muscleGroups: Array<{ id: string; name: string }>; exercises: Array<{ slug: string; name: string; modality: string; primary_muscle_group_ids: string[] }> }>('catalog_snapshot')
    .then((c) => {
      const muscle = new Map(c.muscleGroups.map((m) => [m.id, m.name]));
      return c.exercises.map((e): CatalogExercise => ({ slug: e.slug, name: e.name, modality: e.modality, muscles: e.primary_muscle_group_ids.map((id) => muscle.get(id) ?? '').filter(Boolean).join(', ') }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }),
  challenge: (today?: string) => rpc<ChallengeStatus>('challenge_status', today ? { p_today: today } : undefined),
  setChallenge: (month: string, goal: number | null, title: string, detail: string) =>
    rpc<{ month: string; goal: number; custom: boolean }>('staff_set_challenge', { p_month: month, p_goal: goal, p_title: title.trim() || null, p_detail: detail.trim() || null }),
  setRoles: (userId: string, roles: EditableRole[]) => rpc<Role[]>('staff_set_roles', { p_user_id: userId, p_roles: roles }),
};

export const ROLE_LABEL: Record<Role, string> = { owner: 'Dueño', staff: 'Recepción', coach: 'Coach', nutritionist: 'Nutriólogo', admin: 'LIRCA' };
/** Orden fijo para mostrar insignias. */
export function visibleRoles(roles: Role[] | undefined): Role[] {
  const order: Role[] = ['owner', 'staff', 'nutritionist', 'coach'];
  return order.filter((r) => roles?.includes(r));
}

/** Fecha local AAAA-MM-DD. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Nueva vigencia al renovar N meses: si la membresía sigue vigente se suma desde su vencimiento (no pierde días);
 * si ya venció o es nueva, desde hoy. Fin de mes: 31 ene + 1 mes = 28/29 feb.
 */
export function renewUntil(current: string | null, months: number, today: Date): string {
  const t = isoDate(today);
  const base = current && current >= t ? new Date(`${current}T12:00:00`) : new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const day = base.getDate();
  const target = new Date(base.getFullYear(), base.getMonth() + months, 1, 12);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return isoDate(target);
}

/** Días que faltan (negativo = vencida). */
export function daysLeft(validUntil: string | null, today: Date): number | null {
  if (!validUntil) return null;
  const a = new Date(`${validUntil}T12:00:00`).getTime();
  const b = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).getTime();
  return Math.round((a - b) / 86_400_000);
}

/** Precio del plan en una sede (si hay precio especial para esa sede, ese). */
export function planPrice(plan: Plan, branch?: string | null): number {
  const special = branch ? plan.branchPrices?.[branch] : undefined;
  return Number(special ?? plan.priceMxn);
}

export const FAMILY_LABEL: Record<string, string> = { single: 'Una sede', multipass: 'Multipass', golden: 'Golden Pass' };

export const fmtDate = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtPrice = (n: number) => `$${n.toLocaleString('es-MX', { maximumFractionDigits: 0 })}`;

export type BranchStanding = { slug: string; name: string; members: number; participants: number; finishers: number; totalDays: number; avgDays: number; mine: boolean };
export type ChallengeStatus = { month: string; title: string; goal: number; detail: string | null; daysLeft: number; branches: BranchStanding[] };

export type Tone = 'red' | 'green' | 'amber';
export type Zone = 'pierna' | 'pecho' | 'espalda' | 'hombro' | 'brazo' | 'abdomen' | 'cardio' | 'libre';
export type RoutineExercise = { slug: string; sets: number; reps: number; restSeconds: number };
export type RoutineDraft = { id?: string; name: string; focus: string; minutes: number; zone: Zone; tags: Array<{ label: string; tone: Tone }>; exercises: RoutineExercise[]; active?: boolean };
export type GymRoutine = Required<Pick<RoutineDraft, 'name' | 'minutes' | 'zone' | 'tags' | 'exercises'>> & { id: string; focus: string | null; position: number; active: boolean; version: number };
export type HealthFlag = { parq: boolean; clearance: 'yes' | 'no' | null; pains: number; severe: boolean; conditions: number; updatedAt: string };
export type CatalogExercise = { slug: string; name: string; modality: string; muscles: string };

// ---------- Coach y nutriólogo ----------
export type Athlete = { linkId: string; clientId: string; name: string; email: string | null; since: string; lastSessionDate: string | null; sessionsLast7Days: number; assignedPlans: number };
export type AthleteSummary = {
  fromDate: string; plannedPerWeek: number | null;
  sessions: Array<{ id: string; localDate: string; title: string; planName: string | null; minutes: number | null; sessionRpe: number | null; workingSets: number; volumeKg: number }>;
  cardio: Array<{ id: string; localDate: string; activity: string; minutes: number; distanceM: number | null; rpe: number | null }>;
  weeks: Array<{ weekStart: string; done: number }>;
  topLifts: Array<{ exercise: string; e1rmKg: number; bestWeightKg: number }>;
};
export type AthletePlan = { id: string; name: string; kind: 'routine' | 'program'; status: string; updatedAt: string; assignedByMe: boolean; assignedByName: string | null; days: number };
export type CoachTemplate = { id: string; name: string; notes: string | null; exercises: RoutineExercise[]; program: CoachProgram | null; updatedAt: string };
/** Rutina por días (formato de las hojas del coach). Bloque con 2+ ejercicios = biserie/triserie. */
export type CoachProgram = { name: string; notes: string | null; days: Array<{ name: string; notes: string | null;
  blocks: Array<{ restSeconds: number | null; exercises: Array<{ slug: string; sets: number; reps: string | null; weightKg: number | null; notes: string | null }> }> }> };
export type CoachComment = { id: string; targetType: 'general' | 'session' | 'plan'; targetId: string | null; body: string; createdAt: string };
export type Patient = { linkId: string; clientId: string; name: string; email: string | null; since: string; plan: { name: string; effectiveFrom: string; source: 'self' | 'assigned' } | null };
export type DietMeal = { label: string; time: string | null; equivalents: Record<string, number>; note: string | null };
export type PatientPlan = { id: string; effectiveFrom: string; name: string; meals: DietMeal[]; notes: string | null; source: 'self' | 'assigned'; assignedByName: string | null; updatedAt: string };
export type DietInput = { effectiveFrom: string; name: string; meals: DietMeal[]; notes: string | null; energyKcal: number; proteinG: number; carbsG: number; fatG: number };

// ---------- Estadísticas del gym ----------
export type AtRisk = { userId: string; name: string; email: string; branch: string | null; lastDate: string | null; days: number | null };
export type PanelStats = {
  today: string; days: number; branch: string | null; branchLocked?: string | null;
  byDay: Array<{ date: string; sessions: number }>; byHour: number[];
  sessionsToday: number; sessionsYesterday: number; sessionsWeek: number; sessionsPrevWeek: number; activeUsersWeek: number;
  members: { active: number; expiring: number; expired: number; activeMonthAgo: number };
  atRisk: AtRisk[] | null;
};

// ---------- Planes en PDF y agenda ----------
export type PlanFile = { id: string; path: string; title: string; effectiveFrom: string; sizeBytes: number | null; createdAt: string; professionalName: string | null };
export type AppointmentStatus = 'booked' | 'done' | 'no_show' | 'cancelled';
export type Appointment = { id: string; startsAt: string; endsAt: string; minutes: number; status: AppointmentStatus; branch: string | null; branchName: string | null;
  note: string | null; clientId: string; clientName: string; clientEmail: string; proNote: string | null };
export type AvailabilityRule = { weekday: number; start: string; end: string; branch: string | null };
export const PLAN_BUCKET = 'nutrition-plans';

/** Sube el PDF al almacenamiento (carpeta del paciente) y lo registra. */
export async function uploadPlanPdf(clientId: string, file: File, title: string, effectiveFrom: string): Promise<PlanFile> {
  if (!supabase) throw new Error('Panel sin configurar');
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('El archivo debe ser PDF.');
  if (file.size > 10 * 1024 * 1024) throw new Error('El PDF pesa más de 10 MB. Expórtalo más ligero.');
  const path = `${clientId}/${crypto.randomUUID()}.pdf`;
  const up = await supabase.storage.from(PLAN_BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (up.error) throw new Error('No se pudo subir el archivo. Revisa tu conexión e intenta de nuevo.');
  try { return await api.addPlanFile(clientId, path, title, effectiveFrom, file.size); }
  catch (e) { await supabase.storage.from(PLAN_BUCKET).remove([path]); throw e; }
}
export async function openPlanPdf(path: string): Promise<string> {
  if (!supabase) throw new Error('Panel sin configurar');
  const { data, error } = await supabase.storage.from(PLAN_BUCKET).createSignedUrl(path, 600);
  if (error || !data) throw new Error('No se pudo abrir el PDF.');
  return data.signedUrl;
}
export async function deletePlanPdf(id: string): Promise<void> {
  const path = await api.deletePlanFile(id);
  await supabase?.storage.from(PLAN_BUCKET).remove([path]);
}
