import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fmtDate, type EntriesToday, type EntryResult, type GymInfo, type PersonHit } from './api';
import { gymPrefix } from './gym';
import { DEMO, supabase } from './supabase';

/** Versión 2 de ATHLETE: la sección solo sale en la demostración hasta que se active el control de entrada. */
export const ENTRY_QR = DEMO;
const BRANCH_KEY = 'athlete.gym.entry.branch';
type Tone = 'ok' | 'warn' | 'bad';

/** Qué se le dice a recepción según lo que respondió la base. */
export function entryMessage(r: EntryResult): { tone: Tone; title: string; detail: string } {
  if (r.allowed && r.repeatedAt) return { tone: 'warn', title: 'Ya había entrado', detail: `Se registró a las ${time(r.repeatedAt)}. No se cuenta dos veces.` };
  switch (r.result) {
    case 'ok': return { tone: 'ok', title: 'Adelante', detail: `Vigente hasta el ${fmtDate(r.validUntil ?? null)}` };
    case 'grace': return { tone: 'warn', title: 'Adelante, por renovar', detail: `Venció el ${fmtDate(r.validUntil ?? null)}. ${r.graceDaysLeft === 1 ? 'Le queda 1 día' : `Le quedan ${r.graceDaysLeft ?? 0} días`} de gracia.` };
    case 'expired': return { tone: 'bad', title: 'Membresía vencida', detail: `Venció el ${fmtDate(r.validUntil ?? null)}. Renuévala en Socios.` };
    case 'pending': return { tone: 'bad', title: 'Sin membresía activa', detail: 'Falta ponerle su membresía en Socios.' };
    case 'other_branch': return { tone: 'bad', title: 'Es de otra sede', detail: `Su membresía es de ${r.branchName ?? 'otra sede'} y no incluye esta.` };
    case 'not_member': return { tone: 'bad', title: 'No es socio de este gimnasio', detail: 'El código es de ATHLETE, pero esta persona no está dada de alta aquí.' };
    case 'old_code': return { tone: 'bad', title: 'Código vencido', detail: 'Pide que abra el código en su app: una foto o captura no sirve. Si sigue igual, que revise la hora de su teléfono.' };
    default: return { tone: 'bad', title: 'Código no válido', detail: 'No es un código de entrada de ATHLETE.' };
  }
}
const time = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });

/** Tono corto: agudo si pasa, grave si no. Así recepción no tiene que estar viendo la pantalla. */
function beep(ok: boolean) {
  try {
    const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = ok ? 880 : 220; g.gain.value = 0.08; o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + (ok ? 0.12 : 0.35)); o.onended = () => void ctx.close();
  } catch { /* sin sonido */ }
}

