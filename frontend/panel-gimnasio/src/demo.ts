/**
 * MODO DEMOSTRACIÓN del panel del gimnasio (solo con VITE_DEMO=true al compilar).
 * Un gimnasio inventado ("Training Club Demo") con socios, entrenamientos, equipo, coach y nutrición FICTICIOS,
 * para enseñar el panel sin tocar la base real. Nada se guarda: al recargar vuelve a empezar.
 * Imita lo que el panel usa de Supabase: auth, rpc, storage y functions.
 */
type Json = Record<string, unknown>;

// ---------- utilidades ----------
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n: number, base = new Date()) => { const d = new Date(base); d.setDate(d.getDate() + n); return d; };
const id = () => crypto.randomUUID();
const wait = (ms = 220) => new Promise((r) => setTimeout(r, ms));

const GYM_ID = '00000000-0000-4000-8000-00000000d3e0';
const ME = { id: '00000000-0000-4000-8000-0000000000aa', email: 'demo@lirca.com.mx', name: 'Dueño Demo' };
const brand: Json = { primaryColor: '#E11D48', tagline: 'Entrena sin pretextos', logoUrl: null,
  social: { instagram: 'https://www.instagram.com/trainingclubdemo', facebook: 'https://www.facebook.com/trainingclubdemo', whatsapp: '527711234567' },
  contacts: [{ role: 'nutritionist', name: 'Nutrición', whatsapp: '527719998877' }, { role: 'coach', name: 'Coach Beto', whatsapp: '527710001122' }] };

const FIRST = ['Ana', 'Luis', 'Sofía', 'Diego', 'Valeria', 'Jorge', 'Fernanda', 'Carlos', 'Mariana', 'Andrés', 'Daniela', 'Ricardo', 'Paola', 'Emilio', 'Regina', 'Hugo', 'Ximena', 'Iván', 'Camila', 'Rodrigo'];
const LAST = ['García', 'Hernández', 'López', 'Martínez', 'Pérez', 'Ramírez', 'Torres', 'Flores', 'Cruz', 'Morales', 'Ortiz', 'Reyes'];

const branches = [
  { slug: 'centro', name: 'Training Club Demo Centro', hours: { weekdays: { open: '05:30', close: '22:30' }, saturday: { open: '07:00', close: '15:00' }, sunday: { open: '08:00', close: '13:00' } } },
  { slug: 'norte', name: 'Training Club Demo Norte', hours: { weekdays: { open: '06:00', close: '22:00' }, saturday: { open: '07:00', close: '14:00' } } },
];
const plans = [
  { slug: 'mensual', name: 'Mensual', kind: 'membership', priceMxn: 550, allBranches: false, note: null, durationMonths: 1, branches: null, requiresFee: true, family: 'single', branchPrices: {}, includesAppFull: false },
  { slug: 'trimestre', name: 'Trimestre', kind: 'membership', priceMxn: 1450, allBranches: false, note: null, durationMonths: 3, branches: null, requiresFee: true, family: 'single', branchPrices: {}, includesAppFull: false },
  { slug: 'pase-total', name: 'Pase Total', kind: 'membership', priceMxn: 790, allBranches: true, note: 'Las dos sedes y la app completa', durationMonths: 1, branches: ['centro', 'norte'], requiresFee: false, family: 'multipass', branchPrices: {}, includesAppFull: true },
  { slug: 'inscripcion', name: 'Inscripción', kind: 'fee', priceMxn: 200, allBranches: true, note: null, durationMonths: null, branches: null, requiresFee: false, family: 'fee', branchPrices: {}, includesAppFull: false },
];

