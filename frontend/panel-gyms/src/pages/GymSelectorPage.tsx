import React from 'react';
import type { MyGym } from '../api/types';
import { ROLE_LABEL } from '../components/Shell';

type Props = {
  gyms: MyGym[];
  isPlatformAdmin?: boolean;
  onOpenPlatform?: () => void;
  onSelect: (gym: MyGym) => void;
  onSignOut: () => void;
};

export function GymSelectorPage({ gyms, isPlatformAdmin, onOpenPlatform, onSelect, onSignOut }: Props) {
  return (
    <div className="login-wrap">
      <div className="login-card" style={{ maxWidth: 560 }}>
        <div className="row-gap" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Elige tu gimnasio</h1>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Cerrar sesión"
            onClick={onSignOut}
          >
            Salir
          </button>
        </div>
        {isPlatformAdmin && onOpenPlatform && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginBottom: 12 }}
            aria-label="Entrar a Plataforma ATHLETE"
            onClick={onOpenPlatform}
          >
            Plataforma ATHLETE (usuarios, vigentes y gimnasios)
          </button>
        )}
        {gyms.length === 0 && isPlatformAdmin ? null : gyms.length === 0 ? (
          <div className="alert" style={{ marginTop: 0 }}>
            Tu cuenta todavía no es parte del equipo de ningún gimnasio. Pide al dueño que te agregue en Equipo con
            este correo, o escríbenos a LIRCA para dar de alta tu gimnasio.
          </div>
        ) : (
          <p className="muted" style={{ marginTop: 0 }}>
            Tu cuenta tiene acceso a {gyms.length} {gyms.length === 1 ? 'gimnasio' : 'gimnasios'}. Selecciona con cuál
            trabajar ahora.
          </p>
        )}

        <div className="stack" style={{ gap: 10 }}>
          {gyms.map((gym) => (
            <button
              key={gym.gymId}
              type="button"
              className="card"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
              aria-label={`Entrar a ${gym.name}`}
              onClick={() => onSelect(gym)}
            >
              <div className="row-gap">
                <img
                  src={gym.brand.logoUrl || './brand/a-mark.png'}
                  alt={`Logo de ${gym.name}`}
                  style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }}
                />
                <div>
                  <div style={{ fontWeight: 700 }}>{gym.name}</div>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {gym.brand.tagline}
                  </div>
                </div>
              </div>
              <div className="row-gap" style={{ gap: 6 }}>
                {gym.roles.map((r) => (
                  <span key={r} className="badge">
                    {ROLE_LABEL[r]}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
