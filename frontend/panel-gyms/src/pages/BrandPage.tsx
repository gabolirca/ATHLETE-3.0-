import React, { useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { GymBrand } from '../api/types';

type Props = {
  gymId: string;
  gymName: string;
  brand: GymBrand;
  onRefresh: () => Promise<void>;
};

export function BrandPage({ gymId, gymName, brand, onRefresh }: Props) {
  const [form, setForm] = useState<GymBrand>({ ...brand });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function pickLogo(f: File | null) {
    setError(null);
    if (preview) URL.revokeObjectURL(preview);
    if (!f) { setFile(null); setPreview(null); return; }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) { setError('El logo debe ser PNG, JPG o WebP.'); return; }
    if (f.size > 1024 * 1024) { setError('El logo pesa más de 1 MB. Expórtalo más ligero.'); return; }
    setFile(f); setPreview(URL.createObjectURL(f));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const logoUrl = file ? await api.uploadGymLogo(gymId, file) : form.logoUrl;
      await api.ownerSaveBrand(gymId, { ...form, logoUrl });
      setForm({ ...form, logoUrl }); setFile(null); setPreview(null);
      await onRefresh();
      setNotice('Marca del gimnasio actualizada.');
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Marca del gym</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Personaliza cómo se ve {gymName} en el panel y en la app ATHLETE.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}
      {notice && <div className="alert">{notice}</div>}

      <div className="grid-2">
        <form onSubmit={handleSave} className="card">
          <div className="field">
            <label htmlFor="br-logo">Logotipo</label>
            <input
              id="br-logo"
              className="input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => pickLogo(e.target.files?.[0] ?? null)}
            />
            <span className="muted" style={{ fontSize: '0.8rem' }}>PNG con fondo transparente, hasta 1 MB. Solo el dueño puede cambiarlo.</span>
            {form.logoUrl && !file ? <button type="button" className="btn" style={{ width: 'fit-content', marginTop: 6 }} onClick={() => setForm({ ...form, logoUrl: null })}>Quitar logo</button> : null}
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="br-primary">Color principal</label>
              <input
                id="br-primary"
                className="input"
                type="color"
                value={form.primaryColor}
                onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="br-accent">Color de acento</label>
              <input
                id="br-accent"
                className="input"
                type="color"
                value={form.accentColor}
                onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="br-tagline">Frase o eslogan</label>
            <input
              id="br-tagline"
              className="input"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="br-ig">Instagram</label>
            <input
              id="br-ig"
              className="input"
              value={form.instagram}
              onChange={(e) => setForm({ ...form, instagram: e.target.value })}
              placeholder="@tugimnasio"
            />
          </div>
          <div className="field">
            <label htmlFor="br-promo">Publicidad / aviso en app</label>
            <textarea
              id="br-promo"
              className="textarea"
              rows={2}
              value={form.promoBanner}
              onChange={(e) => setForm({ ...form, promoBanner: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-primary" aria-label="Guardar marca del gimnasio" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar marca'}
          </button>
        </form>

        <section className="card" aria-label="Vista previa de marca">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Vista previa en vivo</h2>
          <div
            style={{
              padding: 18,
              borderRadius: 12,
              border: `2px solid ${form.primaryColor}`,
              background: 'var(--surface-2)',
            }}
          >
            <div className="row-gap" style={{ marginBottom: 10 }}>
              <img
                src={preview || form.logoUrl || './brand/a-mark.png'}
                alt="Vista previa del logo"
                style={{ width: 48, height: 48, borderRadius: 10, objectFit: 'contain' }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{gymName}</div>
                <div className="muted">{form.tagline || 'Sin frase'}</div>
              </div>
            </div>
            {form.promoBanner && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: form.accentColor,
                  color: '#0f172a',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                }}
              >
                {form.promoBanner}
              </div>
            )}
            {form.instagram && (
              <div className="muted" style={{ marginTop: 10, fontSize: '0.84rem' }}>
                Instagram: {form.instagram}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