type Member = { userId: string; name: string; email: string; branchSlug: string; planSlug: string; validUntil: string; appFull: boolean; active: boolean; updatedAt: string; roles: string[]; lastDate: string | null };
const seen = new Map<string, number>();
const members: Member[] = Array.from({ length: 64 }, () => {
  const name = `${pick(FIRST)} ${pick(LAST)}`;
  const offset = Math.round(rnd() * 70) - 18; // algunos vencidos, varios por vencer
  const plan = pick(['mensual', 'mensual', 'trimestre', 'pase-total']);
  const last = rnd() < 0.15 ? null : iso(addDays(-Math.round(rnd() * (rnd() < 0.2 ? 30 : 6))));
  const base = name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.'); const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
  return { userId: id(), name, email: `${base}${n > 1 ? n : ''}@correo.demo`, branchSlug: rnd() < 0.62 ? 'centro' : 'norte',
    planSlug: plan, validUntil: iso(addDays(offset)), appFull: plan === 'pase-total', active: offset >= 0, updatedAt: addDays(-Math.round(rnd() * 40)).toISOString(), roles: [], lastDate: last };
});
const team: Array<{ userId: string; name: string; email: string; roles: string[]; owner: boolean; branch: string | null }> = [
  { userId: ME.id, name: ME.name, email: ME.email, roles: ['owner', 'staff', 'coach', 'nutritionist'], owner: true, branch: null },
  { userId: id(), name: 'Karla Recepción', email: 'karla@correo.demo', roles: ['staff'], owner: false, branch: 'centro' },
  { userId: id(), name: 'Coach Beto', email: 'beto@correo.demo', roles: ['coach'], owner: false, branch: 'norte' },
  { userId: id(), name: 'Nut. Laura', email: 'laura@correo.demo', roles: ['nutritionist'], owner: false, branch: 'centro' },
];

const exercises = [
  ['sentadilla', 'Sentadilla con barra', 'Pierna'], ['prensa', 'Prensa de pierna', 'Pierna'], ['peso-muerto', 'Peso muerto', 'Espalda, pierna'],
  ['press-banca', 'Press de banca', 'Pecho'], ['press-inclinado', 'Press inclinado con mancuernas', 'Pecho'], ['remo', 'Remo con barra', 'Espalda'],
  ['jalon', 'Jalón al pecho', 'Espalda'], ['press-militar', 'Press militar', 'Hombro'], ['elevaciones', 'Elevaciones laterales', 'Hombro'],
  ['curl', 'Curl de bíceps', 'Brazo'], ['triceps', 'Extensión de tríceps en polea', 'Brazo'], ['plancha', 'Plancha', 'Abdomen'], ['caminadora', 'Caminadora', 'Cardio'],
].map(([slug, name, muscles]) => ({ slug: slug!, name: name!, muscles: muscles! }));

let routines = [
  { id: id(), name: 'Pierna completa', focus: 'Fuerza', minutes: 55, zone: 'pierna', tags: [{ label: 'Intermedio', tone: 'amber' }], exercises: [{ slug: 'sentadilla', sets: 4, reps: 8, restSeconds: 120 }, { slug: 'prensa', sets: 3, reps: 12, restSeconds: 90 }], position: 0, active: true, version: 1 },
  { id: id(), name: 'Pecho y tríceps', focus: 'Hipertrofia', minutes: 50, zone: 'pecho', tags: [{ label: 'Popular', tone: 'red' }], exercises: [{ slug: 'press-banca', sets: 4, reps: 10, restSeconds: 90 }, { slug: 'triceps', sets: 3, reps: 12, restSeconds: 60 }], position: 1, active: true, version: 1 },
  { id: id(), name: 'Cardio y abdomen', focus: 'Quema', minutes: 35, zone: 'cardio', tags: [{ label: 'Principiante', tone: 'green' }], exercises: [{ slug: 'caminadora', sets: 1, reps: 20, restSeconds: 0 }, { slug: 'plancha', sets: 3, reps: 1, restSeconds: 45 }], position: 2, active: true, version: 1 },
];
let challenge = { title: 'Reto de diciembre: 16 días', goal: 16, detail: 'Entrena 16 días este mes y entra a la rifa de un mes gratis.' };
const suggestions = [
  { id: id(), createdAt: addDays(-1).toISOString(), kind: 'idea', body: 'Estaría padre una clase de movilidad los sábados.', name: 'Sofía Torres', email: 'sofia@correo.demo', resolvedAt: null as string | null },
  { id: id(), createdAt: addDays(-3).toISOString(), kind: 'problem', body: 'La caminadora 3 de la sede Norte hace ruido.', name: 'Luis Pérez', email: 'luis@correo.demo', resolvedAt: null as string | null },
];
const reports = [
  { id: id(), createdAt: addDays(-2).toISOString(), reason: 'spam', details: 'Manda promociones de suplementos.', blocked: true, reporter: 'Ana López', reported: 'Usuario de prueba', message: 'Compra mis suplementos, 2x1 hoy', resolvedAt: null as string | null },
];

