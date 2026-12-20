import React, { useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { SessionUser } from '../api/types';
import type { ThemePref } from '../theme';

type Props = {
  theme: ThemePref;
  onChangeTheme: (t: ThemePref) => void;
  onSignedIn: (user: SessionUser) => void;
};

export function LoginPage({ theme, onChangeTheme, onSignedIn }: Props) {
  const [mode, setMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState('gabo@lirca.com.mx');
  const [password, setPassword] = useState('demo1234');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMagicSent(null);
    setBusy(true);
    try {
      if (mode === 'magic') {
        const res = await api.sendMagicLink(email);
        setMagicSent(`Enviamos un enlace de acceso a ${res.sentTo}. Revisa tu correo.`);
      } else {
        const user = await api.signInWithPassword(email, password);
        onSignedIn(user);
      }
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
          <img
            src={theme === 'dark' ? './brand/lockup-light.png' : './brand/lockup.png'}
            alt="ATHLETE"
            className="brand-logo"
          />
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Cambiar entre modo claro y oscuro"
            onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
          </button>
        </div>

        <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem' }}>Panel multi-gimnasio</h1>
        <p className="muted" style={{ margin: '0 0 18px' }}>
          Inicia sesión para administrar tu gimnasio o entrar como equipo.
        </p>

        {api.isMock && (
          <div className="alert" style={{ marginBottom: 14 }}>
            Modo demo local activo (datos falsos mientras se conecta la base).
          </div>
        )}

        <div className="row-gap" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`btn btn-sm${mode === 'password' ? ' btn-primary' : ''}`}
            aria-label="Entrar con correo y contraseña"
            onClick={() => setMode('password')}
          >
            Correo y contraseña
          </button>
          <button
            type="button"
            className={`btn btn-sm${mode === 'magic' ? ' btn-primary' : ''}`}
            aria-label="Entrar con enlace por correo la primera vez"
            onClick={() => setMode('magic')}
          >
            Primera vez (enlace)
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="login-email">Correo electrónico</label>
            <input
              id="login-email"
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
            />
          </div>

          {mode === 'password' && (
            <div className="field">
              <label htmlFor="login-password">Contraseña</label>
              <input
                id="login-password"
                className="input"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
          )}

          {error && <div className="alert alert-err" style={{ marginBottom: 12 }}>{error}</div>}
          {magicSent && <div className="alert" style={{ marginBottom: 12 }}>{magicSent}</div>}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={busy}
            aria-label={mode === 'magic' ? 'Enviar enlace por correo' : 'Iniciar sesión'}
          >
            {busy ? 'Entrando…' : mode === 'magic' ? 'Enviar enlace por correo' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </div>
  );
}
