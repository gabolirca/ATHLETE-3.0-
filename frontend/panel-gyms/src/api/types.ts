export type Role = 'owner' | 'staff' | 'coach' | 'nutritionist' | 'admin';
export type EditableRole = 'staff' | 'coach' | 'nutritionist';

export type GymBrand = {
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  tagline: string;
  instagram: string;
  promoBanner: string;
};

export type MyGym = {
  gymId: string;
  slug: string;
  name: string;
  roles: Role[];
  brand: GymBrand;
  graceDays: number;
};

export type DayHours = { open: string; close: string };

export type Branch = {
  slug: string;
  name: string;
  hours: {
    weekdays?: DayHours;
    saturday?: DayHours;
    sunday?: DayHours;
  };
  address?: string | null;
  instagramUrl?: string | null;
};

export type Plan = {
  slug: string;
  name: string;
  priceMxn: number;
  durationMonths: number;
  allBranches: boolean;
  branches: string[];
  includesAppFull: boolean;
  note: string | null;
};

export type GymInfo = {
  gymId: string;
  name: string;
  slug: string;
  brand: GymBrand;
  graceDays: number;
  branches: Branch[];
  plans: Plan[];
  roles: Role[];
};

export type PanelStats = {
  sessionsToday: number;
  sessionsYesterday: number;
  peakHours: number[];
  activeMembers: number;
  expiringMembers: number;
  graceMembers: number;
  expiredMembers: number;
  /** Datos extra que da la base real (opcionales para el modo demo). */
  totalMembers?: number;
  sessionsWeek?: number;
  sessionsPrevWeek?: number;
  /** Personas distintas que registraron al menos un entrenamiento en 7 / 30 días. */
  trainedWeek?: number;
  trainedMonth?: number;
  atRisk?: number;
};

export type MemberStatus = 'active' | 'expiring' | 'grace' | 'expired';

export type MemberRow = {
  userId: string;
  name: string;
  email: string;
  branchSlug: string | null;
  branchName: string | null;
  planSlug: string | null;
  planName: string | null;
  validUntil: string | null;
  status: MemberStatus;
  graceDaysLeft: number | null;
  appFull: boolean;
  active: boolean;
};

export type PendingRequest = {
  requestId: string;
  userId: string;
  name: string;
  email: string;
  requestedAt: string;
  note: string | null;
};

export type TeamRow = {
  userId: string;
  name: string;
  email: string;
  roles: Role[];
  owner: boolean;
  allBranches: boolean;
  branchSlugs: string[];
};

export type Athlete = {
  linkId: string;
  clientId: string;
  name: string;
  email: string;
  since: string;
  lastSessionDate: string | null;
  sessionsLast7Days: number;
  assignedPlans: number;
};

export type ProgramExercise = {
  slug: string;
  name: string;
  sets: number;
  reps: string;
  toFailure: boolean;
  notes: string | null;
};

export type ProgramBlock = {
  id: string;
  restSeconds: number;
  exercises: ProgramExercise[];
};

export type ProgramDay = {
  id: string;
  name: string;
  notes: string | null;
  blocks: ProgramBlock[];
};

export type CoachProgram = {
  id: string;
  name: string;
  notes: string | null;
  days: ProgramDay[];
  updatedAt: string;
};

export type CoachComment = {
  id: string;
  body: string;
  createdAt: string;
};

export type Patient = {
  linkId: string;
  clientId: string;
  name: string;
  email: string;
  since: string;
  currentPlanTitle: string | null;
};

export type HealthNote = {
  updatedAt: string;
  parqClear: boolean;
  allergies: string;
  conditions: string;
  privateNotes: string;
  answers?: Record<string, unknown>;
};

export type PlanFile = {
  id: string;
  title: string;
  effectiveFrom: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
};

export type AppointmentStatus = 'booked' | 'done' | 'no_show' | 'cancelled';

export type Appointment = {
  id: string;
  clientId: string;
  clientName: string;
  startsAt: string;
  minutes: number;
  status: AppointmentStatus;
  branchName: string | null;
  proNote: string | null;
};

export type AvailabilityRule = {
  weekday: number;
  start: string;
  end: string;
  branchSlug: string | null;
};

export type PlatformGym = {
  gymId: string;
  slug: string;
  name: string;
  ownerEmail: string;
  ownerName: string;
  activeMembers: number;
  branchesCount: number;
  graceDays: number;
  createdAt: string;
  city?: string | null;
  status?: string;
  totalMembers?: number;
  graceMembers?: number;
  expiredMembers?: number;
  trainedMonth?: number;
  pendingRequests?: number;
};

/** Conteos de ATHLETE (sin Mundo Fit, que tiene su propio panel). Solo LIRCA. */
export type PlatformOverview = {
  today: string;
  users: { total: number; newWeek: number; newMonth: number; activeDay: number; activeWeek: number; activeMonth: number };
  trained: { week: number; month: number };
  /** Vigentes: por gimnasio (mientras el gym no lo dé de baja) o por pago individual al corriente. */
  current: { total: number; byGym: number; paid: number; trial: number; courtesy: number; noPlan: number };
  gyms: { total: number; active: number };
};

