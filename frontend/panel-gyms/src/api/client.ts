import { mockApi } from './mockApi';
import { supabase, useMockApi } from './supabase';
import type {
  Appointment,
  Athlete,
  AvailabilityRule,
  Branch,
  CoachComment,
  CoachProgram,
  EditableRole,
  GymBrand,
  GymInfo,
  HealthNote,
  LibraryRoutine,
  MemberRow,
  MemberStatus,
  MyGym,
  PanelStats,
  Patient,
  PendingRequest,
  Plan,
  PlanFile,
  PlatformGym,
  SessionUser,
  TeamRow,
} from './types';

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'No tienes permiso para realizar esta acción en este gimnasio.',
  NOT_FOUND: 'No se encontró el registro solicitado.',
  VALIDATION_FAILED: 'Revisa los campos capturados antes de guardar.',
  UNAUTHENTICATED: 'Tu sesión expiró. Inicia sesión nuevamente.',
};

export function formatApiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const code = /ATHLETE:([A-Z_]+)/.exec(msg)?.[1];
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (/fetch|network/i.test(msg)) return 'Sin conexión. Verifica tu red e intenta de nuevo.';
  return msg || 'Ocurrió un error inesperado.';
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/**
 * Capa única de acceso a datos.
 * Mientras Claude publica las RPC finales, usa `mockApi` con la misma firma del contrato.
 */
