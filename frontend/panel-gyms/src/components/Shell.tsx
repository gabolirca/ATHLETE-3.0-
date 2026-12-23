import React, { useState } from 'react';
import type { MyGym, Role, SessionUser } from '../api/types';
import { isDarkTheme, type ThemePref } from '../theme';
import { Icon, type IconName } from './Icon';

export type NavSection =
  | 'inicio'
  | 'gimnasios'
  | 'usuarios'
  | 'bajas'
  | 'cobro'
  | 'codigos'
  | 'avisos'
  | 'resumen'
  | 'socios'
  | 'sedes'
  | 'equipo'
  | 'marca'
  | 'coach'
  | 'nutriologo'
  | 'biblioteca'
  // compatibilidad: antes la plataforma vivía en 'lirca'
  | 'lirca';

type NavItem = { id: NavSection; label: string; icon: IconName; roles?: Role[]; needsGym?: boolean };
type NavGroup = { id: string; label: string; platformOnly?: boolean; gymPicker?: boolean; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'plataforma',
    label: 'Plataforma',
    platformOnly: true,
    items: [
      { id: 'gimnasios', label: 'Gimnasios', icon: 'building' },
      { id: 'usuarios', label: 'Usuarios', icon: 'users' },
      { id: 'bajas', label: 'Bajas', icon: 'exit' },
      { id: 'cobro', label: 'Cobro por gimnasio', icon: 'money' },
      { id: 'codigos', label: 'Códigos de atletas', icon: 'tag' },
      { id: 'avisos', label: 'Avisos a la app', icon: 'bell' },
    ],
  },
  {
    id: 'gimnasio',
    label: 'Gimnasio',
    gymPicker: true,
    items: [
      { id: 'resumen', label: 'Resumen', icon: 'home', roles: ['owner', 'staff'], needsGym: true },
      { id: 'socios', label: 'Socios', icon: 'users', roles: ['owner', 'staff'], needsGym: true },
      { id: 'sedes', label: 'Sedes y membresías', icon: 'map', roles: ['owner'], needsGym: true },
      { id: 'equipo', label: 'Equipo', icon: 'team', roles: ['owner'], needsGym: true },
      { id: 'marca', label: 'Marca del gym', icon: 'palette', roles: ['owner'], needsGym: true },
    ],
  },
  {
    id: 'profesionales',
    label: 'Profesionales',
    items: [
      { id: 'coach', label: 'Coach', icon: 'whistle', roles: ['owner', 'coach'], needsGym: true },
      { id: 'nutriologo', label: 'Nutriólogo', icon: 'apple', roles: ['nutritionist'], needsGym: true },
    ],
  },
  {
    id: 'contenido',
    label: 'Contenido',
    items: [{ id: 'biblioteca', label: 'Biblioteca ATHLETE', icon: 'book' }],
  },
];

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Dueño',
  staff: 'Recepción',
  coach: 'Coach',
  nutritionist: 'Nutriólogo',
  admin: 'LIRCA',
};

function rolesFor(gym: MyGym | null): Role[] {
  if (!gym) return [];
  // LIRCA (admin de plataforma) ve lo mismo que el dueño en cualquier gimnasio.
  return gym.roles.includes('admin') ? [...gym.roles, 'owner', 'staff'] : gym.roles;
}

/** Secciones que este usuario puede abrir con el gimnasio elegido. */
export function visibleGroups(user: SessionUser, gym: MyGym | null, gymsCount: number): NavGroup[] {
  const roles = rolesFor(gym);
  return NAV_GROUPS.filter((g) => !g.platformOnly || user.isPlatformAdmin)
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => {
        if (!it.roles) return true;
        if (!gym) return gymsCount > 0 && g.gymPicker === true; // se ven, pero piden elegir gimnasio
        return it.roles.some((r) => roles.includes(r));
      }),
    }))
    .filter((g) => g.items.length > 0 || (g.gymPicker && gymsCount > 0));
}

/** Panel general de LIRCA, donde vive este panel como una pestaña más. */
const LIRCA_PANEL_URL = (import.meta.env.VITE_LIRCA_PANEL_URL as string | undefined) ?? 'https://panel.lirca.com.mx/';

const STORE_OPEN = 'athlete.panel.groups';
const STORE_RAIL = 'athlete.panel.rail';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

type Props = {
  user: SessionUser;
  gyms: MyGym[];
  activeGym: MyGym | null;
  onSelectGym: (gym: MyGym | null) => void;
  section: NavSection;
  onSelectSection: (s: NavSection) => void;
  theme: ThemePref;
  onChangeTheme: (t: ThemePref) => void;
  onSignOut: () => void;
  children: React.ReactNode;
};

