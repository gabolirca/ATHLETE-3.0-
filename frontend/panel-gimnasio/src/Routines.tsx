import { gymName } from './gym';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExerciseList } from './ExerciseList';
import { api, type CatalogExercise, type GymRoutine, type RoutineDraft, type Tone, type Zone } from './api';

/** Mismo ícono y color que verán los socios en la app. */
export const ZONES: Array<{ id: Zone; label: string; icon: string; tone: Tone }> = [
  { id: 'pierna', label: 'Pierna', icon: '🦵', tone: 'red' }, { id: 'pecho', label: 'Pecho', icon: '🏋️', tone: 'red' },
  { id: 'espalda', label: 'Espalda', icon: '🚣', tone: 'green' }, { id: 'hombro', label: 'Hombro', icon: '💪', tone: 'amber' },
  { id: 'brazo', label: 'Brazo', icon: '🦾', tone: 'amber' }, { id: 'abdomen', label: 'Abdomen', icon: '🧘', tone: 'green' },
  { id: 'cardio', label: 'Cardio', icon: '❤️', tone: 'red' }, { id: 'libre', label: 'Libre', icon: '⚡', tone: 'amber' },
];
const TONES: Array<{ id: Tone; label: string }> = [{ id: 'red', label: 'Rojo' }, { id: 'green', label: 'Verde' }, { id: 'amber', label: 'Amarillo' }];
const zoneOf = (z: Zone) => ZONES.find((x) => x.id === z) ?? ZONES[ZONES.length - 1]!;
const empty = (): RoutineDraft => ({ name: '', focus: '', minutes: 45, zone: 'pierna', tags: [], exercises: [] });

