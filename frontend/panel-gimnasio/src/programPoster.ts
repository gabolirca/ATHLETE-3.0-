import { gymName, printLogo } from './gym';
import type { CatalogExercise, CoachProgram } from './api';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** "4 × 10-12 · 40 kg" */
export function prescription(e: { sets: number; reps: string | null; weightKg: number | null }): string {
  return [`${e.sets} × ${e.reps?.trim() || '—'}`, e.weightKg != null ? `${e.weightKg} kg` : null].filter(Boolean).join(' · ');
}

/** Ilustración del ejercicio: su GIF cuando exista; mientras, la silueta con el músculo. */
function picture(ex: CatalogExercise | undefined): string {
  const muscle = ex?.muscles.split(',')[0]?.trim() || 'Ejercicio';
  return `<div class="pic"><svg viewBox="0 0 64 32" aria-hidden="true"><rect x="2" y="10" width="6" height="12" rx="2"/><rect x="9" y="6" width="6" height="20" rx="2"/><rect x="15" y="14" width="34" height="4" rx="2"/><rect x="49" y="6" width="6" height="20" rx="2"/><rect x="56" y="10" width="6" height="12" rx="2"/></svg><span>${esc(muscle)}</span></div>`;
}

/**
 * Hoja de rutina al estilo de las hojas del coach: una página horizontal por día, fondo negro, número de bloque grande
 * y "VS" entre los ejercicios de una biserie o triserie. Se imprime o se guarda como PDF desde el navegador.
 */
export function programHtml(p: CoachProgram, catalog: CatalogExercise[], opts: { athlete?: string; coach?: string; base: string }): string {
  const bySlug = new Map(catalog.map((c) => [c.slug, c]));
  const pages = p.days.map((d) => {
    const blocks = d.blocks.map((b, i) => {
      const items = b.exercises.map((e) => {
        const ex = bySlug.get(e.slug);
        return `<figure>${picture(ex)}<figcaption><b>${esc((ex?.name ?? e.slug).toUpperCase())}</b><span>${esc(prescription(e))}</span>${e.notes ? `<i>${esc(e.notes)}</i>` : ''}</figcaption></figure>`;
      }).join('<em class="vs">VS</em>');
      return `<div class="block"><div class="n">${i + 1}</div><div class="items">${items}</div>${b.restSeconds != null ? `<div class="rest">Descanso ${b.restSeconds} s</div>` : ''}</div>`;
    }).join('');
    const [title, ...rest] = d.name.split('·').map((x) => x.trim());
    return `<section class="page"><header><img src="${esc(printLogo(opts.base, true))}" alt="${esc(gymName())}"><div><h1>${esc(rest.length ? rest.join(' · ') : title!)}</h1><h2>${esc(rest.length ? title! : p.name)}</h2></div></header>
      <div class="grid${d.blocks.length > 4 ? ' dense' : ''}">${blocks}</div>
      ${d.notes ? `<p class="note">${esc(d.notes)}</p>` : ''}
      <footer><span>${esc(p.name)}${opts.athlete ? ` · ${esc(opts.athlete)}` : ''}${p.notes ? ` · ${esc(p.notes)}` : ''}</span><b>${esc((opts.coach ?? gymName()).toUpperCase())}</b></footer></section>`;
  }).join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(p.name)}${opts.athlete ? ` · ${esc(opts.athlete)}` : ''}</title>
<style>
  @page { size: letter landscape; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #2b2b2b; font-family: 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 279.4mm; height: 215.9mm; background: #000; color: #fff; padding: 12mm 14mm 10mm; display: flex; flex-direction: column; gap: 6mm; margin: 0 auto 10px; break-after: page; overflow: hidden; }
  @media print { body { background: #000; } .page { margin: 0; } }
  header { display: flex; align-items: center; gap: 8mm; }
  header img { height: 16mm; }
  h1 { margin: 0; font-size: 34pt; color: #F2B630; font-weight: 900; letter-spacing: .5px; text-transform: uppercase; line-height: 1; }
  h2 { margin: 2mm 0 0; font-size: 13pt; font-weight: 700; text-transform: uppercase; color: #fff; }
  .grid { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 5mm 10mm; align-content: start; }
  .grid.dense figure .pic { height: 18mm; }
  .block { display: grid; grid-template-columns: 13mm 1fr; align-items: center; gap: 2mm 3mm; }
  .n { font-size: 40pt; font-weight: 900; color: #F2B630; line-height: 1; text-align: center; }
  .items { display: flex; align-items: flex-start; gap: 3mm; }
  .vs { font-style: normal; font-weight: 900; font-size: 15pt; color: #F2B630; margin-top: 10mm; }
  .grid.dense .vs { margin-top: 6mm; }
  figure { margin: 0; flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 1.5mm; }
  .pic { width: 100%; height: 26mm; background: #fff; border-radius: 2mm; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1mm; color: #1d1d1f; }
  .pic svg { width: 55%; fill: #1d1d1f; } .pic span { font-size: 7.5pt; color: #6e6e73; text-transform: uppercase; letter-spacing: .4px; }
  figcaption { text-align: center; display: flex; flex-direction: column; gap: .5mm; }
  figcaption b { font-size: 8.5pt; font-weight: 700; } figcaption span { font-size: 10pt; color: #F2B630; font-weight: 900; } figcaption i { font-size: 7.5pt; color: #bbb; }
  .rest { grid-column: 2; font-size: 7.5pt; color: #999; text-align: right; }
  .note { margin: 0; font-size: 9pt; color: #ccc; }
  footer { display: flex; justify-content: space-between; align-items: flex-end; font-size: 8pt; color: #999; }
  footer b { font-size: 12pt; color: #fff; letter-spacing: 1.5px; }
</style></head><body>${pages}
<script>window.onload = () => setTimeout(() => window.print(), 400);</script>
</body></html>`;
}

/** Texto para WhatsApp: días, bloques numerados y "VS" en biseries. */
export function programText(p: CoachProgram, catalog: CatalogExercise[], athlete?: string): string {
  const names = new Map(catalog.map((c) => [c.slug, c.name]));
  const days = p.days.map((d) => [`*${d.name}*`, ...d.blocks.map((b, i) => `${i + 1}. ${b.exercises.map((e) => `${names.get(e.slug) ?? e.slug} ${prescription(e)}${e.notes ? ` (${e.notes})` : ''}`).join(' VS ')}${b.restSeconds != null ? ` · descanso ${b.restSeconds} s` : ''}`), ...(d.notes ? [d.notes] : [])].join('\n'));
  return [`${athlete ? `Hola ${athlete.split(' ')[0]}, ` : ''}esta es tu rutina *${p.name}*:`, '', days.join('\n\n'), ...(p.notes ? ['', p.notes] : []), '', 'También la tienes en la app ATHLETE, en Entrenar. 💪'].join('\n');
}
