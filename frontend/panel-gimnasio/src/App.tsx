import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getActiveGym, getPublicGym, gymPrefix, loadPublicBrand, onPublicGym, prettySlug, resolveGym, slugFromLocation, type ActiveGym } from './gym';
import type { Session } from '@supabase/supabase-js';
import { Routines } from './Routines';
import { useTheme, type ThemePref } from './theme';
import { Coach } from './Coach';
import { Nutrition } from './Nutrition';
import { Agenda } from './Agenda';
import { Entry, ENTRY_QR } from './Entry';
import { Settings } from './Settings';
import { Branches, Plans, SocialLinks, TeamContacts } from './SettingsExtra';

import { ApiError, createAccount } from './api';
import { api, daysLeft, FAMILY_LABEL, fmtDate, fmtPrice, isoDate, planPrice, renewUntil, ROLE_LABEL, visibleRoles, type EditableRole, type Filter, type FoundMember, type GymInfo, type MemberRow, type PersonHit, type Plan, type Role, type TeamRow, type ChallengeStatus, type PanelStats, type ChatReport, type Suggestion } from './api';
import { configError, DEMO, supabase } from './supabase';

const FORCE_PW = 'athlete.gym.forcepw';

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [forcePw, setForcePw] = useState(() => sessionStorage.getItem(FORCE_PW) === '1');
  useEffect(() => {
    if (!supabase) { setSession(null); return; }
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const askPassword = (on: boolean) => { if (on) sessionStorage.setItem(FORCE_PW, '1'); else sessionStorage.removeItem(FORCE_PW); setForcePw(on); };
  if (configError) return <Shell><h2>Panel sin configurar</h2><p className="muted">{configError}</p></Shell>;
  if (session === undefined) return <Shell><p className="muted">Cargando…</p></Shell>;
  if (!session) return <Login onForgot={() => askPassword(true)}/>;
  const hasPassword = session.user.user_metadata?.has_password === true;
  if (!hasPassword || forcePw) return <SetPassword email={session.user.email ?? ''} first={!hasPassword} onDone={() => askPassword(false)} onCancel={hasPassword ? () => askPassword(false) : undefined}/>;
  return <Reception email={session.user.email ?? ''} name={(session.user.user_metadata?.full_name ?? session.user.user_metadata?.name ?? null) as string | null} onChangePassword={() => askPassword(true)}/>;
}

const SLUG = slugFromLocation();
void loadPublicBrand(SLUG);

/** Logo del gym (si lo subió) o su nombre; siempre junto a la marca ATHLETE. */
function GymMark({ gym, size = 'md' }: { gym: ActiveGym | null; size?: 'md' | 'lg' }) {
  const name = gym?.name || prettySlug(SLUG);
  return <span className={`gym-mark ${size}`}>
    {gym?.brand.logoUrl ? <img src={gym.brand.logoUrl} alt={name} className="gym-logo"/> : <b className="gym-name">{name}</b>}
    <span className="gym-x" aria-hidden="true">×</span>
    <img src="./brand/a-mark.png" alt="ATHLETE" className="athlete-mark"/>
  </span>;
}

/** Entrada al panel (y pantallas de cuenta): el color del gym a pantalla completa con su nombre y la marca ATHLETE. */
function Shell({ children, right, gym: signedGym = null }: { children: React.ReactNode; right?: React.ReactNode; gym?: ActiveGym | null }) {
  const publicGym = useSyncExternalStore(onPublicGym, getPublicGym);
  const gym = signedGym ?? publicGym;
  const name = gym?.name || prettySlug(SLUG);
  return <div className="auth">
    <div className="auth-photo gym-cover" aria-hidden="true">
      <div className="auth-logo"><GymMark gym={gym} size="lg"/></div>
      <div className="auth-brand">
        <p className="motto">{gym?.brand.tagline || 'Tu gimnasio, en tu mano'}</p>
        <p className="sedes-line">Panel de {name}</p>
      </div>
    </div>
    <main className="auth-side">
      <div className="auth-top">{right}</div>
      <div className="auth-form">{DEMO ? <p className="demo-pill">Demostración: entra con cualquier correo y contraseña</p> : null}{children}</div>
      <p className="auth-foot">Panel de {name} · con ATHLETE · hecho por LIRCA · <a href="https://lirca.com.mx/privacidad" target="_blank" rel="noreferrer">Aviso de privacidad</a></p>
    </main>
  </div>;
}

/**
 * Entrar con correo y contraseña. La primera vez (o si olvidó la contraseña) entra con un código al correo
 * y enseguida crea su contraseña. Solo cuentas que ya existen.
 */
function Login({ onForgot }: { onForgot: () => void }) {
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function startCode(isForgot: boolean) { setMode('code'); setForgot(isForgot); setSent(false); setCode(''); setError(''); }
  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const { error: err } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(/invalid/i.test(err.message) ? 'Correo o contraseña incorrectos. Si es tu primera vez, entra con código.' : 'No se pudo entrar. Intenta en un momento.');
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const { error: err } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setBusy(false);
    if (err) setError(/not found|signups not allowed/i.test(err.message) ? 'Ese correo no tiene cuenta. Primero créala en la app.' : 'No se pudo enviar el código. Intenta en un momento.');
    else setSent(true);
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const { error: err } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (err) setError('Código incorrecto o vencido.');
    else if (forgot) onForgot();
  }
  if (mode === 'password') return <Shell>
    <form className="stack" onSubmit={signIn}>
      <h1>Entra al panel</h1>
      <p className="muted">Con el correo y la contraseña de tu cuenta de ATHLETE.</p>
      <label>Correo<input type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="recepcion@…"/></label>
      <label>Contraseña<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}/></label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="primary big" disabled={busy}>{busy ? 'Un momento…' : 'Entrar'}</button>
      <div className="row between">
        <button type="button" className="link" onClick={() => startCode(false)}>Primera vez: entrar con código</button>
        <button type="button" className="link" onClick={() => startCode(true)}>Olvidé mi contraseña</button>
      </div>
    </form>
  </Shell>;
  return <Shell>
    <form className="stack" onSubmit={sent ? verify : send}>
      <h1>{forgot ? 'Recuperar acceso' : 'Primera vez'}</h1>
      <p className="muted">{sent ? `Te mandamos un código a ${email}.` : 'Te mandamos un código a tu correo; al entrar creas tu contraseña.'}</p>
      {!sent ? <label>Correo<input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="recepcion@…"/></label>
        : <label>Código<input inputMode="numeric" required autoFocus autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" maxLength={8}/></label>}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="primary" disabled={busy}>{busy ? 'Un momento…' : sent ? 'Entrar' : 'Enviar código'}</button>
      <button type="button" className="link" onClick={() => { setMode('password'); setError(''); }}>Ya tengo contraseña</button>
    </form>
  </Shell>;
}

