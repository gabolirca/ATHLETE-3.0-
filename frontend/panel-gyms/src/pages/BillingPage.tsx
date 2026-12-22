import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformBilling } from '../api/types';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Cuántos socios se le cobran a cada gimnasio este mes: los que siguen pagando, no todos los que alguna vez entraron. */
export function BillingPage() {
  const [data, setData] = useState<PlatformBilling | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.platformBilling().then(setData).catch((err) => setError(formatApiError(err)));
  }, []);

  if (error) return <div className="alert alert-err">{error}</div>;
  if (!data) return <div className="card">Cargando…</div>;

  const month = `${MONTHS[Number(data.month.slice(5, 7)) - 1] ?? ''} ${data.month.slice(0, 4)}`;
  const sum = (k: 'billable' | 'payingNow' | 'grace' | 'payingNoApp' | 'exitsMonth' | 'members') => data.gyms.reduce((n, g) => n + g[k], 0);

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Cobro por gimnasio</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {month.charAt(0).toUpperCase() + month.slice(1)}. Se cobra por socio con membresía vigente en el mes; quien dejó de pagar
            o fue dado de baja ya no cuenta, aunque siga teniendo cuenta.
          </p>
        </div>
      </div>

      <div className="grid-stats">
        <div className="card">
          <div className="muted">A cobrar este mes</div>
          <div className="stat-value">{sum('billable')}</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>Socios vigentes en algún día del mes</div>
        </div>
        <div className="card">
          <div className="muted">Pagando hoy</div>
          <div className="stat-value">{sum('payingNow')}</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>En gracia: {sum('grace')}</div>
        </div>
        <div className="card">
          <div className="muted">Pagan sin usar la app</div>
          <div className="stat-value">{sum('payingNoApp')}</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>No la han abierto este mes</div>
        </div>
        <div className="card">
          <div className="muted">Bajas del mes</div>
          <div className="stat-value">{sum('exitsMonth')}</div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>Para invitar a ATHLETE</div>
        </div>
      </div>

      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Gimnasio</th>
                <th>A cobrar</th>
                <th>Pagando hoy</th>
                <th>En gracia</th>
                <th>Pagan sin usar la app</th>
                <th>Bajas del mes</th>
                <th>Registrados</th>
              </tr>
            </thead>
            <tbody>
              {data.gyms.map((g) => (
                <tr key={g.gymId}>
                  <td>
                    <strong>{g.gymName}</strong> {g.ownApp && <span className="badge">App propia</span>}
                  </td>
                  <td><strong>{g.billable}</strong></td>
                  <td>{g.payingNow}</td>
                  <td>{g.grace}</td>
                  <td>{g.payingNoApp}</td>
                  <td>{g.exitsMonth}</td>
                  <td className="muted">{g.members}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
