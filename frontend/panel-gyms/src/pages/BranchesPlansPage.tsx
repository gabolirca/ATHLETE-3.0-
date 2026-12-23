import React, { useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { Branch, GymInfo, Plan } from '../api/types';

type Props = {
  gym: GymInfo;
  onRefresh: () => Promise<void>;
};

export function BranchesPlansPage({ gym, onRefresh }: Props) {
  const [graceDays, setGraceDays] = useState(gym.graceDays);
  const [branchForm, setBranchForm] = useState<Branch>({
    slug: '',
    name: '',
    hours: {
      weekdays: { open: '06:00', close: '22:00' },
      saturday: { open: '07:00', close: '16:00' },
    },
  });
  const [planForm, setPlanForm] = useState<Plan>({
    slug: '',
    name: '',
    priceMxn: 590,
    durationMonths: 1,
    allBranches: false,
    branches: gym.branches[0] ? [gym.branches[0].slug] : [],
    includesAppFull: true,
    note: '',
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveGrace(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.ownerSetGraceDays(gym.gymId, graceDays);
      await onRefresh();
      setNotice(`Días de gracia actualizados a ${graceDays}.`);
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function saveBranch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const slug =
        branchForm.slug.trim() ||
        branchForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await api.ownerSaveBranch(gym.gymId, { ...branchForm, slug });
      await onRefresh();
      setBranchForm({
        slug: '',
        name: '',
        hours: {
          weekdays: { open: '06:00', close: '22:00' },
          saturday: { open: '07:00', close: '16:00' },
        },
      });
      setNotice('Sede guardada correctamente.');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const slug =
        planForm.slug.trim() ||
        planForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await api.ownerSavePlan(gym.gymId, { ...planForm, slug });
      await onRefresh();
      setPlanForm({
        slug: '',
        name: '',
        priceMxn: 590,
        durationMonths: 1,
        allBranches: false,
        branches: gym.branches[0] ? [gym.branches[0].slug] : [],
        includesAppFull: true,
        note: '',
      });
      setNotice('Membresía guardada correctamente.');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Sedes y membresías</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Horarios por sede, precios, versión completa de ATHLETE y días de gracia.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      <form onSubmit={saveGrace} className="card row-gap" style={{ justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontWeight: 700 }}>Días de gracia al vencer</div>
          <div className="muted">
            Durante estos días el socio recibe aviso antes de pasar al plan normal de ATHLETE.
          </div>
        </div>
        <div className="row-gap">
          <input
            type="number"
            min={0}
            max={30}
            className="input"
            style={{ width: 90 }}
            aria-label="Días de gracia del gimnasio"
            value={graceDays}
            onChange={(e) => setGraceDays(Number(e.target.value))}
          />
          <button type="submit" className="btn btn-primary" aria-label="Guardar días de gracia">
            Guardar días
          </button>
        </div>
      </form>

      <div className="grid-2">
        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Sedes ({gym.branches.length})</h2>
          <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
            {gym.branches.map((b) => (
              <div
                key={b.slug}
                className="row-gap"
                style={{
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{b.name}</div>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>
                    L-V {b.hours.weekdays?.open ?? '—'}–{b.hours.weekdays?.close ?? '—'} · Sáb{' '}
                    {b.hours.saturday?.open ?? '—'}–{b.hours.saturday?.close ?? '—'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Editar sede ${b.name}`}
                  onClick={() => setBranchForm(b)}
                >
                  Editar
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={saveBranch}>
            <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>
              {branchForm.slug ? `Editando ${branchForm.name}` : 'Nueva sede'}
            </h3>
            <div className="field">
              <label htmlFor="br-name">Nombre de la sede</label>
              <input
                id="br-name"
                className="input"
                required
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="br-open">Apertura L-V</label>
                <input
                  id="br-open"
                  className="input"
                  type="time"
                  value={branchForm.hours.weekdays?.open ?? '06:00'}
                  onChange={(e) =>
                    setBranchForm({
                      ...branchForm,
                      hours: {
                        ...branchForm.hours,
                        weekdays: {
                          open: e.target.value,
                          close: branchForm.hours.weekdays?.close ?? '22:00',
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="br-close">Cierre L-V</label>
                <input
                  id="br-close"
                  className="input"
                  type="time"
                  value={branchForm.hours.weekdays?.close ?? '22:00'}
                  onChange={(e) =>
                    setBranchForm({
                      ...branchForm,
                      hours: {
                        ...branchForm.hours,
                        weekdays: {
                          open: branchForm.hours.weekdays?.open ?? '06:00',
                          close: e.target.value,
                        },
                      },
                    })
                  }
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" aria-label="Guardar sede">
              Guardar sede
            </button>
          </form>
        </section>

        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Membresías ({gym.plans.length})</h2>
          <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
            {gym.plans.map((p) => (
              <div
                key={p.slug}
                className="row-gap"
                style={{
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {p.name} · ${p.priceMxn} MXN
                  </div>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>
                    {p.durationMonths} mes(es) · {p.allBranches ? 'Todas las sedes' : '1 sede'}
                    {p.includesAppFull ? ' · Incluye ATHLETE completa' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Editar membresía ${p.name}`}
                  onClick={() => setPlanForm(p)}
                >
                  Editar
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={savePlan}>
            <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>
              {planForm.slug ? `Editando ${planForm.name}` : 'Nueva membresía'}
            </h3>
            <div className="field">
              <label htmlFor="pl-name">Nombre del plan</label>
              <input
                id="pl-name"
                className="input"
                required
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="pl-price">Precio (MXN)</label>
                <input
                  id="pl-price"
                  className="input"
                  type="number"
                  min={0}
                  required
                  value={planForm.priceMxn}
                  onChange={(e) => setPlanForm({ ...planForm, priceMxn: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label htmlFor="pl-months">Duración (meses)</label>
                <input
                  id="pl-months"
                  className="input"
                  type="number"
                  min={1}
                  max={24}
                  required
                  value={planForm.durationMonths}
                  onChange={(e) => setPlanForm({ ...planForm, durationMonths: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="stack" style={{ gap: 8, marginBottom: 12 }}>
              <label className="row-gap" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={planForm.allBranches}
                  onChange={(e) => setPlanForm({ ...planForm, allBranches: e.target.checked })}
                />
                <span>Acceso a todas las sedes</span>
              </label>
              <label className="row-gap" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={planForm.includesAppFull}
                  onChange={(e) => setPlanForm({ ...planForm, includesAppFull: e.target.checked })}
                />
                <span>Incluye versión completa de ATHLETE en la app</span>
              </label>
            </div>
            <button type="submit" className="btn btn-primary" aria-label="Guardar membresía">
              Guardar membresía
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