export function passwordChecks(p: string) {
  return { length: p.length >= 8, letters: /[A-Za-z]/.test(p), numbers: /\d/.test(p) };
}

/** Crear (primera vez) o cambiar la contraseña. Mismas reglas que la app: 8+ caracteres con letras y números. */
function SetPassword({ email, first, onDone, onCancel }: { email: string; first: boolean; onDone: () => void; onCancel?: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const c = passwordChecks(password);
  const valid = c.length && c.letters && c.numbers;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true); setError('');
    const { error: err } = await supabase!.auth.updateUser({ password, data: { has_password: true } });
    setBusy(false);
    if (err) { setError(/same/i.test(err.message) ? 'Debe ser distinta a la anterior.' : /weak|short|characters/i.test(err.message) ? 'La contraseña no cumple los requisitos.' : 'No se pudo guardar. Intenta de nuevo.'); return; }
    await supabase!.auth.refreshSession();
    onDone();
  }
  return <Shell right={<button className="ghost" onClick={() => void supabase!.auth.signOut()}>Salir · {email}</button>}>
    <form className="stack" onSubmit={save}>
      <h1>{first ? 'Crea tu contraseña' : 'Nueva contraseña'}</h1>
      <p className="muted">{first ? 'La usarás para entrar al panel y a la app sin esperar códigos.' : 'Escribe tu nueva contraseña.'}</p>
      <label>Contraseña nueva<input type="password" required autoFocus autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}/></label>
      <ul className="checks">
        <li className={c.length ? 'ok' : ''}>8 caracteres o más</li>
        <li className={c.letters ? 'ok' : ''}>Al menos una letra</li>
        <li className={c.numbers ? 'ok' : ''}>Al menos un número</li>
      </ul>
      <label>Repite la contraseña<input type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)}/></label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="primary" disabled={busy || !valid || !confirm}>{busy ? 'Guardando…' : 'Guardar contraseña'}</button>
      {onCancel ? <button type="button" className="link" onClick={onCancel}>Cancelar</button> : null}
    </form>
  </Shell>;
}

type Section = 'inicio' | 'entrada' | 'socios' | 'rutinas' | 'reto' | 'equipo' | 'reportes' | 'sugerencias' | 'coach' | 'nutri' | 'agenda' | 'config';
const PAGES: Record<Section, { title: string; sub: string; icon: IconName }> = {
  inicio: { title: 'Inicio', sub: '', icon: 'home' },
  entrada: { title: 'Entrada', sub: 'Lee el código del socio y ve si su membresía está vigente.', icon: 'qr' },
  socios: { title: 'Socios', sub: 'Registra, renueva y revisa membresías.', icon: 'users' },
  rutinas: { title: 'Rutinas', sub: 'Las que ven todos los socios en la app.', icon: 'dumbbell' },
  reto: { title: 'Reto del mes', sub: 'La meta del mes y cómo va cada sede.', icon: 'trophy' },
  equipo: { title: 'Equipo', sub: 'Quién tiene acceso al panel y con qué rol.', icon: 'badge' },
  reportes: { title: 'Reportes', sub: 'Chats reportados o bloqueados por los socios. Revísalos en menos de 24 horas.', icon: 'alert' },
  sugerencias: { title: 'Sugerencias', sub: 'Ideas y quejas que mandan los socios desde la app.', icon: 'bulb' },
  coach: { title: 'Coach', sub: 'Tus atletas, su progreso, sus rutinas y tus plantillas.', icon: 'whistle' },
  agenda: { title: 'Agenda', sub: 'Tus citas de la semana y el horario en que los socios pueden apartar.', icon: 'calendar' },
  config: { title: 'Configuración', sub: 'Logo, color y frase de tu gimnasio. Solo el dueño puede cambiarlos.', icon: 'gear' },
  nutri: { title: 'Nutrición', sub: 'Tus pacientes y sus planes: tu PDF de siempre o armado aquí.', icon: 'apple' },
};

