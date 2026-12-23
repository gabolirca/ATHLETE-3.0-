import type { SupabaseClient } from '@supabase/supabase-js';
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
  Announcement,
  CodePerson,
  PlanSource,
  ReferralCode,
  ReferralCodeInput,
  UserPlan,
  UserPlans,
  PlatformBilling,
  BillingStatus,
  BillingPerson,
  PayMethod,
  PlatformExit,
  PlatformMonth,
  PlatformUser,
  InviteResult,
  PlatformOverview,
  Role,
  SessionUser,
  TeamRow,
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

const TZ = 'America/Mexico_City';

/** Fecha de hoy (AAAA-MM-DD) en la zona del gimnasio. */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86_400_000);
}

/** Estado del socio con la misma regla que la base (vence hoy = sigue activo; luego días de gracia). */
export function memberStatus(validUntil: string | null, graceDays: number, today = todayIso()): { status: MemberStatus; graceDaysLeft: number | null } {
  if (!validUntil) return { status: 'expired', graceDaysLeft: null };
  const left = daysBetween(today, validUntil);
  if (left >= 0) return { status: left <= 7 ? 'expiring' : 'active', graceDaysLeft: null };
  const graceLeft = validUntil ? daysBetween(today, addDaysIso(validUntil, graceDays)) : -1;
  if (graceLeft >= 0) return { status: 'grace', graceDaysLeft: graceLeft };
  return { status: 'expired', graceDaysLeft: null };
}

const MUNDO_FIT_RED = '#F80000';
const ATHLETE_BLUE = '#1769FF';

/** La marca vive en un JSON libre en la base: se leen las llaves del panel y se conservan las demás. */
export function brandFromDb(raw: Json, slug: string): GymBrand {
  const b = raw && typeof raw === 'object' ? raw : {};
  return {
    logoUrl: typeof b.logoUrl === 'string' && b.logoUrl ? b.logoUrl : null,
    primaryColor: typeof b.primaryColor === 'string' ? b.primaryColor : slug === 'mundo-fit' ? MUNDO_FIT_RED : ATHLETE_BLUE,
    accentColor: typeof b.accentColor === 'string' ? b.accentColor : '#2BC48A',
    tagline: typeof b.tagline === 'string' ? b.tagline : typeof b.phrase === 'string' ? b.phrase : '',
    instagram: typeof b.instagram === 'string' ? b.instagram : '',
    promoBanner: typeof b.promoBanner === 'string' ? b.promoBanner : '',
  };
}

export function brandToDb(original: Json, brand: GymBrand): Json {
  const base = original && typeof original === 'object' ? { ...original } : {};
  return {
    ...base,
    phrase: brand.tagline,
    tagline: brand.tagline,
    logoUrl: brand.logoUrl || null,
    primaryColor: brand.primaryColor,
    accentColor: brand.accentColor,
    instagram: brand.instagram,
    promoBanner: brand.promoBanner,
  };
}

