import { useCallback, useEffect, useState } from 'react';
import { api, type Athlete, type AthletePlan, type AthleteSummary, type CatalogExercise, type CoachComment, type CoachTemplate, type HealthFlag } from './api';
import { draftFromTemplate, emptyProgram, ProgramBuilder, type ProgramDraft } from './ProgramBuilder';
import { HealthBadge, HealthCard } from './HealthCard';

const fmt = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
/** "3 días · 18 ejercicios" o, en plantillas viejas, "6 ejercicios". */
const templateSummary = (t: CoachTemplate) => {
  if (!t.program) return `${t.exercises.length} ejercicios`;
  const ex = t.program.days.reduce((n, d) => n + d.blocks.reduce((m, b) => m + b.exercises.length, 0), 0);
  return `${t.program.days.length} ${t.program.days.length === 1 ? 'día' : 'días'} · ${ex} ejercicios`;
};

/** Coach: sus atletas (progreso, rutinas asignadas, comentarios) y sus plantillas de rutina. */
export function Coach({ coachName }: { coachName?: string | null }) {
  const [athletes, setAthletes] = useState<Athlete[] | null>(null);
  const [selected, setSelected] = useState<Athlete | null>(null);
  const [templates, setTemplates] = useState<CoachTemplate[]>([]);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [editing, setEditing] = useState<ProgramDraft | null>(null);
  const [building, setBuilding] = useState(false);
  const [flags, setFlags] = useState<Record<string, HealthFlag>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => {
    api.athletes().then((a) => { setAthletes(a); setSelected((s) => (s ? a.find((x) => x.clientId === s.clientId) ?? null : null)); }).catch((e: Error) => setMsg({ ok: false, text: e.message }));
    api.templates().then(setTemplates).catch(() => undefined);
    api.healthFlags().then(setFlags).catch(() => undefined);
  }, []);
  useEffect(() => { load(); api.catalog().then(setCatalog).catch(() => undefined); }, [load]);

  if (editing) return <section className="card wide">
    <ProgramBuilder draft={editing} catalog={catalog} title={editing.id ? 'Editar plantilla' : 'Nueva plantilla'} saveLabel="Guardar plantilla" coach={coachName ?? undefined} onCancel={() => setEditing(null)}
      onSave={async (p, d) => { await api.saveProgram(d.id ?? null, p); setEditing(null); setMsg({ ok: true, text: `Plantilla «${p.name}» guardada.` }); load(); }}/>
  </section>;

  return <>
    {building ? null : <section className="card">
      <div className="row between"><h2>Mis atletas</h2><span className="muted">{athletes?.length ?? ''}</span></div>
      <Invite make={api.coachInvite} who="atleta" where="Entrenar → Entrenar con mi coach"/>
      {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
      {athletes === null ? <p className="muted">Cargando…</p> : athletes.length === 0 ? <p className="muted">Aún no tienes atletas. Genera un código y compártelo.</p> :
        <ul className="team">{athletes.map((a) => <li key={a.clientId} className={`pick ${selected?.clientId === a.clientId ? 'on' : ''}`} onClick={() => setSelected(a)}>
          <div className="avatar">{a.name.slice(0, 1).toUpperCase()}</div>
          <div className="grow"><b>{a.name}</b><div className="muted small">{a.sessionsLast7Days} {a.sessionsLast7Days === 1 ? 'sesión' : 'sesiones'} esta semana · {a.lastSessionDate ? `última ${fmt(a.lastSessionDate)}` : 'sin sesiones'}</div></div>
          <HealthBadge flag={flags[a.clientId]}/>
          <span className="pill">{a.assignedPlans} {a.assignedPlans === 1 ? 'rutina' : 'rutinas'}</span>
        </li>)}</ul>}
      <div className="row between"><h3>Mis plantillas</h3><button className="ghost" onClick={() => setEditing(emptyProgram())}>+ Nueva</button></div>
      {templates.length === 0 ? <p className="muted small">Arma tus rutinas una vez y asígnalas a varios atletas.</p> :
        <ul className="team">{templates.map((t) => <li key={t.id}>
          <div className="grow"><b>{t.name}</b><div className="muted small">{templateSummary(t)}</div></div>
          <div className="actions">
            <button className="ghost" onClick={() => setEditing(draftFromTemplate(t))}>Editar</button>
            <button className="ghost danger" onClick={() => { if (confirm(`¿Borrar la plantilla «${t.name}»? Las rutinas ya asignadas no cambian.`)) api.deleteTemplate(t.id).then(load).catch((e: Error) => setMsg({ ok: false, text: e.message })); }}>Borrar</button>
          </div>
        </li>)}</ul>}
    </section>}
    {selected ? <AthleteDetail key={selected.clientId} athlete={selected} templates={templates} catalog={catalog} coachName={coachName ?? undefined} onBuilding={setBuilding} onChanged={load} onEnded={() => { setSelected(null); load(); }}/>
      : <section className="card"><p className="muted">Elige un atleta para ver su progreso y asignarle rutinas.</p></section>}
  </>;
}

/** Código de un solo uso (7 días) para que el socio se vincule desde la app. */
export function Invite({ make, who, where }: { make: () => Promise<{ code: string; expiresAt: string }>; who: string; where: string }) {
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [error, setError] = useState('');
  return <div className="invite">
    {code ? <><div className="code">{code.code}</div><p className="muted small">Tu {who} lo escribe en la app: <b>{where}</b>. Sirve una vez, hasta el {fmt(code.expiresAt)}.</p></>
      : <button className="ghost" onClick={() => { setError(''); make().then(setCode).catch((e: Error) => setError(e.message)); }}>Generar código para un {who} nuevo</button>}
    {error ? <p className="error">{error}</p> : null}
  </div>;
}