function Reception({ email, name, onChangePassword }: { email: string; name: string | null; onChangePassword: () => void }) {
  const [gym, setGym] = useState<GymInfo | null>(null);
  const [active, setActive] = useState<ActiveGym | null>(null);
  const liveGym = useSyncExternalStore(onPublicGym, getActiveGym);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('athlete.gym.sidebar') === 'collapsed'; } catch { return false; } });
  const toggleSide = () => setCollapsed((c) => { try { localStorage.setItem('athlete.gym.sidebar', c ? 'expanded' : 'collapsed'); } catch { /* sin almacenamiento */ } return !c; });
  const [section, setSection] = useState<Section>(() => { try { return (localStorage.getItem('athlete.gym.section') as Section) || 'inicio'; } catch { return 'inicio'; } });
  // Primero: qué gym es (por el subdominio) y si esta cuenta trabaja ahí. Después, sus sedes y membresías.
  useEffect(() => { resolveGym(SLUG).then((g) => { setActive(g); return api.gymInfo(); }).then(setGym).catch((e: Error) => setError(e.message)); }, []);
  const reloadGym = () => { void api.gymInfo().then(setGym).catch(() => undefined); };
  const signOut = <button className="ghost" onClick={() => void supabase!.auth.signOut()}>Salir</button>;
  if (error) return <Shell right={signOut} gym={active}><h2>No se pudo abrir el panel</h2><p className="error">{error}</p></Shell>;
  if (!gym) return <Shell gym={active}><p className="muted">Abriendo el panel…</p></Shell>;
  const roles = gym.roles ?? [];
  const groups: Array<[string, Section[]]> = [
    ['', ['inicio']],
    ...(gym.isStaff ? [['Recepción', [...(ENTRY_QR ? ['entrada'] : []), 'socios', 'rutinas', 'reto', 'equipo', 'reportes', 'sugerencias']]] as Array<[string, Section[]]> : []),
    ...(roles.includes('coach') || roles.includes('nutritionist') ? [['Profesionales', [
      ...(roles.includes('coach') ? ['coach'] : []), ...(roles.includes('nutritionist') ? ['nutri'] : []), 'agenda'] as Section[]]] as Array<[string, Section[]]> : []),
    // Configuración: solo el dueño (la base lo vuelve a revisar al guardar y al subir el logo).
    ...(active?.roles.includes('owner') ? [['Gimnasio', ['config']]] as Array<[string, Section[]]> : []),
  ];
  const allowed = groups.flatMap(([, xs]) => xs);
  if (allowed.length === 1) return <Shell right={signOut} gym={active}><h2>Sin acceso</h2><p className="muted">La cuenta {email} no tiene un rol en el panel de {active?.name ?? 'este gimnasio'} (recepción, coach o nutriólogo). Pide al dueño que te lo active.</p></Shell>;
  const current = allowed.includes(section) ? section : 'inicio';
  const go = (k: Section) => { setSection(k); try { localStorage.setItem('athlete.gym.section', k); } catch { /* sin almacenamiento */ } window.scrollTo({ top: 0 }); };
  const page = PAGES[current];
  return <div className={`app ${collapsed ? 'collapsed' : ''}`}>
    {DEMO ? <div className="demo-banner" role="note">Demostración · gimnasio y socios inventados · nada se guarda</div> : null}
    <aside className="side">
      <div className="side-top">
        <GymMark gym={liveGym ?? active}/>
        <button className="side-toggle" onClick={toggleSide} aria-label={collapsed ? 'Fijar el menú abierto' : 'Ocultar el menú'} title={collapsed ? 'Fijar el menú abierto' : 'Ocultar el menú'}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>
        </button>
      </div>
      <nav className="nav" aria-label="Secciones">
        {groups.map(([g, xs]) => <div key={g || 'main'} className="nav">
          {g ? <span className="nav-group">{g}</span> : null}
          {xs.map((k) => <button key={k} className={current === k ? 'on' : ''} aria-current={current === k ? 'page' : undefined} onClick={() => go(k)} title={PAGES[k].title}><Icon name={PAGES[k].icon}/><span className="label">{PAGES[k].title}</span></button>)}
        </div>)}
      </nav>
      <div className="me">
        <ThemeSwitch/>
        <b title={email}>{name ?? email}</b>
        <div className="row"><button className="link" onClick={onChangePassword}>Cambiar contraseña</button></div>
        <button className="link" onClick={() => void supabase!.auth.signOut()}>Salir</button>
      </div>
    </aside>
    <main className="content">
      {current === 'inicio' ? <Home gym={gym} name={name} go={go} gymName={active?.name ?? ''}/> : <>
        <header className="page-head"><div><h1>{page.title}</h1>{page.sub ? <p>{page.sub}</p> : null}</div></header>
        <div className={`grid ${current === 'entrada' || current === 'rutinas' || current === 'config' || current === 'reto' || current === 'agenda' || current === 'reportes' || current === 'sugerencias' ? 'one' : ''}`}>
          {current === 'entrada' ? <Entry gym={gym} isOwner={active?.roles.includes('owner') ?? false}/> : current === 'socios' ? <>
            <Register gym={gym} onSaved={() => setRefresh((n) => n + 1)}/>
            <Members gym={gym} refresh={refresh}/>
          </> : current === 'rutinas' ? <Routines/>
            : current === 'reto' ? <Challenge/>
            : current === 'equipo' ? <><AddToTeam gym={gym} onSaved={() => setRefresh((n) => n + 1)}/><Team refresh={refresh} gym={gym}/></>
            : current === 'reportes' ? <Reports/> : current === 'sugerencias' ? <Suggestions/>
            : current === 'config' ? <div className="config-grid"><Settings/><SocialLinks/><TeamContacts/><Branches gym={gym} onSaved={reloadGym}/><Plans gym={gym} onSaved={reloadGym}/></div>
            : current === 'coach' ? <Coach coachName={name}/> : current === 'agenda' ? <Agenda gym={gym}/> : <Nutrition/>}
        </div>
      </>}
    </main>
  </div>;
}

