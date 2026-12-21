import React, { useState } from 'react';

export type Point = { label: string; value: number; tip?: string };

const W = 520;
const H = 220;
const PAD = { top: 22, right: 10, bottom: 30, left: 38 };

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function Axis({ max }: { max: number }) {
  const ticks = [0, max / 2, max];
  const ih = H - PAD.top - PAD.bottom;
  return (
    <>
      {ticks.map((t) => {
        const y = PAD.top + ih - (t / max) * ih;
        return (
          <g key={t}>
            <line className="grid-line" x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} />
            <text className="axis-text" x={PAD.left - 6} y={y + 4} textAnchor="end">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </text>
          </g>
        );
      })}
    </>
  );
}

/** Barras de una sola serie (sin leyenda). Pasa el mouse para ver el valor; la última barra lleva su número. */
export function BarChart({ data, ariaLabel }: { data: Point[]; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const slot = iw / Math.max(1, data.length);
  const bw = Math.min(28, slot * 0.6);
  const last = data.length - 1;
  return (
    <div className="chart" style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        <Axis max={max} />
        {data.map((d, i) => {
          const h = (d.value / max) * ih;
          const x = PAD.left + slot * i + (slot - bw) / 2;
          const y = PAD.top + ih - h;
          return (
            <g key={d.label}>
              {d.value > 0 && <rect className={`bar${hover !== null && hover !== i ? ' dim' : ''}`} x={x} y={y} width={bw} height={h} rx={Math.min(4, bw / 2)} />}
              {i === last && <text className="value-text" x={x + bw / 2} y={y - 5} textAnchor="middle">{d.value}</text>}
              <text className="axis-text" x={x + bw / 2} y={H - 8} textAnchor="middle">{d.label}</text>
              <rect className="hit" x={PAD.left + slot * i} y={PAD.top} width={slot} height={ih}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div className="chart-tip" style={{ left: `${((PAD.left + slot * hover + slot / 2) / W) * 100}%`, top: `${((PAD.top + ih - (data[hover].value / max) * ih) / H) * 100}%` }}>
          {data[hover].tip ?? `${data[hover].label}: ${data[hover].value}`}
        </div>
      )}
    </div>
  );
}

/** Línea de una sola serie con cruz al pasar el mouse. */
export function LineChart({ data, ariaLabel }: { data: Point[]; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const step = data.length > 1 ? iw / (data.length - 1) : 0;
  const xy = data.map((d, i) => [PAD.left + step * i, PAD.top + ih - (d.value / max) * ih] as const);
  const path = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  return (
    <div className="chart" style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        <Axis max={max} />
        {hover !== null && xy[hover] && <line className="grid-line" x1={xy[hover][0]} x2={xy[hover][0]} y1={PAD.top} y2={PAD.top + ih} />}
        <path className="line" d={path} />
        {xy.map(([x, y], i) => (
          <g key={data[i]?.label ?? i}>
            {(i === hover || i === xy.length - 1) && <circle className="dot" cx={x} cy={y} r={4} />}
            <text className="axis-text" x={x} y={H - 8} textAnchor="middle">{data[i]?.label}</text>
            <rect className="hit" x={x - step / 2} y={PAD.top} width={Math.max(step, 12)} height={ih}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
          </g>
        ))}
        {last && <text className="value-text" x={last[0]} y={last[1] - 9} textAnchor="end">{data[data.length - 1]?.value}</text>}
      </svg>
      {hover !== null && xy[hover] && data[hover] && (
        <div className="chart-tip" style={{ left: `${(xy[hover][0] / W) * 100}%`, top: `${(xy[hover][1] / H) * 100}%` }}>
          {data[hover].tip ?? `${data[hover].label}: ${data[hover].value}`}
        </div>
      )}
    </div>
  );
}

/** Barra partida con leyenda y números visibles (la identidad nunca depende solo del color). */
export function SplitBar({ parts }: { parts: Array<{ label: string; value: number; color: string }> }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div>
      <div className="split-bar" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')}>
        {total === 0 ? null : parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} title={`${p.label}: ${p.value}`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.label}><i style={{ background: p.color }} />{p.label} <strong>{p.value}</strong></span>
        ))}
      </div>
    </div>
  );
}
