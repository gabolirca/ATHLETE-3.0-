import { gymName, printLogo } from './gym';
import { macrosFromEquivalents, SMAE_GROUP_IDS, SMAE_GROUPS, sumMacros, type Equivalents } from '../../../shared/domain/src/smae';
import { foodsOfGroup, GROUP_ICON } from '../../../shared/domain/src/foods';
import type { PatientPlan } from './api';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** Hoja del plan lista para imprimir o guardar como PDF (desde el diálogo de impresión del navegador). */
export function dietHtml(plan: PatientPlan, patient: string, base: string): string {
  const total = sumMacros(plan.meals.map((m) => macrosFromEquivalents(m.equivalents as Equivalents)));
  const meals = plan.meals.map((m) => {
    const rows = SMAE_GROUP_IDS.filter((g) => m.equivalents[g]).map((g) =>
      `<tr><td class="n">${m.equivalents[g]}</td><td class="ico"><img src="${base}alimentos/${GROUP_ICON[g]}.png" alt=""></td><td><b>${esc(SMAE_GROUPS[g].label)}</b><br><span>${esc(SMAE_GROUPS[g].example)}</span></td></tr>`).join('');
    const kcal = macrosFromEquivalents(m.equivalents as Equivalents).kcal;
    return `<section><h2>${esc(m.label)}${m.time ? ` <small>${esc(m.time)}</small>` : ''}<em>${kcal} kcal</em></h2>
      <table>${rows}</table>${m.note ? `<p class="note">${esc(m.note)}</p>` : ''}</section>`;
  }).join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Plan de alimentación · ${esc(patient)}</title>
<style>
  @page { size: letter; margin: 16mm; }
  @media screen { body { padding: 28px; max-width: 860px; margin: 0 auto; } }
  body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1D1D1F; margin: 0; font-size: 12px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #D70F0F; padding-bottom: 12px; margin-bottom: 16px; }
  header img { height: 26px; } header div { text-align: right; color: #6E6E73; }
  h1 { font-size: 24px; margin: 0 0 4px; } .sub { color: #6E6E73; margin: 0 0 14px; }
  .totals { display: flex; gap: 10px; margin-bottom: 16px; }
  .totals div { flex: 1; background: #F5F5F7; border-radius: 10px; padding: 8px 10px; } .totals b { display: block; font-size: 18px; }
  section { break-inside: avoid; margin-bottom: 14px; }
  h2 { font-size: 15px; margin: 0 0 6px; display: flex; gap: 8px; align-items: baseline; } h2 small { color: #6E6E73; font-weight: 500; } h2 em { margin-left: auto; font-style: normal; color: #6E6E73; font-size: 12px; font-weight: 500; }
  table { width: 100%; border-collapse: collapse; } td { padding: 5px 6px; border-top: 1px solid #E2E2E7; vertical-align: top; } td span { color: #6E6E73; }
  td.n { width: 36px; font-weight: 700; font-size: 14px; color: #D70F0F; }
  .note { margin: 6px 0 0; color: #6E6E73; } .notes { background: #F5F5F7; border-radius: 10px; padding: 10px 12px; }
  td.ico { width: 34px; } td.ico img { width: 28px; height: 28px; display: block; }
  .eqs { break-before: page; } .eqs h2 { font-size: 18px; }
  .eqg { break-inside: avoid; margin-bottom: 12px; } .eqg h3 { display: flex; align-items: center; gap: 8px; font-size: 14px; margin: 0 0 6px; } .eqg h3 img { width: 26px; height: 26px; }
  .eqg ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .eqg li { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; background: #F5F5F7; border-radius: 10px; padding: 8px 6px; font-size: 11px; }
  .eqg li img { width: 40px; height: 40px; } .eqg li span { color: #6E6E73; }
  .credit { color: #A1A1A6; font-size: 9px; text-align: center; margin-top: 6px; }
  footer { margin-top: 18px; color: #6E6E73; font-size: 10px; text-align: center; }
</style></head><body>
<header><img src="${esc(printLogo(base, false))}" alt="${esc(gymName())}"><div>${plan.assignedByName ? esc(plan.assignedByName) + '<br>' : ''}Vigente desde el ${fmt(plan.effectiveFrom)}</div></header>
<h1>${esc(plan.name || 'Plan de alimentación')}</h1><p class="sub">Para ${esc(patient)} · raciones por equivalentes (SMAE)</p>
<div class="totals"><div><b>${total.kcal}</b>kcal al día</div><div><b>${total.proteinG} g</b>proteína</div><div><b>${total.carbsG} g</b>carbohidratos</div><div><b>${total.fatG} g</b>grasa</div></div>
${meals}
${plan.notes ? `<p class="notes"><b>Indicaciones:</b> ${esc(plan.notes)}</p>` : ''}
${equivalents(plan, base)}
<footer>${esc(gymName())} · Tu plan también está en la app ATHLETE, en Nutrición.</footer>
<p class="credit">Ilustraciones: Microsoft Fluent Emoji (licencia MIT).</p>
<script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`;
}

/** Anexo "1 ración es…": por cada grupo que usa el plan, sus alimentos con imagen y porción. */
function equivalents(plan: PatientPlan, base: string): string {
  const used = SMAE_GROUP_IDS.filter((g) => plan.meals.some((m) => m.equivalents[g]) && g !== 'libres');
  if (!used.length) return '';
  const groups = used.map((g) => `<div class="eqg"><h3><img src="${base}alimentos/${GROUP_ICON[g]}.png" alt="">${esc(SMAE_GROUPS[g].label)}</h3><ul>${
    foodsOfGroup(g).map((f) => `<li><img src="${base}alimentos/${f.icon}.png" alt=""><b>${esc(f.name)}</b><span>${esc(f.portion)}</span></li>`).join('')}</ul></div>`).join('');
  return `<section class="eqs"><h2>1 ración equivale a…</h2><p class="sub">Elige cualquiera de estas opciones por cada ración de tu plan.</p>${groups}</section>`;
}

/** Texto corto del plan para mandarlo por WhatsApp. */
export function dietText(plan: PatientPlan, patient: string): string {
  const total = sumMacros(plan.meals.map((m) => macrosFromEquivalents(m.equivalents as Equivalents)));
  const lines = plan.meals.map((m) => `*${m.label}${m.time ? ` (${m.time})` : ''}*: ${SMAE_GROUP_IDS.filter((g) => m.equivalents[g]).map((g) => `${m.equivalents[g]} ${SMAE_GROUPS[g].label.toLowerCase()}`).join(', ')}${m.note ? ` — ${m.note}` : ''}`);
  return [`Hola ${patient.split(' ')[0]}, este es tu plan *${plan.name || 'de alimentación'}* (${total.kcal} kcal al día):`, '', ...lines,
    ...(plan.notes ? ['', `Indicaciones: ${plan.notes}`] : []), '', 'También lo tienes en la app ATHLETE, en Nutrición. 💪'].join('\n');
}
