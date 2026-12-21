import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PanelStats } from '../api/types';

type Props = { gymId: string };

/** Etiqueta de la hora: la base manda 24 horas (0-23); el modo demo, 12 bloques. */
function hourLabel(idx: number, total: number): string {
  if (total === 24) return `${String(idx).padStart(2, '0')}h`;
  const demo = ['06h', '08h', '10h', '12h', '14h', '16h', '18h', '19h', '20h', '21h', '22h', '23h'];
  return demo[idx] ?? `${idx}h`;
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="card">
      <div className="muted">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="muted">{hint}</div>}
    </div>
  );
}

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

  // Con 24 horas se muestran solo las del horario del gym (5 a 23 h) para que se lea mejor.
  const hours = stats.peakHours.map((v, i) => ({ v, i })).filter(({ i }) => stats.peakHours.length !== 24 || i >= 5);
  const maxHour = Math.max(1, ...hours.map((h) => h.v));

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

      <h2 style={{ margin: '4px 0 0', fontSize: '1rem' }}>Membresías</h2>
      <div className="grid-stats">
        <Stat label="Socios activos" value={stats.activeMembers} hint={stats.totalMembers !== undefined ? `De ${stats.totalMembers} registrados` : 'Con acceso vigente'} />
        <Stat label="Por vencer" value={stats.expiringMembers} hint="Próximos 7 días" />
        <Stat label="En gracia" value={stats.graceMembers} hint="Vencieron, aún entran" />
        <Stat label="Vencidos" value={stats.expiredMembers} hint="Ya sin acceso" />
      </div>

      <h2 style={{ margin: '4px 0 0', fontSize: '1rem' }}>Uso de la app</h2>
      <div className="grid-stats">
        <Stat label="Sesiones de hoy" value={stats.sessionsToday} hint={`Ayer: ${stats.sessionsYesterday}`} />
        {stats.sessionsWeek !== undefined && (
          <Stat label="Sesiones en 7 días" value={stats.sessionsWeek} hint={`Semana anterior: ${stats.sessionsPrevWeek ?? 0}`} />
        )}
        {stats.trainedWeek !== undefined && (
          <Stat label="Entrenaron esta semana" value={stats.trainedWeek} hint="Personas distintas, 7 días" />
        )}
        {stats.trainedMonth !== undefined && (
          <Stat label="Entrenaron en 30 días" value={stats.trainedMonth} hint={stats.atRisk ? `${stats.atRisk} socios activos sin entrenar 2+ semanas` : 'Personas distintas'} />
        )}
      </div>

      <section className="card" aria-label="Horas pico del gimnasio">
        <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>Horas pico</h2>
        <p className="muted" style={{ margin: 0 }}>
          Entrenamientos registrados en la app por hora (últimos 28 días).
        </p>
        <div className="bars">
          {hours.map(({ v, i }) => (
            <div key={i} className="bar-col">
              <span className="muted" style={{ fontSize: '0.72rem' }}>
                {v}
              </span>
              <div
                className="bar-fill"
                style={{ height: `${Math.max(6, Math.round((v / maxHour) * 100))}%` }}
                title={`${hourLabel(i, stats.peakHours.length)}: ${v} sesiones`}
              />
              <span className="muted" style={{ fontSize: '0.72rem' }}>
                {hourLabel(i, stats.peakHours.length)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