/** Inicio: saludo, los números del día y las gráficas del gym (recepción y coach). El nutriólogo ve sus pacientes. */
function Home({ gym, name, go, gymName }: { gym: GymInfo; name: string | null; go: (s: Section) => void; gymName: string }) {
  const roles = gym.roles ?? [];
  const canStats = gym.isStaff || roles.includes('coach');
  const [days, setDays] = useState(30);
  const [branch, setBranch] = useState<string>('');
  const [stats, setStats] = useState<PanelStats | null>(null);
  const [challenge, setChallenge] = useState<ChallengeStatus | null>(null);
  const [athletes, setAthletes] = useState<number | null>(null);
  const [patients, setPatients] = useState<{ n: number; noPlan: number } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { if (canStats) api.panelStats(days, branch || null).then(setStats).catch((e: Error) => setError(e.message)); }, [canStats, days, branch]);
  useEffect(() => {
    if (gym.isStaff) api.challenge().then(setChallenge).catch(() => undefined);
    if (roles.includes('coach')) api.athletes().then((a) => setAthletes(a.length)).catch(() => undefined);
    if (roles.includes('nutritionist')) api.patients().then((p) => setPatients({ n: p.length, noPlan: p.filter((x) => !x.plan).length })).catch(() => undefined);
  }, [gym.isStaff, roles.join()]);
  const now = new Date();
  const hello = now.getHours() < 12 ? 'Buenos días' : now.getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';
  const first = name?.split(' ')[0];
  const branchName = (slug: string | null) => gym.branches.find((b) => b.slug === slug)?.name.replace(gymPrefix(), '') ?? '—';
  const max = Math.max(1, ...(challenge?.branches ?? []).map((b) => b.avgDays));
  const m = stats?.members;
  return <>
    <section className="hero compact gym-cover">
      <div className="row between hero-row">
        <div><h1>{hello}{first ? `, ${first}` : ''}</h1>
          <p>{now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })} · {gymName}</p></div>
      </div>
    </section>

    {canStats ? <div className="toolbar">
      {stats?.branchLocked ? <span className="pill">{branchName(stats.branchLocked)}</span> : <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Sede">
        <option value="">Todas las sedes</option>{gym.branches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}</select>}
      <div className="seg seg-inline" role="radiogroup" aria-label="Periodo">{[[7, '7 días'], [30, '30 días'], [90, '3 meses']].map(([d, t]) =>
        <button key={d} role="radio" aria-checked={days === d} className={days === d ? 'on' : ''} onClick={() => setDays(d as number)}>{t}</button>)}</div>
      <span className="muted small">Según el uso de la app. La sede es la principal de cada socio.</span>
    </div> : null}
    {error ? <p className="error">{error}</p> : null}

    <div className="kpis">
      {gym.isStaff && m ? <>
        <Kpi icon="users" tone="ok" value={m.active} label="Socios vigentes" delta={m.active - m.activeMonthAgo} deltaLabel="en 30 días" onClick={() => go('socios')}/>
        <Kpi icon="clock" tone="warn" value={m.expiring} label="Vencen en 7 días" onClick={() => go('socios')}/>
        <Kpi icon="alert" tone="bad" value={stats?.atRisk?.length ?? 0} label="En riesgo: 14+ días sin entrenar" onClick={() => document.getElementById('riesgo')?.scrollIntoView({ behavior: 'smooth' })}/>
      </> : null}
      {stats ? <Kpi icon="dumbbell" value={stats.sessionsToday} label="Sesiones hoy" delta={stats.sessionsToday - stats.sessionsYesterday} deltaLabel="vs. ayer"/> : null}
      {stats && !gym.isStaff ? <Kpi icon="calendar" value={stats.sessionsWeek} label="Sesiones esta semana" delta={stats.sessionsWeek - stats.sessionsPrevWeek} deltaLabel="vs. anterior"/> : null}
      {athletes !== null ? <Kpi icon="whistle" value={athletes} label={athletes === 1 ? 'Atleta' : 'Atletas'} onClick={() => go('coach')}/> : null}
      {patients ? <Kpi icon="apple" value={patients.n} label={`${patients.n === 1 ? 'Paciente' : 'Pacientes'}${patients.noPlan ? ` · ${patients.noPlan} sin plan` : ''}`} onClick={() => go('nutri')}/> : null}
    </div>

    {stats ? <div className="dash">
      <section className="card">
        <div className="row between"><div><h2>Sesiones por día</h2><p className="muted small">{stats.sessionsWeek} en los últimos 7 días · {stats.activeUsersWeek} {stats.activeUsersWeek === 1 ? 'persona' : 'personas'} distintas</p></div></div>
        <Bars data={stats.byDay.map((d) => ({ key: d.date, value: d.sessions, label: dayTick(d.date, stats.byDay.length), title: `${fmtDate(d.date)}: ${d.sessions}`, on: d.date === stats.today }))}/>
      </section>
      <section className="card">
        <div><h2>Horas pico</h2><p className="muted small">{peakText(stats.byHour)} · últimas 4 semanas</p></div>
        <Bars data={stats.byHour.map((v, h) => ({ key: String(h), value: v, label: h % 3 === 0 ? hourLabel(h) : '', title: `${hourLabel(h)}: ${v} sesiones`, on: h === now.getHours() })).slice(5, 24)}/>
      </section>
    </div> : null}

    <div className="dash">
      {challenge ? <section className="card">
        <h2>{challenge.title}</h2>
        <p className="muted small">Faltan {challenge.daysLeft + 1} días para cerrar el mes. Gana la sede con más días entrenados por socio.</p>
        <ul className="battle">{challenge.branches.map((b, i) => <li key={b.slug}>
          <span className="pos">{i + 1}</span>
          <div><b>{b.name.replace(gymPrefix(), '')}</b><div className="bar"><i style={{ width: `${Math.max(3, (b.avgDays / max) * 100)}%` }}/></div></div>
          <span className="muted small">{b.avgDays} días/socio</span>
        </li>)}</ul>
      </section> : null}
      {stats?.atRisk ? <section className="card" id="riesgo">
        <div><h2>Socios en riesgo</h2><p className="muted small">Vigentes que no entrenan hace 14 días o más. Un mensaje a tiempo ayuda a que no se den de baja.</p></div>
        {stats.atRisk.length === 0 ? <p className="ok-text">Nadie en riesgo. Todos los socios vigentes entrenaron en las últimas 2 semanas.</p> :
          <ul className="team">{stats.atRisk.slice(0, 12).map((r) => <li key={r.userId}>
            <div className="avatar">{r.name.slice(0, 1).toUpperCase()}</div>
            <div className="grow"><b>{r.name}</b><div className="muted small">{branchName(r.branch)} · {r.email}</div></div>
            <span className="pill bad">{r.days === null ? 'Nunca ha entrenado' : `${r.days} días`}</span>
          </li>)}</ul>}
      </section> : null}
    </div>
  </>;
}

const hourLabel = (h: number) => (h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`);
function peakText(byHour: number[]): string {
  const total = byHour.reduce((a, b) => a + b, 0);
  if (!total) return 'Aún no hay suficientes sesiones';
  let best = 0; for (let h = 1; h < 23; h++) if (byHour[h]! + byHour[h + 1]! > byHour[best]! + byHour[best + 1]!) best = h;
  return `Se llena de ${hourLabel(best)} a ${hourLabel(best + 2)}`;
}
function dayTick(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  if (n <= 7) return d.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
  return d.getDate() === 1 || d.getDate() % (n > 31 ? 14 : 7) === 0 ? `${d.getDate()} ${d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')}` : '';
}

/** Barras simples: la actual (hoy / esta hora) en rojo; el número al pasar el cursor. */
function Bars({ data }: { data: Array<{ key: string; value: number; label: string; title: string; on: boolean }> }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return <div className="bars" role="img" aria-label={data.map((d) => d.title).join(', ')}>
    {data.map((d) => <div key={d.key} className={`b ${d.on ? 'on' : ''}`} title={d.title}>
      <i style={{ height: `${Math.max(d.value ? 4 : 1.5, (d.value / max) * 100)}%` }}/><span>{d.label}</span>
    </div>)}
  </div>;
}

function Kpi({ icon, value, label, tone, delta, deltaLabel, onClick }: { icon: IconName; value: number; label: string; tone?: 'ok' | 'warn' | 'bad'; delta?: number; deltaLabel?: string; onClick?: () => void }) {
  const body = <>
    <div className="kpi-top"><span className={`kpi-icon ${tone ?? ''}`}><Icon name={icon}/></span>
      {delta !== undefined ? <span className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>{delta > 0 ? '↑' : delta < 0 ? '↓' : '='} {Math.abs(delta)} {deltaLabel}</span> : null}</div>
    <b>{value}</b><span>{label}</span>
  </>;
  return onClick ? <button className="kpi" onClick={onClick}>{body}</button> : <div className="kpi">{body}</div>;
}

/** «+ Nuevo»: lo que más se hace, a un toque. */
/** Sistema · Claro · Oscuro. */
function ThemeSwitch() {
  const [pref, setPref] = useTheme();
  const opts: Array<[ThemePref, string]> = [['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Oscuro']];
  return <div className="seg" role="radiogroup" aria-label="Apariencia">
    {opts.map(([k, t]) => <button key={k} role="radio" aria-checked={pref === k} className={pref === k ? 'on' : ''} onClick={() => setPref(k)}>{t}</button>)}
  </div>;
}

type IconName = 'qr' | 'home' | 'users' | 'dumbbell' | 'trophy' | 'badge' | 'whistle' | 'apple' | 'clock' | 'alert' | 'calendar' | 'bulb' | 'gear';
const ICONS: Record<IconName, string> = {
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20v-2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 19v-1a4 4 0 0 0-3-3.87M16 3.13a3.5 3.5 0 0 1 0 6.75',
  dumbbell: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  badge: 'M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M7.5 17a4.5 4.5 0 0 1 9 0',
  whistle: 'M3 12a6 6 0 1 0 12 0V9h6V6H9a6 6 0 0 0-6 6M9 12h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  calendar: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2v4M16 2v4',
  apple: 'M12 7c-1-2-3-3-5-2.5C4 5.5 3 9 4 13c1 4 3.5 7 6 7 1 0 1.5-.5 2-.5s1 .5 2 .5c2.5 0 5-3 6-7 1-4-0-7.5-3-8.5-2-.5-4 .5-5 2.5M12 7c0-2 1-3.5 3-4',
};
function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]}/></svg>;
}