function fail(code: string, detail?: string): never {
  throw new Error(detail ? `ATHLETE:${code} ${detail}` : `ATHLETE:${code}`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createRealApi(sb: SupabaseClient<any, any, any>) {
  // Datos de la sesión del panel que se reutilizan entre pantallas.
  const gymCache = new Map<string, { graceDays: number; rawBrand: Json; branches: Branch[]; isAdmin: boolean }>();
  let me: { isPlatformAdmin: boolean; name: string } | null = null;

  async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.rpc(fn, args);
    if (error) {
      const detail = (error as { details?: string }).details;
      throw new Error(detail && /ATHLETE:/.test(error.message) ? `${error.message} ${detail}` : error.message);
    }
    return data as T;
  }

  // panel_me se pide una sola vez por sesión (al entrar se usaba dos veces seguidas).
  let mePromise: Promise<{ isPlatformAdmin: boolean; name: string; gyms: Json[] }> | null = null;
  function loadMe(fresh = false): Promise<{ isPlatformAdmin: boolean; name: string; gyms: Json[] }> {
    if (!mePromise || fresh) {
      mePromise = rpc<Json>('panel_me').then((res) => {
        me = { isPlatformAdmin: Boolean(res.isPlatformAdmin), name: String(res.name ?? '') };
        return { ...me, gyms: Array.isArray(res.gyms) ? res.gyms : [] };
      });
      mePromise.catch(() => { mePromise = null; });
    }
    return mePromise;
  }

  async function sessionUser(fresh = false): Promise<SessionUser | null> {
    const { data } = await sb.auth.getSession();
    const u = data.session?.user;
    if (!u) return null;
    const info = await loadMe(fresh);
    return { id: u.id, email: u.email ?? '', name: info.name || u.email || 'Usuario', isPlatformAdmin: info.isPlatformAdmin };
  }

  function graceOf(gymId: string): number {
    return gymCache.get(gymId)?.graceDays ?? 0;
  }

  async function findUser(gymId: string, email: string): Promise<{ userId: string; name: string; email: string }> {
    try {
      const found = await rpc<Json>('staff_find_member', { p_email: email.trim().toLowerCase(), p_gym_id: gymId });
      return { userId: found.userId, name: found.name ?? email, email: found.email ?? email };
    } catch (err) {
      if (/NOT_FOUND/.test(String((err as Error).message))) {
        fail('NOT_FOUND', 'Esa persona aún no tiene cuenta: pídele que descargue la app y entre una vez con ese correo.');
      }
      throw err;
    }
  }

  function mapMember(gymId: string, x: Json, today = todayIso()): MemberRow {
    const branches = gymCache.get(gymId)?.branches ?? [];
    const st = memberStatus(x.validUntil ?? null, graceOf(gymId), today);
    return {
      userId: x.userId,
      name: x.name ?? x.email ?? 'Socio',
      email: x.email ?? '',
      branchSlug: x.branchSlug ?? null,
      branchName: branches.find((b) => b.slug === x.branchSlug)?.name ?? x.branchSlug ?? null,
      planSlug: x.planSlug ?? null,
      planName: x.planName ?? x.planSlug ?? null,
      validUntil: x.validUntil ?? null,
      status: st.status,
      graceDaysLeft: st.graceDaysLeft,
      appFull: Boolean(x.appFull),
      active: st.status === 'active' || st.status === 'expiring',
    };
  }

  function mapTeam(x: Json): TeamRow {
    const roles = (Array.isArray(x.roles) ? x.roles : []) as Role[];
    return {
      userId: x.userId,
      name: x.name ?? x.email,
      email: x.email ?? '',
      roles,
      owner: Boolean(x.owner) || roles.includes('owner'),
      allBranches: !x.branch,
      branchSlugs: x.branch ? [x.branch] : [],
    };
  }

  function mapPlatformGym(g: Json): PlatformGym {
    return {
      gymId: g.id,
      slug: g.slug,
      name: g.name,
      city: g.city ?? null,
      status: g.status ?? 'active',
      ownerEmail: g.owner?.email ?? '—',
      ownerName: g.owner?.name ?? 'Sin dueño',
      activeMembers: Number(g.activeMembers ?? 0),
      totalMembers: Number(g.members ?? 0),
      graceMembers: Number(g.graceMembers ?? 0),
      expiredMembers: Number(g.expiredMembers ?? 0),
      trainedMonth: Number(g.trainedMonth ?? 0),
      pendingRequests: Number(g.pendingRequests ?? 0),
      branchesCount: Number(g.branches ?? 0),
      graceDays: Number(g.graceDays ?? 0),
      createdAt: String(g.createdAt ?? '').slice(0, 10),
    };
  }

  const api = {
    getSession: () => sessionUser(),

    signInWithPassword: async (email: string, password: string): Promise<SessionUser> => {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message);
      const u = await sessionUser(true);
      if (!u) fail('UNAUTHENTICATED');
      return u;
    },

    /** Manda el código de 6 dígitos (el mismo correo que usan las apps). No crea cuentas nuevas desde el panel. */
    sendEmailCode: async (email: string): Promise<{ sentTo: string }> => {
      const clean = email.trim().toLowerCase();
      // El link de regreso de ATHLETE hace que el correo salga con la marca ATHLETE (la plantilla lo usa para elegir).
      const { error } = await sb.auth.signInWithOtp({ email: clean, options: { shouldCreateUser: false, emailRedirectTo: 'athlete3://auth/callback' } });
      if (error) {
        if (/signups? not allowed|not found|otp_disabled/i.test(error.message)) {
          throw new Error('Ese correo no tiene cuenta. Entra primero en la app con ese correo.');
        }
        throw new Error(/rate|seconds/i.test(error.message) ? 'Espera un minuto antes de pedir otro código.' : error.message);
      }
      return { sentTo: clean };
    },

    verifyEmailCode: async (email: string, code: string): Promise<SessionUser> => {
      const { error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
      if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'Código incorrecto o vencido. Pide otro.' : error.message);
      const u = await sessionUser(true);
      if (!u) fail('UNAUTHENTICATED');
      return u;
    },

    sendMagicLink: async (email: string): Promise<{ sentTo: string }> => api.sendEmailCode(email),

    signOut: async (): Promise<void> => {
      gymCache.clear();
      me = null;
      mePromise = null;
      await sb.auth.signOut();
    },

    myGyms: async (fresh = false): Promise<MyGym[]> => {
      const info = await loadMe(fresh);
      return info.gyms.map((g: Json) => {
        const roles = new Set<Role>((g.roles ?? []) as Role[]);
        if (info.isPlatformAdmin) roles.add('admin');
        const prev = gymCache.get(g.id);
        gymCache.set(g.id, { graceDays: Number(g.graceDays ?? 0), rawBrand: g.brand, branches: prev?.branches ?? [], isAdmin: info.isPlatformAdmin });
        return { gymId: g.id, slug: g.slug, name: g.name, roles: [...roles], brand: brandFromDb(g.brand, g.slug), graceDays: Number(g.graceDays ?? 0) };
      });
    },

    gymInfo: async (gymId: string): Promise<GymInfo> => {
      const res = await rpc<Json>('gym_info', { p_gym_id: gymId });
      const gym = res.gym ?? {};
      const branches: Branch[] = (res.branches ?? []).map((b: Json) => ({
        slug: b.slug, name: b.name, hours: b.hours ?? {}, address: b.address ?? null, instagramUrl: b.instagramUrl ?? null,
      }));
      const plans: Plan[] = (res.plans ?? [])
        .filter((p: Json) => (p.kind ?? 'membership') === 'membership')
        .map((p: Json) => ({
          slug: p.slug, name: p.name, priceMxn: Number(p.priceMxn ?? 0), durationMonths: Number(p.durationMonths ?? 1),
          allBranches: Boolean(p.allBranches), branches: Array.isArray(p.branches) ? p.branches : [],
          includesAppFull: Boolean(p.includesAppFull), note: p.note ?? null,
        }));
      const roles = new Set<Role>((res.roles ?? []) as Role[]);
      if (me?.isPlatformAdmin) roles.add('admin');
      gymCache.set(gymId, { graceDays: Number(gym.graceDays ?? 0), rawBrand: gym.brand, branches, isAdmin: Boolean(me?.isPlatformAdmin) });
      return {
        gymId, name: gym.name ?? '', slug: gym.slug ?? '', brand: brandFromDb(gym.brand, gym.slug ?? ''),
        graceDays: Number(gym.graceDays ?? 0), branches, plans, roles: [...roles],
      };
    },

    panelStats: async (gymId: string): Promise<PanelStats> => {
      const s = await rpc<Json>('panel_stats', { p_days: 30, p_gym_id: gymId });
      const m = s.members ?? {};
      const grace = Number(m.grace ?? 0);
      return {
        sessionsToday: Number(s.sessionsToday ?? 0),
        sessionsYesterday: Number(s.sessionsYesterday ?? 0),
        sessionsWeek: Number(s.sessionsWeek ?? 0),
        sessionsPrevWeek: Number(s.sessionsPrevWeek ?? 0),
        peakHours: Array.isArray(s.byHour) ? s.byHour.map(Number) : [],
        activeMembers: Number(m.active ?? 0),
        expiringMembers: Number(m.expiring ?? 0),
        graceMembers: grace,
        expiredMembers: Math.max(0, Number(m.expired ?? 0) - grace),
        totalMembers: Number(m.total ?? 0),
        trainedWeek: Number(s.activeUsersWeek ?? 0),
        trainedMonth: Number(s.activeUsersMonth ?? 0),
        atRisk: Array.isArray(s.atRisk) ? s.atRisk.length : 0,
      };
    },

    staffPendingRequests: async (gymId: string): Promise<PendingRequest[]> => {
      const rows = await rpc<Json[]>('staff_pending_requests', { p_gym_id: gymId });
      return rows.map((r) => ({ requestId: r.userId, userId: r.userId, name: r.name ?? r.email, email: r.email ?? '', requestedAt: r.requestedAt, note: null }));
    },

    staffRejectRequest: async (gymId: string, userId: string): Promise<void> => {
      await rpc('staff_reject_request', { p_gym_id: gymId, p_user_id: userId });
    },

    staffListMembers: async (gymId: string, query?: string, status?: MemberStatus | 'all'): Promise<MemberRow[]> => {
      if (!gymCache.get(gymId)?.branches.length) await api.gymInfo(gymId).catch(() => undefined);
      const dbFilter = status === 'grace' ? 'expired' : status ?? 'all';
      const rows = await rpc<Json[]>('staff_list_members', { p_filter: dbFilter, p_branch: null, p_gym_id: gymId });
      const today = todayIso();
      const q = (query ?? '').trim().toLowerCase();
      return rows
        .map((r) => mapMember(gymId, r, today))
        .filter((r) => !status || status === 'all' || r.status === status)
        .filter((r) => !q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q));
    },

    staffSetMember: async (
      gymId: string,
      input: { userId?: string; name: string; email: string; branchSlug: string; planSlug: string; validUntil: string },
    ): Promise<MemberRow> => {
      const who = input.userId ? { userId: input.userId, name: input.name, email: input.email } : await findUser(gymId, input.email);
      const saved = await rpc<Json>('staff_set_member', {
        p_user_id: who.userId, p_branch_slug: input.branchSlug, p_plan_slug: input.planSlug,
        p_valid_until: input.validUntil, p_app_full: null, p_gym_id: gymId,
      });
      return mapMember(gymId, { ...saved, userId: who.userId, name: who.name, email: who.email });
    },

    staffEndMember: async (gymId: string, userId: string): Promise<void> => {
      await rpc('staff_end_member', { p_gym_id: gymId, p_user_id: userId });
    },

    staffListTeam: async (gymId: string): Promise<TeamRow[]> => {
      const rows = await rpc<Json[]>('staff_list_team', { p_gym_id: gymId });
      return rows.map(mapTeam);
    },

    staffSetRoles: async (
      gymId: string,
      input: { email: string; name?: string; roles: EditableRole[]; allBranches: boolean; branchSlugs: string[] },
    ): Promise<TeamRow> => {
      const who = await findUser(gymId, input.email);
      const roles = await rpc<Role[]>('staff_set_roles', { p_user_id: who.userId, p_roles: input.roles, p_gym_id: gymId });
      const scoped = input.roles.some((r) => r === 'coach' || r === 'nutritionist');
      const branch = scoped && !input.allBranches ? input.branchSlugs[0] ?? null : null;
      if (scoped) await rpc('staff_set_staff_branch', { p_user_id: who.userId, p_branch: branch, p_gym_id: gymId });
      return { userId: who.userId, name: who.name, email: who.email, roles, owner: false, allBranches: !branch, branchSlugs: branch ? [branch] : [] };
    },

    ownerSaveBranch: async (gymId: string, branch: Branch): Promise<Branch> => {
      await rpc('owner_save_branch', {
        p_gym_id: gymId, p_slug: branch.slug, p_name: branch.name, p_address: branch.address ?? null,
        p_hours: branch.hours ?? {}, p_instagram_url: branch.instagramUrl ?? null, p_active: true,
      });
      return branch;
    },

    ownerSavePlan: async (gymId: string, plan: Plan): Promise<Plan> => {
      await rpc('owner_save_plan', {
        p_gym_id: gymId, p_slug: plan.slug, p_name: plan.name, p_price_mxn: plan.priceMxn,
        p_all_branches: plan.allBranches, p_includes_app_full: plan.includesAppFull, p_active: true,
      });
      return plan;
    },

    /** Sube el logo a la carpeta del gym (gym-logos/<gymId>/…). Solo el dueño puede: lo revisa Storage. Devuelve la URL pública. */
    uploadGymLogo: async (gymId: string, file: File): Promise<string> => {
      const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string, string>)[file.type];
      if (!ext) throw new Error('El logo debe ser PNG, JPG o WebP.');
      if (file.size > 1024 * 1024) throw new Error('El logo pesa más de 1 MB.');
      const path = `${gymId}/logo-${Date.now()}.${ext}`;
      const up = await sb.storage.from('gym-logos').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
      if (up.error) throw new Error(/row-level|policy|unauthorized/i.test(up.error.message) ? 'Solo el dueño del gimnasio puede cambiar el logo.' : 'No se pudo subir el logo.');
      return sb.storage.from('gym-logos').getPublicUrl(path).data.publicUrl;
    },

    ownerSaveBrand: async (gymId: string, brand: GymBrand): Promise<GymBrand> => {
      let raw = gymCache.get(gymId)?.rawBrand;
      if (raw === undefined) {
        await api.gymInfo(gymId);
        raw = gymCache.get(gymId)?.rawBrand;
      }
      const res = await rpc<Json>('owner_save_brand', { p_gym_id: gymId, p_brand: brandToDb(raw, brand), p_privacy_url: null, p_city: null });
      const cached = gymCache.get(gymId);
      if (cached) cached.rawBrand = res.brand;
      return brandFromDb(res.brand, '');
    },

    ownerSetGraceDays: async (gymId: string, graceDays: number): Promise<number> => {
      const days = await rpc<number>('owner_set_grace_days', { p_gym_id: gymId, p_days: graceDays });
      const cached = gymCache.get(gymId);
      if (cached) cached.graceDays = days;
      return days;
    },

    coachListClients: (gymId: string): Promise<Athlete[]> => rpc('coach_list_clients', { p_gym_id: gymId }),

    // Los programas por semanas del coach se arman en la app; aquí todavía no hay editor conectado.
    coachListPrograms: async (_gymId: string): Promise<CoachProgram[]> => [],
    coachSaveProgram: async (_gymId: string, _program: Omit<CoachProgram, 'updatedAt'>): Promise<CoachProgram> =>
      fail('NOT_AVAILABLE', 'El editor de programas del panel todavía no está conectado.'),

    coachListComments: async (gymId: string, clientId: string): Promise<CoachComment[]> => {
      const rows = await rpc<Json[]>('coach_list_comments', { p_client_id: clientId, p_gym_id: gymId });
      return rows.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt }));
    },

    coachAddComment: async (gymId: string, clientId: string, body: string): Promise<CoachComment> => {
      const res = await rpc<Json>('coach_add_comment', {
        p_client_id: clientId, p_target_type: 'general', p_target_id: null, p_body: body, p_gym_id: gymId,
      });
      return { id: res.id, body: body.trim(), createdAt: new Date().toISOString() };
    },

    nutriListPatients: async (gymId: string): Promise<Patient[]> => {
      const rows = await rpc<Json[]>('pro_list_clients', { p_gym_id: gymId });
      return rows.map((r) => ({ linkId: r.linkId, clientId: r.clientId, name: r.name, email: r.email, since: r.since, currentPlanTitle: r.plan?.name ?? null }));
    },

    /** Lo que el paciente llenó en su cuestionario de salud (solo lectura; requiere su consentimiento). */
    nutriGetHealth: async (gymId: string, clientId: string): Promise<HealthNote | null> => {
      const h = await rpc<Json>('pro_client_health', { p_client_id: clientId, p_gym_id: gymId });
      if (!h) return null;
      const answers: Record<string, unknown> = h.answers && typeof h.answers === 'object' ? h.answers : {};
      const text = (k: string) => (typeof answers[k] === 'string' ? (answers[k] as string) : '');
      return {
        updatedAt: h.updatedAt,
        parqClear: !Object.values(answers).some((v) => v === true),
        allergies: text('allergies'),
        conditions: text('conditions'),
        privateNotes: '',
        answers,
      };
    },
    nutriSaveHealth: async (): Promise<HealthNote> =>
      fail('NOT_AVAILABLE', 'La ficha de salud la llena el paciente en la app.'),

    nutriListPlanFiles: async (gymId: string, clientId: string): Promise<PlanFile[]> => {
      const rows = await rpc<Json[]>('pro_plan_files', { p_client_id: clientId, p_gym_id: gymId });
      return Promise.all(rows.map(async (f) => {
        const { data } = await sb.storage.from('nutrition-plans').createSignedUrl(f.path, 600);
        return { id: f.id, title: f.title, effectiveFrom: f.effectiveFrom, sizeBytes: Number(f.sizeBytes ?? 0), url: data?.signedUrl ?? '', createdAt: f.createdAt };
      }));
    },
    nutriAddPlanFile: async (): Promise<PlanFile> =>
      fail('NOT_AVAILABLE', 'Subir PDFs desde el panel todavía no está conectado.'),

    nutriAgenda: async (gymId: string): Promise<Appointment[]> => {
      const today = todayIso();
      const rows = await rpc<Json[]>('pro_agenda', { p_from: addDaysIso(today, -7), p_to: addDaysIso(today, 45), p_gym_id: gymId });
      return rows.map((a) => ({
        id: a.id, clientId: a.clientId, clientName: a.clientName ?? a.clientEmail ?? 'Paciente', startsAt: a.startsAt,
        minutes: Number(a.minutes ?? 0), status: a.status, branchName: a.branchName ?? null, proNote: a.proNote ?? null,
      }));
    },

    nutriUpdateAppointment: async (gymId: string, id: string, status: Appointment['status']): Promise<Appointment> => {
      await rpc('pro_update_appointment', { p_id: id, p_status: status, p_minutes: null, p_pro_note: null, p_gym_id: gymId });
      const list = await api.nutriAgenda(gymId);
      const found = list.find((a) => a.id === id);
      if (!found) fail('NOT_FOUND');
      return found;
    },

    nutriGetAvailability: async (gymId: string): Promise<AvailabilityRule[]> => {
      const rows = await rpc<Json[]>('pro_get_availability', { p_gym_id: gymId });
      return rows.map((r) => ({ weekday: r.weekday, start: r.start, end: r.end, branchSlug: r.branch ?? null }));
    },

    nutriSetAvailability: async (gymId: string, rules: AvailabilityRule[]): Promise<AvailabilityRule[]> => {
      await rpc('pro_set_availability', {
        p_rules: rules.map((r) => ({ weekday: r.weekday, start: r.start, end: r.end, branch: r.branchSlug })),
        p_gym_id: gymId,
      });
      return api.nutriGetAvailability(gymId);
    },

    platformOverview: (): Promise<PlatformOverview> => rpc('platform_overview'),

    platformTimeseries: (months = 12): Promise<PlatformMonth[]> => rpc('platform_timeseries', { p_months: months }),

    platformUsers: (gymId: string | null, query: string, filter: 'all' | 'paying' | 'unpaid' | 'athlete'): Promise<PlatformUser[]> =>
      rpc('platform_users', { p_gym_id: gymId, p_query: query.trim() || null, p_filter: filter }),

    platformExits: (gymId: string | null): Promise<PlatformExit[]> => rpc('platform_exits', { p_gym_id: gymId }),

    platformBilling: (): Promise<PlatformBilling> => rpc('platform_billing'),
    platformBillingStatus: (): Promise<BillingStatus> => rpc('platform_billing_status'),
    platformSaveBillingTerms: (gymId: string, price: number, minimum: number, notes: string | null): Promise<BillingStatus> =>
      rpc('platform_save_billing_terms', { p_gym_id: gymId, p_price: price, p_minimum: minimum, p_notes: notes }),
    /** `paidOn` null deja el corte otra vez como pendiente. */
    platformMarkInvoice: (gymId: string, month: string, paidOn: string | null, method: PayMethod | null, note: string | null): Promise<BillingStatus> =>
      rpc('platform_mark_invoice', { p_gym_id: gymId, p_month: month, p_paid_on: paidOn, p_method: method, p_note: note }),
    platformBillingPeople: (gymId: string, month: string): Promise<BillingPerson[]> => rpc('platform_billing_people', { p_gym_id: gymId, p_month: month }),

    platformAnnouncements: (): Promise<Announcement[]> => rpc('platform_list_announcements'),
    platformAnnouncementReach: (gymId: string | null): Promise<number> => rpc('platform_announcement_reach', { p_gym_id: gymId }),
    /** Guarda el aviso y despierta el envío. Si el envío no arranca, los avisos quedan en cola (delivered = false). */
    platformSendAnnouncement: async (title: string, body: string, gymId: string | null): Promise<{ recipients: number; delivered: boolean }> => {
      const r = await rpc<{ recipients: number }>('platform_send_announcement', { p_title: title, p_body: body, p_gym_id: gymId });
      if (!r.recipients) return { recipients: 0, delivered: true };
      const { error } = await sb.functions.invoke('enviar-avisos', { body: {} });
      return { recipients: r.recipients, delivered: !error };
    },

    platformListCodes: (): Promise<ReferralCode[]> => rpc('platform_list_codes'),
    platformSaveCode: (input: ReferralCodeInput): Promise<ReferralCode> => rpc('platform_save_code', { p_code: input }),
    platformCodePeople: (codeId: string): Promise<CodePerson[]> => rpc('platform_code_people', { p_code_id: codeId }),
    platformUserPlans: (userId: string): Promise<UserPlans> => rpc('platform_user_plans', { p_user_id: userId }),
    platformSetUserPlan: (userId: string, source: PlanSource, days: number, reference?: string): Promise<UserPlan[]> =>
      rpc('platform_set_user_plan', { p_user_id: userId, p_source: source, p_days: days, p_reference: reference ?? null }),

    /** Manda el correo "tu progreso sigue en ATHLETE" (función invitar-athlete con Resend). */
    platformInvite: async (userIds: string[]): Promise<InviteResult> => {
      const { data, error } = await sb.functions.invoke('invitar-athlete', { body: { userIds } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        let msg = error.message;
        try {
          const body = ctx ? await ctx.json() : null;
          if (body?.error) msg = String(body.error);
        } catch {
          // sin cuerpo
        }
        throw new Error(msg);
      }
      return data as InviteResult;
    },

    platformListGyms: async (): Promise<PlatformGym[]> => {
      const rows = await rpc<Json[]>('platform_list_gyms');
      return rows.map(mapPlatformGym);
    },

    platformCreateGym: async (input: { name: string; slug: string; ownerEmail: string; ownerName: string; graceDays: number; city?: string }): Promise<PlatformGym> => {
      let gymId: string;
      try {
        gymId = await rpc<string>('platform_create_gym', {
          p_slug: input.slug.trim().toLowerCase(), p_name: input.name.trim(),
          p_owner_email: input.ownerEmail.trim().toLowerCase(), p_city: input.city?.trim() || null,
        });
      } catch (err) {
        const msg = String((err as Error).message);
        if (/USER_NOT_FOUND/.test(msg)) fail('NOT_FOUND', 'El dueño aún no tiene cuenta: que entre una vez en la app con ese correo.');
        if (/duplicate|unique/i.test(msg)) fail('VALIDATION_FAILED', 'Ya existe un gimnasio con ese identificador.');
        throw err;
      }
      if (Number.isFinite(input.graceDays)) await rpc('owner_set_grace_days', { p_gym_id: gymId, p_days: input.graceDays });
      const list = await api.platformListGyms();
      const created = list.find((g) => g.gymId === gymId);
      if (!created) fail('NOT_FOUND');
      return created;
    },

    libraryListRoutines: async (): Promise<LibraryRoutine[]> => {
      const { data, error } = await sb.from('library_routines')
        .select('id,name,level,minutes,goal,status,exercises,updated_at').order('updated_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).map((r: Json) => ({
        id: r.id, title: r.name, level: r.level, minutes: Number(r.minutes ?? 0), focus: r.goal ?? '',
        status: r.status, exercisesCount: Array.isArray(r.exercises) ? r.exercises.length : 0, updatedAt: String(r.updated_at).slice(0, 10),
      }));
    },

    /** Crea o renombra una rutina como borrador; los ejercicios se arman en el editor de rutinas ATHLETE. */
    librarySaveRoutine: async (input: Omit<LibraryRoutine, 'id' | 'updatedAt'> & { id?: string }): Promise<LibraryRoutine> => {
      const body = { name: input.title.trim(), level: input.level, minutes: input.minutes, goal: input.focus.trim().slice(0, 60) || null };
      const q = input.id
        ? sb.from('library_routines').update(body).eq('id', input.id).select('id,updated_at,status,exercises').single()
        : sb.from('library_routines').insert({ ...body, status: 'draft' }).select('id,updated_at,status,exercises').single();
      const { data, error } = await q;
      if (error) throw new Error(/row-level security|permission/i.test(error.message) ? 'ATHLETE:FORBIDDEN' : error.message);
      const row = data as Json;
      return { ...input, id: row.id, status: row.status, exercisesCount: Array.isArray(row.exercises) ? row.exercises.length : 0, updatedAt: String(row.updated_at).slice(0, 10) };
    },
  };
  return api;
}