const clients = members.slice(0, 6).map((m, i) => ({ linkId: id(), clientId: m.userId, name: m.name, email: m.email, since: iso(addDays(-60 + i * 7)), lastSessionDate: m.lastDate, sessionsLast7Days: Math.round(rnd() * 5), assignedPlans: i % 3 }));
const patients = members.slice(6, 11).map((m, i) => ({ linkId: id(), clientId: m.userId, name: m.name, email: m.email, since: iso(addDays(-40 + i * 5)),
  plan: i % 2 ? null : { name: 'Plan 1,800 kcal', effectiveFrom: iso(addDays(-10)), source: 'assigned' } }));
const appointments = Array.from({ length: 9 }, (_, i) => {
  const d = addDays(Math.floor(i / 2)); d.setHours(8 + (i % 2) * 3 + (i % 3), 0, 0, 0);
  const p = patients[i % patients.length]!;
  return { id: id(), startsAt: d.toISOString(), endsAt: new Date(d.getTime() + 45 * 60000).toISOString(), minutes: 45, status: i === 0 ? 'done' : 'booked', branch: 'centro', branchName: branches[0]!.name, note: null, clientId: p.clientId, clientName: p.name, clientEmail: p.email, proNote: null };
});
let availability = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '08:00', end: '14:00', branch: 'centro' }));

// ---------- respuestas ----------
function stats(days: number, branch: string | null): Json {
  const today = new Date();
  const byDay = Array.from({ length: days }, (_, i) => {
    const d = addDays(i - days + 1); const wd = d.getDay();
    const base = wd === 0 ? 14 : wd === 6 ? 26 : 48; return { date: iso(d), sessions: Math.round((base + rnd() * 18) * (branch ? 0.55 : 1)) };
  });
  const byHour = Array.from({ length: 24 }, (_, h) => Math.round((h < 5 ? 0 : h < 9 ? 22 : h < 12 ? 9 : h < 17 ? 6 : h < 22 ? 26 : 3) * (0.7 + rnd() * 0.6) * (branch ? 0.55 : 1)));
  const pool = members.filter((m) => !branch || m.branchSlug === branch);
  const week = byDay.slice(-7).reduce((n, d) => n + d.sessions, 0);
  const prev = byDay.slice(-14, -7).reduce((n, d) => n + d.sessions, 0) || Math.round(week * 0.9);
  const dl = (m: Member) => Math.round((new Date(`${m.validUntil}T12:00:00`).getTime() - today.getTime()) / 86400000);
  return {
    today: iso(today), days, branch, branchLocked: null, byDay, byHour,
    sessionsToday: byDay.at(-1)!.sessions, sessionsYesterday: byDay.at(-2)!.sessions, sessionsWeek: week, sessionsPrevWeek: prev,
    activeUsersWeek: Math.round(pool.length * 0.62),
    members: { active: pool.filter((m) => dl(m) >= 0).length, expiring: pool.filter((m) => dl(m) >= 0 && dl(m) <= 7).length, expired: pool.filter((m) => dl(m) < 0).length, activeMonthAgo: Math.round(pool.length * 0.78) },
    atRisk: pool.filter((m) => dl(m) >= 0 && (!m.lastDate || m.lastDate < iso(addDays(-12)))).slice(0, 8)
      .map((m) => ({ userId: m.userId, name: m.name, email: m.email, branch: m.branchSlug, lastDate: m.lastDate, days: m.lastDate ? Math.round((today.getTime() - new Date(`${m.lastDate}T12:00:00`).getTime()) / 86400000) : null })),
  };
}

