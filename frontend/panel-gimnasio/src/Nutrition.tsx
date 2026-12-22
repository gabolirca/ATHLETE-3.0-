import { useCallback, useEffect, useMemo, useState } from 'react';
import { macrosFromEquivalents, SMAE_GROUP_IDS, SMAE_GROUPS, sumMacros, type Equivalents, type SmaeGroup } from '../../../shared/domain/src/smae';
import { api, deletePlanPdf, openPlanPdf, uploadPlanPdf, type DietMeal, type Patient, type PatientPlan, type PlanFile, type HealthFlag } from './api';
import { Invite } from './Coach';
import { HealthBadge, HealthCard } from './HealthCard';
import { dietHtml, dietText } from './dietPdf';
import { GROUP_ICON } from '../../../shared/domain/src/foods';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmt = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
const DEFAULT_MEALS: DietMeal[] = [
  { label: 'Desayuno', time: '08:00', equivalents: {}, note: null }, { label: 'Colación', time: '11:00', equivalents: {}, note: null },
  { label: 'Comida', time: '14:30', equivalents: {}, note: null }, { label: 'Colación', time: '18:00', equivalents: {}, note: null },
  { label: 'Cena', time: '21:00', equivalents: {}, note: null },
];
const describe = (eq: Record<string, number>) => SMAE_GROUP_IDS.filter((g) => eq[g]).map((g) => `${eq[g]} ${SMAE_GROUPS[g].label.toLowerCase()}`).join(' · ');

