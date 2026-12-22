import { useState } from 'react';
import { errorMessage, fmtPrice, type Branch, type DayHours, type GymInfo, type Plan } from './api';
import { getActiveGym, updateActiveBrand } from './gym';
import { supabase } from './supabase';

type Msg = { ok: boolean; text: string } | null;
const Note = ({ msg }: { msg: Msg }) => (msg ? <p className={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p> : null);

/** Guarda una parte de la marca sin tocar lo demás (logo, color, frase…). */
async function saveBrandPart(part: Record<string, unknown>): Promise<void> {
  const gym = getActiveGym();
  if (!supabase || !gym) throw new Error('Panel sin configurar');
  const brand = { ...gym.rawBrand, ...part };
  const { data, error } = await supabase.rpc('owner_save_brand', { p_gym_id: gym.id, p_brand: brand });
  if (error) throw new Error(errorMessage(error));
  updateActiveBrand(((data as { brand?: Record<string, unknown> })?.brand) ?? brand);
}

/** "771 123 4567" o "+52 (771) 123-4567" → "527711234567". Sin lada de país se asume México (52). */
export function normalizePhone(v: string): string {
  const d = v.replace(/\D/g, '');
  return d.length === 10 ? `52${d}` : d;
}
const SOCIAL: Array<{ key: 'instagram' | 'facebook' | 'tiktok' | 'web' | 'whatsapp'; label: string; ph: string }> = [
  { key: 'instagram', label: 'Instagram', ph: 'https://www.instagram.com/tugym' },
  { key: 'facebook', label: 'Facebook', ph: 'https://www.facebook.com/tugym' },
  { key: 'tiktok', label: 'TikTok', ph: 'https://www.tiktok.com/@tugym' },
  { key: 'web', label: 'Sitio web', ph: 'https://tugym.mx' },
  { key: 'whatsapp', label: 'WhatsApp del gym', ph: '771 123 4567' },
];

/** Redes sociales del gym: salen en la app, en "Mi gym". */
export function SocialLinks() {
  const gym = getActiveGym();
  const start = (gym?.rawBrand.social ?? {}) as Record<string, string>;
  const [v, setV] = useState<Record<string, string>>({ ...start });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const social = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'whatsapp' ? normalizePhone(x ?? '') : (x ?? '').trim()]).filter(([, x]) => x));
    try { await saveBrandPart({ social }); setMsg({ ok: true, text: 'Listo. Tus socios las verán en "Mi gym".' }); }
    catch (err) { setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar.' }); }
    finally { setBusy(false); }
  }
  return <form className="card stack" onSubmit={save}>
    <h3>Redes sociales</h3>
    <p className="muted small">Aparecen como botones en la app. Deja vacías las que no uses.</p>
    {SOCIAL.map((s) => <label key={s.key}>{s.label}
      <input value={v[s.key] ?? ''} placeholder={s.ph} inputMode={s.key === 'whatsapp' ? 'tel' : 'url'} onChange={(e) => setV({ ...v, [s.key]: e.target.value })}/>
    </label>)}
    <Note msg={msg}/>
    <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar redes'}</button>
  </form>;
}

type Contact = { role: 'nutritionist' | 'coach' | 'reception' | 'other'; name: string; whatsapp: string };
const ROLE_NAMES: Record<Contact['role'], string> = { nutritionist: 'Nutriólogo', coach: 'Coach', reception: 'Recepción', other: 'Otro' };