function memberRows(filter: string, branch: string | null) {
  const t = iso(new Date()); const soon = iso(addDays(7));
  return members.filter((m) => !branch || m.branchSlug === branch).filter((m) =>
    filter === 'active' ? m.validUntil >= t : filter === 'expiring' ? m.validUntil >= t && m.validUntil <= soon : filter === 'expired' ? m.validUntil < t : true)
    .map(({ lastDate: _l, ...m }) => ({ ...m, active: m.validUntil >= t }));
}

function findMember(email: string) {
  const m = members.find((x) => x.email.toLowerCase() === email.toLowerCase());
  if (!m) throw { message: 'ATHLETE:NOT_FOUND' };
  return { userId: m.userId, name: m.name, email: m.email, roles: m.roles, membership: { branchSlug: m.branchSlug, planSlug: m.planSlug, planName: plans.find((p) => p.slug === m.planSlug)?.name, validUntil: m.validUntil, active: m.validUntil >= iso(new Date()), appFull: m.appFull, allBranches: m.planSlug === 'pase-total', branches: m.planSlug === 'pase-total' ? ['centro', 'norte'] : [m.branchSlug] } };
}

function summary(clientId: string) {
  const sessions = Array.from({ length: 9 }, (_, i) => ({ id: id(), localDate: iso(addDays(-i * 3)), title: pick(['Pierna', 'Pecho y tríceps', 'Espalda', 'Full body']), planName: 'Plan del coach', minutes: 45 + Math.round(rnd() * 25), sessionRpe: 7 + Math.round(rnd() * 2), workingSets: 14 + Math.round(rnd() * 8), volumeKg: 3500 + Math.round(rnd() * 3000) }));
  return { fromDate: iso(addDays(-28)), plannedPerWeek: 4, sessions, cardio: [{ id: id(), localDate: iso(addDays(-2)), activity: 'Caminadora', minutes: 25, distanceM: 3200, rpe: 6 }],
    weeks: [0, 1, 2, 3].map((w) => ({ weekStart: iso(addDays(-7 * (3 - w))), done: 2 + Math.round(rnd() * 3) })),
    topLifts: [{ exercise: 'Sentadilla con barra', e1rmKg: 118, bestWeightKg: 100 }, { exercise: 'Press de banca', e1rmKg: 86, bestWeightKg: 75 }, { exercise: 'Peso muerto', e1rmKg: 140, bestWeightKg: 120 }], clientId };
}

let entryOn = true; let entryN = 0;
type DemoEntry = { id: number; at: string; name: string; result: string; allowed: boolean; method: string; userId: string; branch: string };
const entries: DemoEntry[] = members.filter((m) => m.active).slice(0, 14).map((m, i) => ({ id: ++entryN, at: new Date(Date.now() - (i * 11 + 12) * 60000).toISOString(), name: m.name, result: 'ok', allowed: true, method: i % 5 === 3 ? 'manual' : 'qr', userId: m.userId, branch: m.branchSlug }));
function checkIn(m: Member, branch: string | null, method: string) {
  const left = Math.round((new Date(`${m.validUntil}T12:00:00`).getTime() - Date.now()) / 86400000); const plan = plans.find((p) => p.slug === m.planSlug);
  const result = left < -3 ? 'expired' : branch && !plan?.allBranches && branch !== m.branchSlug ? 'other_branch' : left < 0 ? 'grace' : 'ok';
  const allowed = result === 'ok' || result === 'grace';
  const before = allowed ? entries.find((e) => e.userId === m.userId && e.allowed && Date.now() - new Date(e.at).getTime() < 600000) : undefined;
  if (!before) entries.unshift({ id: ++entryN, at: new Date().toISOString(), name: m.name, result, allowed, method, userId: m.userId, branch: branch ?? m.branchSlug });
  return { result, allowed, repeatedAt: before?.at ?? null, userId: m.userId, name: m.name, photo: null, planName: plan?.name ?? null, validUntil: m.validUntil, graceDaysLeft: left < 0 ? Math.max(0, 3 + left) : null, branchName: branches.find((b) => b.slug === m.branchSlug)?.name ?? null };
}

