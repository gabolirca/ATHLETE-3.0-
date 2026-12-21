import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformGym, PlatformMonth, PlatformOverview } from '../api/types';
import { BarChart, LineChart, SplitBar } from '../components/Charts';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const monthLabel = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;
const monthLong = (ym: string) => `${monthLabel(ym)} ${ym.slice(0, 4)}`;

// Paleta categórica validada (orden fijo) + gris neutro para "sin plan".
const PALETTE_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#a3aab5'];
const PALETTE_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#4b5563'];

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="card">
      <div className="muted">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="muted" style={{ fontSize: '0.82rem' }}>{hint}</div>}
    </div>
  );
}

type Props = { name: string; dark: boolean; onOpenGyms: () => void };

/** Inicio de LIRCA: qué está pasando en ATHLETE (sin Mundo Fit). */
export function PlatformHomePage({ name, dark, onOpenGyms }: Props) {
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [months, setMonths] = useState<PlatformMonth[]>([]);
  const [gyms, setGyms] = useState<PlatformGym[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.platformOverview(), api.platformTimeseries(12), api.platformListGyms()])
      .then(([o, m, g]) => {
        setOverview(o);
        setMonths(m);
        setGyms(g);
      })
      .catch((err) => setError(formatApiError(err)));
  }, []);

  if (error) return <div className="alert alert-err">{error}</div>;
  if (!overview) return <div className="card">Cargando resumen…</div>;

  const year = overview.today.slice(0, 4);
  const thisYear = months.filter((m) => m.month.startsWith(year));
  const gymsThisYear = thisYear.reduce((n, m) => n + m.newGyms, 0);
  const trainedAvg = months.length ? Math.round(months.reduce((n, m) => n + m.trainedUsers, 0) / months.length) : 0;
  const newAvg = months.length ? Math.round(months.reduce((n, m) => n + m.newUsers, 0) / months.length) : 0;
  const pal = dark ? PALETTE_DARK : PALETTE_LIGHT;
  const c = overview.current;
  const pending = gyms.filter((g) => (g.pendingRequests ?? 0) > 0);
  const inGrace = gyms.filter((g) => (g.graceMembers ?? 0) > 0);
  const today = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Mexico_City' }).format(new Date());

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Hola{name ? `, ${name.split(' ')[0]}` : ''}</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>{today.charAt(0).toUpperCase() + today.slice(1)} · resumen de ATHLETE</p>
        </div>
      </div>

      <div className="grid-stats">
        <Stat label="Cuentas ATHLETE" value={overview.users.total} hint={`${overview.users.newMonth} nuevas en 30 días`} />
        <Stat label="Vigentes" value={c.total} hint="Por gimnasio o con pago al corriente" />
        <Stat label="Activos en 7 días" value={overview.users.activeWeek} hint={`Hoy: ${overview.users.activeDay} · 30 días: ${overview.users.activeMonth}`} />
        <Stat label="Gimnasios asociados" value={overview.gyms.total} hint={`${gymsThisYear} dados de alta en ${year}`} />
      </div>

      <div className="charts-grid">
        <section className="card chart-card">
          <h2>Usuarios nuevos por mes</h2>
          <p className="sub">Últimos 12 meses · promedio {newAvg} al mes</p>
          <BarChart
            ariaLabel="Usuarios nuevos por mes"
            data={months.map((m) => ({ label: monthLabel(m.month), value: m.newUsers, tip: `${monthLong(m.month)}: ${m.newUsers} nuevos` }))}
          />
        </section>
        <section className="card chart-card">
          <h2>Usuarios que entrenaron por mes</h2>
          <p className="sub">Personas distintas con al menos un entrenamiento · promedio {trainedAvg} al mes</p>
          <LineChart
            ariaLabel="Usuarios que entrenaron por mes"
            data={months.map((m) => ({ label: monthLabel(m.month), value: m.trainedUsers, tip: `${monthLong(m.month)}: ${m.trainedUsers} entrenaron · ${m.sessions} sesiones` }))}
          />
        </section>
        <section className="card chart-card">
          <h2>Gimnasios dados de alta en {year}</h2>
          <p className="sub">{gymsThisYear} en el año · {overview.gyms.active} activos</p>
          <BarChart
            ariaLabel={`Gimnasios dados de alta por mes en ${year}`}
            data={thisYear.map((m) => ({ label: monthLabel(m.month), value: m.newGyms, tip: `${monthLong(m.month)}: ${m.newGyms} gimnasios` }))}
          />
        </section>
        <section className="card chart-card">
          <h2>Vigentes y planes</h2>
          <p className="sub">De {overview.users.total} cuentas ATHLETE, {c.total} están vigentes</p>
          <SplitBar
            parts={[
              { label: 'Por gimnasio', value: c.byGym, color: pal[0]! },
              { label: 'Pago individual', value: c.paid, color: pal[1]! },
              { label: 'Prueba', value: c.trial, color: pal[2]! },
              { label: 'Cortesía', value: c.courtesy, color: pal[3]! },
              { label: 'Sin plan', value: c.noPlan, color: pal[4]! },
            ]}
          />
          <p className="muted" style={{ margin: '12px 0 0', fontSize: '0.84rem' }}>
            Entrenaron esta semana: <strong>{overview.trained.week}</strong> · en 30 días: <strong>{overview.trained.month}</strong>
          </p>
        </section>
      </div>

      <section className="card">
        <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Pendientes</h2>
          <button type="button" className="btn btn-sm" onClick={onOpenGyms}>Ver gimnasios</button>
        </div>
        {pending.length === 0 && inGrace.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Todo al día: no hay solicitudes ni socios en gracia en los gimnasios asociados.</p>
        ) : (
          <div className="todo-list">
            {pending.map((g) => (
              <div key={`p-${g.gymId}`} className="todo-item">
                <span><strong>{g.name}</strong> tiene {g.pendingRequests} solicitud(es) de socios sin atender</span>
                <span className="badge badge-warn">Solicitudes</span>
              </div>
            ))}
            {inGrace.map((g) => (
              <div key={`g-${g.gymId}`} className="todo-item">
                <span><strong>{g.name}</strong>: {g.graceMembers} socio(s) en días de gracia</span>
                <span className="badge">En gracia</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