export type LibraryRoutine = {
  id: string;
  title: string;
  level: 'principiante' | 'intermedio' | 'avanzado';
  minutes: number;
  focus: string;
  status: 'draft' | 'published' | 'archived';
  exercisesCount: number;
  updatedAt: string;
};

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
};

/** Un mes de las gráficas de la plataforma ATHLETE. */
export type PlatformMonth = {
  month: string; // AAAA-MM
  newUsers: number;
  totalUsers: number;
  trainedUsers: number;
  sessions: number;
  newGyms: number;
};

export type GymLinkState = 'active' | 'grace' | 'expired';

/** Persona de ATHLETE vista por LIRCA (incluye socios de Mundo Fit, solo lectura). */
export type PlatformUser = {
  userId: string;
  name: string;
  email: string;
  app: 'athlete' | 'gym';
  createdAt: string;
  lastSeen: string | null;
  lastTrained: string | null;
  plan: string | null;
  gyms: Array<{ gymId: string; gymName: string; validUntil: string | null; branchSlug: string | null; state: GymLinkState }>;
};

/** Baja de un gimnasio: lo quitaron en su panel o dejó de pagar. */
export type PlatformExit = {
  userId: string;
  name: string;
  email: string;
  gymId: string;
  gymName: string;
  reason: 'removed' | 'expired';
  since: string;
  invitedAt: string | null;
  optedOut: boolean;
  lastSeen: string | null;
  lastTrained: string | null;
  hasAthletePlan: boolean;
};

export type GymBilling = {
  gymId: string;
  gymName: string;
  slug: string;
  /** Gimnasio con su propia app (Mundo Fit): aparece aquí solo para contar y cobrar. */
  ownApp: boolean;
  members: number;
  billable: number;
  payingNow: number;
  grace: number;
  payingNoApp: number;
  exitsMonth: number;
};

/** Lo que va del mes por gimnasio. `amount` null = todavía no tiene precio acordado. */
export type GymCharge = { gymId: string; gymName: string; price: number | null; minimum: number | null; notes: string | null; members: number; amount: number | null };
export type PayMethod = 'cash' | 'transfer' | 'other';
/** Corte de un mes ya cerrado: no cambia aunque cambien los socios o el precio. */
export type GymInvoice = {
  gymId: string; gymName: string; month: string; members: number; price: number; minimum: number; amount: number;
  dueOn: string; paidOn: string | null; method: PayMethod | null; note: string | null; overdue: boolean;
};
export type BillingStatus = { month: string; today: string; gyms: GymCharge[]; invoices: GymInvoice[] };
export type BillingPerson = { userId: string; name: string; email: string | null; firstDay: string };

export type PlatformBilling = { month: string; gyms: GymBilling[] };

export type InviteResult = { pedidos: number; enviados: number; omitidos: number; fallos: string[] };

export type GiftPlan = 'pro' | 'olimpico';
/** Los tiempos gratis que permite Apple. */
export type GiftPeriod = 'P3D' | 'P1W' | 'P2W' | 'P1M' | 'P2M' | 'P3M' | 'P6M' | 'P1Y';

/** Código de un atleta que promociona ATHLETE. */
export type ReferralCode = {
  id: string;
  code: string;
  ownerName: string;
  ownerEmail: string | null;
  discountPercent: number;
  trialDays: number;
  commissionMxn: number;
  /** Regalo que activa Apple con una oferta del mismo nombre. null = el código no regala nada. */
  giftPlan: GiftPlan | null;
  giftPeriod: GiftPeriod | null;
  /** Ya se creó esa oferta en App Store Connect; mientras no, la app no la ofrece. */
  giftReady: boolean;
  maxUses: number | null;
  expiresOn: string | null;
  active: boolean;
  notes: string | null;
  createdAt: string;
  uses: number;
  usesMonth: number;
  /** Entraron con el código y hoy pagan su plan individual. */
  paying: number;
  commissionDueMxn: number;
};

export type ReferralCodeInput = Omit<ReferralCode, 'id' | 'createdAt' | 'uses' | 'usesMonth' | 'paying' | 'commissionDueMxn'> & { id?: string };

/** Aviso (notificación) que LIRCA manda a los teléfonos con ATHLETE. */
export type Announcement = { id: string; title: string; body: string; audience: string; recipients: number; createdAt: string };

export type CodePerson = { userId: string; name: string; email: string; redeemedAt: string; paying: boolean };

export type PlanSource = 'courtesy' | 'trial' | 'store_subscription';
export type UserPlan = { source: PlanSource | 'gym_membership'; expiresAt: string | null; reference: string | null };
export type UserPlans = { plans: UserPlan[]; code: string | null };
