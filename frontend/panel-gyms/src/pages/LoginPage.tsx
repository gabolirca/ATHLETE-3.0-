import React, { useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { SessionUser } from '../api/types';
import { isDarkTheme, type ThemePref } from '../theme';

type Props = {
  theme: ThemePref;
  onChangeTheme: (t: ThemePref) => void;
  onSignedIn: (user: SessionUser) => void;
};

/**
 * Entrada al panel con la misma cuenta de la app: código de 6 dígitos por correo (principal)
 * o contraseña si la cuenta tiene una.
 */
export function LoginPage({ theme, onChangeTheme, onSignedIn }: Props) {
  const [mode, setMode] = useState<'code' | 'password'>(api.isMock ? 'password' : 'code');
  const [email, setEmail] = useState(api.isMock ? 'gabo@lirca.com.mx' : '');
  const [password, setPassword] = useState(api.isMock ? 'demo1234' : '');
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      if (mode === 'password') {
        onSignedIn(await api.signInWithPassword(email, password));
      } else if (!codeSentTo) {
        const res = await api.sendEmailCode(email);
        setCodeSentTo(res.sentTo);
      } else {
        onSignedIn(await api.verifyEmailCode(codeSentTo, code));
      }
    });
  }

  function switchMode(next: 'code' | 'password') {
    setMode(next);
    setCodeSentTo(null);
    setCode('');
    setError(null);
  }

  const submitLabel = mode === 'password' ? 'Iniciar sesión' : codeSentTo ? 'Entrar con el código' : 'Enviarme un código';

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Cambiar entre modo claro y oscuro"
            onClick={() => onChangeTheme(isDarkTheme(theme) ? 'light' : 'dark')}
          >
            {isDarkTheme(theme) ? 'Modo claro' : 'Modo oscuro'}
          </button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0 18px' }}>
          <img
            src={isDarkTheme(theme) ? './brand/lockup.png' : './brand/lockup-light.png'}
            alt="ATHLETE"
            className="brand-logo"
            style={{ maxWidth: 300, maxHeight: 44 }}
          />
        </div>

        <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem', textAlign: 'center' }}>Panel ATHLETE</h1>
        <p className="muted" style={{ margin: '0 0 18px', textAlign: 'center' }}>
          Entra con la misma cuenta que usas en la app.
        </p>

        {api.isMock && (
          <div className="alert" style={{ marginBottom: 14 }}>
            Modo demo local activo (datos de ejemplo, no son reales).
          </div>
        )}

        <div className="row-gap" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`btn btn-sm${mode === 'code' ? ' btn-primary' : ''}`}
            aria-label="Entrar con código por correo"
            onClick={() => switchMode('code')}
          >
            Código por correo
          </button>
          <button
            type="button"
            className={`btn btn-sm${mode === 'password' ? ' btn-primary' : ''}`}
            aria-label="Entrar con correo y contraseña"
            onClick={() => switchMode('password')}
          >
            Contraseña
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
              autoComplete="email"
              disabled={Boolean(codeSentTo)}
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
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
          )}

          {mode === 'code' && codeSentTo && (
            <>
              <div className="alert" style={{ marginBottom: 12 }}>
                Te mandamos un código a {codeSentTo}. Vence en 1 hora.
              </div>
              <div className="field">
                <label htmlFor="login-code">Código de 6 dígitos</label>
                <input
                  id="login-code"
                  className="input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                />
              </div>
            </>
          )}

          {error && <div className="alert alert-err" style={{ marginBottom: 12 }}>{error}</div>}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={busy}
            aria-label={submitLabel}
          >
            {busy ? 'Un momento…' : submitLabel}
          </button>
          {mode === 'code' && codeSentTo && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => switchMode('code')}
            >
              Usar otro correo
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