/** Nutriólogo: sus pacientes y su plan de alimentación por equivalentes (SMAE). El plan le llega al socio a la app. */
export function Nutrition() {
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [error, setError] = useState('');
  const [flags, setFlags] = useState<Record<string, HealthFlag>>({});
  const load = useCallback(() => {
    api.healthFlags().then(setFlags).catch(() => undefined);
    api.patients().then((p) => { setPatients(p); setSelected((s) => (s ? p.find((x) => x.clientId === s.clientId) ?? null : null)); }).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  return <>
    <section className="card">
      <div className="row between"><h2>Mis pacientes</h2><span className="muted">{patients?.length ?? ''}</span></div>
      <Invite make={api.nutriInvite} who="paciente" where="Nutrición → Con mi nutriólogo"/>
      {error ? <p className="error">{error}</p> : null}
      {patients === null ? <p className="muted">Cargando…</p> : patients.length === 0 ? <p className="muted">Aún no tienes pacientes. Genera un código y compártelo.</p> :
        <ul className="team">{patients.map((p) => <li key={p.clientId} className={`pick ${selected?.clientId === p.clientId ? 'on' : ''}`} onClick={() => setSelected(p)}>
          <div className="avatar">{p.name.slice(0, 1).toUpperCase()}</div>
          <div className="grow"><b>{p.name}</b><div className="muted small">{p.plan ? `${p.plan.name || 'Plan'} · desde ${fmt(p.plan.effectiveFrom)}${p.plan.source === 'assigned' ? '' : ' (lo hizo él)'}` : 'Sin plan'}</div></div>
          <HealthBadge flag={flags[p.clientId]}/>
        </li>)}</ul>}
    </section>
    {selected ? <PatientDetail key={selected.clientId} patient={selected} onSaved={load} onEnded={() => { setSelected(null); load(); }}/>
      : <section className="card"><p className="muted">Elige un paciente para ver y asignar su plan.</p></section>}
  </>;
}

function PatientDetail({ patient, onSaved, onEnded }: { patient: Patient; onSaved: () => void; onEnded: () => void }) {
  const [plan, setPlan] = useState<PatientPlan | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => { api.patientPlan(patient.clientId).then(setPlan).catch((e: Error) => { setPlan(null); setMsg({ ok: false, text: e.message }); }); }, [patient.clientId]);
  useEffect(load, [load]);
  const total = plan ? sumMacros(plan.meals.map((m) => macrosFromEquivalents(m.equivalents as Equivalents))) : null;

  if (editing) return <section className="card wide-right">
    <DietEditor patient={patient} base={plan ?? null} onCancel={() => setEditing(false)}
      onSaved={() => { setEditing(false); setMsg({ ok: true, text: 'Plan asignado. Le aparece en la app al sincronizar.' }); load(); onSaved(); }}/>
  </section>;

  return <section className="card">
    <h2>{patient.name}</h2>
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
    <HealthCard clientId={patient.clientId}/>
    <PlanFiles patient={patient}/>
    <div className="row between files"><h3>Plan armado en el panel</h3><button className="ghost" onClick={() => setEditing(true)}>{plan ? 'Editar' : 'Armar plan aquí'}</button></div>
    {plan === undefined ? <p className="muted">Cargando…</p> : plan === null ? <p className="muted small">Opcional: arma aquí un plan por equivalentes y descárgalo en PDF.</p> : <>
      <p className="muted small">{plan.name || 'Plan'} · vigente desde el {fmt(plan.effectiveFrom)} · {plan.source === 'assigned' ? `asignado por ${plan.assignedByName ?? 'ti'}` : 'lo capturó el socio'}</p>
      {total ? <div className="stats"><div><b>{total.kcal}</b><span>kcal</span></div><div><b>{total.proteinG} g</b><span>proteína</span></div><div><b>{total.carbsG} g</b><span>carbohidratos</span></div><div><b>{total.fatG} g</b><span>grasa</span></div></div> : null}
      <ul className="plain">{plan.meals.map((m, i) => <li key={i}><span><b>{m.label}</b>{m.time ? ` · ${m.time}` : ''}<br/><span className="muted small">{describe(m.equivalents) || '—'}{m.note ? ` · ${m.note}` : ''}</span></span></li>)}</ul>
      {plan.notes ? <p className="muted small">Notas: {plan.notes}</p> : null}
      <div className="row">
        <button className="ghost" onClick={() => {
          const w = window.open('', '_blank');
          if (!w) { setMsg({ ok: false, text: 'Permite las ventanas emergentes para descargar el PDF.' }); return; }
          w.document.write(dietHtml(plan, patient.name, new URL('./', window.location.href).href)); w.document.close();
        }}>Descargar PDF</button>
        <a className="ghost wa" href={`https://wa.me/?text=${encodeURIComponent(dietText(plan, patient.name))}`} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
      </div>
      <p className="muted small">El PDF se guarda desde la ventana de impresión (Guardar como PDF). En WhatsApp eliges el contacto; también puedes adjuntar el PDF.</p>
    </>}
    <button className="ghost danger" onClick={() => { if (confirm(`¿Terminar el vínculo con ${patient.name}? Su plan actual se le queda.`)) api.endLink(patient.linkId).then(onEnded).catch((e: Error) => setMsg({ ok: false, text: e.message })); }}>Terminar vínculo</button>
  </section>;
}

function DietEditor({ patient, base, onSaved, onCancel }: { patient: Patient; base: PatientPlan | null; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(base?.name ?? 'Plan de alimentación');
  const [from, setFrom] = useState(today());
  const [meals, setMeals] = useState<DietMeal[]>(base?.meals.length ? base.meals.map((m) => ({ ...m, equivalents: { ...m.equivalents } })) : DEFAULT_MEALS.map((m) => ({ ...m, equivalents: {} })));
  const [notes, setNotes] = useState(base?.notes ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const total = useMemo(() => sumMacros(meals.map((m) => macrosFromEquivalents(m.equivalents as Equivalents))), [meals]);
  const setMeal = (i: number, patch: Partial<DietMeal>) => setMeals(meals.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const setEq = (i: number, g: SmaeGroup, n: number) => {
    const eq = { ...meals[i]!.equivalents };
    const v = Math.min(20, Math.max(0, Math.round(n * 2) / 2));
    if (v > 0) eq[g] = v; else delete eq[g];
    setMeal(i, { equivalents: eq });
  };

  async function save() {
    setError('');
    if (!meals.length) { setError('Agrega al menos un tiempo de comida.'); return; }
    if (meals.some((m) => !m.label.trim())) { setError('Cada tiempo de comida necesita nombre.'); return; }
    if (total.kcal < 800) { setError(`El plan suma ${total.kcal} kcal; el mínimo es 800. Agrega raciones.`); return; }
    setBusy(true);
    try {
      await api.assignDiet(patient.clientId, {
        effectiveFrom: from, name: name.trim(), notes: notes.trim() || null,
        meals: meals.map((m) => ({ label: m.label.trim(), time: m.time || null, equivalents: m.equivalents, note: m.note?.trim() || null })),
        energyKcal: total.kcal, proteinG: total.proteinG, carbsG: total.carbsG, fatG: total.fatG,
      });
      onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return <div className="stack">
    <div className="row between"><h2>Plan para {patient.name}</h2><button className="ghost" onClick={onCancel}>Cancelar</button></div>
    <div className="row">
      <label className="grow">Nombre del plan<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)}/></label>
      <label>Vigente desde<input type="date" value={from} min={today()} onChange={(e) => setFrom(e.target.value)}/></label>
    </div>
    <div className="stats sticky"><div><b>{total.kcal}</b><span>kcal</span></div><div><b>{total.proteinG} g</b><span>proteína</span></div><div><b>{total.carbsG} g</b><span>carbohidratos</span></div><div><b>{total.fatG} g</b><span>grasa</span></div></div>
    {meals.map((m, i) => {
      const mm = macrosFromEquivalents(m.equivalents as Equivalents);
      const used = SMAE_GROUP_IDS.filter((g) => m.equivalents[g]);
      const free = SMAE_GROUP_IDS.filter((g) => !m.equivalents[g]);
      return <div key={i} className="meal">
        <div className="row">
          <label className="grow">Tiempo de comida<input value={m.label} maxLength={40} onChange={(e) => setMeal(i, { label: e.target.value })}/></label>
          <label style={{ width: 160 }}>Hora<input type="time" value={m.time ?? ''} onChange={(e) => setMeal(i, { time: e.target.value || null })}/></label>
          <span className="muted small">{mm.kcal} kcal</span>
          <button type="button" className="ghost danger" onClick={() => setMeals(meals.filter((_, j) => j !== i))}>Quitar</button>
        </div>
        {used.map((g) => <div key={g} className="eq-row">
          <img className="food-ico" src={`./alimentos/${GROUP_ICON[g]}.png`} alt=""/>
          <span className="grow"><b>{SMAE_GROUPS[g].label}</b><br/><span className="muted small">{SMAE_GROUPS[g].example}</span></span>
          <div className="stepper">
            <button type="button" className="ghost" onClick={() => setEq(i, g, (m.equivalents[g] ?? 0) - 0.5)}>−</button>
            <b>{m.equivalents[g]}</b>
            <button type="button" className="ghost" onClick={() => setEq(i, g, (m.equivalents[g] ?? 0) + 0.5)}>+</button>
          </div>
        </div>)}
        <div className="row">
          <select value="" onChange={(e) => { if (e.target.value) setEq(i, e.target.value as SmaeGroup, 1); }}>
            <option value="">+ Agregar grupo de alimento…</option>{free.map((g) => <option key={g} value={g}>{SMAE_GROUPS[g].label}</option>)}</select>
          <input className="grow" value={m.note ?? ''} maxLength={300} onChange={(e) => setMeal(i, { note: e.target.value })} placeholder="Nota (opcional): ej. avena con plátano"/>
        </div>
      </div>;
    })}
    {meals.length < 10 ? <button type="button" className="ghost" onClick={() => setMeals([...meals, { label: 'Colación', time: null, equivalents: {}, note: null }])}>+ Tiempo de comida</button> : null}
    <label>Indicaciones generales (opcional)<input value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. 2 litros de agua al día"/></label>
    {error ? <p className="error">{error}</p> : null}
    <div className="row"><button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Asignando…' : 'Asignar plan'}</button><button className="ghost" onClick={onCancel}>Cancelar</button></div>
  </div>;
}

/** Planes en PDF: el nutriólogo sube el suyo (con su membrete) y el paciente lo abre en la app. */
function PlanFiles({ patient }: { patient: Patient }) {
  const [files, setFiles] = useState<PlanFile[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('Plan de alimentación');
  const [from, setFrom] = useState(today());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => { api.planFiles(patient.clientId).then(setFiles).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [patient.clientId]);
  useEffect(load, [load]);
  async function upload(e: React.FormEvent) {
    e.preventDefault(); if (!file) return;
    setBusy(true); setMsg(null);
    try { await uploadPlanPdf(patient.clientId, file, title.trim(), from); setFile(null); (e.target as HTMLFormElement).reset(); setMsg({ ok: true, text: 'PDF subido. Le aparece en la app, en Nutrición.' }); load(); }
    catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
    finally { setBusy(false); }
  }
  return <div className="stack-sm">
    <h3>Planes en PDF</h3>
    <p className="muted small">Sube el plan que ya armas (con tu membrete). {patient.name.split(' ')[0]} lo abre en la app.</p>
    <form className="stack-sm" onSubmit={upload}>
      <label className="drop">{file ? <b>{file.name}</b> : <span>Elegir PDF…</span>}<input type="file" accept="application/pdf,.pdf" required onChange={(e) => setFile(e.target.files?.[0] ?? null)}/></label>
      <div className="row">
        <label className="grow">Título<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)}/></label>
        <label>Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label>
        <button className="primary" disabled={busy || !file || title.trim().length < 2}>{busy ? 'Subiendo…' : 'Subir'}</button>
      </div>
    </form>
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
    {files?.length ? <ul className="team">{files.map((f, i) => <li key={f.id}>
      <div className="pdf-ico">PDF</div>
      <div className="grow"><b>{f.title}</b>{i === 0 ? <span className="pill ok" style={{ marginLeft: 8 }}>Vigente</span> : null}<div className="muted small">Desde el {fmt(f.effectiveFrom)}{f.sizeBytes ? ` · ${Math.max(1, Math.round(f.sizeBytes / 1024))} KB` : ''}</div></div>
      <button className="ghost" onClick={() => { const w = window.open('', '_blank'); openPlanPdf(f.path).then((u) => { if (w) w.location.href = u; else window.location.href = u; }).catch((e: Error) => { w?.close(); setMsg({ ok: false, text: e.message }); }); }}>Abrir</button>
      <button className="ghost danger" onClick={() => { if (confirm(`¿Quitar «${f.title}»? ${patient.name.split(' ')[0]} ya no lo verá en la app.`)) deletePlanPdf(f.id).then(load).catch((e: Error) => setMsg({ ok: false, text: e.message })); }}>Quitar</button>
    </li>)}</ul> : files ? <p className="muted small">Aún no hay PDFs.</p> : null}
  </div>;
}
