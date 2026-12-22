import { describe, expect, it, vi } from 'vitest';
import { brandFromDb, brandToDb, createRealApi, memberStatus } from '../api/realApi';

function fakeClient(rpcs: Record<string, (args: Record<string, unknown> | undefined) => unknown>) {
  const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
    const h = rpcs[fn];
    if (!h) return { data: null, error: { message: `sin función ${fn}` } };
    try {
      return { data: h(args), error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  });
  const client = {
    rpc,
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'dueno@gym.mx' } } } }),
      signInWithOtp: vi.fn(async () => ({ error: null })),
      verifyOtp: vi.fn(async () => ({ error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://x/plan.pdf' } }) }) },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { client: client as any, rpc };
}

describe('reglas de socio (igual que la base)', () => {
  it('vence hoy = activo; luego gracia; luego vencido', () => {
    expect(memberStatus('2026-12-21', 5, '2026-12-21').status).toBe('expiring');
    expect(memberStatus('2027-02-01', 5, '2026-12-21').status).toBe('active');
    expect(memberStatus('2026-12-19', 5, '2026-12-21')).toEqual({ status: 'grace', graceDaysLeft: 3 });
    expect(memberStatus('2026-12-10', 5, '2026-12-21').status).toBe('expired');
    expect(memberStatus(null, 5, '2026-12-21').status).toBe('expired');
  });
});

describe('marca del gimnasio', () => {
  it('lee la frase de Mundo Fit y conserva llaves que el panel no conoce', () => {
    const b = brandFromDb({ phrase: 'Acercamos el fitness', otra: 1 }, 'mundo-fit');
    expect(b.tagline).toBe('Acercamos el fitness');
    expect(b.primaryColor).toBe('#F80000');
    const out = brandToDb({ phrase: 'x', otra: 1 }, { ...b, tagline: 'Nueva' });
    expect(out.otra).toBe(1);
    expect(out.phrase).toBe('Nueva');
  });
});

describe('panel con la base real', () => {
  it('marca al admin de LIRCA y le da sus gimnasios', async () => {
    const { client } = fakeClient({
      panel_me: () => ({ isPlatformAdmin: true, name: 'Gabo', gyms: [{ id: 'g1', slug: 'mundo-fit', name: 'Mundo Fit', brand: {}, graceDays: 5, roles: [] }] }),
    });
    const api = createRealApi(client);
    const me = await api.getSession();
    expect(me?.isPlatformAdmin).toBe(true);
    const gyms = await api.myGyms();
    expect(gyms[0]?.roles).toContain('admin');
  });

  it('convierte panel_stats (gracia aparte de vencidos, quién entrenó)', async () => {
    const { client, rpc } = fakeClient({
      panel_stats: () => ({
        sessionsToday: 3, sessionsYesterday: 2, sessionsWeek: 10, byHour: Array(24).fill(1),
        activeUsersWeek: 4, activeUsersMonth: 9,
        members: { total: 20, active: 12, expiring: 2, expired: 8, grace: 3 }, atRisk: [{}, {}],
      }),
    });
    const s = await createRealApi(client).panelStats('g1');
    expect(rpc).toHaveBeenCalledWith('panel_stats', { p_days: 30, p_gym_id: 'g1' });
    expect(s).toMatchObject({ activeMembers: 12, graceMembers: 3, expiredMembers: 5, trainedWeek: 4, trainedMonth: 9, atRisk: 2, totalMembers: 20 });
    expect(s.peakHours).toHaveLength(24);
  });

  it('da de alta por correo: busca la cuenta y luego guarda la membresía', async () => {
    const { client, rpc } = fakeClient({
      staff_find_member: () => ({ userId: 'u9', name: 'Ana', email: 'ana@x.mx' }),
      staff_set_member: () => ({ branchSlug: 'centro', planSlug: 'individual', planName: 'Mensualidad', validUntil: '2099-01-01', appFull: false }),
    });
    const row = await createRealApi(client).staffSetMember('g1', {
      name: 'Ana', email: 'Ana@X.mx', branchSlug: 'centro', planSlug: 'individual', validUntil: '2099-01-01',
    });
    expect(rpc).toHaveBeenCalledWith('staff_find_member', { p_email: 'ana@x.mx', p_gym_id: 'g1' });
    expect(rpc).toHaveBeenCalledWith('staff_set_member', expect.objectContaining({ p_user_id: 'u9', p_gym_id: 'g1', p_plan_slug: 'individual' }));
    expect(row).toMatchObject({ userId: 'u9', name: 'Ana', status: 'active', planName: 'Mensualidad' });
  });

  it('si la persona no tiene cuenta lo dice claro', async () => {
    const { client } = fakeClient({ staff_find_member: () => { throw new Error('ATHLETE:NOT_FOUND'); } });
    await expect(createRealApi(client).staffSetMember('g1', {
      name: 'X', email: 'nadie@x.mx', branchSlug: 'centro', planSlug: 'individual', validUntil: '2099-01-01',
    })).rejects.toThrow(/no tiene cuenta/);
  });

  it('roles de equipo con sede: guarda roles y luego la sede del coach', async () => {
    const { client, rpc } = fakeClient({
      staff_find_member: () => ({ userId: 'u5', name: 'Coach', email: 'c@x.mx' }),
      staff_set_roles: () => ['coach'],
      staff_set_staff_branch: () => null,
    });
    const t = await createRealApi(client).staffSetRoles('g1', { email: 'c@x.mx', roles: ['coach'], allBranches: false, branchSlugs: ['centro'] });
    expect(rpc).toHaveBeenCalledWith('staff_set_staff_branch', { p_user_id: 'u5', p_branch: 'centro', p_gym_id: 'g1' });
    expect(t.branchSlugs).toEqual(['centro']);
  });

  it('la entrada por código no crea cuentas nuevas desde el panel', async () => {
    const { client } = fakeClient({ panel_me: () => ({ isPlatformAdmin: false, name: 'A', gyms: [] }) });
    const api = createRealApi(client);
    await api.sendEmailCode(' Dueno@Gym.mx ');
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'dueno@gym.mx', options: { shouldCreateUser: false, emailRedirectTo: 'athlete3://auth/callback' } });
    await api.verifyEmailCode('dueno@gym.mx', '123456');
    expect(client.auth.verifyOtp).toHaveBeenCalledWith({ email: 'dueno@gym.mx', token: '123456', type: 'email' });
  });
});