/** Botones de WhatsApp del equipo (nutriólogo, coaches, recepción). Sin fotos: solo el nombre del botón y el número. */
export function TeamContacts() {
  const gym = getActiveGym();
  const [items, setItems] = useState<Contact[]>(Array.isArray(gym?.rawBrand.contacts) ? (gym!.rawBrand.contacts as Contact[]) : []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const set = (i: number, p: Partial<Contact>) => setItems(items.map((c, j) => (j === i ? { ...c, ...p } : c)));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const contacts = items.filter((c) => c.name.trim() || c.whatsapp.trim()).map((c) => ({ ...c, name: c.name.trim(), whatsapp: normalizePhone(c.whatsapp) }));
    try { await saveBrandPart({ contacts }); setItems(contacts); setMsg({ ok: true, text: 'Listo. Los socios verán estos botones en "Mi gym".' }); }
    catch (err) { setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar.' }); }
    finally { setBusy(false); }
  }
  return <form className="card stack" onSubmit={save}>
    <h3>Contactos por WhatsApp</h3>
    <p className="muted small">Si tu gym tiene nutriólogo, coaches o quieres un botón de recepción, agrégalos. En la app aparecen como botones que abren WhatsApp.</p>
    {items.length ? <ul className="plain contacts">{items.map((c, i) => <li key={i} className="row contact-row">
      <select value={c.role} onChange={(e) => set(i, { role: e.target.value as Contact['role'] })} aria-label="Tipo">
        {Object.entries(ROLE_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <input value={c.name} maxLength={40} placeholder="Nombre del botón" onChange={(e) => set(i, { name: e.target.value })} aria-label="Nombre del botón"/>
      <input value={c.whatsapp} inputMode="tel" placeholder="771 123 4567" onChange={(e) => set(i, { whatsapp: e.target.value })} aria-label="WhatsApp"/>
      <button type="button" className="link" onClick={() => setItems(items.filter((_, j) => j !== i))}>Quitar</button>
    </li>)}</ul> : <p className="muted small">Sin contactos todavía.</p>}
    {items.length < 12 ? <button type="button" className="ghost" onClick={() => setItems([...items, { role: 'nutritionist', name: '', whatsapp: '' }])}>+ Agregar contacto</button> : null}
    <Note msg={msg}/>
    <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contactos'}</button>
  </form>;
}

const DAYS: Array<[keyof Branch['hours'], string]> = [['weekdays', 'Lunes a viernes'], ['saturday', 'Sábado'], ['sunday', 'Domingo']];
const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sede';
type BranchDraft = { slug: string; name: string; address: string; instagramUrl: string; hours: Branch['hours']; isNew?: boolean };

/** Sedes con su dirección, horario e Instagram. */
export function Branches({ gym, onSaved }: { gym: GymInfo; onSaved: () => void }) {
  const [edit, setEdit] = useState<BranchDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const open = (b?: Branch & { address?: string | null; instagramUrl?: string | null }) => { setMsg(null); setEdit(b
    ? { slug: b.slug, name: b.name, address: b.address ?? '', instagramUrl: b.instagramUrl ?? '', hours: { ...b.hours } }
    : { slug: '', name: '', address: '', instagramUrl: '', hours: { weekdays: { open: '06:00', close: '22:00' } }, isNew: true }); };
  const setDay = (k: keyof Branch['hours'], h: DayHours | undefined) => edit && setEdit({ ...edit, hours: { ...edit.hours, [k]: h } });
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!edit || !supabase) return;
    const g = getActiveGym(); if (!g) return;
    setBusy(true); setMsg(null);
    const hours = Object.fromEntries(Object.entries(edit.hours).filter(([, h]) => h));
    const slug = edit.isNew ? slugify(edit.name) : edit.slug;
    const { error } = await supabase.rpc('owner_save_branch', { p_gym_id: g.id, p_slug: slug, p_name: edit.name, p_address: edit.address || null, p_hours: hours, p_instagram_url: edit.instagramUrl.trim() || null, p_active: true });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: errorMessage(error) }); return; }
    setEdit(null); setMsg({ ok: true, text: 'Sede guardada.' }); onSaved();
  }
  return <section className="card stack">
    <div className="row between"><h3>Sedes y horarios</h3>{!edit ? <button className="ghost" onClick={() => open()}>+ Nueva sede</button> : null}</div>
    {!edit ? <ul className="plain">{gym.branches.map((b) => <li key={b.slug} className="row between branch-row">
      <div><b>{b.name}</b><div className="muted small">{DAYS.filter(([k]) => b.hours[k]).map(([k, n]) => `${n} ${b.hours[k]!.open}–${b.hours[k]!.close}`).join(' · ') || 'Sin horario'}</div></div>
      <button className="link" onClick={() => open(b)}>Editar</button></li>)}</ul>
    : <form className="stack" onSubmit={save}>
      <label>Nombre<input value={edit.name} maxLength={80} required onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Centro"/></label>
      <label>Dirección<input value={edit.address} maxLength={200} onChange={(e) => setEdit({ ...edit, address: e.target.value })} placeholder="Calle y número, colonia"/></label>
      <label>Instagram de la sede (opcional)<input value={edit.instagramUrl} onChange={(e) => setEdit({ ...edit, instagramUrl: e.target.value })} placeholder="https://www.instagram.com/tugym_centro"/></label>
      {DAYS.map(([k, n]) => { const h = edit.hours[k]; return <div key={k} className="row hours-row">
        <label className="check"><input type="checkbox" checked={Boolean(h)} onChange={(e) => setDay(k, e.target.checked ? { open: '07:00', close: '14:00' } : undefined)}/>{n}</label>
        {h ? <><input type="time" value={h.open} onChange={(e) => setDay(k, { ...h, open: e.target.value })} aria-label={`${n}: abre`}/><span className="muted">a</span>
          <input type="time" value={h.close} onChange={(e) => setDay(k, { ...h, close: e.target.value })} aria-label={`${n}: cierra`}/></> : <span className="muted small">Cerrado</span>}
      </div>; })}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar sede'}</button><button type="button" className="ghost" onClick={() => setEdit(null)}>Cancelar</button></div>
    </form>}
    <Note msg={msg}/>
  </section>;
}

