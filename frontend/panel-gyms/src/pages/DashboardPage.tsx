import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PanelStats } from '../api/types';

type Props = { gymId: string };

const HOUR_LABELS = ['06h', '08h', '10h', '12h', '14h', '16h', '18h', '19h', '20h', '21h', '22h', '23h'];

export function DashboardPage({ gymId }: Props) {
  const [stats, setStats] = useState<PanelStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    api
      .panelStats(gymId)
      .then((res) => {
        if (alive) setStats(res);
      })
      .catch((err) => {
        if (alive) setError(formatApiError(err));
      });
    return () => {
      alive = false;
    };
  }, [gymId]);

  if (error) return <div className="alert alert-err">{error}</div>;
  if (!stats) return <div className="card">Cargando estadísticas…</div>;

  const maxHour = Math.max(1, ...stats.peakHours);

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Inicio</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Resumen numérico del gimnasio. Cada acción vive en su sección.
          </p>
        </div>
      </div>

      <div className="grid-stats">
        <div className="card">
          <div className="muted">Sesiones de hoy</div>
          <div className="stat-value">{stats.sessionsToday}</div>
          <div className="muted">Ayer: {stats.sessionsYesterday}</div>
        </div>
        <div className="card">
          <div className="muted">Socios activos</div>
          <div className="stat-value">{stats.activeMembers}</div>
          <div className="muted">Con acceso vigente</div>
        </div>
        <div className="card">
          <div className="muted">Por vencer</div>
          <div className="stat-value">{stats.expiringMembers}</div>
          <div className="muted">Próximos 5 días</div>
        </div>
        <div className="card">
          <div className="muted">En gracia</div>
          <div className="stat-value">{stats.graceMembers}</div>
          <div className="muted">Vencidos: {stats.expiredMembers}</div>
        </div>
      </div>

      <section className="card" aria-label="Horas pico del gimnasio">
        <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>Horas pico</h2>
        <p className="muted" style={{ margin: 0 }}>
          Distribución de asistencias registradas por bloque horario.
        </p>
        <div className="bars">
          {stats.peakHours.map((val, idx) => (
            <div key={HOUR_LABELS[idx] ?? idx} className="bar-col">
              <span className="muted" style={{ fontSize: '0.72rem' }}>
                {val}
              </span>
              <div
                className="bar-fill"
                style={{ height: `${Math.max(6, Math.round((val / maxHour) * 100))}%` }}
                title={`${HOUR_LABELS[idx] ?? `${idx}h`}: ${val} sesiones`}
              />
              <span className="muted" style={{ fontSize: '0.72rem' }}>
                {HOUR_LABELS[idx] ?? `${idx}h`}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
