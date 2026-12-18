import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformGym } from '../api/types';

type Props = {
  onGymCreated?: () => Promise<void>;
};

export function LircaAdminPage({ onGymCreated }: Props) {
  const [gyms, setGyms] = useState<PlatformGym[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [graceDays, setGraceDays] = useState(5);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    try {
      setGyms(await api.platformListGyms());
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
    try {
      const cleanSlug =
        slug.trim() || name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const created = await api.platformCreateGym({
        name,
        slug: cleanSlug,
        ownerEmail,
        ownerName,
        graceDays,
      });
      setName('');
      setSlug('');
      setOwnerName('');
      setOwnerEmail('');
      setNotice(`Gimnasio "${created.name}" creado con dueño ${created.ownerEmail}.`);
      await reload();
      if (onGymCreated) await onGymCreated();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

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
            <h1 style={{ margin: 0, fontSize: '1.45rem' }}>LIRCA · Administración de plataforma</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Alta de nuevos gimnasios asociados con su dueño.
            </p>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      <div className="grid-2">
        <form onSubmit={handleCreate} className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Dar de alta un gimnasio</h2>
          <div className="field">
            <label htmlFor="lg-name">Nombre del gimnasio</label>
            <input
              id="lg-name"
              className="input"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Iron House"
            />
          </div>
          <div className="field">
            <label htmlFor="lg-slug">Identificador (slug)</label>
            <input
              id="lg-slug"
              className="input"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="iron-house"
            />
          </div>
          <div className="field">
            <label htmlFor="lg-oname">Nombre del dueño</label>
            <input
              id="lg-oname"
              className="input"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="lg-oemail">Correo del dueño</label>
            <input
              id="lg-oemail"
              className="input"
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="lg-grace">Días de gracia iniciales</label>
            <input
              id="lg-grace"
              className="input"
              type="number"
              min={0}
              max={30}
              value={graceDays}
              onChange={(e) => setGraceDays(Number(e.target.value))}
            />
          </div>
          <button type="submit" className="btn btn-primary" aria-label="Crear gimnasio en plataforma">
            Crear gimnasio
          </button>
        </form>

        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            Gimnasios activos ({gyms.length})
          </h2>
          <div className="stack" style={{ gap: 10 }}>
            {gyms.map((g) => (
              <div key={g.gymId} className="alert">
                <div className="row-gap" style={{ justifyContent: 'space-between' }}>
                  <strong>{g.name}</strong>
                  <span className="badge">{g.activeMembers} socios</span>
                </div>
                <div className="muted" style={{ fontSize: '0.82rem', marginTop: 4 }}>
                  Dueño: {g.ownerName} ({g.ownerEmail}) · {g.branchesCount} sede(s) · Gracia: {g.graceDays}d
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
