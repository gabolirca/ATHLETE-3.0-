import { useMemo, useState } from 'react';
import type { CatalogExercise, CoachProgram, CoachTemplate } from './api';
import { programHtml, programText } from './programPoster';

const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// En el editor todo es texto: el coach escribe lo que quiera y nada viene prellenado.
type ExDraft = { slug: string; sets: string; reps: string; weightKg: string; notes: string };
type BlockDraft = { restSeconds: string; exercises: ExDraft[] };
type DayDraft = { name: string; notes: string; blocks: BlockDraft[] };
export type ProgramDraft = { id?: string; name: string; notes: string; days: DayDraft[] };

const newDay = (n: number): DayDraft => ({ name: `Día ${n}`, notes: '', blocks: [] });
const newEx = (slug: string): ExDraft => ({ slug, sets: '', reps: '', weightKg: '', notes: '' });
export const emptyProgram = (): ProgramDraft => ({ name: '', notes: '', days: [newDay(1)] });
const str = (v: number | null | undefined) => (v == null ? '' : String(v));

export function draftFromProgram(p: CoachProgram, id?: string): ProgramDraft {
  return { id, name: p.name, notes: p.notes ?? '', days: p.days.map((d) => ({ name: d.name, notes: d.notes ?? '', blocks: d.blocks.map((b) => ({
    restSeconds: str(b.restSeconds), exercises: b.exercises.map((e) => ({ slug: e.slug, sets: str(e.sets), reps: e.reps ?? '', weightKg: str(e.weightKg), notes: e.notes ?? '' })) })) })) };
}
/** Las plantillas viejas (lista de ejercicios) se abren como un día con un bloque por ejercicio. */
export function draftFromTemplate(t: CoachTemplate): ProgramDraft {
  if (t.program) return draftFromProgram(t.program, t.id);
  return { id: t.id, name: t.name, notes: t.notes ?? '', days: [{ name: t.name, notes: '', blocks: t.exercises.map((e) => ({
    restSeconds: String(e.restSeconds), exercises: [{ slug: e.slug, sets: String(e.sets), reps: String(e.reps), weightKg: '', notes: '' }] })) }] };
}

const num = (s: string) => { const t = s.trim().replace(',', '.'); return t === '' ? null : Number(t); };
/** Convierte el borrador al formato del servidor y dice qué falta, en palabras del coach. */
export function toProgram(d: ProgramDraft): { program?: CoachProgram; error?: string } {
  if (d.name.trim().length < 2) return { error: 'Ponle nombre a la rutina.' };
  for (const day of d.days) {
    if (!day.name.trim()) return { error: 'Cada día necesita nombre.' };
    if (!day.blocks.length) return { error: `«${day.name}» no tiene ejercicios.` };
    for (const [bi, b] of day.blocks.entries()) {
      const rest = num(b.restSeconds);
      if (rest !== null && (!Number.isInteger(rest) || rest < 0 || rest > 600)) return { error: `«${day.name}», bloque ${bi + 1}: descanso de 0 a 600 segundos.` };
      for (const e of b.exercises) {
        const sets = num(e.sets);
        if (sets === null || !Number.isInteger(sets) || sets < 1 || sets > 10) return { error: `«${day.name}», bloque ${bi + 1}: escribe las series (1 a 10) de cada ejercicio.` };
        const w = num(e.weightKg);
        if (w !== null && (Number.isNaN(w) || w < 0 || w > 500)) return { error: `«${day.name}», bloque ${bi + 1}: peso de 0 a 500 kg.` };
      }
    }
  }
  return { program: { name: d.name.trim(), notes: d.notes.trim() || null, days: d.days.map((day) => ({ name: day.name.trim(), notes: day.notes.trim() || null,
    blocks: day.blocks.map((b) => ({ restSeconds: num(b.restSeconds), exercises: b.exercises.map((e) => ({
      slug: e.slug, sets: num(e.sets)!, reps: e.reps.trim() || null, weightKg: num(e.weightKg), notes: e.notes.trim() || null })) })) })) } };
}