export const api = {
  isMock: useMockApi,

  getSession: async (): Promise<SessionUser | null> => {
    if (useMockApi) return mockApi.getSession();
    const { data } = await supabase!.auth.getSession();
    const u = data.session?.user;
    if (!u) return null;
    return {
      id: u.id,
      email: u.email ?? '',
      name: (u.user_metadata?.full_name as string | undefined) ?? u.email ?? 'Usuario',
      isPlatformAdmin: Boolean(u.app_metadata?.is_platform_admin),
    };
  },

  signInWithPassword: async (email: string, password: string): Promise<SessionUser> => {
    if (useMockApi) return mockApi.signInWithPassword(email, password);
    const { data, error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    if (error || !data.user) throw new Error(error?.message ?? 'Credenciales inválidas.');
    return {
      id: data.user.id,
      email: data.user.email ?? email,
      name: (data.user.user_metadata?.full_name as string | undefined) ?? email,
      isPlatformAdmin: Boolean(data.user.app_metadata?.is_platform_admin),
    };
  },

  sendMagicLink: async (email: string): Promise<{ sentTo: string }> => {
    if (useMockApi) return mockApi.sendMagicLink(email);
    const { error } = await supabase!.auth.signInWithOtp({ email: email.trim().toLowerCase() });
    if (error) throw new Error(error.message);
    return { sentTo: email.trim().toLowerCase() };
  },

  signOut: async (): Promise<void> => {
    if (useMockApi) return mockApi.signOut();
    await supabase!.auth.signOut();
  },

  myGyms: (): Promise<MyGym[]> => (useMockApi ? mockApi.myGyms() : rpc('my_gyms')),
  gymInfo: (gymId: string): Promise<GymInfo> =>
    useMockApi ? mockApi.gymInfo(gymId) : rpc('gym_info', { p_gym_id: gymId }),
  panelStats: (gymId: string): Promise<PanelStats> =>
    useMockApi ? mockApi.panelStats(gymId) : rpc('panel_stats', { p_gym_id: gymId }),

  staffPendingRequests: (gymId: string): Promise<PendingRequest[]> =>
    useMockApi ? mockApi.staffPendingRequests(gymId) : rpc('staff_pending_requests', { p_gym_id: gymId }),
  staffListMembers: (gymId: string, query?: string, status?: MemberStatus | 'all'): Promise<MemberRow[]> =>
    useMockApi
      ? mockApi.staffListMembers(gymId, query, status)
      : rpc('staff_list_members', { p_gym_id: gymId, p_query: query ?? '', p_status: status ?? 'all' }),
  staffSetMember: (
    gymId: string,
    input: { userId?: string; name: string; email: string; branchSlug: string; planSlug: string; validUntil: string },
  ): Promise<MemberRow> =>
    useMockApi
      ? mockApi.staffSetMember(gymId, input)
      : rpc('staff_set_member', {
          p_gym_id: gymId,
          p_user_id: input.userId ?? null,
          p_email: input.email,
          p_branch_slug: input.branchSlug,
          p_plan_slug: input.planSlug,
          p_valid_until: input.validUntil,
        }),
  staffEndMember: (gymId: string, userId: string): Promise<void> =>
    useMockApi ? mockApi.staffEndMember(gymId, userId) : rpc('staff_end_member', { p_gym_id: gymId, p_user_id: userId }),

  staffListTeam: (gymId: string): Promise<TeamRow[]> =>
    useMockApi ? mockApi.staffListTeam(gymId) : rpc('staff_list_team', { p_gym_id: gymId }),
  staffSetRoles: (
    gymId: string,
    input: { email: string; name?: string; roles: EditableRole[]; allBranches: boolean; branchSlugs: string[] },
  ): Promise<TeamRow> =>
    useMockApi
      ? mockApi.staffSetRoles(gymId, input)
      : rpc('staff_set_roles', {
          p_gym_id: gymId,
          p_email: input.email,
          p_roles: input.roles,
          p_all_branches: input.allBranches,
          p_branch_slugs: input.branchSlugs,
        }),

  ownerSaveBranch: (gymId: string, branch: Branch): Promise<Branch> =>
    useMockApi ? mockApi.ownerSaveBranch(gymId, branch) : rpc('owner_save_branch', { p_gym_id: gymId, p_branch: branch }),
  ownerSavePlan: (gymId: string, plan: Plan): Promise<Plan> =>
    useMockApi ? mockApi.ownerSavePlan(gymId, plan) : rpc('owner_save_plan', { p_gym_id: gymId, p_plan: plan }),
  ownerSaveBrand: (gymId: string, brand: GymBrand): Promise<GymBrand> =>
    useMockApi ? mockApi.ownerSaveBrand(gymId, brand) : rpc('owner_save_brand', { p_gym_id: gymId, p_brand: brand }),
  ownerSetGraceDays: (gymId: string, graceDays: number): Promise<number> =>
    useMockApi
      ? mockApi.ownerSetGraceDays(gymId, graceDays)
      : rpc('owner_set_grace_days', { p_gym_id: gymId, p_grace_days: graceDays }),

  coachListClients: (gymId: string): Promise<Athlete[]> =>
    useMockApi ? mockApi.coachListClients(gymId) : rpc('coach_list_clients', { p_gym_id: gymId }),
  coachListPrograms: (gymId: string): Promise<CoachProgram[]> =>
    useMockApi ? mockApi.coachListPrograms(gymId) : rpc('coach_list_programs', { p_gym_id: gymId }),
  coachSaveProgram: (gymId: string, program: Omit<CoachProgram, 'updatedAt'>): Promise<CoachProgram> =>
    useMockApi ? mockApi.coachSaveProgram(gymId, program) : rpc('coach_save_program', { p_gym_id: gymId, p_program: program }),
  coachListComments: (gymId: string, clientId: string): Promise<CoachComment[]> =>
    useMockApi ? mockApi.coachListComments(gymId, clientId) : rpc('coach_list_comments', { p_gym_id: gymId, p_client_id: clientId }),
  coachAddComment: (gymId: string, clientId: string, body: string): Promise<CoachComment> =>
    useMockApi ? mockApi.coachAddComment(gymId, clientId, body) : rpc('coach_add_comment', { p_gym_id: gymId, p_client_id: clientId, p_body: body }),

  nutriListPatients: (gymId: string): Promise<Patient[]> =>
    useMockApi ? mockApi.nutriListPatients(gymId) : rpc('pro_list_clients', { p_gym_id: gymId }),
  nutriGetHealth: (gymId: string, clientId: string): Promise<HealthNote | null> =>
    useMockApi ? mockApi.nutriGetHealth(gymId, clientId) : rpc('pro_client_health', { p_gym_id: gymId, p_client_id: clientId }),
  nutriSaveHealth: (gymId: string, clientId: string, note: Omit<HealthNote, 'updatedAt'>): Promise<HealthNote> =>
    useMockApi ? mockApi.nutriSaveHealth(gymId, clientId, note) : rpc('pro_save_health', { p_gym_id: gymId, p_client_id: clientId, p_note: note }),
  nutriListPlanFiles: (gymId: string, clientId: string): Promise<PlanFile[]> =>
    useMockApi ? mockApi.nutriListPlanFiles(gymId, clientId) : rpc('pro_plan_files', { p_gym_id: gymId, p_client_id: clientId }),
  nutriAddPlanFile: (gymId: string, clientId: string, input: { title: string; effectiveFrom: string; sizeBytes: number }): Promise<PlanFile> =>
    useMockApi ? mockApi.nutriAddPlanFile(gymId, clientId, input) : rpc('pro_add_plan_file', { p_gym_id: gymId, p_client_id: clientId, ...input }),
  nutriAgenda: (gymId: string): Promise<Appointment[]> =>
    useMockApi ? mockApi.nutriAgenda(gymId) : rpc('pro_agenda', { p_gym_id: gymId }),
  nutriUpdateAppointment: (gymId: string, id: string, status: Appointment['status']): Promise<Appointment> =>
    useMockApi ? mockApi.nutriUpdateAppointment(gymId, id, status) : rpc('pro_update_appointment', { p_gym_id: gymId, p_id: id, p_status: status }),
  nutriGetAvailability: (gymId: string): Promise<AvailabilityRule[]> =>
    useMockApi ? mockApi.nutriGetAvailability(gymId) : rpc('pro_get_availability', { p_gym_id: gymId }),
  nutriSetAvailability: (gymId: string, rules: AvailabilityRule[]): Promise<AvailabilityRule[]> =>
    useMockApi ? mockApi.nutriSetAvailability(gymId, rules) : rpc('pro_set_availability', { p_gym_id: gymId, p_rules: rules }),

  platformListGyms: (): Promise<PlatformGym[]> =>
    useMockApi ? mockApi.platformListGyms() : rpc('platform_list_gyms'),
  platformCreateGym: (input: { name: string; slug: string; ownerEmail: string; ownerName: string; graceDays: number }): Promise<PlatformGym> =>
    useMockApi ? mockApi.platformCreateGym(input) : rpc('platform_create_gym', {
      p_name: input.name,
      p_slug: input.slug,
      p_owner_email: input.ownerEmail,
      p_owner_name: input.ownerName,
      p_grace_days: input.graceDays,
    }),

  libraryListRoutines: (): Promise<LibraryRoutine[]> =>
    useMockApi ? mockApi.libraryListRoutines() : rpc('library_list_routines'),
  librarySaveRoutine: (input: Omit<LibraryRoutine, 'id' | 'updatedAt'> & { id?: string }): Promise<LibraryRoutine> =>
    useMockApi ? mockApi.librarySaveRoutine(input) : rpc('library_save_routine', { p_routine: input }),
};
