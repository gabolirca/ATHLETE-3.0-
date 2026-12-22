import { useCallback, useEffect, useMemo, useState } from 'react';
import { gymPrefix } from './gym';
import { api, type Appointment, type AppointmentStatus, type AvailabilityRule, type GymInfo } from './api';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mondayOf = (d: Date) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const time = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
const STATUS: Record<AppointmentStatus, [string, string]> = { booked: ['Agendada', ''], done: ['Asistió', 'ok'], no_show: ['No asistió', 'warn'], cancelled: ['Cancelada', 'bad'] };
const TIMES = Array.from({ length: 34 }, (_, i) => `${pad(6 + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

/** Agenda del nutriólogo o coach: la semana con sus citas y su disponibilidad para que los socios aparten. */
export function Agenda({ gym }: { gym: GymInfo }) {
  const [tab, setTab] = useState<'semana' | 'horario'>('semana');
  return <section className="card wide">
    <div className="row between">
      <div className="seg seg-inline" role="tablist">{([['semana', 'Semana'], ['horario', 'Mi horario']] as const).map(([k, t]) =>
        <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
    </div>
    {tab === 'semana' ? <Week/> : <Availability gym={gym}/>}
  </section>;
}

function Week() {
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [items, setItems] = useState<Appointment[] | null>(null);
  const [people, setPeople] = useState<Array<{ id: string; name: string }>>([]);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => { api.agenda(ymd(monday), ymd(addDays(monday, 6))).then(setItems).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [monday]);
  useEffect(load, [load]);
  useEffect(() => {
    void Promise.allSettled([api.patients(), api.athletes()]).then(([p, a]) => {
      const map = new Map<string, string>();
      if (p.status === 'fulfilled') p.value.forEach((x) => map.set(x.clientId, x.name));
      if (a.status === 'fulfilled') a.value.forEach((x) => map.set(x.clientId, x.name));
      setPeople([...map].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name, 'es')));
    });
  }, []);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); load(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday, i)), [monday]);
  const byDay = useMemo(() => { const m = new Map<string, Appointment[]>(); (items ?? []).forEach((a) => { const k = dayKey(a.startsAt); m.set(k, [...(m.get(k) ?? []), a]); }); return m; }, [items]);
  const active = (items ?? []).filter((a) => a.status !== 'cancelled').length;
  const todayKey = ymd(new Date());
  return <div className="stack">
    <div className="row between">
      <div className="row week-nav">
        <button className="ghost" aria-label="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}>‹</button>
        <b>{monday.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} – {addDays(monday, 6).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}</b>
        <button className="ghost" aria-label="Semana siguiente" onClick={() => setMonday(addDays(monday, 7))}>›</button>
        <button className="ghost" onClick={() => setMonday(mondayOf(new Date()))}>Hoy</button>
      </div>
      <div className="row"><span className="muted small">{active} {active === 1 ? 'cita' : 'citas'}</span><button className="primary" onClick={() => setAdding(!adding)}>+ Agendar</button></div>
    </div>
    {adding ? <BookFor people={people} onDone={(ok) => { setAdding(false); if (ok) { setMsg({ ok: true, text: 'Cita agendada.' }); load(); } }}/> : null}
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
    {items === null ? <p className="muted">Cargando…</p> : <div className="days">{days.map((d) => {
      const k = ymd(d); const list = byDay.get(k) ?? [];
      return <div key={k} className={`day ${k === todayKey ? 'today' : ''}`}>
        <div className="day-head"><b>{WEEKDAYS[(d.getDay() + 6) % 7]}</b><span>{d.getDate()}</span></div>
        {list.length === 0 ? <p className="muted small">Sin citas</p> : list.map((a) => <article key={a.id} className={`appt ${a.status}`}>
          <div className="row between"><b>{time(a.startsAt)} – {time(a.endsAt)}</b><span className={`pill ${STATUS[a.status][1]}`}>{STATUS[a.status][0]}</span></div>
          <div><b className="who-name">{a.clientName}</b><div className="muted small">{a.branchName?.replace(gymPrefix(), '') ?? ''}{a.note ? ` · “${a.note}”` : ''}</div></div>
          {a.status === 'booked' ? <div className="actions">
            <button className="ghost" onClick={() => void run(() => api.updateAppointment(a.id, { minutes: a.minutes === 30 ? 60 : 30 }), a.minutes === 30 ? 'Ahora dura 1 hora.' : 'Ahora dura 30 min.')}>{a.minutes === 30 ? '1 h' : '30 min'}</button>
            <button className="ghost" onClick={() => void run(() => api.updateAppointment(a.id, { status: 'done' }), 'Marcada como asistió.')}>Asistió</button>
            <button className="ghost" onClick={() => void run(() => api.updateAppointment(a.id, { status: 'no_show' }), 'Marcada como no asistió.')}>No vino</button>
            <button className="ghost danger" onClick={() => { if (confirm(`¿Cancelar la cita de ${a.clientName}?`)) void run(() => api.cancelAppointment(a.id), 'Cita cancelada.'); }}>Cancelar</button>
          </div> : a.status !== 'cancelled' ? <button className="link" onClick={() => void run(() => api.updateAppointment(a.id, { status: 'booked' }), 'Regresó a agendada.')}>Deshacer</button> : null}
        </article>)}
      </div>;
    })}</div>}
  </div>;
}

function BookFor({ people, onDone }: { people: Array<{ id: string; name: string }>; onDone: (ok: boolean) => void }) {
  const [who, setWho] = useState('');
  const [date, setDate] = useState(ymd(new Date()));
  const [at, setAt] = useState('16:00');
  const [minutes, setMinutes] = useState(30);
  const [error, setError] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault(); setError('');
    try { await api.bookFor(who, `${date}T${at}:00-06:00`, minutes); onDone(true); } catch (err) { setError((err as Error).message); }
  }
  if (!people.length) return <p className="muted small create">Primero vincula a un paciente o atleta (con su código). Los socios también pueden apartar desde la app.</p>;
  return <form className="row create" onSubmit={save}>
    <label className="grow">Paciente o atleta<select required value={who} onChange={(e) => setWho(e.target.value)}><option value="" disabled>Elige…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>Día<input type="date" required value={date} onChange={(e) => setDate(e.target.value)}/></label>
    <label>Hora<select value={at} onChange={(e) => setAt(e.target.value)}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></label>
    <label>Duración<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}><option value={30}>30 min</option><option value={45}>45 min</option><option value={60}>1 hora</option></select></label>
    <button className="primary">Agendar</button><button type="button" className="ghost" onClick={() => onDone(false)}>Cancelar</button>
    {error ? <p className="error" style={{ flexBasis: '100%' }}>{error}</p> : null}
  </form>;
}

function Availability({ gym }: { gym: GymInfo }) {
  const [rules, setRules] = useState<AvailabilityRule[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { api.availability().then(setRules).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, []);
  if (!rules) return <p className="muted">Cargando…</p>;
  const set = (i: number, patch: Partial<AvailabilityRule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const def = gym.branches[0]?.slug ?? null;
  return <div className="stack">
    <p className="muted small">Los socios ven huecos de 30 minutos dentro de estos horarios y apartan desde la app (hasta 30 días antes). Pueden cancelar hasta 24 h antes. Tú puedes alargar una cita a 1 hora desde la agenda.</p>
    {WEEKDAYS.map((name, idx) => {
      const wd = idx + 1; const mine = rules.map((r, i) => [r, i] as const).filter(([r]) => r.weekday === wd);
      return <div key={wd} className="avail-row">
        <b>{name}</b>
        <div className="stack-sm grow">
          {mine.length === 0 ? <span className="muted small">Sin consulta</span> : mine.map(([r, i]) => <div key={i} className="row">
            <select value={r.start} onChange={(e) => set(i, { start: e.target.value })}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select>
            <span className="muted">a</span>
            <select value={r.end} onChange={(e) => set(i, { end: e.target.value })}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select>
            <select value={r.branch ?? ''} onChange={(e) => set(i, { branch: e.target.value || null })}>{gym.branches.map((b) => <option key={b.slug} value={b.slug}>{b.name.replace(gymPrefix(), '')}</option>)}</select>
            <button className="ghost danger" onClick={() => setRules(rules.filter((_, j) => j !== i))}>Quitar</button>
          </div>)}
        </div>
        <button className="ghost" onClick={() => setRules([...rules, { weekday: wd, start: '16:00', end: '20:00', branch: def }])}>+ Horario</button>
      </div>;
    })}
    <div className="row"><button className="primary" onClick={() => { setMsg(null); api.setAvailability(rules).then((r) => { setRules(r); setMsg({ ok: true, text: 'Horario guardado. Los socios ya pueden apartar.' }); }).catch((e: Error) => setMsg({ ok: false, text: e.message })); }}>Guardar horario</button></div>
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
  </div>;
}
