import React, { useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { BillingPerson, BillingStatus, GymCharge, GymInvoice, PayMethod } from '../api/types';
import { useCached } from '../lib/useCached';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1] ?? ''} ${m.slice(0, 4)}`;
const day = (d: string) => `${Number(d.slice(8, 10))} de ${MONTHS[Number(d.slice(5, 7)) - 1] ?? ''}`;
const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const METHOD: Record<PayMethod, string> = { cash: 'Efectivo', transfer: 'Transferencia', other: 'Otro' };

/** Precio por gimnasio, estimado del mes y cortes cerrados: quién ya pagó y quién debe. */
export function BillingCut() {
  const cached = useCached('billing-status', () => api.platformBillingStatus());
  const [saved, setSaved] = useState<BillingStatus | null>(null);
  const [edit, setEdit] = useState<{ gym: GymCharge; price: string; minimum: string } | null>(null);
  const [pay, setPay] = useState<{ invoice: GymInvoice; on: string; method: PayMethod; note: string } | null>(null);
  const [people, setPeople] = useState<{ invoice: GymInvoice; rows: BillingPerson[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = saved ?? cached.data;
  if (!data) return cached.error ? <div className="alert alert-err">{formatApiError(cached.error)}</div> : <div className="card">Cargando…</div>;

  async function run(action: () => Promise<BillingStatus>, done: () => void) {
    setBusy(true); setError(null);
    try { setSaved(await action()); done(); } catch (e) { setError(formatApiError(e)); } finally { setBusy(false); }
  }
  const owed = data.invoices.filter((i) => !i.paidOn && i.amount > 0);
  const estimate = data.gyms.reduce((n, g) => n + (g.amount ?? 0), 0);
  const total = (list: GymInvoice[]) => list.reduce((n, i) => n + i.amount, 0);

  return <>
    {error && <div className="alert alert-err" role="alert">{error}</div>}
    <div className="grid-stats">
      <div className="card"><div className="muted">Por cobrar</div><div className="stat-value">{money(total(owed))}</div><div className="muted" style={{ fontSize: '0.82rem' }}>{owed.length ? `${owed.length} ${owed.length === 1 ? 'corte pendiente' : 'cortes pendientes'}` : 'Todo al corriente'}</div></div>
      <div className="card"><div className="muted">Vencido</div><div className="stat-value">{money(total(owed.filter((i) => i.overdue)))}</div><div className="muted" style={{ fontSize: '0.82rem' }}>Pasó el día 7 sin pago</div></div>
      <div className="card"><div className="muted">Va en {MONTHS[Number(data.month.slice(5, 7)) - 1]}</div><div className="stat-value">{money(estimate)}</div><div className="muted" style={{ fontSize: '0.82rem' }}>Estimado; se cierra el día 1</div></div>
    </div>

    <section className="card" aria-label="Precio por gimnasio">
      <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Este mes</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>Gimnasio</th><th>Socios</th><th>Precio por socio</th><th>Mínimo al mes</th><th>Estimado</th><th/></tr></thead>
        <tbody>{data.gyms.map((g) => <tr key={g.gymId}>
          <td><strong>{g.gymName}</strong></td><td>{g.members}</td><td>{g.price === null ? <span className="muted">Sin precio</span> : money(g.price)}</td>
          <td>{g.minimum ? money(g.minimum) : <span className="muted">—</span>}</td><td><strong>{g.amount === null ? '—' : money(g.amount)}</strong></td>
          <td><button type="button" className="btn btn-sm" aria-label={`Precio de ${g.gymName}`} onClick={() => setEdit({ gym: g, price: String(g.price ?? ''), minimum: String(g.minimum || '') })}>{g.price === null ? 'Poner precio' : 'Cambiar'}</button></td>
        </tr>)}</tbody>
      </table></div>
      {edit && <form aria-label="Precio del gimnasio" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); void run(() => api.platformSaveBillingTerms(edit.gym.gymId, Number(edit.price), Number(edit.minimum || 0), edit.gym.notes), () => setEdit(null)); }}>
        <div className="grid-2">
          <div className="field"><label htmlFor="bl-price">{edit.gym.gymName}: precio por socio al mes (MXN)</label><input id="bl-price" className="input" type="number" min={0} step="0.01" required value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })}/></div>
          <div className="field"><label htmlFor="bl-min">Mínimo al mes (opcional)</label><input id="bl-min" className="input" type="number" min={0} step="0.01" value={edit.minimum} onChange={(e) => setEdit({ ...edit, minimum: e.target.value })}/></div>
        </div>
        <div className="row-gap"><button type="submit" className="btn btn-primary" disabled={busy}>Guardar precio</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancelar</button></div>
        <p className="muted" style={{ fontSize: '0.84rem' }}>Aplica desde este mes. Los cortes ya cerrados no cambian.</p>
      </form>}
    </section>

    <section className="card" aria-label="Cortes cerrados">
      <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Cortes cerrados</h2>
      {data.invoices.length === 0 ? <p className="muted" style={{ margin: 0 }}>El primer corte aparece el día 1, si el gimnasio ya tiene precio.</p> : <div className="table-wrap"><table>
        <thead><tr><th>Mes</th><th>Gimnasio</th><th>Socios</th><th>Total</th><th>Estado</th><th/></tr></thead>
        <tbody>{data.invoices.map((i) => <tr key={`${i.gymId}-${i.month}`}>
          <td>{monthName(i.month)}</td><td><strong>{i.gymName}</strong></td><td>{i.members}</td><td><strong>{money(i.amount)}</strong></td>
          <td>{i.paidOn ? <><span className="badge badge-ok">Pagado</span> <span className="muted">{day(i.paidOn)}{i.method ? ` · ${METHOD[i.method]}` : ''}</span></> : <><span className="badge">{i.overdue ? 'Vencido' : 'Pendiente'}</span> <span className="muted">límite: {day(i.dueOn)}</span></>}</td>
          <td><div className="row-gap" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm" aria-label={`Socios de ${i.gymName} en ${monthName(i.month)}`} onClick={() => { setError(null); api.platformBillingPeople(i.gymId, i.month).then((rows) => setPeople({ invoice: i, rows })).catch((e) => setError(formatApiError(e))); }}>Socios</button>
            {i.paidOn ? <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { if (window.confirm(`¿Dejar ${monthName(i.month)} de ${i.gymName} como pendiente?`)) void run(() => api.platformMarkInvoice(i.gymId, i.month, null, null, null), () => undefined); }}>Deshacer</button>
              : <button type="button" className="btn btn-sm btn-primary" aria-label={`Registrar pago de ${i.gymName}, ${monthName(i.month)}`} onClick={() => setPay({ invoice: i, on: data.today, method: 'transfer', note: '' })}>Registrar pago</button>}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
      {pay && <form aria-label="Registrar pago" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); void run(() => api.platformMarkInvoice(pay.invoice.gymId, pay.invoice.month, pay.on, pay.method, pay.note.trim() || null), () => setPay(null)); }}>
        <p style={{ margin: '0 0 10px' }}><strong>{pay.invoice.gymName}</strong>, {monthName(pay.invoice.month)}: {money(pay.invoice.amount)}</p>
        <div className="grid-2">
          <div className="field"><label htmlFor="bl-on">Fecha de pago</label><input id="bl-on" className="input" type="date" required max={data.today} value={pay.on} onChange={(e) => setPay({ ...pay, on: e.target.value })}/></div>
          <div className="field"><label htmlFor="bl-how">Forma de pago</label><select id="bl-how" className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as PayMethod })}>{(Object.keys(METHOD) as PayMethod[]).map((m) => <option key={m} value={m}>{METHOD[m]}</option>)}</select></div>
          <div className="field"><label htmlFor="bl-note">Nota (opcional)</label><input id="bl-note" className="input" maxLength={300} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} placeholder="Ej. folio de la transferencia"/></div>
        </div>
        <div className="row-gap"><button type="submit" className="btn btn-primary" disabled={busy}>Guardar pago</button><button type="button" className="btn" onClick={() => setPay(null)}>Cancelar</button></div>
      </form>}
      {people && <div style={{ marginTop: 14 }} aria-label="Socios del corte">
        <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 8 }}><strong>{people.invoice.gymName}, {monthName(people.invoice.month)}: {people.rows.length} socios</strong><button type="button" className="btn btn-sm" onClick={() => setPeople(null)}>Cerrar</button></div>
        <div className="todo-list">{people.rows.map((p) => <div key={p.userId} className="todo-item"><span><strong>{p.name}</strong> <span className="muted">{p.email}</span></span><span className="muted">contado desde el {day(p.firstDay)}</span></div>)}</div>
      </div>}
    </section>
  </>;
}