/** Entrada: recepción lee el QR del socio con un lector USB o con la cámara; sin teléfono, lo busca por su nombre. */
export function Entry({ gym, isOwner }: { gym: GymInfo; isOwner: boolean }) {
  const [branch, setBranch] = useState<string>(() => {
    let saved: string | null = null; try { saved = localStorage.getItem(BRANCH_KEY); } catch { /* sin almacenamiento */ }
    return gym.branches.some((b) => b.slug === saved) ? saved! : gym.branches[0]?.slug ?? '';
  });
  const [today, setToday] = useState<EntriesToday | null>(null);
  const [last, setLast] = useState<EntryResult | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const working = useRef(false);

  const load = useCallback(() => api.entriesToday(branch || null).then(setToday).catch((e: Error) => setError(e.message)), [branch]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60_000); return () => clearInterval(t); }, [load]);
  function changeBranch(b: string) { setBranch(b); setLast(null); try { localStorage.setItem(BRANCH_KEY, b); } catch { /* sin almacenamiento */ } }

  const register = useCallback(async (run: () => Promise<EntryResult>) => {
    if (working.current) return;
    working.current = true; setBusy(true); setError(''); setPhoto(null);
    try {
      const r = await run();
      setLast(r); beep(r.allowed);
      if (r.photo) void supabase?.storage.from('avatars').createSignedUrl(r.photo, 120).then(({ data }) => setPhoto(data?.signedUrl ?? null));
      void load();
    } catch (e) { setLast(null); setError(e instanceof Error ? e.message : 'No se pudo registrar.'); beep(false); }
    finally { working.current = false; setBusy(false); }
  }, [load]);
  const onCode = useCallback((code: string) => void register(() => api.checkIn(code, branch || null)), [register, branch]);

  async function toggle(on: boolean) {
    setBusy(true); setError('');
    try { await api.setEntry(on); setLast(null); setCamera(false); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  if (!today) return error ? <p className="error">{error}</p> : <p className="muted">Cargando…</p>;
  if (!today.enabled) return <section className="card">
    <h2>Registra quién entra, con su teléfono</h2>
    <p className="muted">Cada socio tiene en la app un código QR que cambia solo cada 20 segundos. Aquí lo lees con un lector USB o con la cámara y ves al momento si su membresía está vigente.</p>
    {error ? <p className="error">{error}</p> : null}
    {isOwner ? <button className="primary" disabled={busy} onClick={() => void toggle(true)}>{busy ? 'Un momento…' : 'Prender la entrada con QR'}</button>
      : <p className="muted">El dueño del gimnasio puede prenderla desde esta misma pantalla.</p>}
  </section>;

  const m = last ? entryMessage(last) : null;
  return <div className="entry">
    <div className="stack">
      <section className="card">
        <div className="row between">
          <h2>Leer código</h2>
          {gym.branches.length > 1 ? <select value={branch} onChange={(e) => changeBranch(e.target.value)} aria-label="Sede de esta recepción">
            {gym.branches.map((b) => <option key={b.slug} value={b.slug}>{b.name.replace(gymPrefix(), '')}</option>)}</select> : null}
        </div>
        <ReaderInput onCode={onCode}/>
        <div className="row">
          <button className="ghost" onClick={() => setCamera(!camera)}>{camera ? 'Apagar la cámara' : 'Usar la cámara'}</button>
          {DEMO ? <button className="ghost" onClick={() => onCode('DEMO')}>Simular un escaneo</button> : null}
        </div>
        {camera ? <Camera onCode={onCode} onError={(t) => { setCamera(false); setError(t); }}/> : null}
      </section>
      <section className={`entry-result ${m?.tone ?? ''}`} aria-live="assertive">
        {m && last ? <>
          {last.name ? <div className="entry-photo">{photo ? <img src={photo} alt={`Foto de ${last.name}`}/> : last.name.slice(0, 1).toUpperCase()}</div> : null}
          <div><h2>{m.title}</h2>{last.name ? <b>{last.name}{last.planName ? ` · ${last.planName}` : ''}</b> : null}<p>{m.detail}</p></div>
        </> : <p className={error ? 'error' : 'muted'}>{error || (busy ? 'Revisando…' : 'Aquí sale quién es y si puede pasar.')}</p>}
      </section>
      <NoPhone onPick={(p) => void register(() => api.checkInPerson(p.userId, branch || null))}/>
    </div>
    <section className="card">
      <h2>Hoy</h2>
      <div className="row entry-nums"><div><b>{today.people}</b><span className="muted small">{today.people === 1 ? 'persona entró' : 'personas entraron'}</span></div>
        <div><b>{today.lastHour}</b><span className="muted small">en la última hora</span></div></div>
      {today.recent.length === 0 ? <p className="muted">Todavía no hay entradas.</p> : <ul className="team">{today.recent.map((r) => <li key={r.id}>
        <div className="grow"><b>{r.name}</b><div className="muted small">{time(r.at)}{r.method === 'manual' ? ' · a mano' : ''}</div></div>
        <span className={`pill ${!r.allowed ? 'bad' : r.result === 'grace' ? 'warn' : 'ok'}`}>{!r.allowed ? 'No pasó' : r.result === 'grace' ? 'Por renovar' : 'Entró'}</span>
      </li>)}</ul>}
      {isOwner ? <button className="link" disabled={busy} onClick={() => { if (window.confirm('¿Apagar la entrada con QR? El registro se conserva.')) void toggle(false); }}>Apagar la entrada con QR</button> : null}
    </section>
  </div>;
}

/** El lector USB escribe como un teclado y termina con Enter: el campo se queda listo para recibirlo. */
function ReaderInput({ onCode }: { onCode: (code: string) => void }) {
  const [v, setV] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const back = () => setTimeout(() => { if (document.activeElement === document.body) ref.current?.focus(); }, 0);
    document.addEventListener('click', back); return () => document.removeEventListener('click', back);
  }, []);
  return <form onSubmit={(e) => { e.preventDefault(); const c = v.trim(); setV(''); if (c) onCode(c); }}>
    <label>Lector USB<input ref={ref} value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" spellCheck={false} placeholder="Listo: acerca el teléfono al lector"/></label>
  </form>;
}

function Camera({ onCode, onError }: { onCode: (code: string) => void; onError: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onError }); cb.current = { onCode, onError };
  useEffect(() => {
    let alive = true; let stream: MediaStream | null = null; let timer = 0; let seen = { code: '', at: 0 };
    void (async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } } })]);
        stream = s; if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
        const v = video.current!; v.srcObject = s; await v.play();
        const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const tick = () => {
          if (!alive) return;
          if (v.videoWidth) {
            const k = Math.min(1, 720 / v.videoWidth); canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
            if (hit?.data && (hit.data !== seen.code || Date.now() - seen.at > 15_000)) { seen = { code: hit.data, at: Date.now() }; cb.current.onCode(hit.data); }
          }
          timer = window.setTimeout(tick, 150);
        };
        tick();
      } catch (e) {
        if (alive) cb.current.onError((e as Error).name === 'NotAllowedError' ? 'El navegador no tiene permiso para usar la cámara. Actívalo en el candado junto a la dirección.' : 'No se encontró una cámara. Conecta una o usa un lector USB.');
      }
    })();
    return () => { alive = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <video ref={video} className="entry-video" muted playsInline aria-label="Cámara para leer el código"/>;
}

function NoPhone({ onPick }: { onPick: (p: PersonHit) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PersonHit[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    let alive = true;
    const t = setTimeout(() => { api.searchPeople(q).then((r) => { if (alive) setHits(r); }).catch(() => { if (alive) setHits([]); }); }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  return <section className="card">
    <label>¿No trae su teléfono? Búscalo por nombre o correo<input value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="Nombre o correo"/></label>
    {hits.length ? <ul className="team">{hits.map((h) => <li key={h.userId}><div className="grow"><b>{h.name}</b><div className="muted small">{h.email}</div></div>
      <button className="ghost" onClick={() => { setQ(''); onPick(h); }}>Registrar entrada</button></li>)}</ul> : null}
  </section>;
}
