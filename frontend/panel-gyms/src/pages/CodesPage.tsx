import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { CodePerson, GiftPeriod, GiftPlan, ReferralCode, ReferralCodeInput } from '../api/types';
import { useCached } from '../lib/useCached';

const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);

function suggest(name: string): string {
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ATHLETE';
  return `${base}${Math.floor(10 + Math.random() * 90)}`;
}

const EMPTY: ReferralCodeInput = {
  code: '', ownerName: '', ownerEmail: null, discountPercent: 0, trialDays: 0, commissionMxn: 30,
  giftPlan: null, giftPeriod: null, giftReady: false,
  maxUses: null, expiresOn: null, active: true, notes: null,
};

const PLAN: Record<GiftPlan, string> = { pro: 'Pro', olimpico: 'Olímpico' };
const PERIOD: Record<GiftPeriod, string> = { P3D: '3 días', P1W: '7 días', P2W: '14 días', P1M: '1 mes', P2M: '2 meses', P3M: '3 meses', P6M: '6 meses', P1Y: '1 año' };
const giftText = (c: { giftPlan?: GiftPlan | null; giftPeriod?: GiftPeriod | null }) =>
  c.giftPlan && c.giftPeriod ? `${PERIOD[c.giftPeriod]} de ${PLAN[c.giftPlan]}` : null;

