import { useMemo, useState } from 'react';
import type { CatalogExercise, RoutineExercise } from './api';

const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Lista de ejercicios del catálogo con series, reps y descanso; buscar para agregar, ordenar y quitar. */
export function ExerciseList({ value, onChange, catalog, max = 15 }: { value: RoutineExercise[]; onChange: (v: RoutineExercise[]) => void; catalog: CatalogExercise[]; max?: number }) {
  const [q, setQ] = useState('');
  const names = useMemo(() => new Map(catalog.map((c) => [c.slug, c.name])), [catalog]);
  const found = useMemo(() => {
    const t = fold(q.trim());
    if (t.length < 2) return [];
    return catalog.filter((c) => fold(`${c.name} ${c.muscles}`).includes(t)).slice(0, 8);
  }, [q, catalog]);
  const setEx = (i: number, patch: Partial<RoutineExercise>) => onChange(value.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const move = (i: number, d: -1 | 1) => { const xs = [...value]; const j = i + d; if (j < 0 || j >= xs.length) return; [xs[i], xs[j]] = [xs[j]!, xs[i]!]; onChange(xs); };
  const totalSets = value.reduce((n, e) => n + e.sets, 0);
  return <div className="stack-sm">
    <span className="label">Ejercicios ({value.length} · {totalSets} series)</span>
    {value.map((e, i) => <div key={`${e.slug}-${i}`} className="ex-row">
      <span className="ex-n">{i + 1}</span>
      <b className="grow">{names.get(e.slug) ?? e.slug}</b>
      <label>Series<input type="number" min={1} max={10} value={e.sets} onChange={(x) => setEx(i, { sets: Number(x.target.value) })}/></label>
      <label>Reps<input type="number" min={1} max={50} value={e.reps} onChange={(x) => setEx(i, { reps: Number(x.target.value) })}/></label>
      <label>Descanso (s)<input type="number" min={15} max={600} step={15} value={e.restSeconds} onChange={(x) => setEx(i, { restSeconds: Number(x.target.value) })}/></label>
      <div className="actions"><button type="button" className="ghost" disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button type="button" className="ghost" disabled={i === value.length - 1} onClick={() => move(i, 1)}>↓</button><button type="button" className="ghost danger" onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button></div>
    </div>)}
    {value.length < max ? <div className="search">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ejercicio para agregar (ej. sentadilla, polea, glúteo)…"/>
      {found.length ? <ul className="results">{found.map((c) => <li key={c.slug}><button type="button" onClick={() => { onChange([...value, { slug: c.slug, sets: 3, reps: 10, restSeconds: 90 }]); setQ(''); }}>
        <b>{c.name}</b><span className="muted small">{c.muscles}</span></button></li>)}</ul> : q.trim().length >= 2 ? <p className="muted small">Sin resultados.</p> : null}
    </div> : <p className="muted small">Máximo {max} ejercicios.</p>}
  </div>;
}
