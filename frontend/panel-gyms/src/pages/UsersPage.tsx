import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformUser } from '../api/types';
import { ago, GymFilter } from './GymFilter';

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
  const [rows, setRows] = useState<PlatformUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api
        .platformUsers(gymId, query, filter)
        .then((r) => alive && setRows(r))
        .catch((err) => alive && setError(formatApiError(err)));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [gymId, filter, query]);

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Usuarios</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Quién usa ATHLETE, con qué gimnasio está y cuándo abrió la app por última vez.</p>
        </div>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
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
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.userId}>
                    <td>
                      <strong>{u.name}</strong>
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
