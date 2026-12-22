import React, { useEffect, useState } from 'react';
import { api } from '../api/client';

/** Selector de gimnasio para las vistas de LIRCA (incluye Mundo Fit). */
export function GymFilter({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const [gyms, setGyms] = useState<Array<{ gymId: string; gymName: string }>>([]);
  useEffect(() => {
    api.platformBilling().then((b) => setGyms(b.gyms)).catch(() => setGyms([]));
  }, []);
  return (
    <select className="select" aria-label="Filtrar por gimnasio" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} style={{ maxWidth: 260 }}>
      <option value="">Todos los gimnasios</option>
      {gyms.map((g) => (
        <option key={g.gymId} value={g.gymId}>
          {g.gymName}
        </option>
      ))}
    </select>
  );
}

const DAY = 86_400_000;
export function ago(iso: string | null): string {
  if (!iso) return 'Nunca';
  const d = Math.floor((Date.now() - Date.parse(iso.length <= 10 ? `${iso}T12:00:00` : iso)) / DAY);
  if (d <= 0) return 'Hoy';
  if (d === 1) return 'Ayer';
  if (d < 30) return `Hace ${d} días`;
  const m = Math.floor(d / 30);
  return m === 1 ? 'Hace 1 mes' : `Hace ${m} meses`;
}
