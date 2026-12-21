import React, { useEffect, useState } from 'react';
import { api, formatApiError } from '../api/client';
import type { Athlete, CoachComment, CoachProgram } from '../api/types';

type Props = { gymId: string };

export function CoachPage({ gymId }: Props) {
  const [clients, setClients] = useState<Athlete[]>([]);
  const [selected, setSelected] = useState<Athlete | null>(null);
  const [programs, setPrograms] = useState<CoachProgram[]>([]);
  const [comments, setComments] = useState<CoachComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [progName, setProgName] = useState('');
  const [ex1, setEx1] = useState('Sentadilla libre');
  const [ex2, setEx2] = useState('Prensa inclinada');
  const [ex3, setEx3] = useState('');
  const [toFailure, setToFailure] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([api.coachListClients(gymId), api.coachListPrograms(gymId)])
      .then(([c, p]) => {
        if (!alive) return;
        setClients(c);
        setSelected(c[0] ?? null);
        setPrograms(p);
      })
      .catch((err) => {
        if (alive) setError(formatApiError(err));
      });
    return () => {
      alive = false;
    };
  }, [gymId]);

  useEffect(() => {
    if (!selected) return;
    api
      .coachListComments(gymId, selected.clientId)
      .then(setComments)
      .catch((err) => setError(formatApiError(err)));
  }, [gymId, selected]);

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !commentText.trim()) return;
    try {
      const added = await api.coachAddComment(gymId, selected.clientId, commentText);
      setComments((prev) => [added, ...prev]);
      setCommentText('');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleCreateProgram(e: React.FormEvent) {
    e.preventDefault();
    if (!progName.trim()) return;
    const exercises = [ex1, ex2, ex3]
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name, idx, arr) => ({
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name,
        sets: 4,
        reps: '8-12',
        toFailure: toFailure && idx === arr.length - 1,
        notes: toFailure && idx === arr.length - 1 ? 'Al fallo técnico' : null,
      }));
    try {
      const saved = await api.coachSaveProgram(gymId, {
        id: `prog-${Date.now()}`,
        name: progName.trim(),
        notes: exercises.length === 2 ? 'Biserie' : exercises.length >= 3 ? 'Triserie' : 'Serie simple',
        days: [
          {
            id: 'day-1',
            name: 'Día 1',
            notes: null,
            blocks: [{ id: 'blk-1', restSeconds: 90, exercises }],
          },
        ],
      });
      setPrograms((prev) => [saved, ...prev]);
      setProgName('');
      setEx3('');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="stack">
      <div className="topbar">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>Coach</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Solo ves a tus clientes vinculados. Nunca se muestran socios sin vínculo.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}

      <div className="grid-2">
        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            Mis clientes vinculados ({clients.length})
          </h2>
          <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
            {clients.map((c) => (
              <button
                key={c.clientId}
                type="button"
                className={`nav-btn${selected?.clientId === c.clientId ? ' active' : ''}`}
                aria-label={`Ver cliente ${c.name}`}
                onClick={() => setSelected(c)}
              >
                <span>{c.name}</span>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  {c.sessionsLast7Days} ses. / 7d
                </span>
              </button>
            ))}
            {clients.length === 0 && (
              <div className="muted">Aún no tienes clientes vinculados en este gimnasio.</div>
            )}
          </div>

          {selected && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>
                Comentarios para {selected.name}
              </h3>
              <form onSubmit={handleAddComment} className="row-gap" style={{ marginBottom: 10 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  aria-label="Escribir comentario para el cliente"
                  placeholder="Indicaciones de técnica o progresión…"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" aria-label="Enviar comentario">
                  Enviar
                </button>
              </form>
              <div className="stack" style={{ gap: 6 }}>
                {comments.map((cm) => (
                  <div key={cm.id} className="alert" style={{ padding: '8px 10px' }}>
                    <div>{cm.body}</div>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>
                      {cm.createdAt.slice(0, 10)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
            Rutinas y programas (biseries, triseries, al fallo)
          </h2>
          {api.features.coachPrograms ? (
          <form onSubmit={handleCreateProgram} className="stack" style={{ gap: 10, marginBottom: 18 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="prog-name">Nombre del programa o bloque</label>
              <input
                id="prog-name"
                className="input"
                required
                value={progName}
                onChange={(e) => setProgName(e.target.value)}
                placeholder="Ej. Pierna fuerza · Biserie"
              />
            </div>
            <div className="grid-2">
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="prog-ex1">Ejercicio 1</label>
                <input id="prog-ex1" className="input" value={ex1} onChange={(e) => setEx1(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="prog-ex2">Ejercicio 2 (biserie)</label>
                <input id="prog-ex2" className="input" value={ex2} onChange={(e) => setEx2(e.target.value)} />
              </div>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="prog-ex3">Ejercicio 3 (opcional para triserie)</label>
              <input
                id="prog-ex3"
                className="input"
                value={ex3}
                onChange={(e) => setEx3(e.target.value)}
                placeholder="Dejar vacío para biserie"
              />
            </div>
            <label className="row-gap" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={toFailure}
                onChange={(e) => setToFailure(e.target.checked)}
              />
              <span>Última serie al fallo</span>
            </label>
            <button type="submit" className="btn btn-primary" aria-label="Guardar programa de entrenamiento">
              Guardar programa
            </button>
          </form>
          ) : (
            <p className="muted" style={{ marginTop: 0 }}>
              Por ahora los programas se arman en la app. El editor del panel se conecta en la siguiente etapa.
            </p>
          )}

          <div className="stack" style={{ gap: 10 }}>
            {programs.map((p) => (
              <div key={p.id} className="alert">
                <div style={{ fontWeight: 700 }}>{p.name}</div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>
                  {p.notes ?? 'Programa'} · Actualizado {p.updatedAt}
                </div>
                {p.days[0]?.blocks[0]?.exercises.map((ex) => (
                  <div key={ex.slug} style={{ fontSize: '0.86rem', marginTop: 4 }}>
                    • {ex.name} ({ex.sets}×{ex.reps}){' '}
                    {ex.toFailure && <span className="badge badge-warn">Al fallo</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
