import { createInitialMockDb, type MockDb, type MockGymStore } from './mockData';
import type {
  Appointment,
  AppointmentStatus,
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

let db: MockDb = createInitialMockDb();
let mockCodes: ReferralCode[] = [];
const seedBilling = (): BillingStatus => ({
  month: '2026-12', today: '2026-12-22',
  gyms: [
    { gymId: 'gym-titanes', gymName: 'Titanes Gym', price: 25, minimum: 1500, notes: null, members: 318, amount: 7950 },
    { gymId: 'gym-zona-norte', gymName: 'Zona Norte Club', price: null, minimum: null, notes: null, members: 170, amount: null },
  ],
  invoices: [
    { gymId: 'gym-titanes', gymName: 'Titanes Gym', month: '2026-11', members: 301, price: 25, minimum: 1500, amount: 7525, dueOn: '2026-12-07', paidOn: null, method: null, note: null, overdue: true },
    { gymId: 'gym-titanes', gymName: 'Titanes Gym', month: '2026-10', members: 288, price: 25, minimum: 1500, amount: 7200, dueOn: '2026-11-07', paidOn: '2026-11-04', method: 'transfer', note: null, overdue: false },
  ],
});
let mockBilling = seedBilling();
let mockAnnouncements: Announcement[] = [];
let mockPlans: Record<string, UserPlan[]> = {};
function seedCodes(): ReferralCode[] {
  return [
    { id: 'c1', code: 'ANAFIT', ownerName: 'Ana Torres', ownerEmail: 'ana@correo.mx', discountPercent: 0, trialDays: 0, commissionMxn: 30, giftPlan: 'pro', giftPeriod: 'P1M', giftReady: true, maxUses: null, expiresOn: null, active: true, notes: null, createdAt: '2026-11-02', uses: 48, usesMonth: 12, paying: 19, commissionDueMxn: 570 },
    { id: 'c2', code: 'BETOPOWER', ownerName: 'Beto Ramírez', ownerEmail: null, discountPercent: 0, trialDays: 0, commissionMxn: 25, giftPlan: 'olimpico', giftPeriod: 'P1W', giftReady: false, maxUses: 200, expiresOn: '2027-03-31', active: true, notes: 'Powerlifting', createdAt: '2026-12-01', uses: 9, usesMonth: 9, paying: 2, commissionDueMxn: 50 },
  ];
}
mockCodes = seedCodes();

export function resetMockDb(): void {
  db = createInitialMockDb();
  mockCodes = seedCodes();
  mockBilling = seedBilling();
  mockPlans = {};
}

function requireUser(): SessionUser {
  if (!db.user) {
    throw new Error('ATHLETE:UNAUTHENTICATED');
  }
  return db.user;
}

function requireGym(gymId: string): MockGymStore {
  requireUser();
  const store = db.gyms[gymId];
  if (!store) {
    throw new Error('ATHLETE:FORBIDDEN');
  }
  return store;
}

function requireRole(store: MockGymStore, allowed: Role[]): void {
  const has = store.gym.roles.some((r) => allowed.includes(r));
  if (!has) {
    throw new Error('ATHLETE:FORBIDDEN');
  }
}

export const mockApi = {
  getSession: async (): Promise<SessionUser | null> => db.user,

  signInWithPassword: async (email: string, _password: string): Promise<SessionUser> => {
    const clean = email.trim().toLowerCase();
    if (!clean) throw new Error('Ingresa un correo válido.');
    const isAdmin = clean.includes('lirca') || clean.includes('gabo');
    db.user = {
      id: 'u-team-1',
      email: clean,
      name: isAdmin ? 'Gabo Lirca' : clean.split('@')[0] ?? 'Usuario',
      isPlatformAdmin: isAdmin,
    };
    return db.user;
  },

  sendMagicLink: async (email: string): Promise<{ sentTo: string }> => {
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) throw new Error('Ingresa un correo válido.');
    return { sentTo: clean };
  },

  sendEmailCode: async (email: string): Promise<{ sentTo: string }> => {
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) throw new Error('Ingresa un correo válido.');
    return { sentTo: clean };
  },

  verifyEmailCode: async (email: string, code: string): Promise<SessionUser> => {
    if (!/^\d{6}$/.test(code.trim())) throw new Error('Código incorrecto o vencido. Pide otro.');
    return mockApi.signInWithPassword(email, '');
  },

  signOut: async (): Promise<void> => {
    db.user = null;
  },

  myGyms: async (): Promise<MyGym[]> => {
    requireUser();
    return Object.values(db.gyms).map((s) => ({ ...s.gym, brand: { ...s.gym.brand } }));
  },

  gymInfo: async (gymId: string): Promise<GymInfo> => {
    const store = requireGym(gymId);
    return {
      gymId: store.gym.gymId,
      name: store.gym.name,
      slug: store.gym.slug,
      brand: { ...store.gym.brand },
      graceDays: store.gym.graceDays,
      branches: store.branches.map((b) => ({ ...b })),
      plans: store.plans.map((p) => ({ ...p })),
      roles: [...store.gym.roles],
    };
  },

  panelStats: async (gymId: string): Promise<PanelStats> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    return { ...store.stats, peakHours: [...store.stats.peakHours] };
  },

  // ---------- Socios (recepción / dueño) ----------
  staffRejectRequest: async (gymId: string, userId: string): Promise<void> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    store.pending = store.pending.filter((p) => p.userId !== userId);
  },

  staffPendingRequests: async (gymId: string): Promise<PendingRequest[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    return [...store.pending];
  },

  staffListMembers: async (
    gymId: string,
    query = '',
    status: MemberStatus | 'all' = 'all',
  ): Promise<MemberRow[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    const q = query.trim().toLowerCase();
    return store.members.filter((m) => {
      const matchQ = !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
      const matchStatus = status === 'all' || m.status === status;
      return matchQ && matchStatus;
    });
  },

  staffSetMember: async (
    gymId: string,
    input: {
      userId?: string;
      name: string;
      email: string;
      branchSlug: string;
      planSlug: string;
      validUntil: string;
    },
  ): Promise<MemberRow> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    const branch = store.branches.find((b) => b.slug === input.branchSlug);
    const plan = store.plans.find((p) => p.slug === input.planSlug);
    if (!branch || !plan) throw new Error('ATHLETE:VALIDATION_FAILED');

    // Remover de solicitudes pendientes si existía
    store.pending = store.pending.filter(
      (req) => req.userId !== input.userId && req.email.toLowerCase() !== input.email.trim().toLowerCase(),
    );

    const existing = store.members.find(
      (m) => m.userId === input.userId || m.email.toLowerCase() === input.email.trim().toLowerCase(),
    );
    const nextRow: MemberRow = {
      userId: existing?.userId ?? input.userId ?? `u-${Date.now()}`,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      branchSlug: branch.slug,
      branchName: branch.name,
      planSlug: plan.slug,
      planName: plan.name,
      validUntil: input.validUntil,
      status: 'active',
      graceDaysLeft: null,
      appFull: plan.includesAppFull,
      active: true,
    };

    if (existing) {
      Object.assign(existing, nextRow);
    } else {
      store.members.unshift(nextRow);
      store.stats.activeMembers += 1;
    }
    return nextRow;
  },

  staffEndMember: async (gymId: string, userId: string): Promise<void> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    const member = store.members.find((m) => m.userId === userId);
    if (!member) throw new Error('ATHLETE:NOT_FOUND');
    member.status = 'expired';
    member.active = false;
    member.graceDaysLeft = 0;
  },

  // ---------- Equipo (dueño / recepción) ----------
  staffListTeam: async (gymId: string): Promise<TeamRow[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner', 'staff']);
    return store.team.map((t) => ({ ...t, roles: [...t.roles], branchSlugs: [...t.branchSlugs] }));
  },

  staffSetRoles: async (
    gymId: string,
    input: {
      email: string;
      name?: string;
      roles: EditableRole[];
      allBranches: boolean;
      branchSlugs: string[];
    },
  ): Promise<TeamRow> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner']);
    const cleanEmail = input.email.trim().toLowerCase();
    const existing = store.team.find((t) => t.email.toLowerCase() === cleanEmail);
    if (existing?.owner) {
      throw new Error('ATHLETE:FORBIDDEN');
    }
    if (existing) {
      existing.roles = [...input.roles];
      existing.allBranches = input.allBranches;
      existing.branchSlugs = input.allBranches ? [] : [...input.branchSlugs];
      return { ...existing };
    }
    const created: TeamRow = {
      userId: `u-team-${Date.now()}`,
      name: input.name?.trim() || cleanEmail.split('@')[0] || 'Integrante',
      email: cleanEmail,
      roles: [...input.roles],
      owner: false,
      allBranches: input.allBranches,
      branchSlugs: input.allBranches ? [] : [...input.branchSlugs],
    };
    store.team.push(created);
    return created;
  },

  // ---------- Sedes, membresías, marca y días de gracia (dueño) ----------
  ownerSaveBranch: async (gymId: string, branch: Branch): Promise<Branch> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner']);
    const idx = store.branches.findIndex((b) => b.slug === branch.slug);
    if (idx >= 0) store.branches[idx] = { ...branch };
    else store.branches.push({ ...branch });
    return branch;
  },

  ownerSavePlan: async (gymId: string, plan: Plan): Promise<Plan> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner']);
    const idx = store.plans.findIndex((p) => p.slug === plan.slug);
    if (idx >= 0) store.plans[idx] = { ...plan };
    else store.plans.push({ ...plan });
    return plan;
  },

  uploadGymLogo: async (gymId: string, file: File): Promise<string> => {
    requireRole(requireGym(gymId), ['owner']);
    return URL.createObjectURL(file);
  },

  ownerSaveBrand: async (gymId: string, brand: GymBrand): Promise<GymBrand> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner']);
    store.gym.brand = { ...brand };
    return { ...store.gym.brand };
  },

  ownerSetGraceDays: async (gymId: string, graceDays: number): Promise<number> => {
    const store = requireGym(gymId);
    requireRole(store, ['owner']);
    if (graceDays < 0 || graceDays > 30) throw new Error('ATHLETE:VALIDATION_FAILED');
    store.gym.graceDays = graceDays;
    return graceDays;
  },

  // ---------- Coach (solo clientes vinculados) ----------
  coachListClients: async (gymId: string): Promise<Athlete[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['coach', 'owner']);
    return [...store.athletes];
  },

  coachListPrograms: async (gymId: string): Promise<CoachProgram[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['coach', 'owner']);
    return [...store.programs];
  },

  coachSaveProgram: async (gymId: string, program: Omit<CoachProgram, 'updatedAt'>): Promise<CoachProgram> => {
    const store = requireGym(gymId);
    requireRole(store, ['coach', 'owner']);
    const saved: CoachProgram = { ...program, updatedAt: new Date().toISOString().slice(0, 10) };
    const idx = store.programs.findIndex((p) => p.id === saved.id);
    if (idx >= 0) store.programs[idx] = saved;
    else store.programs.unshift(saved);
    return saved;
  },

  coachListComments: async (gymId: string, clientId: string): Promise<CoachComment[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['coach', 'owner']);
    return [...(store.commentsByClient[clientId] ?? [])];
  },

  coachAddComment: async (gymId: string, clientId: string, body: string): Promise<CoachComment> => {
    const store = requireGym(gymId);
    requireRole(store, ['coach', 'owner']);
    const comment: CoachComment = {
      id: `com-${Date.now()}`,
      body: body.trim(),
      createdAt: new Date().toISOString(),
    };
    const list = store.commentsByClient[clientId] ?? [];
    list.unshift(comment);
    store.commentsByClient[clientId] = list;
    return comment;
  },

  // ---------- Nutriólogo (notas de salud aisladas) ----------
  nutriListPatients: async (gymId: string): Promise<Patient[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    return [...store.patients];
  },

  nutriGetHealth: async (gymId: string, clientId: string): Promise<HealthNote | null> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    return store.healthByClient[clientId] ?? null;
  },

  nutriSaveHealth: async (gymId: string, clientId: string, note: Omit<HealthNote, 'updatedAt'>): Promise<HealthNote> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    const saved: HealthNote = { ...note, updatedAt: new Date().toISOString().slice(0, 10) };
    store.healthByClient[clientId] = saved;
    return saved;
  },

  nutriListPlanFiles: async (gymId: string, clientId: string): Promise<PlanFile[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    return [...(store.planFilesByClient[clientId] ?? [])];
  },

  nutriAddPlanFile: async (
    gymId: string,
    clientId: string,
    input: { title: string; effectiveFrom: string; sizeBytes: number },
  ): Promise<PlanFile> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    const file: PlanFile = {
      id: `pdf-${Date.now()}`,
      title: input.title.trim(),
      effectiveFrom: input.effectiveFrom,
      sizeBytes: input.sizeBytes,
      url: `#pdf-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    const list = store.planFilesByClient[clientId] ?? [];
    list.unshift(file);
    store.planFilesByClient[clientId] = list;
    const patient = store.patients.find((p) => p.clientId === clientId);
    if (patient) patient.currentPlanTitle = file.title;
    return file;
  },

  nutriAgenda: async (gymId: string): Promise<Appointment[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    return [...store.appointments];
  },

  nutriUpdateAppointment: async (gymId: string, id: string, status: AppointmentStatus): Promise<Appointment> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    const apt = store.appointments.find((a) => a.id === id);
    if (!apt) throw new Error('ATHLETE:NOT_FOUND');
    apt.status = status;
    return { ...apt };
  },

  nutriGetAvailability: async (gymId: string): Promise<AvailabilityRule[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    return [...store.availability];
  },

  nutriSetAvailability: async (gymId: string, rules: AvailabilityRule[]): Promise<AvailabilityRule[]> => {
    const store = requireGym(gymId);
    requireRole(store, ['nutritionist']);
    store.availability = [...rules];
    return [...store.availability];
  },

  // ---------- LIRCA (admin de plataforma) ----------
  platformOverview: async (): Promise<PlatformOverview> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const active = db.platformGyms.reduce((n, g) => n + g.activeMembers, 0);
    return {
      today: new Date().toISOString().slice(0, 10),
      users: { total: 1240, newWeek: 42, newMonth: 168, activeDay: 380, activeWeek: 820, activeMonth: 1015 },
      trained: { week: 610, month: 890 },
      current: { total: active + 40, byGym: active, paid: 40, trial: 10, courtesy: 15, noPlan: 300 },
      gyms: { total: db.platformGyms.length, active: db.platformGyms.length },
    };
  },

  platformTimeseries: async (months = 12): Promise<PlatformMonth[]> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const now = new Date();
    let total = 600;
    return Array.from({ length: months }, (_, i) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1));
      const newUsers = 40 + ((i * 37) % 60);
      total += newUsers;
      return {
        month: d.toISOString().slice(0, 7),
        newUsers,
        totalUsers: total,
        trainedUsers: Math.round(total * 0.6),
        sessions: Math.round(total * 4.2),
        newGyms: i % 4 === 0 ? 1 : 0,
      };
    });
  },

  platformUsers: async (gymId: string | null, query: string, filter: 'all' | 'paying' | 'unpaid' | 'athlete'): Promise<PlatformUser[]> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const rows: PlatformUser[] = [
      { userId: 'p1', name: 'Sofía Herrera', email: 'sofia.herrera@correo.mx', app: 'gym', createdAt: '2026-10-02', lastSeen: '2026-12-20T18:00:00Z', lastTrained: '2026-12-20', plan: null, gyms: [{ gymId: 'gym-titanes', gymName: 'Titanes Gym', validUntil: '2027-01-15', branchSlug: 'centro', state: 'active' }] },
      { userId: 'p2', name: 'Andrés Morales', email: 'andres.morales@correo.mx', app: 'gym', createdAt: '2026-08-11', lastSeen: '2026-11-20T10:00:00Z', lastTrained: '2026-11-18', plan: null, gyms: [{ gymId: 'gym-titanes', gymName: 'Titanes Gym', validUntil: '2026-12-01', branchSlug: 'centro', state: 'expired' }] },
      { userId: 'p3', name: 'Lucía Pérez', email: 'lucia@correo.mx', app: 'athlete', createdAt: '2026-12-01', lastSeen: '2026-12-21T08:00:00Z', lastTrained: '2026-12-21', plan: 'trial', gyms: [] },
      { userId: 'p4', name: 'Jorge Ruiz', email: 'jorge@correo.mx', app: 'gym', createdAt: '2026-09-15', lastSeen: '2026-12-19T08:00:00Z', lastTrained: '2026-12-18', plan: null, gyms: [{ gymId: 'gym-zona-norte', gymName: 'Zona Norte Club', validUntil: '2026-12-30', branchSlug: 'norte', state: 'active' }] },
    ];
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => !gymId || r.gyms.some((g) => g.gymId === gymId))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.email.includes(q))
      .filter((r) => filter === 'all' || (filter === 'paying' && r.gyms.some((g) => g.state === 'active'))
        || (filter === 'unpaid' && r.gyms.some((g) => g.state === 'expired')) || (filter === 'athlete' && r.gyms.length === 0));
  },

  platformExits: async (gymId: string | null): Promise<PlatformExit[]> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const rows: PlatformExit[] = [
      { userId: 'p2', name: 'Andrés Morales', email: 'andres.morales@correo.mx', gymId: 'gym-titanes', gymName: 'Titanes Gym', reason: 'expired', since: '2026-12-06', invitedAt: null, optedOut: false, lastSeen: '2026-11-20T10:00:00Z', lastTrained: '2026-11-18', hasAthletePlan: false },
      { userId: 'p5', name: 'Mariana López', email: 'mariana@correo.mx', gymId: 'gym-zona-norte', gymName: 'Zona Norte Club', reason: 'removed', since: '2026-12-15', invitedAt: '2026-12-16T12:00:00Z', optedOut: false, lastSeen: '2026-12-17T10:00:00Z', lastTrained: '2026-12-14', hasAthletePlan: false },
    ];
    return rows.filter((r) => !gymId || r.gymId === gymId);
  },

  platformBilling: async (): Promise<PlatformBilling> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    return {
      month: new Date().toISOString().slice(0, 7),
      gyms: [
        { gymId: 'gym-titanes', gymName: 'Titanes Gym', slug: 'titanes', ownApp: false, members: 340, billable: 318, payingNow: 312, grace: 7, payingNoApp: 41, exitsMonth: 9 },
        { gymId: 'gym-zona-norte', gymName: 'Zona Norte Club', slug: 'zona-norte', ownApp: false, members: 180, billable: 170, payingNow: 164, grace: 4, payingNoApp: 22, exitsMonth: 5 },
      ],
    };
  },

  platformBillingStatus: async (): Promise<BillingStatus> => {
    if (!requireUser().isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    return structuredClone(mockBilling);
  },
  platformSaveBillingTerms: async (gymId: string, price: number, minimum: number, notes: string | null): Promise<BillingStatus> => {
    if (!requireUser().isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    mockBilling.gyms = mockBilling.gyms.map((g) => (g.gymId === gymId ? { ...g, price, minimum, notes, amount: Math.max(g.members * price, minimum) } : g));
    return structuredClone(mockBilling);
  },
  platformMarkInvoice: async (gymId: string, month: string, paidOn: string | null, method: PayMethod | null, note: string | null): Promise<BillingStatus> => {
    if (!requireUser().isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    mockBilling.invoices = mockBilling.invoices.map((i) => (i.gymId === gymId && i.month === month ? { ...i, paidOn, method, note, overdue: !paidOn && mockBilling.today > i.dueOn } : i));
    return structuredClone(mockBilling);
  },
  platformBillingPeople: async (_gymId: string, month: string): Promise<BillingPerson[]> => {
    if (!requireUser().isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    return [{ userId: 'u-1', name: 'Sofía Ejemplo', email: 'sofia@ejemplo.com', firstDay: `${month}-01` }, { userId: 'u-2', name: 'Marco Ejemplo', email: 'marco@ejemplo.com', firstDay: `${month}-18` }];
  },

  platformInvite: async (userIds: string[]): Promise<InviteResult> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    return { pedidos: userIds.length, enviados: userIds.length, omitidos: 0, fallos: [] };
  },

  platformAnnouncements: async (): Promise<Announcement[]> => mockAnnouncements.map((a) => ({ ...a })),
  platformAnnouncementReach: async (gymId: string | null): Promise<number> => (gymId ? 12 : 48),
  platformSendAnnouncement: async (title: string, body: string, gymId: string | null): Promise<{ recipients: number; delivered: boolean }> => {
    const recipients = gymId ? 12 : 48;
    mockAnnouncements = [{ id: `n${Date.now()}`, title, body, audience: gymId ? 'Un gimnasio' : 'Todos los usuarios de ATHLETE', recipients, createdAt: new Date().toISOString() }, ...mockAnnouncements];
    return { recipients, delivered: true };
  },

  platformListCodes: async (): Promise<ReferralCode[]> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    return mockCodes.map((c) => ({ ...c }));
  },

  platformSaveCode: async (input: ReferralCodeInput): Promise<ReferralCode> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const code = input.code.toUpperCase().replace(/\s/g, '');
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new Error('ATHLETE:VALIDATION_FAILED el código lleva de 3 a 20 letras o números, sin espacios');
    if (mockCodes.some((c) => c.code === code && c.id !== input.id)) throw new Error('ATHLETE:VALIDATION_FAILED ese código ya existe');
    const prev = mockCodes.find((c) => c.id === input.id);
    const saved: ReferralCode = { ...(prev ?? { uses: 0, usesMonth: 0, paying: 0, commissionDueMxn: 0, createdAt: new Date().toISOString() }), ...input, code, id: input.id ?? `c${Date.now()}` } as ReferralCode;
    mockCodes = prev ? mockCodes.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...mockCodes];
    return saved;
  },

  platformCodePeople: async (codeId: string): Promise<CodePerson[]> => {
    requireUser();
    return codeId === 'c1' ? [{ userId: 'p3', name: 'Lucía Pérez', email: 'lucia@correo.mx', redeemedAt: '2026-12-01T10:00:00Z', paying: true }] : [];
  },

  platformUserPlans: async (userId: string): Promise<UserPlans> => {
    requireUser();
    return { plans: mockPlans[userId] ?? [], code: userId === 'p3' ? 'ANAFIT' : null };
  },

  platformSetUserPlan: async (userId: string, source: PlanSource, days: number, reference?: string): Promise<UserPlan[]> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const rest = (mockPlans[userId] ?? []).filter((p) => p.source !== source);
    mockPlans[userId] = days === 0 ? rest : [...rest, { source, expiresAt: new Date(Date.now() + days * 86_400_000).toISOString(), reference: reference ?? null }];
    return mockPlans[userId];
  },

  platformListGyms: async (): Promise<PlatformGym[]> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    return [...db.platformGyms];
  },

  platformCreateGym: async (input: {
    name: string;
    slug: string;
    ownerEmail: string;
    ownerName: string;
    graceDays: number;
    city?: string;
  }): Promise<PlatformGym> => {
    const user = requireUser();
    if (!user.isPlatformAdmin) throw new Error('ATHLETE:FORBIDDEN');
    const gymId = `gym-${input.slug.trim().toLowerCase()}`;
    const created: PlatformGym = {
      gymId,
      slug: input.slug.trim().toLowerCase(),
      name: input.name.trim(),
      ownerEmail: input.ownerEmail.trim().toLowerCase(),
      ownerName: input.ownerName.trim(),
      activeMembers: 0,
      branchesCount: 1,
      graceDays: input.graceDays,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.platformGyms.unshift(created);
    db.gyms[gymId] = {
      gym: {
        gymId,
        slug: created.slug,
        name: created.name,
        roles: ['owner', 'staff'],
        brand: {
          logoUrl: './brand/a-mark.png',
          primaryColor: '#1769FF',
          accentColor: '#2BC48A',
          tagline: `Bienvenido a ${created.name}`,
          instagram: '',
          promoBanner: '',
        },
        graceDays: created.graceDays,
      },
      branches: [{ slug: 'principal', name: 'Sede Principal', hours: { weekdays: { open: '06:00', close: '22:00' } } }],
      plans: [{ slug: 'mensual', name: 'Mensual', priceMxn: 550, durationMonths: 1, allBranches: true, branches: ['principal'], includesAppFull: false, note: null }],
      stats: { sessionsToday: 0, sessionsYesterday: 0, peakHours: Array(12).fill(0), activeMembers: 0, expiringMembers: 0, graceMembers: 0, expiredMembers: 0 },
      pending: [],
      members: [],
      team: [{ userId: `u-owner-${Date.now()}`, name: created.ownerName, email: created.ownerEmail, roles: ['owner'], owner: true, allBranches: true, branchSlugs: [] }],
      athletes: [],
      programs: [],
      commentsByClient: {},
      patients: [],
      healthByClient: {},
      planFilesByClient: {},
      appointments: [],
      availability: [],
    };
    return created;
  },

  // ---------- Biblioteca ATHLETE (integración de frontend/panel) ----------
  libraryListRoutines: async (): Promise<LibraryRoutine[]> => {
    requireUser();
    return [...db.libraryRoutines];
  },

  librarySaveRoutine: async (
    input: Omit<LibraryRoutine, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<LibraryRoutine> => {
    requireUser();
    const saved: LibraryRoutine = {
      ...input,
      id: input.id ?? `lib-${Date.now()}`,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    const idx = db.libraryRoutines.findIndex((r) => r.id === saved.id);
    if (idx >= 0) db.libraryRoutines[idx] = saved;
    else db.libraryRoutines.unshift(saved);
    return saved;
  },
};