/** Correo completo (para buscar exacto o dar de alta). */
export const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/**
 * Buscar a la persona por nombre o correo: mientras escribes salen sugerencias (hasta 8). Con un correo completo,
 * "Buscar" la trae directo y, si aún no tiene cuenta, se puede dar de alta ahí mismo con su nombre.
 */
function FindOrCreate({ label, onFound }: { label: string; onFound: (m: FoundMember) => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<PersonHit[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    const q = email.trim();
    if (q.length < 2) { setHits([]); return; }
    let alive = true;
    const t = setTimeout(() => { api.searchPeople(q).then((r) => { if (alive) setHits(r); }).catch(() => { if (alive) setHits([]); }); }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [email]);
  async function choose(hit: PersonHit) {
    setBusy(true); setMsg(null); setMissing(false); setHits([]); setEmail(hit.email);
    try { onFound(await api.findMember(hit.email)); }
    catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  }
  async function find(e: React.FormEvent) {
    e.preventDefault(); setMsg(null); setMissing(false);
    if (!looksLikeEmail(email)) {
      if (hits.length === 1) { await choose(hits[0]!); return; }
      setMsg({ ok: false, text: hits.length ? 'Elige a la persona de la lista.' : 'No encontramos a nadie con ese nombre. Escribe su correo completo para buscarla o darla de alta.' });
      return;
    }
    setBusy(true); setHits([]);
    try { onFound(await api.findMember(email)); }
    catch (err) { if ((err as ApiError).code === 'NOT_FOUND') setMissing(true); else setMsg({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      await createAccount(email, name);
      let found: FoundMember | null = null;
      for (let i = 0; i < 4 && !found; i++) { try { found = await api.findMember(email); } catch { await new Promise((r) => setTimeout(r, 700)); } }
      if (!found) throw new Error('La cuenta se creó, pero aún no aparece. Búscala de nuevo en un momento.');
      setMissing(false);
      setMsg({ ok: true, text: `Cuenta creada. ${name.trim().split(' ')[0]} recibirá un correo; para entrar a la app usa «¿Primera vez? Crea tu cuenta».` });
      setName('');
      onFound(found);
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  }
  return <>
    <form className="row" onSubmit={find}>
      <label className="grow suggest-wrap">{label}
        <input type="search" autoComplete="off" required value={email} onChange={(e) => { setEmail(e.target.value); setMissing(false); setMsg(null); }} placeholder="Nombre o correo" aria-autocomplete="list" aria-expanded={hits.length > 0}/>
        {hits.length ? <ul className="suggest" role="listbox" aria-label="Personas encontradas">
          {hits.map((h) => <li key={h.userId} role="option" aria-selected={false}>
            <button type="button" onClick={() => void choose(h)}><span className="avatar sm">{h.name.slice(0, 1).toUpperCase()}</span><span><b>{h.name}</b><span className="muted small"> · {h.email}</span></span></button>
          </li>)}
        </ul> : null}
      </label>
      <button className="primary" disabled={busy}>Buscar</button>
    </form>
    {missing ? <form className="stack create" onSubmit={create}>
      <p className="muted">No hay una cuenta con <b>{email.trim()}</b>. Puedes darla de alta ahora.</p>
      <label>Nombre completo<input required minLength={3} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Mariana López" autoFocus/></label>
      <button className="primary" disabled={busy || name.trim().length < 3}>{busy ? 'Creando…' : 'Dar de alta'}</button>
    </form> : null}
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'} role="alert">{msg.text}</p> : null}
  </>;
}

/** Equipo: agregar a alguien por correo (o darlo de alta) y elegir su rol. */
function AddToTeam({ gym, onSaved }: { gym: GymInfo; onSaved: () => void }) {
  const [member, setMember] = useState<FoundMember | null>(null);
  return <section className="card">
    <h2>Agregar al equipo</h2>
    <p className="muted small">Coach, nutriólogo o recepción. Si aún no tiene cuenta, la das de alta aquí y después entra al panel con su correo.</p>
    <FindOrCreate label="Nombre o correo de la persona" onFound={setMember}/>
    {member ? <>
      <div className="who"><div className="avatar">{member.name.slice(0, 1).toUpperCase()}</div><div><b>{member.name}</b><div className="muted">{member.email}</div></div></div>
      <RoleEditor key={member.userId} member={member} canEditStaff={Boolean(gym.isOwner)} onSaved={async () => { onSaved(); setMember(await api.findMember(member.email)); }}/>
    </> : null}
  </section>;
}

/** Buscar al socio por correo y registrar o renovar su membresía. */
function Register({ gym, onSaved }: { gym: GymInfo; onSaved: () => void }) {
  const memberships = gym.plans.filter((p) => p.kind === 'membership');
  const [member, setMember] = useState<FoundMember | null>(null);
  const [branch, setBranch] = useState(gym.branches[0]?.slug ?? '');
  const [plan, setPlan] = useState(memberships[0]?.slug ?? '');
  const [until, setUntil] = useState('');
  const [appFull, setAppFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const today = new Date();

  function pick(m: FoundMember) {
    setMember(m); setMsg(null);
    const cur = m.membership;
    setBranch(cur?.branchSlug ?? gym.branches[0]?.slug ?? '');
    setPlan(cur?.planSlug ?? memberships[0]?.slug ?? '');
    const p0 = gym.plans.find((p) => p.slug === (cur?.planSlug ?? memberships[0]?.slug));
    setUntil(renewUntil(cur?.validUntil ?? null, p0?.durationMonths ?? 1, today));
    // Cortesía solo si su membresía actual no la incluye (si la incluye, la base la prende sola).
    const curPlan = gym.plans.find((p) => p.slug === cur?.planSlug);
    setAppFull(Boolean(cur?.appFull && !curPlan?.includesAppFull));
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!member) return;
    setBusy(true); setMsg(null);
    try {
      // Golden / Multipass ya la incluyen (la base la prende sola); en las demás solo si recepción la da de cortesía.
      await api.setMember(member.userId, { branchSlug: branch, planSlug: plan, validUntil: until, appFull: selectedPlan?.includesAppFull ? false : appFull });
      setMsg({ ok: true, text: `Listo: ${member.name} queda vigente hasta el ${fmtDate(until)}. Le aparece en su app al abrir «Mi gym».` });
      onSaved();
      setMember(await api.findMember(member.email));
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  }
  const selectedPlan = gym.plans.find((p) => p.slug === plan);
  const cur = member?.membership;
  const fee = gym.plans.find((p) => p.kind === 'fee');
  const allowedBranches = selectedPlan?.branches?.length ? gym.branches.filter((b) => selectedPlan.branches!.includes(b.slug)) : gym.branches;
  function choosePlan(slug: string) {
    setPlan(slug);
    const p: Plan | undefined = gym.plans.find((x) => x.slug === slug);
    if (!p) return;
    if (p.branches?.length && !p.branches.includes(branch)) setBranch(p.branches[0]!);
    setUntil(renewUntil(cur?.validUntil ?? null, p.durationMonths ?? 1, today));
  }
  return <section className="card">
    <h2>Registrar o renovar</h2>
    <FindOrCreate label="Nombre o correo del socio" onFound={pick}/>
    {member ? <form className="stack" onSubmit={save}>
      <div className="who"><div className="avatar">{member.name.slice(0, 1).toUpperCase()}</div><div><b>{member.name}</b><div className="muted">{member.email}</div></div>
        <span className={`pill ${cur?.active ? 'ok' : cur ? 'warn' : ''}`}>{cur ? (cur.active ? `Vigente · ${fmtDate(cur.validUntil)}` : `Vencida · ${fmtDate(cur.validUntil)}`) : 'Sin membresía'}</span></div>
      <div className="row">
        <label className="grow">Membresía<select value={plan} onChange={(e) => choosePlan(e.target.value)}>
          {(['single', 'multipass', 'golden'] as const).map((fam) => { const list = memberships.filter((p) => (p.family ?? 'single') === fam); return list.length ? <optgroup key={fam} label={FAMILY_LABEL[fam]}>
            {list.map((p) => <option key={p.slug} value={p.slug}>{p.name} · {fmtPrice(planPrice(p, branch))}{p.durationMonths && p.durationMonths > 1 ? ` · ${p.durationMonths} meses` : ''}</option>)}
          </optgroup> : null; })}
        </select></label>
        <label className="grow">Sede principal<select value={branch} onChange={(e) => setBranch(e.target.value)}>{allowedBranches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}</select></label>
      </div>
      {selectedPlan?.branches?.length ? <p className="muted small">Entra a: {selectedPlan.branches.map((sl) => gym.branches.find((b) => b.slug === sl)?.name.replace(gymPrefix(), '') ?? sl).join(' y ')}.</p> : null}
      {!cur && selectedPlan?.requiresFee !== false && fee ? <p className="pill warn">Socio nuevo: cobra también la inscripción ({fmtPrice(fee.priceMxn)}).</p> : null}
      <label>Vigente hasta<input type="date" required value={until} min={isoDate(today)} onChange={(e) => setUntil(e.target.value)}/></label>
      <div className="chips">{[1, 3, 6, 12].map((n) => <button type="button" key={n} className="chip" onClick={() => setUntil(renewUntil(cur?.validUntil ?? null, n, today))}>+{n} {n === 1 ? 'mes' : 'meses'}</button>)}</div>
      {gym.terms ? <p className="muted small">{gym.terms}</p> : null}
      {selectedPlan?.includesAppFull
        ? <p className="pill ok">Incluye la versión completa de la app (rutinas ilimitadas, coach y nutrición).</p>
        : <label className="check"><input type="checkbox" checked={appFull} onChange={(e) => setAppFull(e.target.checked)}/> Dar la versión completa de cortesía (esta membresía no la incluye)</label>}
      <button className="primary big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar membresía'}</button>
    </form> : null}
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'} role="alert">{msg.text}</p> : null}
    {member ? <RoleEditor key={member.userId} member={member} canEditStaff={Boolean(gym.isOwner)} onSaved={async () => { onSaved(); setMember(await api.findMember(member.email)); }}/> : null}
  </section>;
}

function RoleBadges({ roles }: { roles: Role[] | undefined }) {
  const shown = visibleRoles(roles);
  return shown.length ? <span className="badges">{shown.map((r) => <span key={r} className={`badge ${r}`}>{r === 'owner' ? '🔒 ' : ''}{ROLE_LABEL[r]}</span>)}</span> : null;
}

/**
 * Rol de la cuenta. Recepción da o quita Coach y Nutriólogo; Recepción solo la cambia el dueño.
 * La cuenta del dueño no se puede tocar. El cambio llega a la app la próxima vez que la persona abre o vuelve a la app.
 */
function RoleEditor({ member, canEditStaff, onSaved }: { member: FoundMember; canEditStaff: boolean; onSaved: () => Promise<void> }) {
  const current = member.roles ?? [];
  const isOwner = current.includes('owner') || current.includes('admin');
  const [roles, setRoles] = useState<EditableRole[]>(current.filter((r): r is EditableRole => r === 'coach' || r === 'nutritionist' || r === 'staff'));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const options: Array<[EditableRole, string, string]> = [
    ['coach', 'Coach', 'Asigna rutinas y ve el progreso de sus atletas.'],
    ['nutritionist', 'Nutriólogo', 'Asigna planes de alimentación a sus pacientes.'],
    ...(canEditStaff ? [['staff', 'Recepción', 'Entra a este panel: socios, membresías y roles.'] as [EditableRole, string, string]] : []),
  ];
  const changed = [...roles].sort().join() !== current.filter((r) => r !== 'owner' && r !== 'admin').sort().join();
  async function save() {
    setBusy(true); setMsg(null);
    try {
      await api.setRoles(member.userId, roles);
      setMsg({ ok: true, text: roles.length ? `Listo: ${member.name} ahora es ${roles.map((r) => ROLE_LABEL[r]).join(' y ')}. Lo verá al volver a abrir la app.` : `Listo: ${member.name} queda como socio.` });
      await onSaved();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  }
  return <div className="roles">
    <div className="row between"><h3>Rol en el gimnasio</h3><RoleBadges roles={current}/></div>
    {isOwner ? <p className="muted small">🔒 Es la cuenta del dueño: su rol es permanente y no se puede cambiar.</p> : <>
      <div className="role-grid">{options.map(([r, t, d]) => <label key={r} className={`role ${roles.includes(r) ? 'on' : ''}`}>
        <input type="checkbox" checked={roles.includes(r)} onChange={(e) => setRoles((prev) => e.target.checked ? [...prev, r] : prev.filter((x) => x !== r))}/>
        <span><b>{t}</b><span className="muted small">{d}</span></span>
      </label>)}</div>
      {!canEditStaff && current.includes('staff') ? <p className="muted small">Tiene acceso de Recepción (solo el dueño lo puede quitar).</p> : null}
      <button className="primary" disabled={busy || !changed} onClick={() => void save()}>{busy ? 'Guardando…' : roles.length ? 'Guardar rol' : 'Dejar como socio'}</button>
    </>}
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'} role="alert">{msg.text}</p> : null}
  </div>;
}

/** Quién es quién: dueño, recepción, coaches y nutriólogos. */
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const firstOf = (offset: number) => { const d = new Date(); const m = new Date(d.getFullYear(), d.getMonth() + offset, 1); return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`; };
const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** Reto del mes: lo ve cada socio en la app; las sedes compiten por días entrenados por socio. */
function Challenge() {
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<ChallengeStatus | null>(null);
  const [goal, setGoal] = useState('12');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const month = firstOf(offset);
  const load = useCallback(() => {
    api.challenge(month).then((st) => {
      setStatus(st); setGoal(String(st.goal));
      setTitle(st.title.startsWith('Entrena ') && st.title.endsWith(' días este mes') ? '' : st.title); setDetail(st.detail ?? '');
    }).catch((e: Error) => setMsg({ ok: false, text: e.message }));
  }, [month]);
  useEffect(() => { setMsg(null); load(); }, [load]);
  async function save(reset: boolean) {
    setMsg(null);
    try {
      await api.setChallenge(month, reset ? null : Number(goal), title, detail);
      setMsg({ ok: true, text: reset ? 'Listo: vuelve el reto de siempre (12 días).' : `Reto de ${monthLabel(month)} guardado. Ya lo ven en la app.` });
      load();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  return <section className="card">
    <div className="row between"><h2>Reto del mes</h2><span className="muted">{monthLabel(month)}</span></div>
    <div className="chips"><button className={`chip ${offset === 0 ? 'on' : ''}`} onClick={() => setOffset(0)}>Este mes</button><button className={`chip ${offset === 1 ? 'on' : ''}`} onClick={() => setOffset(1)}>Próximo mes</button></div>
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
      <label>Meta (días entrenados en el mes)<input type="number" min={1} max={31} required value={goal} onChange={(e) => setGoal(e.target.value)}/></label>
      <label>Título (opcional)<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={`Entrena ${goal || 12} días este mes`}/></label>
      <label>Detalle o premio (opcional)<input value={detail} maxLength={300} onChange={(e) => setDetail(e.target.value)} placeholder="Ej. Quien lo cumpla gana una bebida en recepción"/></label>
      <div className="row"><button type="submit" className="primary">Guardar reto</button><button type="button" className="ghost" onClick={() => void save(true)}>Volver al de siempre</button></div>
    </form>
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
    {status && offset === 0 ? <>
      <h3>Batalla de sedes</h3>
      <ul className="team">{status.branches.map((b, i) => <li key={b.slug}><div className="avatar">{i + 1}</div><div className="grow"><b>{b.name}</b>
        <div className="muted small">{b.avgDays} días por socio · {b.participants} de {b.members} entrenando · {b.finishers} lo cumplieron</div></div></li>)}</ul>
    </> : null}
  </section>;
}

const REASON: Record<ChatReport['reason'], string> = { abuse: 'Acoso u ofensas', inappropriate: 'Contenido inapropiado', spam: 'Spam o publicidad', other: 'Otro motivo' };
const KIND: Record<Suggestion['kind'], string> = { idea: 'Idea', problem: 'Algo falla', other: 'Otro' };
const when = (iso: string) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Reportes del chat (Apple 1.2): quién reportó o bloqueó a quién, el motivo y el mensaje; se marcan como atendidos. */
function Reports() {
  const [all, setAll] = useState(false);
  const [rows, setRows] = useState<ChatReport[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setRows(null); api.chatReports(all).then(setRows).catch((e: Error) => setError(e.message)); }, [all]);
  useEffect(load, [load]);
  return <section className="card">
    <div className="row between"><h2>Reportes del chat</h2><div className="chips">
      <button className={`chip ${!all ? 'on' : ''}`} onClick={() => setAll(false)}>Pendientes</button><button className={`chip ${all ? 'on' : ''}`} onClick={() => setAll(true)}>Todos</button></div></div>
    {error ? <p className="error">{error}</p> : rows === null ? <p className="muted">Cargando…</p> : rows.length === 0 ? <p className="muted">No hay reportes {all ? '' : 'pendientes'}.</p> :
      <ul className="team">{rows.map((r) => <li key={r.id}><div className="grow">
        <b>{r.blocked ? `${r.reporter} bloqueó a ${r.reported}` : `${r.reporter} reportó a ${r.reported}`}</b>
        <div className="muted small">{when(r.createdAt)} · {r.blocked ? 'Bloqueo' : REASON[r.reason]}{r.details ? ` · ${r.details}` : ''}</div>
        {r.message ? <div className="small">Mensaje: «{r.message}»</div> : null}
      </div>{r.resolvedAt ? <span className="muted small">Atendido</span> : <button className="ghost" onClick={() => void api.resolveReport(r.id).then(load)}>Marcar atendido</button>}</li>)}</ul>}
  </section>;
}

/** Buzón de sugerencias de los socios. */
function Suggestions() {
  const [all, setAll] = useState(false);
  const [rows, setRows] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setRows(null); api.suggestions(all).then(setRows).catch((e: Error) => setError(e.message)); }, [all]);
  useEffect(load, [load]);
  return <section className="card">
    <div className="row between"><h2>Sugerencias</h2><div className="chips">
      <button className={`chip ${!all ? 'on' : ''}`} onClick={() => setAll(false)}>Nuevas</button><button className={`chip ${all ? 'on' : ''}`} onClick={() => setAll(true)}>Todas</button></div></div>
    {error ? <p className="error">{error}</p> : rows === null ? <p className="muted">Cargando…</p> : rows.length === 0 ? <p className="muted">No hay sugerencias {all ? '' : 'nuevas'}.</p> :
      <ul className="team">{rows.map((x) => <li key={x.id}><div className="grow">
        <b>{KIND[x.kind]} · {x.name}</b><div className="muted small">{when(x.createdAt)}{x.email ? ` · ${x.email}` : ''}</div>
        <div className="small">{x.body}</div>
      </div>{x.resolvedAt ? <span className="muted small">Leída</span> : <button className="ghost" onClick={() => void api.resolveSuggestion(x.id).then(load)}>Marcar leída</button>}</li>)}</ul>}
  </section>;
}

function Team({ refresh, gym }: { refresh: number; gym: GymInfo }) {
  const [rows, setRows] = useState<TeamRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { setRows(null); api.listTeam().then(setRows).catch((e: Error) => setError(e.message)); }, [refresh]);
  return <section className="card">
    <div className="row between"><h2>Equipo</h2><span className="muted">{rows ? rows.length : ''}</span></div>
    <p className="muted small">Para agregar a alguien o cambiar su rol, usa «Agregar al equipo». A cada coach y nutriólogo elígele su sede: solo verá a los socios de esa sede.</p>
    {error ? <p className="error">{error}</p> : rows === null ? <p className="muted">Cargando…</p> : rows.length === 0 ? <p className="muted">Aún no hay equipo registrado.</p> :
      <ul className="team">{rows.map((t) => <li key={t.userId}><div className="avatar">{t.name.slice(0, 1).toUpperCase()}</div><div className="grow"><b>{t.name}</b><div className="muted small">{t.email}</div></div><RoleBadges roles={t.roles}/>
        {!t.owner && (t.roles.includes('coach') || t.roles.includes('nutritionist')) ? <select aria-label={`Sede de ${t.name}`} value={t.branch ?? ''}
          onChange={(e) => { const v = e.target.value || null; setRows((rs) => rs?.map((x) => x.userId === t.userId ? { ...x, branch: v } : x) ?? null);
            api.setStaffBranch(t.userId, v).catch((err: Error) => setError(err.message)); }}>
          <option value="">Todas las sedes</option>{gym.branches.map((b) => <option key={b.slug} value={b.slug}>{b.name.replace(gymPrefix(), '')}</option>)}</select> : null}
      </li>)}</ul>}
  </section>;
}

const FILTERS: Array<[Filter, string]> = [['all', 'Todos'], ['active', 'Vigentes'], ['expiring', 'Por vencer (7 días)'], ['expired', 'Vencidos']];

function Members({ gym, refresh }: { gym: GymInfo; refresh: number }) {
  const isOwner = (gym.roles ?? []).includes('owner');
  const [confirm, setConfirm] = useState<MemberRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [branch, setBranch] = useState<string>('');
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setRows(null); setError('');
    api.listMembers(filter, branch || null).then(setRows).catch((e: Error) => setError(e.message));
  }, [filter, branch]);
  useEffect(load, [load, refresh]);
  const today = new Date();
  const shown = useMemo(() => (rows ?? []).filter((r) => !q.trim() || `${r.name} ${r.email}`.toLowerCase().includes(q.trim().toLowerCase())), [rows, q]);
  const name = (slug: string | null, list: Array<{ slug: string; name: string }>) => list.find((x) => x.slug === slug)?.name ?? '—';
  return <section className="card">
    <div className="row between"><h2>Lista de socios</h2><span className="muted">{rows ? `${shown.length} de ${rows.length}` : ''}</span></div>
    <div className="chips">{FILTERS.map(([f, t]) => <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{t}</button>)}</div>
    <div className="row">
      <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Sede"><option value="">Todas las sedes</option>{gym.branches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}</select>
      <input className="grow" placeholder="Buscar por nombre o correo" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar socio"/>
    </div>
    {error ? <p className="error">{error}</p> : rows === null ? <p className="muted">Cargando…</p> : shown.length === 0 ? <p className="muted">Nadie en esta lista.</p> :
      <table><thead><tr><th>Socio</th><th>Sede</th><th>Membresía</th><th>Vence</th><th>App</th><th>Rol</th>{isOwner ? <th/> : null}</tr></thead>
        <tbody>{shown.map((r) => { const d = daysLeft(r.validUntil, today); return <tr key={r.userId}>
          <td><b>{r.name}</b><div className="muted small">{r.email}</div></td>
          <td>{name(r.branchSlug, gym.branches).replace(gymPrefix(), '')}</td>
          <td>{name(r.planSlug, gym.plans)}</td>
          <td><span className={`pill ${d === null ? '' : d < 0 ? 'bad' : d <= 7 ? 'warn' : 'ok'}`}>{fmtDate(r.validUntil)}{d !== null && d >= 0 && d <= 7 ? ` · ${d} d` : ''}</span></td>
          <td>{r.appFull ? 'Completa' : 'Básica'}</td>
          <td><RoleBadges roles={r.roles}/></td>
          {isOwner ? <td>{(r.roles ?? []).length ? null : <button className="ghost small danger" onClick={() => { setError(''); setConfirm(r); }}>Eliminar</button>}</td> : null}
        </tr>; })}</tbody></table>}
    {confirm ? <div className="modal-back" role="presentation" onClick={() => !deleting && setConfirm(null)}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="del-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="del-title">Eliminar socio</h2>
        <p>¿Seguro que quieres eliminar la información de <b>{confirm.name}</b> ({confirm.email})?</p>
        <p className="muted small">Se borran su cuenta, entrenamientos, membresía, mensajes y planes. Esta acción no se puede deshacer.</p>
        {error ? <p className="error">{error}</p> : null}
        <div className="row end">
          <button className="ghost" disabled={deleting} onClick={() => setConfirm(null)}>Cancelar</button>
          <button className="primary danger-fill" disabled={deleting} onClick={() => { setDeleting(true); setError('');
            api.deleteMember(confirm.userId).then(() => { setConfirm(null); load(); }).catch((e: Error) => setError(e.message)).finally(() => setDeleting(false)); }}>
            {deleting ? 'Eliminando…' : 'Eliminar'}</button>
        </div>
      </div>
    </div> : null}
  </section>;
}
