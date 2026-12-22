import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { GymBilling, GymInfo, PlanSource, PlatformUser, UserPlans } from '../api/types';
import { ago } from './GymFilter';

const SOURCE_LABEL: Record<string, string> = {
  courtesy: 'Cortesía',
  trial: 'Prueba',
  store_subscription: 'Pago individual',
  gym_membership: 'Por gimnasio',
};

function plusMonths(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

type Props = { user: PlatformUser; onClose: () => void; onChanged: () => void };

/** Detalle de un usuario: darle o quitarle un plan ATHLETE y asignarlo a un gimnasio asociado. */
export function UserDetail({ user, onClose, onChanged }: Props) {
  const [plans, setPlans] = useState<UserPlans | null>(null);
  const [source, setSource] = useState<PlanSource>('courtesy');
  const [days, setDays] = useState(30);
  const [reference, setReference] = useState('');
  const [gyms, setGyms] = useState<GymBilling[]>([]);
  const [gymId, setGymId] = useState('');
  const [info, setInfo] = useState<GymInfo | null>(null);
  const [branch, setBranch] = useState('');
  const [plan, setPlan] = useState('');
  const [until, setUntil] = useState(plusMonths(1));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNotice(null);
    setError(null);
    api.platformUserPlans(user.userId).then(setPlans).catch((err) => setError(formatApiError(err)));
    api.platformBilling().then((b) => setGyms(b.gyms)).catch(() => setGyms([]));
  }, [user.userId]);

  useEffect(() => {
    setInfo(null);
    if (!gymId) return;
    api
      .gymInfo(gymId)
      .then((i) => {
        setInfo(i);
        setBranch(i.branches[0]?.slug ?? '');
        setPlan(i.plans[0]?.slug ?? '');
        setUntil(plusMonths(i.plans[0]?.durationMonths ?? 1));
      })
      .catch((err) => setError(formatApiError(err)));
  }, [gymId]);

  async function run(fn: () => Promise<void>, ok: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      setPlans(await api.platformUserPlans(user.userId));
      onChanged();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const selectedGym = gyms.find((g) => g.gymId === gymId);

  return (
    <section className="card" aria-label={`Detalle de ${user.name}`}>
      <div className="row-gap" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{user.name}</h2>
          <div className="muted" style={{ fontSize: '0.86rem' }}>
            {user.email} · {user.app === 'athlete' ? 'Se registró en ATHLETE' : 'Se registró por un gimnasio'} · cuenta desde {user.createdAt.slice(0, 10)}
          </div>
          <div className="muted" style={{ fontSize: '0.86rem' }}>
            Abrió la app: {ago(user.lastSeen)} · Último entreno: {ago(user.lastTrained)}
            {plans?.code ? ` · Entró con el código ${plans.code}` : ''}
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={onClose}>Cerrar</button>
      </div>
      {error && <div className="alert alert-err" style={{ marginBottom: 10 }}>{error}</div>}
      {notice && <div className="alert" style={{ marginBottom: 10 }}>{notice}</div>}

      <div className="grid-2">
        <div className="stack" style={{ gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem' }}>Plan ATHLETE</h3>
          {!plans ? (
            <p className="muted" style={{ margin: 0 }}>Cargando…</p>
          ) : plans.plans.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Sin plan: usa la versión gratis.</p>
          ) : (
            plans.plans.map((p) => (
              <div key={p.source} className="todo-item">
                <span>
                  <strong>{SOURCE_LABEL[p.source] ?? p.source}</strong>{' '}
                  <span className="muted">{p.expiresAt ? `hasta ${p.expiresAt.slice(0, 10)}` : 'sin vencimiento'}{p.reference ? ` · ${p.reference}` : ''}</span>
                </span>
                {p.source !== 'gym_membership' && (
                  <button type="button" className="btn btn-sm" disabled={busy}
                    onClick={() => void run(() => api.platformSetUserPlan(user.userId, p.source as PlanSource, 0).then(() => undefined), 'Plan quitado.')}>
                    Quitar
                  </button>
                )}
              </div>
            ))
          )}
          <div className="grid-2" style={{ gap: 8 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="ud-src">Dar plan</label>
              <select id="ud-src" className="select" value={source} onChange={(e) => setSource(e.target.value as PlanSource)}>
                <option value="courtesy">Cortesía</option>
                <option value="trial">Prueba</option>
                <option value="store_subscription">Pago individual (registrado a mano)</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="ud-days">Por cuánto tiempo</label>
              <select id="ud-days" className="select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={7}>7 días</option>
                <option value={30}>1 mes</option>
                <option value={90}>3 meses</option>
                <option value={180}>6 meses</option>
                <option value={365}>1 año</option>
              </select>
            </div>
          </div>
          <input className="input" aria-label="Nota del plan" placeholder="Nota (opcional), ej. transferencia 21/12" value={reference} onChange={(e) => setReference(e.target.value)} />
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void run(() => api.platformSetUserPlan(user.userId, source, days, reference).then(() => undefined), `${SOURCE_LABEL[source]} activada por ${days} días.`)}>
            Guardar plan
          </button>
        </div>

        <div className="stack" style={{ gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem' }}>Gimnasio</h3>
          {user.gyms.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No está en ningún gimnasio.</p>
          ) : (
            user.gyms.map((g) => {
              const own = gyms.find((x) => x.gymId === g.gymId)?.ownApp;
              return (
                <div key={g.gymId} className="todo-item">
                  <span>
                    <strong>{g.gymName}</strong> <span className="muted">{g.validUntil ? `hasta ${g.validUntil}` : ''}</span>
                  </span>
                  {own ? (
                    <span className="muted" style={{ fontSize: '0.8rem' }}>Se maneja en su panel</span>
                  ) : (
                    <button type="button" className="btn btn-sm btn-danger" disabled={busy}
                      onClick={() => window.confirm(`¿Quitar a ${user.name} de ${g.gymName}?`) && void run(() => api.staffEndMember(g.gymId, user.userId), `Se quitó de ${g.gymName}.`)}>
                      Quitar
                    </button>
                  )}
                </div>
              );
            })
          )}
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="ud-gym">Asignar a un gimnasio asociado</label>
            <select id="ud-gym" className="select" value={gymId} onChange={(e) => setGymId(e.target.value)}>
              <option value="">Elige un gimnasio…</option>
              {gyms.map((g) => (
                <option key={g.gymId} value={g.gymId} disabled={g.ownApp}>
                  {g.gymName}{g.ownApp ? ' (se maneja en su panel)' : ''}
                </option>
              ))}
            </select>
          </div>
          {selectedGym && info && (
            <>
              <div className="grid-2" style={{ gap: 8 }}>
                <select className="select" aria-label="Sede" value={branch} onChange={(e) => setBranch(e.target.value)}>
                  {info.branches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
                </select>
                <select className="select" aria-label="Membresía" value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {info.plans.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
                </select>
              </div>
              <input className="input" type="date" aria-label="Vigente hasta" value={until} onChange={(e) => setUntil(e.target.value)} />
              <button type="button" className="btn btn-primary" disabled={busy || !branch || !plan}
                onClick={() => void run(() => api.staffSetMember(gymId, { userId: user.userId, name: user.name, email: user.email, branchSlug: branch, planSlug: plan, validUntil: until }).then(() => undefined), `Asignado a ${selectedGym.gymName} hasta ${until}.`)}>
                Asignar membresía
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
