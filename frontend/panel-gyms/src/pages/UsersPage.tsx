import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformUser } from '../api/types';
import { ago, GymFilter } from './GymFilter';
import { UserDetail } from './UserDetail';
import { useCached } from '../lib/useCached';

type Filter = 'all' | 'paying' | 'unpaid' | 'athlete';
const FILTERS: Array<[Filter, string]> = [
  ['all', 'Todos'],
  ['paying', 'Pagando'],
  ['unpaid', 'Dejaron de pagar'],
  ['athlete', 'Solo ATHLETE'],
];
const STATE: Record<string, { label: string; cls: string }> = {
  active: { label: 'Vigente', cls: 'badge-ok' },
  grace: { label: 'En gracia', cls: 'badge-warn' },
  expired: { label: 'Dejó de pagar', cls: 'badge-danger' },
};
const PLAN: Record<string, string> = { store_subscription: 'Pago individual', gym_membership: 'Por gimnasio', courtesy: 'Cortesía', trial: 'Prueba' };

/** Todas las personas, con su gimnasio y si siguen activas en la app. */
export function UsersPage() {
  const [gymId, setGymId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<PlatformUser | null>(null);
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  const cached = useCached(`users:${gymId ?? 'all'}:${filter}:${debounced.trim().toLowerCase()}`, () => api.platformUsers(gymId, debounced, filter), [gymId, filter, debounced]);
  const rows: PlatformUser[] | null = cached.data ?? null;
  const error = cached.error && !cached.data ? formatApiError(cached.error) : null;

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Usuarios</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Quién usa ATHLETE, con qué gimnasio está y cuándo abrió la app. Da clic en Editar para darle un plan o asignarlo a un gimnasio.</p>
        </div>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {selected && (
        <UserDetail
          user={rows?.find((r) => r.userId === selected.userId) ?? selected}
          onClose={() => setSelected(null)}
          onChanged={() => void cached.reload()}
        />
      )}
      <section className="card">
        <div className="row-gap" style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 12 }}>
          <div className="row-gap" style={{ flexWrap: 'wrap' }}>
            <GymFilter value={gymId} onChange={setGymId} />
            <input className="input" style={{ maxWidth: 240 }} aria-label="Buscar usuario" placeholder="Buscar por nombre o correo…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="row-gap" style={{ gap: 6, flexWrap: 'wrap' }}>
            {FILTERS.map(([k, label]) => (
              <button key={k} type="button" className={`btn btn-sm${filter === k ? ' btn-primary' : ''}`} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {!rows ? (
          <p className="muted">Cargando…</p>
        ) : rows.length === 0 ? (
          <p className="muted">No hay usuarios con ese filtro.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Persona</th>
                  <th>Gimnasio</th>
                  <th>Plan ATHLETE</th>
                  <th>Abrió la app</th>
                  <th>Último entreno</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.userId}>
                    <td>
                      <button type="button" className="link-btn" onClick={() => setSelected(u)} aria-label={`Ver o editar a ${u.name}`}>
                        <strong>{u.name}</strong>
                      </button>
                      <div className="muted" style={{ fontSize: '0.8rem' }}>{u.email}</div>
                    </td>
                    <td>
                      {u.gyms.length === 0 ? (
                        <span className="muted">Solo ATHLETE</span>
                      ) : (
                        u.gyms.map((g) => (
                          <div key={g.gymId} className="row-gap" style={{ gap: 6 }}>
                            <span>{g.gymName}</span>
                            <span className={`badge ${STATE[g.state]?.cls ?? ''}`}>{STATE[g.state]?.label ?? g.state}</span>
                          </div>
                        ))
                      )}
                    </td>
                    <td>{u.plan ? PLAN[u.plan] ?? u.plan : <span className="muted">—</span>}</td>
                    <td>{ago(u.lastSeen)}</td>
                    <td>{ago(u.lastTrained)}</td>
                    <td><button type="button" className="btn btn-sm" onClick={() => { setSelected(u); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }}>Editar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows && rows.length >= 500 && <p className="muted" style={{ marginBottom: 0 }}>Se muestran los primeros 500. Usa el buscador o el filtro.</p>}
      </section>
    </div>
  );
}