const handlers: Record<string, (a: Json) => unknown> = {
  staff_check_in: (a) => checkIn(pick(members), (a.p_branch as string) ?? null, 'qr'),
  staff_check_in_person: (a) => checkIn(members.find((m) => m.userId === a.p_user_id)!, (a.p_branch as string) ?? null, 'manual'),
  staff_entries_today: (a) => { if (!entryOn) return { enabled: false }; const e = entries.filter((x) => !a.p_branch || x.branch === a.p_branch); const ok = e.filter((x) => x.allowed);
    return { enabled: true, people: new Set(ok.map((x) => x.userId)).size, lastHour: new Set(ok.filter((x) => Date.now() - new Date(x.at).getTime() < 3600000).map((x) => x.userId)).size, recent: e.slice(0, 40) }; },
  owner_set_entry: (a) => { entryOn = Boolean(a.p_enabled); return { enabled: entryOn }; },
  panel_me: () => ({ isPlatformAdmin: false, name: ME.name, gyms: [{ id: GYM_ID, slug: 'demo', name: 'Training Club Demo', roles: ['owner', 'staff', 'coach', 'nutritionist'], brand, graceDays: 3 }] }),
  gym_public_brand: () => ({ slug: 'demo', name: 'Training Club Demo', logoUrl: brand.logoUrl ?? null, primaryColor: brand.primaryColor, tagline: brand.tagline }),
  owner_save_brand: (a) => { for (const k of Object.keys(brand)) delete brand[k]; Object.assign(brand, a.p_brand as Json); return { brand: { ...brand }, privacyUrl: null, city: 'Tulancingo' }; },
  owner_save_branch: (a) => { const b = { slug: String(a.p_slug), name: String(a.p_name), address: (a.p_address as string) ?? null, instagramUrl: (a.p_instagram_url as string) ?? null, hours: a.p_hours as never };
    const i = branches.findIndex((x) => x.slug === b.slug); if (i >= 0) branches[i] = { ...branches[i]!, ...b }; else branches.push(b as never); return b; },
  owner_save_plan: (a) => { const p = { ...plans[0]!, slug: String(a.p_slug), name: String(a.p_name), priceMxn: Number(a.p_price_mxn), allBranches: Boolean(a.p_all_branches), includesAppFull: Boolean(a.p_includes_app_full) };
    const i = plans.findIndex((x) => x.slug === p.slug); if (i >= 0) plans[i] = { ...plans[i]!, ...p }; else plans.push(p); return p; },
  gym_info: () => ({ branches, plans, isStaff: true, isOwner: true, roles: ['owner', 'staff', 'coach', 'nutritionist'], terms: 'Membresías personales e intransferibles. (Texto de ejemplo.)' }),
  panel_stats: (a) => stats(Number(a.p_days ?? 30), (a.p_branch as string) ?? null),
  staff_list_members: (a) => memberRows(String(a.p_filter ?? 'all'), (a.p_branch as string) ?? null),
  staff_find_member: (a) => findMember(String(a.p_email ?? '')),
  staff_search_people: (a) => { const q = String(a.p_query ?? '').toLowerCase(); return members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q)).slice(0, 8).map((m) => ({ userId: m.userId, name: m.name, email: m.email })); },
  staff_set_member: (a) => {
    const m = members.find((x) => x.userId === a.p_user_id);
    if (m) Object.assign(m, { branchSlug: a.p_branch_slug, planSlug: a.p_plan_slug, validUntil: a.p_valid_until, appFull: a.p_app_full, updatedAt: new Date().toISOString() });
    return findMember(m?.email ?? '').membership;
  },
  staff_list_team: () => team,
  staff_set_roles: (a) => { const t = team.find((x) => x.userId === a.p_user_id); const roles = a.p_roles as string[]; if (t) t.roles = roles; else { const m = members.find((x) => x.userId === a.p_user_id); if (m) team.push({ userId: m.userId, name: m.name, email: m.email, roles, owner: false, branch: null }); } return roles; },
  staff_set_staff_branch: (a) => { const t = team.find((x) => x.userId === a.p_user_id); if (t) t.branch = (a.p_branch as string) ?? null; return null; },
  staff_suggestions: (a) => suggestions.filter((s) => a.p_include_resolved || !s.resolvedAt),
  staff_resolve_suggestion: (a) => { const s = suggestions.find((x) => x.id === a.p_id); if (s) s.resolvedAt = new Date().toISOString(); return null; },
  staff_chat_reports: (a) => reports.filter((s) => a.p_include_resolved || !s.resolvedAt),
  staff_resolve_chat_report: (a) => { const s = reports.find((x) => x.id === a.p_id); if (s) s.resolvedAt = new Date().toISOString(); return null; },
  staff_list_routines: () => routines,
  staff_save_routine: (a) => { const r = a.p_routine as Json; const ex = routines.find((x) => x.id === r.id); if (ex) Object.assign(ex, r, { version: ex.version + 1 }); else routines.push({ ...(r as typeof routines[number]), id: id(), position: routines.length, active: true, version: 1 }); return ex ?? routines.at(-1); },
  staff_delete_routine: (a) => { routines = routines.filter((x) => x.id !== a.p_id); return true; },
  staff_order_routines: (a) => { const ids = a.p_ids as string[]; routines.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id)); return true; },
  catalog_snapshot: () => ({ muscleGroups: [...new Set(exercises.map((e) => e.muscles))].map((m) => ({ id: m, name: m })), exercises: exercises.map((e) => ({ slug: e.slug, name: e.name, modality: 'strength', primary_muscle_group_ids: [e.muscles] })) }),
  challenge_status: () => ({ month: iso(new Date()).slice(0, 7), title: challenge.title, goal: challenge.goal, detail: challenge.detail, daysLeft: 9,
    branches: branches.map((b, i) => ({ slug: b.slug, name: b.name, members: i ? 22 : 42, participants: i ? 14 : 31, finishers: i ? 3 : 7, totalDays: i ? 120 : 260, avgDays: i ? 8.6 : 8.4, mine: i === 0 })) }),
  staff_set_challenge: (a) => { challenge = { title: String(a.p_title ?? challenge.title), goal: Number(a.p_goal ?? challenge.goal), detail: String(a.p_detail ?? '') }; return { month: a.p_month, goal: challenge.goal, custom: true }; },
  // coach
  coach_create_invite: () => ({ code: 'DEMO42', expiresAt: addDays(2).toISOString() }),
  coach_list_clients: () => clients,
  coach_client_summary: (a) => summary(String(a.p_client_id)),
  coach_list_client_plans: () => [{ id: id(), name: 'Fuerza 4 días', kind: 'program', status: 'active', updatedAt: addDays(-5).toISOString(), assignedByMe: true, assignedByName: ME.name, days: 4 }],
  coach_assign_routine: () => ({ planId: id() }), coach_assign_program: () => ({ planId: id() }), coach_remove_plan: () => null,
  coach_list_templates: () => [{ id: id(), name: 'Principiante 3 días', notes: null, exercises: [{ slug: 'sentadilla', sets: 3, reps: 10, restSeconds: 90 }], program: null, updatedAt: addDays(-9).toISOString() }],
  coach_save_template: () => ({ id: id() }), coach_delete_template: () => true, coach_save_program: () => ({ id: id() }),
  coach_list_comments: () => [{ id: id(), targetType: 'general', targetId: null, body: '¡Buen avance en sentadilla! Sube 2.5 kg la próxima.', createdAt: addDays(-2).toISOString() }],
  coach_add_comment: () => ({ id: id() }), coach_delete_comment: () => null, pro_end_link: () => null,
  pro_client_health: () => null, pro_health_flags: () => ({}),
  // nutrición
  pro_create_invite: () => ({ code: 'NUTRI7', expiresAt: addDays(2).toISOString() }),
  pro_list_clients: () => patients,
  pro_get_client_plan: () => ({ id: id(), effectiveFrom: iso(addDays(-10)), name: 'Plan 1,800 kcal', notes: 'Toma 2 litros de agua al día.', source: 'assigned', assignedByName: 'Nut. Laura', updatedAt: addDays(-10).toISOString(),
    meals: [{ label: 'Desayuno', time: '08:00', equivalents: { cereales_sin_grasa: 2, aoa_bajo: 1, frutas: 1 }, note: null }, { label: 'Comida', time: '14:30', equivalents: { cereales_sin_grasa: 2, aoa_bajo: 2, verduras: 2, grasas_sin_proteina: 1 }, note: null }, { label: 'Cena', time: '20:00', equivalents: { leche_descremada: 1, cereales_sin_grasa: 1, frutas: 1 }, note: null }] }),
  pro_assign_plan: () => ({ planId: id() }), pro_plan_files: () => [], pro_add_plan_file: () => null, pro_delete_plan_file: () => '',
  pro_agenda: () => appointments,
  pro_get_availability: () => availability,
  pro_set_availability: (a) => { availability = a.p_rules as typeof availability; return availability; },
  pro_update_appointment: (a) => { const x = appointments.find((y) => y.id === a.p_id)!; if (a.p_status) x.status = String(a.p_status); return x; },
  cancel_appointment: (a) => { const x = appointments.find((y) => y.id === a.p_id)!; x.status = 'cancelled'; return x; },
  pro_book_for: (a) => { const p = patients.find((y) => y.clientId === a.p_client_id) ?? patients[0]!; const s = new Date(String(a.p_starts_at));
    const x = { id: id(), startsAt: s.toISOString(), endsAt: new Date(s.getTime() + Number(a.p_minutes ?? 45) * 60000).toISOString(), minutes: Number(a.p_minutes ?? 45), status: 'booked', branch: 'centro', branchName: branches[0]!.name, note: null, clientId: p.clientId, clientName: p.name, clientEmail: p.email, proNote: null };
    appointments.push(x); return x; },
};