/** Códigos para atletas que promocionan ATHLETE: regalo para quien entra (lo activa Apple) y comisión para el atleta. */
export function CodesPage() {
  const cached = useCached('codes', () => api.platformListCodes());
  const codes = cached.data ?? null;
  const [form, setForm] = useState<ReferralCodeInput | null>(null);
  const [people, setPeople] = useState<{ code: ReferralCode; rows: CodePerson[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = cached.reload;
  useEffect(() => {
    if (cached.error && !cached.data) setError(formatApiError(cached.error));
  }, [cached.error, cached.data]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.platformSaveCode(form);
      setNotice(`Código ${saved.code} guardado.`);
      setForm(null);
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(c: ReferralCode) {
    setError(null);
    try {
      await api.platformSaveCode({ ...c, active: !c.active });
      await reload();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function showPeople(c: ReferralCode) {
    setError(null);
    try {
      setPeople({ code: c, rows: await api.platformCodePeople(c.id) });
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  const totals = (codes ?? []).reduce((t, c) => ({ uses: t.uses + c.uses, paying: t.paying + c.paying, due: t.due + c.commissionDueMxn }), { uses: 0, paying: 0, due: 0 });
  const set = (patch: Partial<ReferralCodeInput>) => setForm((f) => (f ? { ...f, ...patch } : f));

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Códigos de atletas</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Cada atleta comparte su código; la app guarda quién invitó a cada persona, y el atleta gana su comisión por cada una que paga.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setForm({ ...EMPTY })} aria-label="Nuevo código">
          + Nuevo código
        </button>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      <div className="grid-stats">
        <div className="card"><div className="muted">Códigos activos</div><div className="stat-value">{(codes ?? []).filter((c) => c.active).length}</div></div>
        <div className="card"><div className="muted">Personas que entraron con código</div><div className="stat-value">{totals.uses}</div></div>
        <div className="card"><div className="muted">De ellas, pagando</div><div className="stat-value">{totals.paying}</div></div>
        <div className="card"><div className="muted">Comisiones a pagar</div><div className="stat-value">{money(totals.due)}</div></div>
      </div>

      {form && (
        <form className="card" onSubmit={save} aria-label="Formulario de código">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>{form.id ? `Editar ${form.code}` : 'Nuevo código'}</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="cd-owner">Atleta</label>
              <input id="cd-owner" className="input" required value={form.ownerName} onChange={(e) => set({ ownerName: e.target.value })} placeholder="Nombre del atleta" />
            </div>
            <div className="field">
              <label htmlFor="cd-code">Código</label>
              <div className="row-gap" style={{ gap: 6 }}>
                <input id="cd-code" className="input" required value={form.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), giftReady: false })} placeholder="ANAFIT" maxLength={20} />
                <button type="button" className="btn btn-sm" onClick={() => set({ code: suggest(form.ownerName), giftReady: false })}>Generar</button>
              </div>
            </div>
            <div className="field">
              <label htmlFor="cd-email">Correo del atleta (opcional)</label>
              <input id="cd-email" className="input" type="email" value={form.ownerEmail ?? ''} onChange={(e) => set({ ownerEmail: e.target.value || null })} />
            </div>
            <div className="field">
              <label htmlFor="cd-gift">Regalo</label>
              <select id="cd-gift" className="input" value={form.giftPlan ?? ''} onChange={(e) => {
                const giftPlan = (e.target.value || null) as GiftPlan | null;
                set({ giftPlan, giftPeriod: giftPlan ? form.giftPeriod ?? 'P1M' : null, giftReady: false });
              }}>
                <option value="">Sin regalo</option>
                <option value="pro">Pro</option>
                <option value="olimpico">Olímpico</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cd-period">Tiempo del regalo</label>
              <select id="cd-period" className="input" disabled={!form.giftPlan} value={form.giftPeriod ?? ''} onChange={(e) => set({ giftPeriod: e.target.value as GiftPeriod, giftReady: false })}>
                {!form.giftPlan && <option value="">—</option>}
                {(Object.keys(PERIOD) as GiftPeriod[]).map((p) => <option key={p} value={p}>{PERIOD[p]}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cd-com">Comisión al atleta por persona que paga (MXN)</label>
              <input id="cd-com" className="input" type="number" min={0} value={form.commissionMxn} onChange={(e) => set({ commissionMxn: Number(e.target.value) })} />
            </div>
            <div className="field">
              <label htmlFor="cd-max">Límite de usos (vacío = sin límite)</label>
              <input id="cd-max" className="input" type="number" min={1} value={form.maxUses ?? ''} onChange={(e) => set({ maxUses: e.target.value ? Number(e.target.value) : null })} />
            </div>
            <div className="field">
              <label htmlFor="cd-exp">Vence (opcional)</label>
              <input id="cd-exp" className="input" type="date" value={form.expiresOn ?? ''} onChange={(e) => set({ expiresOn: e.target.value || null })} />
            </div>
          </div>
          {form.giftPlan && form.giftPeriod && (
            <div className="alert" style={{ marginBottom: 12 }}>
              <strong>Para que el regalo funcione, créalo también en App Store Connect:</strong>
              <ol style={{ margin: '8px 0', paddingLeft: 20 }}>
                <li>ATHLETE → Suscripciones → {PLAN[form.giftPlan]} mensual → Códigos de oferta.</li>
                <li>Oferta gratis de {PERIOD[form.giftPeriod]}, sin renovación automática para que no se cobre al terminar. Si ya existe, usa esa.</li>
                <li>Agrega el código personalizado <strong>{form.code || '(escribe el código arriba)'}</strong>.</li>
              </ol>
              <label className="row-gap" style={{ gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.giftReady} onChange={(e) => set({ giftReady: e.target.checked })} />
                Ya lo creé en App Store Connect
              </label>
            </div>
          )}
          <div className="field">
            <label htmlFor="cd-notes">Notas</label>
            <input id="cd-notes" className="input" value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value || null })} placeholder="Ej. powerlifter, Instagram @…" />
          </div>
          <div className="row-gap">
            <button type="submit" className="btn btn-primary" disabled={busy} aria-label="Guardar código">{busy ? 'Guardando…' : 'Guardar código'}</button>
            <button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </form>
      )}

      <section className="card">
        {!codes ? (
          <p className="muted">Cargando…</p>
        ) : codes.length === 0 ? (
          <p className="muted">Todavía no hay códigos. Crea el primero para tu primer atleta.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Atleta</th>
                  <th>Regalo</th>
                  <th>Usos</th>
                  <th>Pagando</th>
                  <th>Comisión a pagar</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {codes.map((c) => (
                  <tr key={c.id} style={{ opacity: c.active ? 1 : 0.55 }}>
                    <td>
                      <strong style={{ letterSpacing: '0.04em' }}>{c.code}</strong>
                      {!c.active && <div className="muted" style={{ fontSize: '0.78rem' }}>Pausado</div>}
                      {c.expiresOn && <div className="muted" style={{ fontSize: '0.78rem' }}>Vence {c.expiresOn}</div>}
                    </td>
                    <td>
                      {c.ownerName}
                      {c.ownerEmail && <div className="muted" style={{ fontSize: '0.78rem' }}>{c.ownerEmail}</div>}
                    </td>
                    <td>
                      {giftText(c) ?? <span className="muted">—</span>}
                      {giftText(c) && !c.giftReady && <div className="muted" style={{ fontSize: '0.78rem' }}>Falta crearlo en Apple</div>}
                    </td>
                    <td>
                      {c.uses}
                      {c.maxUses ? <span className="muted"> / {c.maxUses}</span> : null}
                      <div className="muted" style={{ fontSize: '0.78rem' }}>{c.usesMonth} este mes</div>
                    </td>
                    <td>{c.paying}</td>
                    <td>
                      <strong>{money(c.commissionDueMxn)}</strong>
                      <div className="muted" style={{ fontSize: '0.78rem' }}>{money(c.commissionMxn)} c/u</div>
                    </td>
                    <td>
                      <div className="row-gap" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(c.code)} aria-label={`Copiar ${c.code}`}>Copiar</button>
                        <button type="button" className="btn btn-sm" onClick={() => void showPeople(c)} aria-label={`Personas de ${c.code}`}>Personas</button>
                        <button type="button" className="btn btn-sm" onClick={() => setForm({ ...c })} aria-label={`Editar ${c.code}`}>Editar</button>
                        <button type="button" className="btn btn-sm" onClick={() => void toggle(c)}>{c.active ? 'Pausar' : 'Activar'}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {people && (
        <section className="card" aria-label="Personas que usaron el código">
          <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Entraron con {people.code.code}</h2>
            <button type="button" className="btn btn-sm" onClick={() => setPeople(null)}>Cerrar</button>
          </div>
          {people.rows.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Nadie ha usado este código todavía.</p>
          ) : (
            <div className="todo-list">
              {people.rows.map((p) => (
                <div key={p.userId} className="todo-item">
                  <span><strong>{p.name}</strong> <span className="muted">{p.email} · {p.redeemedAt.slice(0, 10)}</span></span>
                  <span className={`badge ${p.paying ? 'badge-ok' : ''}`}>{p.paying ? 'Pagando' : 'Sin pago'}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <p className="muted" style={{ fontSize: '0.84rem' }}>
        El código no abre nada por sí solo: el regalo lo activa Apple con una oferta del mismo nombre. La comisión cuenta cuando la persona hace su primer pago, no durante el regalo.
      </p>
    </div>
  );
}