function AthleteDetail({ athlete, templates, catalog, coachName, onBuilding, onChanged, onEnded }: { athlete: Athlete; templates: CoachTemplate[]; catalog: CatalogExercise[]; coachName?: string; onBuilding: (on: boolean) => void; onChanged: () => void; onEnded: () => void }) {
  const [summary, setSummary] = useState<AthleteSummary | null>(null);
  const [plans, setPlans] = useState<AthletePlan[]>([]);
  const [comments, setComments] = useState<CoachComment[]>([]);
  const [assign, setAssignState] = useState<ProgramDraft | null>(null);
  const setAssign = (d: ProgramDraft | null) => { setAssignState(d); onBuilding(d !== null); };
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => {
    api.athleteSummary(athlete.clientId).then(setSummary).catch((e: Error) => setMsg({ ok: false, text: e.message }));
    api.athletePlans(athlete.clientId).then(setPlans).catch(() => undefined);
    api.comments(athlete.clientId).then(setComments).catch(() => undefined);
  }, [athlete.clientId]);
  useEffect(load, [load]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); load(); onChanged(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  const maxWeek = Math.max(1, ...(summary?.weeks ?? []).map((w) => w.done));

  if (assign) return <section className="card wide">
    <ProgramBuilder draft={{ ...assign, id: undefined }} catalog={catalog} title={`Rutina para ${athlete.name}`} saveLabel="Asignar rutina" athlete={athlete.name} coach={coachName} onCancel={() => setAssign(null)}
      onSave={async (p) => { await api.assignProgram(athlete.clientId, p); setAssign(null); setMsg({ ok: true, text: `«${p.name}» asignada. Le aparece en la app al sincronizar.` }); load(); onChanged(); }}/>
  </section>;

  return <section className="card">
    <div className="row between"><h2>{athlete.name}</h2><span className="muted small">{athlete.email ?? ''}</span></div>
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
    <HealthCard clientId={athlete.clientId}/>
    {summary ? <>
      <div className="stats">
        <div><b>{summary.sessions.length}</b><span>sesiones (28 días)</span></div>
        <div><b>{summary.cardio.length}</b><span>cardio</span></div>
        <div><b>{summary.sessions.reduce((n, s) => n + s.workingSets, 0)}</b><span>series</span></div>
      </div>
      <div className="weeks">{summary.weeks.map((w) => <div key={w.weekStart} title={`Semana del ${fmt(w.weekStart)}: ${w.done}`}><b>{w.done}</b><i style={{ height: `${Math.max(6, (w.done / maxWeek) * 50)}px` }}/><span>{fmt(w.weekStart)}</span></div>)}</div>
      {summary.topLifts.length ? <><h3>Mejores marcas</h3><ul className="plain">{summary.topLifts.slice(0, 5).map((l) => <li key={l.exercise}><span>{l.exercise}</span><b>{l.bestWeightKg} kg · 1RM ≈ {Math.round(l.e1rmKg)} kg</b></li>)}</ul></> : null}
    </> : <p className="muted">Cargando…</p>}

    <div className="row between"><h3>Rutinas asignadas</h3>
      <div className="row">
        {templates.length ? <select defaultValue="" onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); if (t) setAssign(draftFromTemplate(t)); e.target.value = ''; }}>
          <option value="" disabled>Desde plantilla…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : null}
        <button className="primary" onClick={() => setAssign(emptyProgram())}>+ Nueva rutina</button>
      </div>
    </div>
    {plans.length === 0 ? <p className="muted small">Aún no le asignas rutinas.</p> :
      <ul className="team">{plans.map((p) => <li key={p.id}>
        <div className="grow"><b>{p.name}</b><div className="muted small">{p.kind === 'program' ? `Programa · ${p.days} días` : 'Rutina'} · {p.assignedByMe ? 'tuya' : p.assignedByName ?? 'del socio'} · {fmt(p.updatedAt)}</div></div>
        {p.assignedByMe ? <button className="ghost danger" onClick={() => { if (confirm(`¿Retirar «${p.name}»? Su historial de sesiones se conserva.`)) void run(() => api.removePlan(athlete.clientId, p.id), 'Rutina retirada.'); }}>Retirar</button> : null}
      </li>)}</ul>}

    <h3>Comentarios</h3>
    <form className="row" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) void run(() => api.addComment(athlete.clientId, comment.trim()), 'Comentario enviado.').then(() => setComment('')); }}>
      <input className="grow" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} placeholder="Ej. Excelente semana, el lunes subimos peso en sentadilla"/>
      <button className="primary" disabled={!comment.trim()}>Enviar</button>
    </form>
    {comments.length ? <ul className="team">{comments.map((c) => <li key={c.id}><div className="grow">{c.body}<div className="muted small">{fmt(c.createdAt)}</div></div>
      <button className="ghost danger" onClick={() => void run(() => api.deleteComment(c.id), 'Comentario borrado.')}>✕</button></li>)}</ul> : null}
    <p className="muted small">Para platicar en tiempo real usa el chat de la app.</p>
    <button className="ghost danger" onClick={() => { if (confirm(`¿Terminar el vínculo con ${athlete.name}? Ya no verás su progreso; sus rutinas se le quedan.`)) api.endLink(athlete.linkId).then(onEnded).catch((e: Error) => setMsg({ ok: false, text: e.message })); }}>Terminar vínculo</button>
  </section>;
}