// ---------- cliente falso con la forma de Supabase ----------
type Session = { user: { id: string; email: string; user_metadata: Json } };
let session: Session | null = null;
const authListeners = new Set<(e: string, s: Session | null) => void>();
const setSession = (s: Session | null) => { session = s; authListeners.forEach((l) => l(s ? 'SIGNED_IN' : 'SIGNED_OUT', s)); };
const signIn = async () => { await wait(); setSession({ user: { id: ME.id, email: ME.email, user_metadata: { has_password: true, full_name: ME.name } } }); return { data: { session }, error: null }; };

export const demoClient = {
  auth: {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: (cb: (e: string, s: Session | null) => void) => { authListeners.add(cb); return { data: { subscription: { unsubscribe: () => authListeners.delete(cb) } } }; },
    signInWithPassword: signIn,
    signInWithOtp: async () => { await wait(); return { error: null }; },
    verifyOtp: signIn,
    updateUser: async () => ({ error: null }),
    refreshSession: async () => ({ error: null }),
    signOut: async () => { setSession(null); return { error: null }; },
  },
  rpc: async (fn: string, args?: Json) => {
    await wait(160 + Math.round(rnd() * 200));
    const h = handlers[fn];
    if (!h) return { data: null, error: { message: 'ATHLETE:NOT_AVAILABLE', details: 'no disponible en la demostración' } };
    try { return { data: JSON.parse(JSON.stringify(h(args ?? {}) ?? null)), error: null }; }
    catch (e) { return { data: null, error: e as { message: string } }; }
  },
  storage: {
    from: () => ({
      upload: async (path: string, file: File) => { await wait(); uploads.set(path, URL.createObjectURL(file)); return { data: { path }, error: null }; },
      getPublicUrl: (path: string) => ({ data: { publicUrl: uploads.get(path) ?? '' } }),
      remove: async () => ({ data: null, error: null }),
      createSignedUrl: async () => ({ data: null, error: { message: 'no disponible en la demostración' } }),
    }),
  },
  functions: { invoke: async () => ({ data: null, error: { message: 'no disponible en la demostración' } }) },
};
const uploads = new Map<string, string>();