/** Membresías y precios que ve el socio en la app. */
export function Plans({ gym, onSaved }: { gym: GymInfo; onSaved: () => void }) {
  const [edit, setEdit] = useState<{ slug: string; name: string; price: string; allBranches: boolean; appFull: boolean; isNew?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const open = (p?: Plan) => { setMsg(null); setEdit(p ? { slug: p.slug, name: p.name, price: String(p.priceMxn), allBranches: p.allBranches, appFull: Boolean(p.includesAppFull) } : { slug: '', name: '', price: '', allBranches: false, appFull: false, isNew: true }); };
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!edit || !supabase) return;
    const g = getActiveGym(); if (!g) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('owner_save_plan', { p_gym_id: g.id, p_slug: edit.isNew ? slugify(edit.name) : edit.slug, p_name: edit.name, p_price_mxn: Number(edit.price), p_all_branches: edit.allBranches, p_includes_app_full: edit.appFull, p_active: true });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: errorMessage(error) }); return; }
    setEdit(null); setMsg({ ok: true, text: 'Membresía guardada.' }); onSaved();
  }
  const membership = gym.plans.filter((p) => p.kind === 'membership');
  return <section className="card stack">
    <div className="row between"><h3>Membresías y precios</h3>{!edit ? <button className="ghost" onClick={() => open()}>+ Nueva</button> : null}</div>
    {!edit ? <ul className="plain">{membership.map((p) => <li key={p.slug} className="row between branch-row">
      <div><b>{p.name}</b><div className="muted small">{fmtPrice(p.priceMxn)}{p.allBranches ? ' · todas las sedes' : ''}{p.includesAppFull ? ' · app completa' : ''}</div></div>
      <button className="link" onClick={() => open(p)}>Editar</button></li>)}</ul>
    : <form className="stack" onSubmit={save}>
      <label>Nombre<input value={edit.name} maxLength={60} required onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Mensual"/></label>
      <label>Precio (MXN)<input value={edit.price} required inputMode="decimal" onChange={(e) => setEdit({ ...edit, price: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="550"/></label>
      <label className="check"><input type="checkbox" checked={edit.allBranches} onChange={(e) => setEdit({ ...edit, allBranches: e.target.checked })}/>Entra a todas las sedes</label>
      <label className="check"><input type="checkbox" checked={edit.appFull} onChange={(e) => setEdit({ ...edit, appFull: e.target.checked })}/>Incluye la versión completa de la app</label>
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar membresía'}</button><button type="button" className="ghost" onClick={() => setEdit(null)}>Cancelar</button></div>
    </form>}
    <Note msg={msg}/>
  </section>;
}