export function Shell({ user, gyms, activeGym, onSelectGym, section, onSelectSection, theme, onChangeTheme, onSignOut, children }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => readJson(STORE_OPEN, {}));
  const [rail, setRail] = useState<boolean>(() => readJson(STORE_RAIL, false));
  const groups = visibleGroups(user, activeGym, gyms.length);

  function toggleGroup(id: string) {
    setOpen((prev) => {
      const next = { ...prev, [id]: prev[id] === false };
      try {
        localStorage.setItem(STORE_OPEN, JSON.stringify(next));
      } catch {
        // sin almacenamiento
      }
      return next;
    });
  }

  function toggleRail() {
    setRail((r) => {
      try {
        localStorage.setItem(STORE_RAIL, JSON.stringify(!r));
      } catch {
        // sin almacenamiento
      }
      return !r;
    });
  }

  const roleText = activeGym ? rolesFor(activeGym).filter((r, i, a) => a.indexOf(r) === i && r !== 'staff').map((r) => ROLE_LABEL[r]).join(', ') : user.isPlatformAdmin ? 'LIRCA' : '';

  return (
    <div className={`app-shell${rail ? ' rail' : ''}`}>
      <aside className="sidebar" aria-label="Navegación principal">
        <div className="side-top">
          {/* El panel es de ATHLETE: siempre su logo y sus colores, sea cual sea el gimnasio. */}
          <img src={isDarkTheme(theme) ? './brand/lockup.png' : './brand/lockup-light.png'} alt="ATHLETE" className="brand-logo side-label" />
          <img src="./brand/a-mark.png" alt="" className="side-mark" />
          <button type="button" className="side-toggle" onClick={toggleRail} aria-label={rail ? 'Fijar el menú abierto' : 'Ocultar el menú'} title={rail ? 'Fijar el menú abierto' : 'Ocultar el menú'}>
            <Icon name="rail" />
          </button>
        </div>

        <nav className="nav-list" aria-label="Secciones">
          <button
            type="button"
            className={`nav-btn${section === 'inicio' ? ' active' : ''}`}
            aria-label="Ir a Inicio"
            aria-current={section === 'inicio' ? 'page' : undefined}
            onClick={() => onSelectSection('inicio')}
            title="Inicio"
          >
            <Icon name="home" />
            <span className="side-label">Inicio</span>
          </button>

          {groups.map((g) => {
            const isOpen = open[g.id] !== false;
            return (
              <div key={g.id} className="nav-group">
                <button
                  type="button"
                  className="nav-group-head side-label"
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? 'Cerrar' : 'Abrir'} ${g.label}`}
                  onClick={() => toggleGroup(g.id)}
                >
                  <span>{g.label}</span>
                  <Icon name="chevron" className={`icon chev${isOpen ? ' open' : ''}`} />
                </button>
                {isOpen && (
                  <div className="nav-group-body">
                    {g.gymPicker && gyms.length > 0 && (
                      <select
                        className="select gym-select side-label"
                        aria-label="Elegir gimnasio"
                        value={activeGym?.gymId ?? ''}
                        onChange={(e) => onSelectGym(gyms.find((x) => x.gymId === e.target.value) ?? null)}
                      >
                        {!activeGym && <option value="">Elige un gimnasio…</option>}
                        {gyms.map((x) => (
                          <option key={x.gymId} value={x.gymId}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {g.items.map((it) => {
                      const disabled = it.needsGym && !activeGym;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          className={`nav-btn${section === it.id ? ' active' : ''}`}
                          aria-label={`Ir a ${it.label}`}
                          aria-current={section === it.id ? 'page' : undefined}
                          disabled={disabled}
                          title={disabled ? 'Elige un gimnasio primero' : it.label}
                          onClick={() => onSelectSection(it.id)}
                        >
                          <Icon name={it.icon} />
                          <span className="side-label">{it.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {user.isPlatformAdmin && (
          <a className="nav-btn side-label" href={LIRCA_PANEL_URL} style={{ textDecoration: 'none', color: 'inherit' }}>
            ← Panel LIRCA
          </a>
        )}

        <div className="side-me side-label">
          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{user.name}</div>
          <div className="muted" style={{ fontSize: '0.78rem' }}>{roleText}</div>
          <div className="row-gap" style={{ gap: 6, marginTop: 8 }}>
            <select
              className="select"
              aria-label="Seleccionar tema claro u oscuro"
              value={theme}
              onChange={(e) => onChangeTheme(e.target.value as ThemePref)}
              style={{ flex: 1, padding: '6px 8px', fontSize: '0.82rem' }}
            >
              <option value="system">Tema: Sistema</option>
              <option value="light">Tema: Claro</option>
              <option value="dark">Tema: Oscuro</option>
            </select>
            <button type="button" className="btn btn-sm" aria-label="Cerrar sesión" onClick={onSignOut}>
              Salir
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">{children}</main>
    </div>
  );
}
