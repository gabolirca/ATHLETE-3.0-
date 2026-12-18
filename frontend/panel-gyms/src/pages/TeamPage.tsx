import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { Branch, EditableRole, TeamRow } from '../api/types';
import { ROLE_LABEL } from '../components/Shell';

type Props = {
  gymId: string;
  branches: Branch[];
};

const EDITABLE_ROLES: Array<{ id: EditableRole; label: string }> = [
  { id: 'staff', label: 'Recepción' },
  { id: 'coach', label: 'Coach' },
  { id: 'nutritionist', label: 'Nutriólogo' },
];

export function TeamPage({ gymId, branches }: Props) {
  const [team, setTeam] = useState<TeamRow[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [roles, setRoles] = useState<EditableRole[]>(['staff']);
  const [allBranches, setAllBranches] = useState(true);
  const [branchSlugs, setBranchSlugs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload() {
    try {
      setTeam(await api.staffListTeam(gymId));
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  useEffect(() => {
    void reload();
  }, [gymId]);

  function toggleRole(r: EditableRole) {
    setRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  }

  function toggleBranch(slug: string) {
    setBranchSlugs((prev) => (prev.includes(slug) ? prev.filter((x) => x !== slug) : [...prev, slug]));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.staffSetRoles(gymId, { email, name, roles, allBranches, branchSlugs });
      setEmail('');
      setName('');
      setNotice('Integrante del equipo actualizado.');
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Equipo</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Agrega recepción, coach o nutriólogo por sede o para todas las sedes.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      <div className="grid-2">
        <form onSubmit={handleSave} className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Agregar o editar integrante</h2>
          <div className="field">
            <label htmlFor="tm-email">Correo electrónico</label>
            <input
              id="tm-email"
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="persona@gym.mx"
            />
          </div>
          <div className="field">
            <label htmlFor="tm-name">Nombre</label>
            <input
              id="tm-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre completo"
            />
          </div>
          <div className="field">
            <label>Roles</label>
            <div className="row-gap">
              {EDITABLE_ROLES.map((r) => (
                <label key={r.id} className="row-gap" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={roles.includes(r.id)}
                    onChange={() => toggleRole(r.id)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Alcance de sedes</label>
            <label className="row-gap" style={{ cursor: 'pointer', marginBottom: 6 }}>
              <input
                type="checkbox"
                checked={allBranches}
                onChange={(e) => setAllBranches(e.target.checked)}
              />
              <span>Todas las sedes</span>
            </label>
            {!allBranches && (
              <div className="row-gap">
                {branches.map((b) => (
                  <label key={b.slug} className="row-gap" style={{ cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={branchSlugs.includes(b.slug)}
                      onChange={() => toggleBranch(b.slug)}
                    />
                    <span>{b.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="btn btn-primary" aria-label="Guardar integrante del equipo">
            Guardar en equipo
          </button>
        </form>

        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Integrantes ({team.length})</h2>
          <div className="stack" style={{ gap: 10 }}>
            {team.map((t) => (
              <div
                key={t.userId}
                className="row-gap"
                style={{
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{t.name}</div>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {t.email} · {t.allBranches ? 'Todas las sedes' : t.branchSlugs.join(', ') || 'Sin sede'}
                  </div>
                </div>
                <div className="row-gap" style={{ gap: 6 }}>
                  {t.roles.map((r) => (
                    <span key={r} className="badge">
                      {ROLE_LABEL[r]}
                    </span>
                  ))}
                  {!t.owner && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Editar permisos de ${t.name}`}
                      onClick={() => {
                        setEmail(t.email);
                        setName(t.name);
                        setRoles(t.roles.filter((r): r is EditableRole => r !== 'owner' && r !== 'admin'));
                        setAllBranches(t.allBranches);
                        setBranchSlugs(t.branchSlugs);
                      }}
                    >
                      Editar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
