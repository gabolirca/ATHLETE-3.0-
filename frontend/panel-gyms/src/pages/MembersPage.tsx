import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { Branch, MemberRow, MemberStatus, PendingRequest, Plan } from '../api/types';

type Props = {
  gymId: string;
  branches: Branch[];
  plans: Plan[];
};

function todayLocalIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
}

/** Suma meses a partir de `fromIso` (o de hoy). Al renovar a tiempo, se suma sobre la fecha que ya tenía. */
function addMonthsIso(months: number, fromIso?: string | null): string {
  const today = todayLocalIso();
  const base = fromIso && fromIso > today ? fromIso : today;
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

const STATUS_BADGE: Record<MemberStatus, { label: string; cls: string }> = {
  active: { label: 'Activo', cls: 'badge-ok' },
  expiring: { label: 'Por vencer', cls: 'badge-warn' },
  grace: { label: 'En gracia', cls: 'badge-warn' },
  expired: { label: 'Vencido', cls: 'badge-danger' },
};

export function MembersPage({ gymId, branches, plans }: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MemberStatus | 'all'>('all');
  const [pending, setPending] = useState<PendingRequest[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Formulario rápido de alta / aprobación (3-4 toques)
  const [editing, setEditing] = useState<{
    userId?: string;
    name: string;
    email: string;
    branchSlug: string;
    planSlug: string;
    validUntil: string;
  } | null>(null);

  async function reload(q = query, f = filter) {
    try {
      const [reqs, list] = await Promise.all([
        api.staffPendingRequests(gymId),
        api.staffListMembers(gymId, q, f),
      ]);
      setPending(reqs);
      setMembers(list);
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  useEffect(() => {
    void reload('', 'all');
  }, [gymId]);

  function openNewMember(prefill?: { userId?: string; name: string; email: string }) {
    const defaultBranch = branches[0]?.slug ?? '';
    const defaultPlan = plans[0];
    setEditing({
      userId: prefill?.userId,
      name: prefill?.name ?? '',
      email: prefill?.email ?? '',
      branchSlug: defaultBranch,
      planSlug: defaultPlan?.slug ?? '',
      validUntil: addMonthsIso(defaultPlan?.durationMonths ?? 1),
    });
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setNotice(null);
    try {
      const saved = await api.staffSetMember(gymId, editing);
      setEditing(null);
      setNotice(`Membresía guardada para ${saved.name}.`);
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleRenew(m: MemberRow) {
    const plan = plans.find((p) => p.slug === m.planSlug) ?? plans[0];
    if (!plan) return;
    setError(null);
    try {
      await api.staffSetMember(gymId, {
        userId: m.userId,
        name: m.name,
        email: m.email,
        branchSlug: m.branchSlug ?? branches[0]?.slug ?? '',
        planSlug: plan.slug,
        validUntil: addMonthsIso(plan.durationMonths, m.validUntil),
      });
      setNotice(`Renovación aplicada a ${m.name}.`);
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleReject(req: PendingRequest) {
    setError(null);
    try {
      await api.staffRejectRequest(gymId, req.userId);
      setNotice(`Se rechazó la solicitud de ${req.name}.`);
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleEndMember(m: MemberRow) {
    if (typeof window !== 'undefined' && !api.isMock && !window.confirm(`¿Dar de baja a ${m.name}? Pierde el acceso del gimnasio.`)) return;
    setError(null);
    try {
      await api.staffEndMember(gymId, m.userId);
      setNotice(`Se dio de baja a ${m.name}.`);
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Socios</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Solicitudes de «mi gym está asociado», altas, renovaciones y bajas.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          aria-label="Dar de alta nuevo socio"
          onClick={() => openNewMember()}
        >
          + Alta de socio
        </button>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      {pending.length > 0 && (
        <section className="card" aria-label="Solicitudes pendientes">
          <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>
            Solicitudes pendientes ({pending.length})
          </h2>
          <div className="stack" style={{ gap: 10 }}>
            {pending.map((req) => (
              <div
                key={req.requestId}
                className="row-gap"
                style={{
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{req.name}</div>
                  <div className="muted" style={{ fontSize: '0.84rem' }}>
                    {req.email} {req.note ? `· "${req.note}"` : ''}
                  </div>
                </div>
                <div className="row-gap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Rechazar solicitud de ${req.name}`}
                    onClick={() => void handleReject(req)}
                  >
                    Rechazar
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    aria-label={`Dar de alta a ${req.name}`}
                    onClick={() => openNewMember({ userId: req.userId, name: req.name, email: req.email })}
                  >
                    Asignar sede y plan
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {editing && (
        <section className="card" aria-label="Formulario de alta o edición de socio">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            {editing.userId ? `Alta / membresía de ${editing.name}` : 'Nuevo socio'}
          </h2>
          {!editing.userId && !api.isMock && (
            <p className="muted" style={{ margin: '0 0 12px' }}>
              La persona debe tener cuenta: que descargue la app y entre una vez con su correo. Después la das de alta aquí.
            </p>
          )}
          <form onSubmit={handleSaveMember} className="grid-2">
            <div className="field">
              <label htmlFor="mem-name">Nombre completo</label>
              <input
                id="mem-name"
                className="input"
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="mem-email">Correo electrónico</label>
              <input
                id="mem-email"
                className="input"
                type="email"
                required
                value={editing.email}
                onChange={(e) => setEditing({ ...editing, email: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="mem-branch">Sede</label>
              <select
                id="mem-branch"
                className="select"
                value={editing.branchSlug}
                onChange={(e) => setEditing({ ...editing, branchSlug: e.target.value })}
              >
                {branches.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mem-plan">Membresía</label>
              <select
                id="mem-plan"
                className="select"
                value={editing.planSlug}
                onChange={(e) => {
                  const p = plans.find((x) => x.slug === e.target.value);
                  setEditing({
                    ...editing,
                    planSlug: e.target.value,
                    validUntil: p ? addMonthsIso(p.durationMonths) : editing.validUntil,
                  });
                }}
              >
                {plans.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name} (${p.priceMxn})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mem-until">Vigencia</label>
              <input
                id="mem-until"
                className="input"
                type="date"
                required
                value={editing.validUntil}
                onChange={(e) => setEditing({ ...editing, validUntil: e.target.value })}
              />
            </div>
            <div className="row-gap" style={{ alignItems: 'flex-end', paddingBottom: 12 }}>
              <button type="submit" className="btn btn-primary" aria-label="Guardar membresía del socio">
                Guardar socio
              </button>
              <button
                type="button"
                className="btn"
                aria-label="Cancelar edición de socio"
                onClick={() => setEditing(null)}
              >
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="card">
        <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <input
            className="input"
            style={{ maxWidth: 320 }}
            aria-label="Buscar socio por nombre o correo"
            placeholder="Buscar por nombre o correo…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              void reload(e.target.value, filter);
            }}
          />
          <div className="row-gap" style={{ gap: 6 }}>
            {(['all', 'active', 'expiring', 'grace', 'expired'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn-sm${filter === f ? ' btn-primary' : ''}`}
                aria-label={`Filtrar socios por ${f === 'all' ? 'todos' : f}`}
                onClick={() => {
                  setFilter(f);
                  void reload(query, f);
                }}
              >
                {f === 'all'
                  ? 'Todos'
                  : f === 'active'
                    ? 'Activos'
                    : f === 'expiring'
                      ? 'Por vencer'
                      : f === 'grace'
                        ? 'En gracia'
                        : 'Vencidos'}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Socio</th>
                <th>Sede</th>
                <th>Membresía</th>
                <th>Vigencia</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const st = STATUS_BADGE[m.status];
                return (
                  <tr key={m.userId}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{m.name}</div>
                      <div className="muted" style={{ fontSize: '0.8rem' }}>
                        {m.email}
                      </div>
                    </td>
                    <td>{m.branchName ?? '—'}</td>
                    <td>
                      {m.planName ?? '—'}
                      {m.appFull && (
                        <span className="badge" style={{ marginLeft: 6 }}>
                          ATHLETE Pro
                        </span>
                      )}
                    </td>
                    <td>{m.validUntil ?? '—'}</td>
                    <td>
                      <span className={`badge ${st.cls}`}>
                        {st.label}
                        {m.status === 'grace' && m.graceDaysLeft !== null ? ` (${m.graceDaysLeft} d)` : ''}
                      </span>
                    </td>
                    <td>
                      <div className="row-gap" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label={`Renovar membresía de ${m.name}`}
                          onClick={() => void handleRenew(m)}
                        >
                          Renovar
                        </button>
                        {m.active && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            aria-label={`Dar de baja a ${m.name}`}
                            onClick={() => void handleEndMember(m)}
                          >
                            Baja
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {members.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No hay socios que coincidan con el filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