/** Miniatura del ejercicio. Cuando lleguen los GIF del catálogo se muestran aquí; mientras, el músculo que trabaja. */
function Thumb({ ex }: { ex: CatalogExercise | undefined }) {
  const muscle = ex?.muscles.split(',')[0]?.trim() || '';
  return <div className="pb-thumb" title={ex?.muscles}>
    <svg viewBox="0 0 64 32" aria-hidden="true"><rect x="2" y="10" width="6" height="12" rx="2"/><rect x="9" y="6" width="6" height="20" rx="2"/><rect x="15" y="14" width="34" height="4" rx="2"/><rect x="49" y="6" width="6" height="20" rx="2"/><rect x="56" y="10" width="6" height="12" rx="2"/></svg>
    <span>{muscle}</span>
  </div>;
}

function Search({ catalog, onPick, placeholder, autoFocus }: { catalog: CatalogExercise[]; onPick: (slug: string) => void; placeholder: string; autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const found = useMemo(() => {
    const t = fold(q.trim());
    return t.length < 2 ? [] : catalog.filter((c) => fold(`${c.name} ${c.muscles}`).includes(t)).slice(0, 8);
  }, [q, catalog]);
  return <div className="search">
    <input value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} placeholder={placeholder}/>
    {found.length ? <ul className="results">{found.map((c) => <li key={c.slug}><button type="button" onClick={() => { onPick(c.slug); setQ(''); }}>
      <b>{c.name}</b><span className="muted small">{c.muscles}</span></button></li>)}</ul> : q.trim().length >= 2 ? <p className="muted small">Sin resultados.</p> : null}
  </div>;
}

/**
 * Constructor de rutinas del coach, en el formato de sus hojas: días con nombre, bloques numerados y, dentro de cada
 * bloque, 1 ejercicio (serie normal), 2 (biserie) o 3–4 (triserie) separados por "VS". Cada ejercicio lleva lo que el
 * coach quiera: series, reps (número, rango, "al fallo", "12/10/8"), peso y una nota (drop set, tempo…).
 */
