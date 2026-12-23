import React, { Suspense, lazy, useEffect, useState } from 'react';
import { api, formatApiError } from './api/client';
import type { GymInfo, MyGym, SessionUser } from './api/types';
import { Shell, type NavSection } from './components/Shell';
import { GymSelectorPage } from './pages/GymSelectorPage';
import { LoginPage } from './pages/LoginPage';
import { isDarkTheme, useTheme } from './theme';
import { clearCache } from './lib/useCached';
// Cada sección se descarga hasta que se abre: el panel arranca más rápido.
const BillingPage = lazy(() => import('./pages/BillingPage').then((m) => ({ default: m.BillingPage })));
const BranchesPlansPage = lazy(() => import('./pages/BranchesPlansPage').then((m) => ({ default: m.BranchesPlansPage })));
const BrandPage = lazy(() => import('./pages/BrandPage').then((m) => ({ default: m.BrandPage })));
const CoachPage = lazy(() => import('./pages/CoachPage').then((m) => ({ default: m.CoachPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ExitsPage = lazy(() => import('./pages/ExitsPage').then((m) => ({ default: m.ExitsPage })));
const LircaAdminPage = lazy(() => import('./pages/LircaAdminPage').then((m) => ({ default: m.LircaAdminPage })));
const MembersPage = lazy(() => import('./pages/MembersPage').then((m) => ({ default: m.MembersPage })));
const NutritionPage = lazy(() => import('./pages/NutritionPage').then((m) => ({ default: m.NutritionPage })));
const PlatformHomePage = lazy(() => import('./pages/PlatformHomePage').then((m) => ({ default: m.PlatformHomePage })));
const RoutineLibraryPage = lazy(() => import('./pages/RoutineLibraryPage').then((m) => ({ default: m.RoutineLibraryPage })));
const TeamPage = lazy(() => import('./pages/TeamPage').then((m) => ({ default: m.TeamPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const NoticesPage = lazy(() => import('./pages/NoticesPage').then((m) => ({ default: m.NoticesPage })));
const CodesPage = lazy(() => import('./pages/CodesPage').then((m) => ({ default: m.CodesPage })));


function canSeeGymStats(gym: MyGym): boolean {
  return gym.roles.some((r) => r === 'owner' || r === 'staff' || r === 'admin');
}

export function App() {
  const [theme, setTheme] = useTheme();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [gyms, setGyms] = useState<MyGym[]>([]);
  const [activeGym, setActiveGym] = useState<MyGym | null>(null);
  const [gymInfo, setGymInfo] = useState<GymInfo | null>(null);
  const [section, setSection] = useState<NavSection>('inicio');
  const [error, setError] = useState<string | null>(null);

  async function loadGyms(autoSelect = true) {
    const list = await api.myGyms();
    setGyms(list);
    if (autoSelect && list.length === 1 && list[0]) setActiveGym(list[0]);
  }

  useEffect(() => {
    api
      .getSession()
      .then(async (u) => {
        setUser(u);
        if (u) await loadGyms(true);
      })
      .catch((err) => setError(formatApiError(err)))
      .finally(() => setLoading(false));
  }, []);

  // Ya con la sesión abierta, se descargan en segundo plano las demás secciones: cambiar de sección es instantáneo.
  useEffect(() => {
    if (!user) return;
    const warm = () => {
      for (const load of [
        () => import('./pages/UsersPage'), () => import('./pages/ExitsPage'), () => import('./pages/BillingPage'),
        () => import('./pages/CodesPage'), () => import('./pages/LircaAdminPage'), () => import('./pages/DashboardPage'),
        () => import('./pages/MembersPage'),
      ]) void load().catch(() => undefined);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, [user]);

  useEffect(() => {
    if (!activeGym) {
      setGymInfo(null);
      return;
    }
    api
      .gymInfo(activeGym.gymId)
      .then(setGymInfo)
      .catch((err) => setError(formatApiError(err)));
  }, [activeGym]);

  async function refreshActiveGym() {
    if (!activeGym) return;
    const [list, info] = await Promise.all([api.myGyms(), api.gymInfo(activeGym.gymId)]);
    setGyms(list);
    const updated = list.find((g) => g.gymId === activeGym.gymId);
    if (updated) setActiveGym(updated);
    setGymInfo(info);
  }

  async function handleSignedIn(nextUser: SessionUser) {
    clearCache();
    setUser(nextUser);
    setError(null);
    setSection('inicio');
    await loadGyms(true);
  }

  async function handleSignOut() {
    clearCache();
    await api.signOut();
    setUser(null);
    setGyms([]);
    setActiveGym(null);
    setGymInfo(null);
  }

  function selectGym(g: MyGym | null) {
    setError(null);
    setActiveGym(g);
    if (g && section === 'inicio' && !user?.isPlatformAdmin && canSeeGymStats(g)) setSection('inicio');
  }

  if (loading) return <div className="login-wrap">Cargando panel…</div>;

  if (!user) return <LoginPage theme={theme} onChangeTheme={setTheme} onSignedIn={handleSignedIn} />;

  // Sin gimnasios y sin ser LIRCA: no hay nada que administrar todavía.
  if (!user.isPlatformAdmin && gyms.length === 0) {
    return <GymSelectorPage gyms={gyms} onSelect={selectGym} onSignOut={handleSignOut} />;
  }

  const pickGym = <div className="card">Elige un gimnasio en el menú de la izquierda.</div>;
  const g = activeGym;

  return (
    <Shell
      user={user}
      gyms={gyms}
      activeGym={activeGym}
      onSelectGym={selectGym}
      section={section}
      onSelectSection={(s) => {
        setError(null);
        setSection(s);
        window.scrollTo?.({ top: 0 });
      }}
      theme={theme}
      onChangeTheme={setTheme}
      onSignOut={handleSignOut}
    >
      {error && <div className="alert alert-err" style={{ marginBottom: 14 }}>{error}</div>}
      <Suspense fallback={<div className="card">Cargando…</div>}>

      {section === 'inicio' &&
        (user.isPlatformAdmin ? (
          <PlatformHomePage name={user.name} dark={isDarkTheme(theme)} onOpenGyms={() => setSection('gimnasios')} />
        ) : g && canSeeGymStats(g) ? (
          <DashboardPage gymId={g.gymId} />
        ) : g ? (
          <div className="card">Bienvenido a {g.name}. Abre tu sección en el menú de la izquierda.</div>
        ) : (
          pickGym
        ))}

      {(section === 'gimnasios' || section === 'lirca') && user.isPlatformAdmin && (
        <LircaAdminPage onGymCreated={() => loadGyms(false)} />
      )}

      {section === 'usuarios' && user.isPlatformAdmin && <UsersPage />}
      {section === 'bajas' && user.isPlatformAdmin && <ExitsPage />}
      {section === 'cobro' && user.isPlatformAdmin && <BillingPage />}

      {section === 'resumen' && (g ? <DashboardPage gymId={g.gymId} /> : pickGym)}
      {section === 'socios' && (g && gymInfo ? <MembersPage gymId={g.gymId} branches={gymInfo.branches} plans={gymInfo.plans} /> : pickGym)}
      {section === 'sedes' && (g && gymInfo ? <BranchesPlansPage gym={gymInfo} onRefresh={refreshActiveGym} /> : pickGym)}
      {section === 'equipo' && (g && gymInfo ? <TeamPage gymId={g.gymId} branches={gymInfo.branches} /> : pickGym)}
      {section === 'marca' && (g ? <BrandPage gymId={g.gymId} gymName={g.name} brand={g.brand} onRefresh={refreshActiveGym} /> : pickGym)}
      {section === 'coach' && (g ? <CoachPage gymId={g.gymId} /> : pickGym)}
      {section === 'nutriologo' && (g ? <NutritionPage gymId={g.gymId} /> : pickGym)}
      {section === 'biblioteca' && <RoutineLibraryPage />}
      {section === 'codigos' && user.isPlatformAdmin && <CodesPage />}
      {section === 'avisos' && user.isPlatformAdmin && <NoticesPage />}
      </Suspense>
    </Shell>
  );
}
