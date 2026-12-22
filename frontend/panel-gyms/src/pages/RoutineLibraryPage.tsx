import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { LibraryRoutine } from '../api/types';

export function RoutineLibraryPage() {
  const [routines, setRoutines] = useState<LibraryRoutine[]>([]);
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState<LibraryRoutine['level']>('intermedio');
  const [minutes, setMinutes] = useState(45);
  const [focus, setFocus] = useState('Fuerza general');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .libraryListRoutines()
      .then(setRoutines)
      .catch((err) => setError(formatApiError(err)));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    try {
      const saved = await api.librarySaveRoutine({
        title: title.trim(),
        level,
        minutes,
        focus,
        status: api.isMock ? 'published' : 'draft',
        exercisesCount: api.isMock ? 6 : 0,
      });
      setRoutines((prev) => [saved, ...prev]);
      setTitle('');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Biblioteca ATHLETE</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Rutinas de la biblioteca ATHLETE. Las nuevas se crean como borrador; los ejercicios se agregan y se
            publican en el editor de rutinas.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}

      <div className="grid-2">
        <form onSubmit={handleSave} className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>Nueva rutina de biblioteca</h2>
          <div className="field">
            <label htmlFor="lib-title">Título</label>
            <input
              id="lib-title"
              className="input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Empuje + Core 45 min"
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="lib-level">Nivel</label>
              <select
                id="lib-level"
                className="select"
                value={level}
                onChange={(e) => setLevel(e.target.value as LibraryRoutine['level'])}
              >
                <option value="principiante">Principiante</option>
                <option value="intermedio">Intermedio</option>
                <option value="avanzado">Avanzado</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="lib-min">Duración (min)</label>
              <input
                id="lib-min"
                className="input"
                type="number"
                min={10}
                max={120}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="lib-focus">Enfoque</label>
            <input
              id="lib-focus"
              className="input"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" aria-label="Publicar rutina en biblioteca">
            Publicar rutina
          </button>
        </form>

        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            Catálogo ({routines.length})
          </h2>
          <div className="stack" style={{ gap: 10 }}>
            {routines.map((r) => (
              <div key={r.id} className="alert">
                <div className="row-gap" style={{ justifyContent: 'space-between' }}>
                  <strong>{r.title}</strong>
                  <span className={`badge ${r.status === 'published' ? 'badge-ok' : 'badge-warn'}`}>
                    {r.status === 'published' ? 'Publicada' : r.status === 'draft' ? 'Borrador' : 'Archivada'}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: '0.82rem', marginTop: 4 }}>
                  {r.level} · {r.minutes} min · {r.focus}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