export function ProgramBuilder({ draft, catalog, title, saveLabel, athlete, coach, onSave, onCancel }: {
  draft: ProgramDraft; catalog: CatalogExercise[]; title: string; saveLabel: string; athlete?: string; coach?: string;
  onSave: (p: CoachProgram, d: ProgramDraft) => Promise<void>; onCancel: () => void;
}) {
  const [d, setD] = useState<ProgramDraft>(draft);
  const [dayIx, setDayIx] = useState(0);
  const [adding, setAdding] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const bySlug = useMemo(() => new Map(catalog.map((c) => [c.slug, c])), [catalog]);
  const day = d.days[dayIx] ?? d.days[0]!;

  const setDay = (patch: Partial<DayDraft>) => setD((cur) => ({ ...cur, days: cur.days.map((x, i) => (i === dayIx ? { ...x, ...patch } : x)) }));
  const setBlocks = (fn: (b: BlockDraft[]) => BlockDraft[]) => setDay({ blocks: fn(day.blocks) });
  const setBlock = (bi: number, patch: Partial<BlockDraft>) => setBlocks((bs) => bs.map((b, i) => (i === bi ? { ...b, ...patch } : b)));
  const setEx = (bi: number, ei: number, patch: Partial<ExDraft>) => setBlock(bi, { exercises: day.blocks[bi]!.exercises.map((e, j) => (j === ei ? { ...e, ...patch } : e)) });
  const moveBlock = (bi: number, dir: -1 | 1) => setBlocks((bs) => { const xs = [...bs]; const j = bi + dir; if (j < 0 || j >= xs.length) return bs; [xs[bi], xs[j]] = [xs[j]!, xs[bi]!]; return xs; });
  const removeEx = (bi: number, ei: number) => setBlocks((bs) => bs.flatMap((b, i) => (i !== bi ? [b] : b.exercises.length === 1 ? [] : [{ ...b, exercises: b.exercises.filter((_, j) => j !== ei) }])));
  /** Saca un ejercicio de la biserie y lo deja como bloque propio justo después. */
  const splitEx = (bi: number, ei: number) => setBlocks((bs) => { const b = bs[bi]!; const e = b.exercises[ei]!;
    return [...bs.slice(0, bi), { ...b, exercises: b.exercises.filter((_, j) => j !== ei) }, { restSeconds: b.restSeconds, exercises: [e] }, ...bs.slice(bi + 1)]; });

  const addDay = () => { setD((cur) => ({ ...cur, days: [...cur.days, newDay(cur.days.length + 1)] })); setDayIx(d.days.length); };
  const removeDay = () => { if (d.days.length === 1) return; if (day.blocks.length && !confirm(`¿Quitar «${day.name}» con sus ejercicios?`)) return;
    setD((cur) => ({ ...cur, days: cur.days.filter((_, i) => i !== dayIx) })); setDayIx(Math.max(0, dayIx - 1)); };
  const moveDay = (dir: -1 | 1) => { const j = dayIx + dir; if (j < 0 || j >= d.days.length) return;
    setD((cur) => { const xs = [...cur.days]; [xs[dayIx], xs[j]] = [xs[j]!, xs[dayIx]!]; return { ...cur, days: xs }; }); setDayIx(j); };

  const built = () => { const r = toProgram(d); if (r.error) setError(r.error); else setError(''); return r.program; };
  async function save() {
    const p = built(); if (!p) return;
    setBusy(true);
    try { await onSave(p, d); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function poster() {
    const p = built(); if (!p) return;
    const w = window.open('', '_blank');
    if (!w) { setError('Permite las ventanas emergentes para ver la hoja.'); return; }
    w.document.write(programHtml(p, catalog, { athlete, coach, base: new URL('./', window.location.href).href })); w.document.close();
  }
  async function whatsapp() {
    const p = built(); if (!p) return;
    try { await navigator.clipboard.writeText(programText(p, catalog, athlete)); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setError('No se pudo copiar. Intenta de nuevo.'); }
  }

  const exercisesInDay = day.blocks.reduce((n, b) => n + b.exercises.length, 0);
  return <div className="stack pb">
    <div className="row between"><h2>{title}</h2><button className="ghost" onClick={onCancel}>Cancelar</button></div>
    <div className="row">
      <label className="grow">Nombre de la rutina<input value={d.name} maxLength={60} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Ej. Rutina CO — hipertrofia"/></label>
      <label className="grow">Indicaciones generales (opcional)<input value={d.notes} maxLength={500} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Ej. Calienta 10 min antes de empezar"/></label>
    </div>

    <div className="pb-days" role="tablist">
      {d.days.map((x, i) => <button key={i} role="tab" aria-selected={i === dayIx} className={i === dayIx ? 'on' : ''} onClick={() => { setDayIx(i); setAdding(null); }}>
        <b>{x.name || `Día ${i + 1}`}</b><span>{((n) => `${n} ${n === 1 ? 'ejercicio' : 'ejercicios'}`)(x.blocks.reduce((n, b) => n + b.exercises.length, 0))}</span></button>)}
      {d.days.length < 7 ? <button className="add" onClick={addDay}>+ Día</button> : null}
    </div>

    <div className="pb-day">
      <div className="row">
        <label className="grow">Nombre del día<input value={day.name} maxLength={60} onChange={(e) => setDay({ name: e.target.value })} placeholder="Ej. Día 1 · Pecho y brazo"/></label>
        <label className="grow">Nota del día (opcional)<input value={day.notes} maxLength={300} onChange={(e) => setDay({ notes: e.target.value })} placeholder="Ej. Abdomen al final, 3 × 20"/></label>
        <div className="actions pb-dayacts">
          <button type="button" className="ghost" disabled={dayIx === 0} onClick={() => moveDay(-1)} aria-label="Mover día antes">←</button>
          <button type="button" className="ghost" disabled={dayIx === d.days.length - 1} onClick={() => moveDay(1)} aria-label="Mover día después">→</button>
          <button type="button" className="ghost danger" disabled={d.days.length === 1} onClick={removeDay}>Quitar día</button>
        </div>
      </div>

      {day.blocks.length === 0 ? <p className="muted">Busca el primer ejercicio del día. Para una biserie, agrégale otro ejercicio con «+ VS».</p> : null}
      <ol className="pb-blocks">{day.blocks.map((b, bi) => {
        const kind = b.exercises.length === 1 ? null : b.exercises.length === 2 ? 'Biserie' : 'Triserie';
        return <li key={bi} className={`pb-block${kind ? ' multi' : ''}`}>
          <div className="pb-num"><span>{bi + 1}</span>{kind ? <small>{kind}</small> : null}</div>
          <div className="pb-items">
            {b.exercises.map((e, ei) => {
              const ex = bySlug.get(e.slug);
              return <div key={`${e.slug}-${ei}`} className="pb-ex-wrap">
                {ei > 0 ? <div className="pb-vs">VS</div> : null}
                <div className="pb-ex">
                  <Thumb ex={ex}/>
                  <div className="pb-fields">
                    <div className="row between"><b>{kind ? `${String.fromCharCode(65 + ei)} · ` : ''}{ex?.name ?? e.slug}</b>
                      <div className="actions">
                        {kind ? <button type="button" className="ghost small" onClick={() => splitEx(bi, ei)} title="Sacarlo de la biserie">Separar</button> : null}
                        <button type="button" className="ghost danger small" onClick={() => removeEx(bi, ei)} aria-label={`Quitar ${ex?.name ?? e.slug}`}>✕</button>
                      </div>
                    </div>
                    <div className="pb-inputs">
                      <label>Series<input inputMode="numeric" value={e.sets} onChange={(x) => setEx(bi, ei, { sets: x.target.value })} placeholder="4"/></label>
                      <label>Reps<input value={e.reps} maxLength={20} onChange={(x) => setEx(bi, ei, { reps: x.target.value })} placeholder="10-12, al fallo…"/></label>
                      <label>Peso (kg)<input inputMode="decimal" value={e.weightKg} onChange={(x) => setEx(bi, ei, { weightKg: x.target.value })} placeholder="opcional"/></label>
                      <label>Nota<input value={e.notes} maxLength={120} onChange={(x) => setEx(bi, ei, { notes: x.target.value })} placeholder="Drop set, tempo 3-1-1…"/></label>
                    </div>
                  </div>
                </div>
              </div>;
            })}
            <div className="pb-foot">
              <label className="pb-rest">{kind ? 'Descanso al cerrar la vuelta (s)' : 'Descanso entre series (s)'}<input inputMode="numeric" value={b.restSeconds} onChange={(x) => setBlock(bi, { restSeconds: x.target.value })} placeholder="90"/></label>
              <div className="actions">
                {b.exercises.length < 4 ? <button type="button" className="ghost" onClick={() => setAdding(adding === bi ? null : bi)}>+ VS</button> : null}
                <button type="button" className="ghost" disabled={bi === 0} onClick={() => moveBlock(bi, -1)} aria-label="Subir bloque">↑</button>
                <button type="button" className="ghost" disabled={bi === day.blocks.length - 1} onClick={() => moveBlock(bi, 1)} aria-label="Bajar bloque">↓</button>
              </div>
            </div>
            {adding === bi ? <Search autoFocus catalog={catalog} placeholder={`Ejercicio para hacer en ${b.exercises.length === 1 ? 'biserie' : 'triserie'} con el anterior…`}
              onPick={(slug) => { setBlock(bi, { exercises: [...b.exercises, newEx(slug)] }); setAdding(null); }}/> : null}
          </div>
        </li>;
      })}</ol>
      {exercisesInDay < 25 ? <Search catalog={catalog} placeholder="Agregar ejercicio como bloque nuevo (ej. press inclinado, polea, sentadilla)…"
        onPick={(slug) => setBlocks((bs) => [...bs, { restSeconds: '', exercises: [newEx(slug)] }])}/> : <p className="muted small">Máximo 25 ejercicios por día.</p>}
    </div>

    {error ? <p className="error">{error}</p> : null}
    <div className="row between">
      <div className="row"><button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Guardando…' : saveLabel}</button><button className="ghost" onClick={onCancel}>Cancelar</button></div>
      <div className="row"><button className="ghost" onClick={poster}>Hoja para imprimir / PDF</button><button className="ghost" onClick={() => void whatsapp()}>{copied ? 'Copiado ✓' : 'Copiar para WhatsApp'}</button></div>
    </div>
  </div>;
}

