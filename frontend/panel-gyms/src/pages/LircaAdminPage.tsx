import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformGym, PlatformOverview } from '../api/types';

type Props = {
  onGymCreated?: () => Promise<void>;
};

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="card">
      <div className="muted">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="muted" style={{ fontSize: '0.82rem' }}>{hint}</div>}
    </div>
  );
}

export function LircaAdminPage({ onGymCreated }: Props) {
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [gyms, setGyms] = useState<PlatformGym[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [city, setCity] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [graceDays, setGraceDays] = useState(5);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    try {
      const [o, g] = await Promise.all([api.platformOverview(), api.platformListGyms()]);
      setOverview(o);
      setGyms(g);
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const cleanSlug =
        slug.trim() ||
        name
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      const created = await api.platformCreateGym({ name, slug: cleanSlug, ownerEmail, ownerName, graceDays, city });
      setName('');
      setSlug('');
      setCity('');
      setOwnerName('');
      setOwnerEmail('');
      setNotice(`Gimnasio "${created.name}" creado con dueño ${created.ownerEmail}.`);
      await reload();
      if (onGymCreated) await onGymCreated();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const u = overview?.users;

  return (
    <div className="stack">
      <div className="topbar">
        <div className="row-gap">
          <img
            src="./brand/lirca-logo.png"
            alt="Logotipo LIRCA"
            style={{ height: 40, width: 'auto', borderRadius: 8, background: '#0b1120', padding: 4 }}
          />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Plataforma ATHLETE</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Usuarios, vigentes y gimnasios asociados a ATHLETE. Mundo Fit se maneja en su propio panel.
            </p>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void reload()} aria-label="Actualizar números">
          Actualizar
        </button>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      {overview && u && (
        <>
          <h2 style={{ margin: '4px 0 0', fontSize: '1rem' }}>Usuarios de ATHLETE</h2>
          <div className="grid-stats">
            <Stat label="Cuentas" value={u.total} hint={`Nuevas: ${u.newWeek} esta semana · ${u.newMonth} en 30 días`} />
            <Stat label="Activos hoy" value={u.activeDay} hint="Abrieron la app en 24 h" />
            <Stat label="Activos en 7 días" value={u.activeWeek} hint={`En 30 días: ${u.activeMonth}`} />
            <Stat label="Entrenaron en 7 días" value={overview.trained.week} hint={`En 30 días: ${overview.trained.month}`} />
          </div>

          <h2 style={{ margin: '4px 0 0', fontSize: '1rem' }}>Vigentes</h2>
          <div className="grid-stats">
            <Stat label="Vigentes" value={overview.current.total} hint="Por gimnasio o con pago al corriente" />
            <Stat label="Por gimnasio" value={overview.current.byGym} hint="Mientras su gym no lo dé de baja" />
            <Stat label="Pago individual" value={overview.current.paid} hint="Suscripción al corriente" />
            <Stat
              label="Sin plan"
              value={overview.current.noPlan}
              hint={`Prueba ${overview.current.trial} · Cortesía ${overview.current.courtesy}`}
            />
          </div>
        </>
      )}

      <section className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
          Gimnasios asociados ({gyms.length})
        </h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Gimnasio</th>
                <th>Dueño</th>
                <th>Socios activos</th>
                <th>En gracia</th>
                <th>Vencidos</th>
                <th>Entrenaron 30 d</th>
                <th>Solicitudes</th>
                <th>Sedes</th>
              </tr>
            </thead>
            <tbody>
              {gyms.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted">Todavía no hay gimnasios asociados. Da de alta el primero abajo.</td>
                </tr>
              )}
              {gyms.map((g) => (
                <tr key={g.gymId}>
                  <td>
                    <strong>{g.name}</strong>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>
                      {g.city ?? '—'} · gracia {g.graceDays} d{g.status && g.status !== 'active' ? ` · ${g.status}` : ''}
                    </div>
                  </td>
                  <td>
                    {g.ownerName}
                    <div className="muted" style={{ fontSize: '0.78rem' }}>{g.ownerEmail}</div>
                  </td>
                  <td>{g.activeMembers}{g.totalMembers !== undefined ? <span className="muted"> / {g.totalMembers}</span> : null}</td>
                  <td>{g.graceMembers ?? '—'}</td>
                  <td>{g.expiredMembers ?? '—'}</td>
                  <td>{g.trainedMonth ?? '—'}</td>
                  <td>{g.pendingRequests ?? '—'}</td>
                  <td>{g.branchesCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <form onSubmit={handleCreate} className="card">
        <h2 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>Dar de alta un gimnasio</h2>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          El dueño debe haber entrado una vez en la app con su correo. Queda como dueño y desde aquí configura sedes,
          membresías y equipo.
        </p>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="lg-name">Nombre del gimnasio</label>
            <input id="lg-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Iron House" />
          </div>
          <div className="field">
            <label htmlFor="lg-slug">Identificador (opcional)</label>
            <input id="lg-slug" className="input" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="iron-house" />
          </div>
          <div className="field">
            <label htmlFor="lg-city">Ciudad</label>
            <input id="lg-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Tulancingo" />
          </div>
          <div className="field">
            <label htmlFor="lg-grace">Días de gracia</label>
            <input id="lg-grace" className="input" type="number" min={0} max={30} value={graceDays} onChange={(e) => setGraceDays(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="lg-oname">Nombre del dueño</label>
            <input id="lg-oname" className="input" required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="lg-oemail">Correo del dueño</label>
            <input id="lg-oemail" className="input" type="email" required value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />
          </div>
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy} aria-label="Crear gimnasio en plataforma">
          {busy ? 'Creando…' : 'Crear gimnasio'}
        </button>
      </form>
    </div>
  );
}
