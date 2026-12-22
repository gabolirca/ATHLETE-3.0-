import { useEffect, useMemo, useState } from 'react';
import { ApiError, errorMessage } from './api';
import { contrast, isHex, readableOnWhiteText } from './brandColor';
import { getActiveGym, updateActiveBrand } from './gym';
import { supabase } from './supabase';

export const LOGO_BUCKET = 'gym-logos';
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const SWATCHES = ['#1769FF', '#0B3D91', '#D70F0F', '#E85D04', '#1E8E5E', '#0F766E', '#6D28D9', '#111111'];

/**
 * Configuración del gimnasio (solo el dueño): logo, color y frase. Se ve en la entrada y el menú del panel,
 * en las hojas de rutina y dieta, y en la app junto a ATHLETE (encabezado, tarjeta de membresía y "Mi gym").
 * El permiso real lo revisa la base: aunque alguien abra esta pantalla, solo el dueño puede guardar o subir.
 */
export function Settings() {
  const gym = getActiveGym();
  const raw = gym?.rawBrand ?? {};
  const [color, setColor] = useState<string>(typeof raw.primaryColor === 'string' && isHex(raw.primaryColor) ? raw.primaryColor : '#1769FF');
  const [tagline, setTagline] = useState<string>(typeof raw.tagline === 'string' ? raw.tagline : typeof raw.phrase === 'string' ? raw.phrase : '');
  const [logoUrl, setLogoUrl] = useState<string | null>(gym?.brand.logoUrl ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const ratio = useMemo(() => (isHex(color) ? contrast(color, '#FFFFFF') : 0), [color]);
  const weak = isHex(color) && ratio < 4.5;
  if (!gym) return null;
  const isOwner = gym.roles.includes('owner');

  function pick(f: File | null) {
    setMsg(null);
    if (!f) { setFile(null); return; }
    if (!TYPES[f.type]) { setMsg({ ok: false, text: 'El logo debe ser PNG, JPG o WebP.' }); return; }
    if (f.size > 1024 * 1024) { setMsg({ ok: false, text: 'El logo pesa más de 1 MB. Expórtalo más ligero (500 px de ancho basta).' }); return; }
    setFile(f);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !gym) return;
    if (!isHex(color)) { setMsg({ ok: false, text: 'Elige un color válido.' }); return; }
    setBusy(true); setMsg(null);
    let uploaded: string | null = null;
    try {
      let nextLogo = logoUrl;
      if (file) {
        const path = `${gym.id}/logo-${Date.now()}.${TYPES[file.type]}`;
        const up = await supabase.storage.from(LOGO_BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' });
        if (up.error) throw new Error(/row-level|policy|unauthorized/i.test(up.error.message) ? 'Solo el dueño del gimnasio puede cambiar el logo.' : 'No se pudo subir el logo. Revisa tu conexión.');
        uploaded = path;
        nextLogo = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
      }
      const brand: Record<string, unknown> = { ...gym.rawBrand, primaryColor: color.toUpperCase(), tagline: tagline.trim() || null, logoUrl: nextLogo };
      const { data, error } = await supabase.rpc('owner_save_brand', { p_gym_id: gym.id, p_brand: brand });
      if (error) throw new ApiError(errorMessage(error), null);
      const oldLogo = logoUrl;
      updateActiveBrand(((data as { brand?: Record<string, unknown> })?.brand) ?? brand);
      setLogoUrl(nextLogo); setFile(null);
      // El logo anterior ya no se usa: se borra de la carpeta del gym.
      const oldPath = oldLogo?.split(`/${LOGO_BUCKET}/`)[1];
      if (file && oldPath && oldPath.startsWith(`${gym.id}/`)) void supabase.storage.from(LOGO_BUCKET).remove([oldPath]);
      setMsg({ ok: true, text: 'Listo. El panel ya usa tu logo y tu color; la app los muestra la próxima vez que se abra.' });
    } catch (err) {
      if (uploaded) void supabase.storage.from(LOGO_BUCKET).remove([uploaded]);
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar.' });
    } finally { setBusy(false); }
  }

  async function removeLogo() {
    if (!supabase || !gym || !logoUrl) return;
    setBusy(true); setMsg(null);
    const brand = { ...gym.rawBrand, logoUrl: null };
    const { data, error } = await supabase.rpc('owner_save_brand', { p_gym_id: gym.id, p_brand: brand });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: errorMessage(error) }); return; }
    const oldPath = logoUrl.split(`/${LOGO_BUCKET}/`)[1];
    if (oldPath?.startsWith(`${gym.id}/`)) void supabase.storage.from(LOGO_BUCKET).remove([oldPath]);
    updateActiveBrand(((data as { brand?: Record<string, unknown> })?.brand) ?? brand);
    setLogoUrl(null);
    setMsg({ ok: true, text: 'Se quitó el logo. Se mostrará el nombre del gimnasio.' });
  }

  const shown = preview ?? logoUrl;
  if (!isOwner) return <section className="card"><h3>Configuración</h3><p className="muted">Solo el dueño de {gym.name} puede cambiar el logo, el color y la frase. Si necesitas un cambio, pídeselo.</p></section>;

  return <>
    <form className="card stack" onSubmit={save}>
      <h3>Marca del gimnasio</h3>
      <div className="stack">
        <span className="field-label">Logo</span>
        <div className="row logo-row">
          <div className="logo-box">{shown ? <img src={shown} alt={`Logo de ${gym.name}`}/> : <span className="muted small">Sin logo</span>}</div>
          <div className="stack tight">
            <label className="ghost file-btn">{shown ? 'Cambiar logo' : 'Subir logo'}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0] ?? null)} hidden/>
            </label>
            {logoUrl && !file ? <button type="button" className="link" onClick={() => void removeLogo()} disabled={busy}>Quitar logo</button> : null}
            <span className="muted small">PNG con fondo transparente, hasta 1 MB.</span>
          </div>
        </div>
      </div>

      <div className="stack">
        <span className="field-label">Color principal</span>
        <div className="row swatches" role="radiogroup" aria-label="Colores sugeridos">
          {SWATCHES.map((c) => <button key={c} type="button" role="radio" aria-checked={color.toUpperCase() === c} aria-label={c}
            className={`swatch ${color.toUpperCase() === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)}/>)}
          <label className="swatch custom" title="Otro color"><input type="color" value={isHex(color) ? color : '#1769FF'} onChange={(e) => setColor(e.target.value.toUpperCase())} aria-label="Elegir otro color"/></label>
          <input className="hex" value={color} maxLength={7} onChange={(e) => setColor(e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`)} aria-label="Código del color"/>
        </div>
        {weak ? <p className="warn small" role="status">Con este color el texto blanco de los botones casi no se lee.{' '}
          <button type="button" className="link" onClick={() => setColor(readableOnWhiteText(color))}>Usar un tono más oscuro</button></p> : null}
      </div>

      <label>Frase (opcional)
        <input value={tagline} maxLength={120} onChange={(e) => setTagline(e.target.value)} placeholder="Ej. Entrena con nosotros"/>
      </label>

      {msg ? <p className={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p> : null}
      <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
    </form>

    <section className="card stack">
      <h3>Así se ve</h3>
      <div className="brand-preview" style={{ ['--gym' as string]: isHex(color) ? color : '#1769FF' }}>
        <div className="bp-cover gym-cover">
          <span className="gym-mark lg">{shown ? <img src={shown} alt="" className="gym-logo"/> : <b className="gym-name">{gym.name}</b>}
            <span className="gym-x" aria-hidden="true">×</span><img src="./brand/a-mark.png" alt="" className="athlete-mark"/></span>
          <p className="bp-tag">{tagline.trim() || 'Tu gimnasio, en tu mano'}</p>
        </div>
        <div className="bp-row"><button type="button" className="primary" tabIndex={-1}>Botón principal</button><span className="bp-chip">Seleccionado</span></div>
      </div>
      <p className="muted small">En la app, ATHLETE conserva sus colores; tu logo y tu color aparecen en el encabezado, la tarjeta de membresía y la sección de tu gym.</p>
    </section>
  </>;
}