/** Rutinas del gym: las que ven todos los socios en Entrenar e Inicio ("Hoy te toca"). */
export function Routines() {
  const [rows, setRows] = useState<GymRoutine[] | null>(null);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [draft, setDraft] = useState<RoutineDraft | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => { api.listRoutines().then(setRows).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, []);
  useEffect(() => { load(); api.catalog().then(setCatalog).catch(() => undefined); }, [load]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); load(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  async function move(i: number, d: -1 | 1) {
    if (!rows) return;
    const ids = rows.map((r) => r.id); const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    await run(() => api.orderRoutines(ids), 'Orden guardado.');
  }

  if (draft) return <section className="card wide">
    <Editor draft={draft} catalog={catalog} onCancel={() => setDraft(null)}
      onSave={async (d) => { await api.saveRoutine(d); setDraft(null); setMsg({ ok: true, text: `«${d.name}» guardada. Los socios la ven al abrir la app.` }); load(); }}/>
  </section>;

  return <section className="card wide">
    <div className="row between"><h2>Rutinas de {gymName()}</h2><button className="primary" onClick={() => setDraft(empty())}>+ Nueva rutina</button></div>
    <p className="muted small">Las ven todos los socios en Entrenar, en este orden; la app sugiere la siguiente cada día. Las ocultas no se muestran.</p>
    {msg ? <p className={msg.ok ? 'ok-text' : 'error'}>{msg.text}</p> : null}
    {rows === null ? <p className="muted">Cargando…</p> : rows.length === 0 ? <p className="muted">Aún no hay rutinas. Crea la primera.</p> :
      <ul className="routines">{rows.map((r, i) => {
        const z = zoneOf(r.zone);
        return <li key={r.id} className={r.active ? '' : 'off'}>
          <div className={`zone tone-${z.tone}`}>{z.icon}</div>
          <div className="grow">
            <b>{r.name}</b>{r.active ? null : <span className="pill warn">Oculta</span>}
            <div className="muted small">{r.exercises.length} ejercicios · {r.exercises.reduce((n, e) => n + e.sets, 0)} series · {r.minutes} min{r.focus ? ` · ${r.focus}` : ''}</div>
            <div className="tags">{r.tags.map((t) => <span key={t.label} className={`tag tone-${t.tone}`}>{t.label}</span>)}</div>
          </div>
          <div className="actions">
            <button className="ghost" title="Subir" disabled={i === 0} onClick={() => void move(i, -1)}>↑</button>
            <button className="ghost" title="Bajar" disabled={i === rows.length - 1} onClick={() => void move(i, 1)}>↓</button>
            <button className="ghost" onClick={() => setDraft({ id: r.id, name: r.name, focus: r.focus ?? '', minutes: r.minutes, zone: r.zone, tags: r.tags, exercises: r.exercises, active: r.active })}>Editar</button>
            <button className="ghost" onClick={() => void run(() => api.saveRoutine({ id: r.id, name: r.name, focus: r.focus ?? '', minutes: r.minutes, zone: r.zone, tags: r.tags, exercises: r.exercises, active: !r.active }), r.active ? 'Rutina oculta.' : 'Rutina visible.')}>{r.active ? 'Ocultar' : 'Mostrar'}</button>
            <button className="ghost danger" onClick={() => { if (confirm(`¿Borrar «${r.name}»? Los socios dejarán de verla. Su historial no se pierde.`)) void run(() => api.deleteRoutine(r.id), 'Rutina borrada.'); }}>Borrar</button>
          </div>
        </li>;
      })}</ul>}
  </section>;
}

function Editor({ draft, catalog, onSave, onCancel }: { draft: RoutineDraft; catalog: CatalogExercise[]; onSave: (d: RoutineDraft) => Promise<void>; onCancel: () => void }) {
  const [d, setD] = useState<RoutineDraft>(draft);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<RoutineDraft>) => setD((x) => ({ ...x, ...patch }));

  async function save() {
    setError('');
    if (d.name.trim().length < 2) { setError('Ponle nombre a la rutina.'); return; }
    if (!d.exercises.length) { setError('Agrega al menos un ejercicio.'); return; }
    setBusy(true);
    try { await onSave({ ...d, tags: d.tags.filter((t) => t.label.trim()) }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return <div className="stack">
    <div className="row between"><h2>{d.id ? 'Editar rutina' : 'Nueva rutina'}</h2><button className="ghost" onClick={onCancel}>Cancelar</button></div>
    <div className="row">
      <label className="grow">Nombre<input value={d.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} placeholder="Ej. Pierna pesada"/></label>
      <label className="grow">Enfoque (opcional)<input value={d.focus} maxLength={60} onChange={(e) => set({ focus: e.target.value })} placeholder="Ej. Cuádriceps y glúteo"/></label>
      <label style={{ width: 120 }}>Minutos<input type="number" min={10} max={180} value={d.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })}/></label>
    </div>

    <div className="stack-sm"><span className="label">Ícono (así se ve en la app)</span>
      <div className="zones">{ZONES.map((z) => <button key={z.id} type="button" className={`zone-pick tone-${z.tone} ${d.zone === z.id ? 'on' : ''}`} onClick={() => set({ zone: z.id })}><span>{z.icon}</span>{z.label}</button>)}</div>
    </div>

    <div className="stack-sm"><span className="label">Etiquetas de músculo (máximo 4)</span>
      {d.tags.map((t, i) => <div key={i} className="row">
        <input className="grow" value={t.label} maxLength={20} onChange={(e) => set({ tags: d.tags.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} placeholder="Ej. Glúteo"/>
        <select value={t.tone} onChange={(e) => set({ tags: d.tags.map((x, j) => (j === i ? { ...x, tone: e.target.value as Tone } : x)) })}>{TONES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <button type="button" className="ghost" onClick={() => set({ tags: d.tags.filter((_, j) => j !== i) })}>Quitar</button>
      </div>)}
      {d.tags.length < 4 ? <button type="button" className="ghost" onClick={() => set({ tags: [...d.tags, { label: '', tone: TONES[d.tags.length % 3]!.id }] })}>+ Etiqueta</button> : null}
    </div>

    <ExerciseList value={d.exercises} onChange={(exercises) => set({ exercises })} catalog={catalog}/>

    {error ? <p className="error">{error}</p> : null}
    <div className="row"><button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Guardando…' : 'Guardar rutina'}</button><button className="ghost" onClick={onCancel}>Cancelar</button></div>
  </div>;
}
