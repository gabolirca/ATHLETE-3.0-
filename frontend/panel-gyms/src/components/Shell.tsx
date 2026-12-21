import React from 'react';
import type { MyGym, Role, SessionUser } from '../api/types';
import { isDarkTheme, type ThemePref } from '../theme';

export type NavSection =
  | 'inicio'
  | 'socios'
  | 'sedes'
  | 'equipo'
  | 'coach'
  | 'nutriologo'
  | 'marca'
  | 'biblioteca'
  | 'lirca';

type NavItem = {
  id: NavSection;
  label: string;
  roles?: Role[];
  platformOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { id: 'inicio', label: 'Inicio', roles: ['owner', 'staff'] },
  { id: 'socios', label: 'Socios', roles: ['owner', 'staff'] },
  { id: 'sedes', label: 'Sedes y membresías', roles: ['owner'] },
  { id: 'equipo', label: 'Equipo', roles: ['owner'] },
  { id: 'coach', label: 'Coach', roles: ['owner', 'coach'] },
  { id: 'nutriologo', label: 'Nutriólogo', roles: ['nutritionist'] },
  { id: 'marca', label: 'Marca del gym', roles: ['owner'] },
  { id: 'biblioteca', label: 'Biblioteca ATHLETE' },
  { id: 'lirca', label: 'Plataforma ATHLETE', platformOnly: true },
];

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Dueño',
  staff: 'Recepción',
  coach: 'Coach',
  nutritionist: 'Nutriólogo',
  admin: 'LIRCA',
};

type Props = {
  user: SessionUser;
  /** null = vista de plataforma (solo LIRCA), sin gimnasio elegido. */
  activeGym: MyGym | null;
  gymsCount: number;
  section: NavSection;
  onSelectSection: (s: NavSection) => void;
  onSwitchGym: () => void;
  theme: ThemePref;
  onChangeTheme: (t: ThemePref) => void;
  onSignOut: () => void;
  children: React.ReactNode;
};

export function Shell({
  user,
  activeGym,
  gymsCount,
  section,
  onSelectSection,
  onSwitchGym,
  theme,
  onChangeTheme,
  onSignOut,
  children,
}: Props) {
  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.platformOnly) return user.isPlatformAdmin;
    if (!activeGym) return false;
    if (!item.roles) return true;
    // LIRCA (admin de plataforma) ve lo mismo que el dueño en cualquier gimnasio.
    const roles: Role[] = activeGym.roles.includes('admin') ? [...activeGym.roles, 'owner', 'staff'] : activeGym.roles;
    return item.roles.some((r) => roles.includes(r));
  });
  const canSwitch = gymsCount > 1 || (user.isPlatformAdmin && gymsCount > 0);

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegación principal">
        {/* El panel es de ATHLETE: siempre su logo al centro y sus colores, sea cual sea el gimnasio. */}
        <div className="brand-row" style={{ justifyContent: 'center' }}>
          <img
            src={isDarkTheme(theme) ? './brand/lockup.png' : './brand/lockup-light.png'}
            alt="ATHLETE"
            className="brand-logo"
          />
        </div>

        <div className="gym-chip">
          {activeGym?.brand.logoUrl && <img src={activeGym.brand.logoUrl} alt={`Logo de ${activeGym.name}`} />}
          <div style={{ minWidth: 0, flex: 1, textAlign: activeGym?.brand.logoUrl ? 'left' : 'center' }}>
            <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{activeGym ? activeGym.name : 'Plataforma ATHLETE'}</div>
            <div className="muted" style={{ fontSize: '0.78rem' }}>
              {activeGym ? 'Gimnasio asociado' : 'Administración LIRCA'}
            </div>
          </div>
        </div>

        {canSwitch && (
          <button type="button" className="btn btn-sm" aria-label="Cambiar de gym" onClick={onSwitchGym}>
            {activeGym ? 'Cambiar de gimnasio' : 'Elegir gimnasio'}
          </button>
        )}

        <nav className="nav-list">
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn${section === item.id ? ' active' : ''}`}
              aria-label={`Ir a ${item.label}`}
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => onSelectSection(item.id)}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="stack" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <div className="muted" style={{ fontSize: '0.8rem' }}>
            {user.name}{activeGym ? ` · ${activeGym.roles.map((r) => ROLE_LABEL[r]).join(', ')}` : ''}
          </div>
          <div className="row-gap" style={{ gap: 6 }}>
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
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Cerrar sesión"
              onClick={onSignOut}
            >
              Salir
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">{children}</main>
    </div>
  );
}
