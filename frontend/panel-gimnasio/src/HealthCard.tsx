import { useEffect, useState } from 'react';
import { ageOn, healthAlerts, type HealthProfile } from '../../../shared/domain/src/health';
import { api, type HealthFlag } from './api';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });

/** Insignia para la lista de atletas o pacientes: ⚠️ si hay algo que revisar antes de armar su rutina. */
export function HealthBadge({ flag }: { flag: HealthFlag | undefined }) {
  if (!flag) return <span className="pill muted-pill" title="Aún no llena su ficha de salud">Sin ficha</span>;
  const red = (flag.parq && flag.clearance !== 'yes') || flag.severe;
  const amber = flag.parq || flag.pains > 0 || flag.conditions > 0;
  if (!red && !amber) return null;
  return <span className={`pill ${red ? 'pill-red' : 'pill-amber'}`} title="Revisa su ficha de salud">⚠️ Salud</span>;
}

/**
 * Ficha de salud del atleta o paciente: alertas primero (PAR-Q, condiciones, dolores) con una precaución general
 * para armar la rutina. Solo la ven el coach y el nutriólogo vinculados.
 */
export function HealthCard({ clientId }: { clientId: string }) {
  const [h, setH] = useState<HealthProfile | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => { setH(undefined); api.clientHealth(clientId).then(setH).catch((e: Error) => { setH(null); setError(e.message); }); }, [clientId]);

  if (h === undefined) return null;
  if (error) return <p className="error small">{error}</p>;
  if (h === null) return <div className="health empty"><b>Ficha de salud</b><span className="muted small">Aún no la llena. Pídele que entre a la app → Ajustes → Salud y lesiones.</span></div>;
  const alerts = healthAlerts(h.answers);
  const age = h.birthDate ? ageOn(h.birthDate, today()) : null;
  return <div className="health">
    <div className="row between"><b>Ficha de salud</b><span className="muted small">{age !== null ? `${age} años · ` : ''}actualizada el {h.updatedAt ? fmt(h.updatedAt) : '—'}</span></div>
    {alerts.length === 0 ? <p className="ok-text small">Sin lesiones, dolores ni condiciones reportadas. PAR-Q sin respuestas "sí".</p> :
      <ul className="alerts">{alerts.map((a, i) => <li key={i} className={`alert-${a.level}`}><b>{a.title}</b>{a.hint ? <span>{a.hint}</span> : null}</li>)}</ul>}
    {h.answers.notes ? <p className="small"><b>Nota del socio:</b> {h.answers.notes}</p> : null}
    <p className="muted small">Orientativo: no es un diagnóstico. Ante dudas, pide autorización de su médico.</p>
  </div>;
}
