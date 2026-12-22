import React, { useEffect, useMemo, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { PlatformExit } from '../api/types';
import { ago, GymFilter } from './GymFilter';
import { useCached } from '../lib/useCached';

function canInvite(e: PlatformExit): boolean {
  return !e.optedOut && !e.hasAthletePlan;
}

/** Bajas de los gimnasios: invitar a seguir en ATHLETE con un plan individual. */
export function ExitsPage() {
  const [gymId, setGymId] = useState<string | null>(null);
  const cached = useCached(`exits:${gymId ?? 'all'}`, () => api.platformExits(gymId), [gymId]);
  const rows: PlatformExit[] | null = cached.data ?? null;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = cached.reload;
  useEffect(() => {
    setPicked(new Set());
  }, [gymId]);
  useEffect(() => {
    if (cached.error && !cached.data) setError(formatApiError(cached.error));
  }, [cached.error, cached.data]);

  const pending = useMemo(() => (rows ?? []).filter((e) => canInvite(e) && !e.invitedAt), [rows]);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function invite(ids: string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return;
    if (!api.isMock && !window.confirm(`¿Mandar la invitación de ATHLETE a ${unique.length} persona(s)?`)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await api.platformInvite(unique);
      setNotice(
        `Invitación enviada a ${r.enviados} persona(s).` +
          (r.omitidos ? ` ${r.omitidos} no se mandaron (pidieron no recibir mensajes o ya no son baja).` : '') +
          (r.fallos.length ? ` Fallos: ${r.fallos.join(', ')}.` : ''),
      );
      setPicked(new Set());
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Bajas</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Personas que su gimnasio dio de baja o que dejaron de pagar. Invítalas a seguir con ATHLETE por su cuenta.
          </p>
        </div>
        <div className="row-gap" style={{ gap: 8 }}>
          <button type="button" className="btn btn-sm" disabled={busy || pending.length === 0} onClick={() => setPicked(new Set(pending.map((e) => e.userId)))}>
            Elegir no invitados ({pending.length})
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || picked.size === 0} onClick={() => void invite([...picked])} aria-label="Invitar a los elegidos">
            {busy ? 'Enviando…' : `Invitar (${picked.size})`}
          </button>
        </div>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}
      <section className="card">
        <div className="row-gap" style={{ marginBottom: 12 }}>
          <GymFilter value={gymId} onChange={setGymId} />
        </div>
        {!rows ? (
          <p className="muted">Cargando…</p>
        ) : rows.length === 0 ? (
          <p className="muted">No hay bajas. Cuando un gimnasio dé de baja a alguien o deje de pagar, aparecerá aquí.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th aria-label="Elegir" />
                  <th>Persona</th>
                  <th>Gimnasio</th>
                  <th>Motivo</th>
                  <th>Desde</th>
                  <th>Abrió la app</th>
                  <th>Invitación</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={`${e.gymId}-${e.userId}-${e.reason}`}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Elegir a ${e.name}`}
                        disabled={!canInvite(e)}
                        checked={picked.has(e.userId)}
                        onChange={() => toggle(e.userId)}
                      />
                    </td>
                    <td>
                      <strong>{e.name}</strong>
                      <div className="muted" style={{ fontSize: '0.8rem' }}>{e.email}</div>
                    </td>
                    <td>{e.gymName}</td>
                    <td>
                      <span className={`badge ${e.reason === 'removed' ? 'badge-danger' : 'badge-warn'}`}>
                        {e.reason === 'removed' ? 'El gym lo dio de baja' : 'Dejó de pagar'}
                      </span>
                    </td>
                    <td>{e.since}</td>
                    <td>{ago(e.lastSeen)}</td>
                    <td>
                      {e.hasAthletePlan ? (
                        <span className="badge badge-ok">Ya tiene plan ATHLETE</span>
                      ) : e.optedOut ? (
                        <span className="muted">No quiere mensajes</span>
                      ) : e.invitedAt ? (
                        <span className="muted">Invitado {e.invitedAt.slice(0, 10)}</span>
                      ) : (
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void invite([e.userId])} aria-label={`Invitar a ${e.name}`}>
                          Invitar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
