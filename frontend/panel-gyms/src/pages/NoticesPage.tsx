import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import { useCached } from '../lib/useCached';

const TITLE_MAX = 60;
const BODY_MAX = 200;
const when = (iso: string) => new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
const people = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`;

/** Avisos (notificaciones push) de LIRCA a los usuarios de ATHLETE: todos o los de un gimnasio. Mundo Fit va aparte. */
export function NoticesPage() {
  const cached = useCached('announcements', () => api.platformAnnouncements());
  const gyms = (useCached('billing', () => api.platformBilling()).data?.gyms ?? []).filter((g) => g.gymName.trim().toLowerCase() !== 'mundo fit');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [gymId, setGymId] = useState<string | null>(null);
  const [reach, setReach] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setReach(null);
    api.platformAnnouncementReach(gymId).then((n) => { if (alive) setReach(n); }).catch((e) => { if (alive) setError(formatApiError(e)); });
    return () => { alive = false; };
  }, [gymId]);
  useEffect(() => { if (cached.error && !cached.data) setError(formatApiError(cached.error)); }, [cached.error, cached.data]);

  const ready = title.trim().length >= 3 && body.trim().length >= 3;
  const edit = (fn: () => void) => { fn(); setConfirming(false); setNotice(null); };

  async function send() {
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await api.platformSendAnnouncement(title.trim(), body.trim(), gymId);
      setNotice(r.recipients === 0 ? 'El aviso se guardó, pero nadie tiene ATHLETE con notificaciones activas todavía.'
        : r.delivered ? `Aviso enviado a ${people(r.recipients)}.`
        : `El aviso quedó en cola para ${people(r.recipients)}, pero el envío no arrancó. No lo mandes otra vez: sale con el siguiente aviso de la app.`);
      setTitle(''); setBody(''); setConfirming(false);
      await cached.reload();
    } catch (err) { setError(formatApiError(err)); setConfirming(false); }
    finally { setBusy(false); }
  }

  return (
    <div className="stack">
      <div>
        <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Avisos a la app</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>Llegan como notificación al teléfono de quien usa ATHLETE. Úsalos para novedades, mantenimiento o avisos de un gimnasio.</p>
      </div>
      {error && <div className="alert alert-err" role="alert">{error}</div>}
      {notice && <div className="alert" role="status">{notice}</div>}

      <form className="card" aria-label="Nuevo aviso" onSubmit={(e) => { e.preventDefault(); if (ready) setConfirming(true); }}>
        <div className="field">
          <label htmlFor="nt-gym">Para</label>
          <select id="nt-gym" className="select" value={gymId ?? ''} onChange={(e) => edit(() => setGymId(e.target.value || null))}>
            <option value="">Todos los usuarios de ATHLETE</option>
            {gyms.map((g) => <option key={g.gymId} value={g.gymId}>Socios de {g.gymName}</option>)}
          </select>
          <span className="muted" style={{ fontSize: '0.84rem' }}>{reach === null ? 'Contando…' : `Hoy le llegaría a ${people(reach)} (con la app instalada y los avisos encendidos).`}</span>
        </div>
        <div className="field">
          <label htmlFor="nt-title">Título ({title.length}/{TITLE_MAX})</label>
          <input id="nt-title" className="input" maxLength={TITLE_MAX} value={title} onChange={(e) => edit(() => setTitle(e.target.value))} placeholder="Ej. Ya puedes canjear códigos" />
        </div>
        <div className="field">
          <label htmlFor="nt-body">Mensaje ({body.length}/{BODY_MAX})</label>
          <textarea id="nt-body" className="input" rows={3} maxLength={BODY_MAX} value={body} onChange={(e) => edit(() => setBody(e.target.value))} placeholder="Ej. Abre el menú y toca «Canjear código»." />
        </div>
        {confirming ? (
          <div className="alert" role="alertdialog" aria-label="Confirmar envío">
            <p style={{ margin: '0 0 10px' }}>Se enviará a <strong>{reach === null ? 'los usuarios elegidos' : people(reach)}</strong>. Una vez enviado no se puede cancelar.</p>
            <div className="row-gap">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void send()}>{busy ? 'Enviando…' : 'Sí, enviar'}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button>
            </div>
          </div>
        ) : <button type="submit" className="btn btn-primary" disabled={!ready}>Enviar aviso</button>}
      </form>

      <section className="card">
        <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Enviados</h2>
        {!cached.data ? <p className="muted">Cargando…</p> : cached.data.length === 0 ? <p className="muted" style={{ margin: 0 }}>Todavía no has mandado avisos.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Aviso</th><th>Para</th><th>Personas</th><th>Fecha</th></tr></thead>
            <tbody>{cached.data.map((a) => <tr key={a.id}><td><strong>{a.title}</strong><div className="muted">{a.body}</div></td><td>{a.audience}</td><td>{a.recipients}</td><td>{when(a.createdAt)}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
