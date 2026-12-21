import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { Appointment, AvailabilityRule, HealthNote, Patient, PlanFile } from '../api/types';

type Props = { gymId: string };

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function NutritionPage({ gymId }: Props) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [health, setHealth] = useState<HealthNote>({
    updatedAt: '',
    parqClear: true,
    allergies: '',
    conditions: '',
    privateNotes: '',
  });
  const [files, setFiles] = useState<PlanFile[]>([]);
  const [healthLoaded, setHealthLoaded] = useState<HealthNote | null>(null);
  const [pdfTitle, setPdfTitle] = useState('');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [availability, setAvailability] = useState<AvailabilityRule[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([api.nutriListPatients(gymId), api.nutriAgenda(gymId), api.nutriGetAvailability(gymId)])
      .then(([pts, apts, av]) => {
        if (!alive) return;
        setPatients(pts);
        setSelected(pts[0] ?? null);
        setAppointments(apts);
        setAvailability(av);
      })
      .catch((err) => {
        if (alive) setError(formatApiError(err));
      });
    return () => {
      alive = false;
    };
  }, [gymId]);

  useEffect(() => {
    if (!selected) return;
    Promise.all([
      api.nutriGetHealth(gymId, selected.clientId),
      api.nutriListPlanFiles(gymId, selected.clientId),
    ])
      .then(([h, f]) => {
        setHealthLoaded(h);
        setHealth(
          h ?? { updatedAt: '', parqClear: true, allergies: '', conditions: '', privateNotes: '' },
        );
        setFiles(f);
      })
      .catch((err) => setError(formatApiError(err)));
  }, [gymId, selected]);

  async function saveHealth(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setNotice(null);
    try {
      const saved = await api.nutriSaveHealth(gymId, selected.clientId, {
        parqClear: health.parqClear,
        allergies: health.allergies,
        conditions: health.conditions,
        privateNotes: health.privateNotes,
      });
      setHealth(saved);
      setNotice('Notas de salud guardadas (solo visibles para ti).');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function addPdf(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !pdfTitle.trim()) return;
    try {
      const added = await api.nutriAddPlanFile(gymId, selected.clientId, {
        title: pdfTitle,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        sizeBytes: 350_000,
      });
      setFiles((prev) => [added, ...prev]);
      setPdfTitle('');
      setNotice('Plan en PDF asignado.');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function markAppointment(id: string, status: Appointment['status']) {
    try {
      const updated = await api.nutriUpdateAppointment(gymId, id, status);
      setAppointments((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Nutriólogo</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Planes en PDF, citas, disponibilidad y notas de salud confidenciales (solo tú las ves).
          </p>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      <div className="grid-2">
        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            Mis pacientes ({patients.length})
          </h2>
          <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
            {patients.map((p) => (
              <button
                key={p.clientId}
                type="button"
                className={`nav-btn${selected?.clientId === p.clientId ? ' active' : ''}`}
                aria-label={`Seleccionar paciente ${p.name}`}
                onClick={() => setSelected(p)}
              >
                <span>{p.name}</span>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  {p.currentPlanTitle ?? 'Sin plan'}
                </span>
              </button>
            ))}
          </div>

          {selected && (
            <>
              <form onSubmit={addPdf} className="stack" style={{ gap: 8, marginBottom: 16 }}>
                <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Plan en PDF para {selected.name}</h3>
                {api.features.nutriUploadPlan ? (
                <div className="row-gap">
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    aria-label="Título del plan nutricional en PDF"
                    placeholder="Ej. Plan Definición 1,800 kcal"
                    value={pdfTitle}
                    onChange={(e) => setPdfTitle(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" aria-label="Subir plan en PDF">
                    Subir PDF
                  </button>
                </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>Subir PDFs desde el panel se conecta en la siguiente etapa; aquí ves los que ya tiene.</p>
                )}
                {files.map((f) => (
                  <div key={f.id} className="alert" style={{ padding: '7px 10px' }}>
                    {f.url ? <a href={f.url} target="_blank" rel="noreferrer"><strong>{f.title}</strong></a> : <strong>{f.title}</strong>} · Vigente desde {f.effectiveFrom}
                  </div>
                ))}
              </form>

              {api.features.nutriEditHealth ? (
              <form onSubmit={saveHealth} className="stack" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <h3 style={{ margin: 0, fontSize: '0.95rem' }}>
                  Notas de salud (privadas del nutriólogo)
                </h3>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="hl-allergy">Alergias / intolerancias</label>
                  <input
                    id="hl-allergy"
                    className="input"
                    value={health.allergies}
                    onChange={(e) => setHealth({ ...health, allergies: e.target.value })}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="hl-cond">Condiciones médicas</label>
                  <input
                    id="hl-cond"
                    className="input"
                    value={health.conditions}
                    onChange={(e) => setHealth({ ...health, conditions: e.target.value })}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="hl-notes">Notas clínicas privadas</label>
                  <textarea
                    id="hl-notes"
                    className="textarea"
                    rows={3}
                    value={health.privateNotes}
                    onChange={(e) => setHealth({ ...health, privateNotes: e.target.value })}
                  />
                </div>
                <button type="submit" className="btn btn-primary" aria-label="Guardar notas de salud">
                  Guardar notas de salud
                </button>
              </form>
              ) : (
                <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Cuestionario de salud del paciente</h3>
                  {healthLoaded === null ? (
                    <p className="muted" style={{ margin: 0 }}>
                      El paciente no ha llenado su cuestionario o no dio permiso para compartirlo.
                    </p>
                  ) : (
                    <>
                      <span className={`badge ${healthLoaded.parqClear ? 'badge-ok' : 'badge-warn'}`}>
                        {healthLoaded.parqClear ? 'Sin alertas en el cuestionario' : 'Tiene respuestas a revisar'}
                      </span>
                      {Object.entries(healthLoaded.answers ?? {}).map(([k, v]) => (
                        <div key={k} style={{ fontSize: '0.86rem' }}>
                          <span className="muted">{k}:</span> {typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v ?? '—')}
                        </div>
                      ))}
                      <div className="muted" style={{ fontSize: '0.78rem' }}>Actualizado {String(healthLoaded.updatedAt ?? '').slice(0, 10)}</div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Citas y disponibilidad</h2>
          <div className="stack" style={{ gap: 10, marginBottom: 18 }}>
            {appointments.map((apt) => (
              <div key={apt.id} className="alert">
                <div className="row-gap" style={{ justifyContent: 'space-between' }}>
                  <strong>{apt.clientName}</strong>
                  <span className="badge">{apt.status}</span>
                </div>
                <div className="muted" style={{ fontSize: '0.84rem', margin: '4px 0 8px' }}>
                  {apt.startsAt.replace('T', ' ')} · {apt.minutes} min · {apt.branchName ?? 'Sede'}
                </div>
                {apt.status === 'booked' && (
                  <div className="row-gap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      aria-label={`Marcar cita de ${apt.clientName} como atendida`}
                      onClick={() => void markAppointment(apt.id, 'done')}
                    >
                      Atendida
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      aria-label={`Cancelar cita de ${apt.clientName}`}
                      onClick={() => void markAppointment(apt.id, 'cancelled')}
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>Horarios disponibles</h3>
          <div className="stack" style={{ gap: 6 }}>
            {availability.map((rule, idx) => (
              <div key={idx} className="alert" style={{ padding: '8px 10px' }}>
                {WEEKDAYS[rule.weekday] ?? 'Día'} · {rule.start} – {rule.end}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
