import type {
  Appointment,
  Athlete,
  AvailabilityRule,
  Branch,
  CoachComment,
  CoachProgram,
  GymBrand,
  HealthNote,
  LibraryRoutine,
  MemberRow,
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

export type MockGymStore = {
  gym: MyGym;
  branches: Branch[];
  plans: Plan[];
  stats: PanelStats;
  pending: PendingRequest[];
  members: MemberRow[];
  team: TeamRow[];
  athletes: Athlete[];
  programs: CoachProgram[];
  commentsByClient: Record<string, CoachComment[]>;
  patients: Patient[];
  healthByClient: Record<string, HealthNote>;
  planFilesByClient: Record<string, PlanFile[]>;
  appointments: Appointment[];
  availability: AvailabilityRule[];
};

export type MockDb = {
  user: SessionUser | null;
  gyms: Record<string, MockGymStore>;
  platformGyms: PlatformGym[];
  libraryRoutines: LibraryRoutine[];
};

const defaultBrandTitanes: GymBrand = {
  logoUrl: './brand/a-mark.png',
  primaryColor: '#1769FF',
  accentColor: '#2BC48A',
  tagline: 'Fuerza real, disciplina diaria',
  instagram: '@titanesgym.mx',
  promoBanner: '2x1 en inscripción todo diciembre con código TITANES',
};

const defaultBrandNorte: GymBrand = {
  logoUrl: './brand/a-mark.png',
  primaryColor: '#E11D48',
  accentColor: '#F59E0B',
  tagline: 'Entrena sin excusas en Zona Norte',
  instagram: '@zonanorte.club',
  promoBanner: 'Clase de prueba gratis todos los sábados',
};

export function createInitialMockDb(): MockDb {
  return {
    user: null,
    gyms: {
      'gym-titanes': {
        gym: {
          gymId: 'gym-titanes',
          slug: 'titanes-gym',
          name: 'Titanes Gym',
          roles: ['owner', 'staff', 'coach', 'nutritionist'],
          brand: { ...defaultBrandTitanes },
          graceDays: 5,
        },
        branches: [
          {
            slug: 'centro',
            name: 'Sede Centro',
            hours: {
              weekdays: { open: '06:00', close: '22:00' },
              saturday: { open: '07:00', close: '16:00' },
              sunday: { open: '08:00', close: '14:00' },
            },
          },
          {
            slug: 'sur',
            name: 'Sede Sur',
            hours: {
              weekdays: { open: '06:00', close: '22:30' },
              saturday: { open: '07:00', close: '15:00' },
            },
          },
        ],
        plans: [
          {
            slug: 'mensual-sede',
            name: 'Mensual 1 Sede',
            priceMxn: 590,
            durationMonths: 1,
            allBranches: false,
            branches: ['centro'],
            includesAppFull: false,
            note: 'Acceso completo a una sede',
          },
          {
            slug: 'golden-full',
            name: 'Golden Pass + ATHLETE Pro',
            priceMxn: 890,
            durationMonths: 1,
            allBranches: true,
            branches: ['centro', 'sur'],
            includesAppFull: true,
            note: 'Todas las sedes e incluye versión completa de ATHLETE',
          },
        ],
        stats: {
          sessionsToday: 84,
          sessionsYesterday: 76,
          peakHours: [4, 12, 22, 18, 9, 8, 11, 16, 26, 34, 29, 14],
          activeMembers: 312,
          expiringMembers: 19,
          graceMembers: 7,
          expiredMembers: 24,
        },
        pending: [
          {
            requestId: 'req-1',
            userId: 'u-sol-1',
            name: 'Camila Mendoza',
            email: 'camila.mendoza@correo.mx',
            requestedAt: '2026-12-18T10:15:00Z',
            note: 'Entreno en las mañanas en Sede Centro',
          },
          {
            requestId: 'req-2',
            userId: 'u-sol-2',
            name: 'Diego Ramírez',
            email: 'diego.ramirez@correo.mx',
            requestedAt: '2026-12-18T13:40:00Z',
            note: null,
          },
        ],
        members: [
          {
            userId: 'u-mem-1',
            name: 'Sofía Herrera',
            email: 'sofia.herrera@correo.mx',
            branchSlug: 'centro',
            branchName: 'Sede Centro',
            planSlug: 'golden-full',
            planName: 'Golden Pass + ATHLETE Pro',
            validUntil: '2027-01-15',
            status: 'active',
            graceDaysLeft: null,
            appFull: true,
            active: true,
          },
          {
            userId: 'u-mem-2',
            name: 'Mateo Navarro',
            email: 'mateo.navarro@correo.mx',
            branchSlug: 'sur',
            branchName: 'Sede Sur',
            planSlug: 'mensual-sede',
            planName: 'Mensual 1 Sede',
            validUntil: '2026-12-21',
            status: 'expiring',
            graceDaysLeft: null,
            appFull: false,
            active: true,
          },
          {
            userId: 'u-mem-3',
            name: 'Valeria Cruz',
            email: 'valeria.cruz@correo.mx',
            branchSlug: 'centro',
            branchName: 'Sede Centro',
            planSlug: 'mensual-sede',
            planName: 'Mensual 1 Sede',
            validUntil: '2026-12-16',
            status: 'grace',
            graceDaysLeft: 3,
            appFull: false,
            active: true,
          },
          {
            userId: 'u-mem-4',
            name: 'Andrés Morales',
            email: 'andres.morales@correo.mx',
            branchSlug: 'centro',
            branchName: 'Sede Centro',
            planSlug: 'mensual-sede',
            planName: 'Mensual 1 Sede',
            validUntil: '2026-12-01',
            status: 'expired',
            graceDaysLeft: 0,
            appFull: false,
            active: false,
          },
        ],
        team: [
          {
            userId: 'u-team-1',
            name: 'Gabo Lirca',
            email: 'gabo@lirca.com.mx',
            roles: ['owner', 'staff', 'coach', 'nutritionist'],
            owner: true,
            allBranches: true,
            branchSlugs: [],
          },
          {
            userId: 'u-team-2',
            name: 'Laura Recepción',
            email: 'laura@titanesgym.mx',
            roles: ['staff'],
            owner: false,
            allBranches: false,
            branchSlugs: ['centro'],
          },
          {
            userId: 'u-team-3',
            name: 'Coach Iván',
            email: 'ivan@titanesgym.mx',
            roles: ['coach'],
            owner: false,
            allBranches: true,
            branchSlugs: [],
          },
          {
            userId: 'u-team-4',
            name: 'Lic. Mariana Vega',
            email: 'mariana@titanesgym.mx',
            roles: ['nutritionist'],
            owner: false,
            allBranches: false,
            branchSlugs: ['centro', 'sur'],
          },
        ],
        athletes: [
          {
            linkId: 'link-c-1',
            clientId: 'u-mem-1',
            name: 'Sofía Herrera',
            email: 'sofia.herrera@correo.mx',
            since: '2026-09-10',
            lastSessionDate: '2026-12-17',
            sessionsLast7Days: 4,
            assignedPlans: 2,
          },
          {
            linkId: 'link-c-2',
            clientId: 'u-mem-2',
            name: 'Mateo Navarro',
            email: 'mateo.navarro@correo.mx',
            since: '2026-11-02',
            lastSessionDate: '2026-12-15',
            sessionsLast7Days: 3,
            assignedPlans: 1,
          },
        ],
        programs: [
          {
            id: 'prog-1',
            name: 'Hipertrofia Tren Superior (Biseries)',
            notes: 'Controlar fase excéntrica 3 segundos.',
            updatedAt: '2026-12-14',
            days: [
              {
                id: 'day-1',
                name: 'Día 1 · Empuje + Jalón',
                notes: 'Calentamiento 8 min de movilidad.',
                blocks: [
                  {
                    id: 'blk-1',
                    restSeconds: 90,
                    exercises: [
                      {
                        slug: 'press-inclinado-mancuernas',
                        name: 'Press inclinado con mancuernas',
                        sets: 4,
                        reps: '8-10',
                        toFailure: false,
                        notes: null,
                      },
                      {
                        slug: 'remo-mancuerna',
                        name: 'Remo con mancuerna a una mano',
                        sets: 4,
                        reps: '10-12',
                        toFailure: true,
                        notes: 'Última serie al fallo técnico',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        commentsByClient: {
          'u-mem-1': [
            {
              id: 'com-1',
              body: 'Excelente técnica en press inclinado. Subir 2.5 kg la próxima semana.',
              createdAt: '2026-12-17T18:30:00Z',
            },
          ],
          'u-mem-2': [],
        },
        patients: [
          {
            linkId: 'link-n-1',
            clientId: 'u-mem-1',
            name: 'Sofía Herrera',
            email: 'sofia.herrera@correo.mx',
            since: '2026-09-12',
            currentPlanTitle: 'Plan Recomposición 1,950 kcal',
          },
          {
            linkId: 'link-n-2',
            clientId: 'u-mem-3',
            name: 'Valeria Cruz',
            email: 'valeria.cruz@correo.mx',
            since: '2026-10-20',
            currentPlanTitle: null,
          },
        ],
        healthByClient: {
          'u-mem-1': {
            updatedAt: '2026-12-10',
            parqClear: true,
            allergies: 'Ninguna reportada',
            conditions: 'Hipotiroidismo controlado con levotiroxina',
            privateNotes: 'Buena adherencia entre semana; ajustar colación vespertina los viernes.',
          },
          'u-mem-3': {
            updatedAt: '2026-11-28',
            parqClear: true,
            allergies: 'Intolerancia leve a la lactosa',
            conditions: 'Sin patologías',
            privateNotes: 'Prefiere opciones sin lácteos en el desayuno.',
          },
        },
        planFilesByClient: {
          'u-mem-1': [
            {
              id: 'pdf-1',
              title: 'Plan Recomposición 1,950 kcal',
              effectiveFrom: '2026-12-01',
              sizeBytes: 428_000,
              url: '#pdf-mock-1',
              createdAt: '2026-12-01T12:00:00Z',
            },
          ],
          'u-mem-3': [],
        },
        appointments: [
          {
            id: 'apt-1',
            clientId: 'u-mem-1',
            clientName: 'Sofía Herrera',
            startsAt: '2026-12-19T10:00:00',
            minutes: 45,
            status: 'booked',
            branchName: 'Sede Centro',
            proNote: 'Revisión de medidas y ajuste calórico',
          },
          {
            id: 'apt-2',
            clientId: 'u-mem-3',
            clientName: 'Valeria Cruz',
            startsAt: '2026-12-19T12:00:00',
            minutes: 45,
            status: 'booked',
            branchName: 'Sede Centro',
            proNote: null,
          },
        ],
        availability: [
          { weekday: 1, start: '09:00', end: '14:00', branchSlug: 'centro' },
          { weekday: 3, start: '15:00', end: '19:00', branchSlug: 'centro' },
          { weekday: 5, start: '09:00', end: '13:00', branchSlug: 'sur' },
        ],
      },
      'gym-norte': {
        gym: {
          gymId: 'gym-norte',
          slug: 'zona-norte',
          name: 'Zona Norte Club',
          roles: ['staff'],
          brand: { ...defaultBrandNorte },
          graceDays: 7,
        },
        branches: [
          {
            slug: 'matriz',
            name: 'Matriz Norte',
            hours: { weekdays: { open: '05:30', close: '22:00' }, saturday: { open: '07:00', close: '15:00' } },
          },
        ],
        plans: [
          {
            slug: 'basico-norte',
            name: 'Básico Norte',
            priceMxn: 499,
            durationMonths: 1,
            allBranches: true,
            branches: ['matriz'],
            includesAppFull: false,
            note: null,
          },
        ],
        stats: {
          sessionsToday: 41,
          sessionsYesterday: 39,
          peakHours: [3, 9, 14, 10, 6, 5, 8, 12, 19, 21, 16, 7],
          activeMembers: 164,
          expiringMembers: 8,
          graceMembers: 2,
          expiredMembers: 11,
        },
        pending: [],
        members: [
          {
            userId: 'u-norte-1',
            name: 'Fernanda Ríos',
            email: 'fernanda.rios@correo.mx',
            branchSlug: 'matriz',
            branchName: 'Matriz Norte',
            planSlug: 'basico-norte',
            planName: 'Básico Norte',
            validUntil: '2027-01-10',
            status: 'active',
            graceDaysLeft: null,
            appFull: false,
            active: true,
          },
        ],
        team: [
          {
            userId: 'u-team-1',
            name: 'Gabo Lirca',
            email: 'gabo@lirca.com.mx',
            roles: ['staff'],
            owner: false,
            allBranches: true,
            branchSlugs: [],
          },
        ],
        athletes: [],
        programs: [],
        commentsByClient: {},
        patients: [],
        healthByClient: {},
        planFilesByClient: {},
        appointments: [],
        availability: [],
      },
    },
    platformGyms: [
      {
        gymId: 'gym-titanes',
        slug: 'titanes-gym',
        name: 'Titanes Gym',
        ownerEmail: 'gabo@lirca.com.mx',
        ownerName: 'Gabo Lirca',
        activeMembers: 312,
        branchesCount: 2,
        graceDays: 5,
        createdAt: '2026-10-01',
      },
      {
        gymId: 'gym-norte',
        slug: 'zona-norte',
        name: 'Zona Norte Club',
        ownerEmail: 'admin@zonanorte.club',
        ownerName: 'Carlos Méndez',
        activeMembers: 164,
        branchesCount: 1,
        graceDays: 7,
        createdAt: '2026-11-12',
      },
    ],
    libraryRoutines: [
      {
        id: 'lib-1',
        title: 'Full Body Principiantes ATHLETE',
        level: 'principiante',
        minutes: 40,
        focus: 'Cuerpo completo',
        status: 'published',
        exercisesCount: 6,
        updatedAt: '2026-12-10',
      },
      {
        id: 'lib-2',
        title: 'Torso / Pierna 4 días',
        level: 'intermedio',
        minutes: 55,
        focus: 'Fuerza e hipertrofia',
        status: 'published',
        exercisesCount: 8,
        updatedAt: '2026-12-12',
      },
      {
        id: 'lib-3',
        title: 'Metabólico HIIT 25 min',
        level: 'avanzado',
        minutes: 25,
        focus: 'Acondicionamiento',
        status: 'draft',
        exercisesCount: 5,
        updatedAt: '2026-12-17',
      },
    ],
  };
}
