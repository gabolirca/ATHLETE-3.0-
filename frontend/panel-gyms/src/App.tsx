import React, { useEffect, useState } from 'react';
import { api, formatApiError } from './api/client';
import type { GymInfo, MyGym, SessionUser } from './api/types';
import { Shell, type NavSection } from './components/Shell';
import { BranchesPlansPage } from './pages/BranchesPlansPage';
import { BrandPage } from './pages/BrandPage';
import { CoachPage } from './pages/CoachPage';
import { DashboardPage } from './pages/DashboardPage';
import { GymSelectorPage } from './pages/GymSelectorPage';
import { LircaAdminPage } from './pages/LircaAdminPage';
import { LoginPage } from './pages/LoginPage';
import { MembersPage } from './pages/MembersPage';
import { NutritionPage } from './pages/NutritionPage';
import { RoutineLibraryPage } from './pages/RoutineLibraryPage';
import { TeamPage } from './pages/TeamPage';
import { useTheme } from './theme';

function defaultSectionFor(gym: MyGym): NavSection {
  if (gym.roles.includes('owner') || gym.roles.includes('staff')) return 'inicio';
  if (gym.roles.includes('coach')) return 'coach';
  if (gym.roles.includes('nutritionist')) return 'nutriologo';
  return 'biblioteca';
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
    if (autoSelect && list.length === 1 && list[0]) {
      setActiveGym(list[0]);
      setSection(defaultSectionFor(list[0]));
    }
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
    setUser(nextUser);
    setError(null);
    await loadGyms(true);
  }

  async function handleSignOut() {
    await api.signOut();
    setUser(null);
    setGyms([]);
    setActiveGym(null);
    setGymInfo(null);
  }

  if (loading) {
    return <div className="login-wrap">Cargando panel…</div>;
  }

  if (!user) {
    return <LoginPage theme={theme} onChangeTheme={setTheme} onSignedIn={handleSignedIn} />;
  }

  if (!activeGym) {
    return (
      <GymSelectorPage
        gyms={gyms}
        onSelect={(g) => {
          setActiveGym(g);
          setSection(defaultSectionFor(g));
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <Shell
      user={user}
      activeGym={activeGym}
      gymsCount={gyms.length}
      section={section}
      onSelectSection={setSection}
      onSwitchGym={() => setActiveGym(null)}
      theme={theme}
      onChangeTheme={setTheme}
      onSignOut={handleSignOut}
    >
      {error && <div className="alert alert-err" style={{ marginBottom: 14 }}>{error}</div>}
      {section === 'inicio' && <DashboardPage gymId={activeGym.gymId} />}
      {section === 'socios' && gymInfo && (
        <MembersPage gymId={activeGym.gymId} branches={gymInfo.branches} plans={gymInfo.plans} />
      )}
      {section === 'sedes' && gymInfo && (
        <BranchesPlansPage gym={gymInfo} onRefresh={refreshActiveGym} />
      )}
      {section === 'equipo' && gymInfo && (
        <TeamPage gymId={activeGym.gymId} branches={gymInfo.branches} />
      )}
      {section === 'coach' && <CoachPage gymId={activeGym.gymId} />}
      {section === 'nutriologo' && <NutritionPage gymId={activeGym.gymId} />}
      {section === 'marca' && (
        <BrandPage
          gymId={activeGym.gymId}
          gymName={activeGym.name}
          brand={activeGym.brand}
          onRefresh={refreshActiveGym}
        />
      )}
      {section === 'biblioteca' && <RoutineLibraryPage />}
      {section === 'lirca' && <LircaAdminPage onGymCreated={() => loadGyms(false)} />}
    </Shell>
  );
}
