import type { FigureShape, FormSex, GodId } from '@athlete/domain';

/**
 * Dibuja una figura griega (SVG) a partir de medidas: el mismo código hace a los 8 dioses y a la figura de cada usuario.
 * Dibujo propio de ATHLETE: no sale de fotos ni de obras de otros. Lienzo de 290 × 426.
 */
export type FigureColor = 'gold' | 'blue' | 'marble' | 'fire';
export const FIGURE_COLORS: ReadonlyArray<{ id: FigureColor; name: string; main: string }> = [
  { id: 'gold', name: 'Oro', main: '#FFC23D' }, { id: 'blue', name: 'Mar', main: '#3CC8E6' }, { id: 'marble', name: 'Mármol', main: '#D5DBE5' }, { id: 'fire', name: 'Fuego', main: '#FF8A4C' },
];
export const FIGURE_RATIO = 290 / 426;
const VIEWBOX = '-145 -16 290 426';
type Pal = { l: string; m: string; d: string; b: string; k: string; s: string };
/** s = piel de las figuras de mujer: un solo tono, con luz y sombra suaves encima. */
const PALETTE: Record<FigureColor, Pal> = {
  gold: { l: '#FFE09A', m: '#FFC23D', d: '#D98E1B', b: '#7A4A0C', k: '#4A2B05', s: '#F3B63A' },
  blue: { l: '#A9F0FC', m: '#3CC8E6', d: '#1C93B8', b: '#0C4A66', k: '#052C40', s: '#38BAD8' },
  marble: { l: '#FFFFFF', m: '#D5DBE5', d: '#98A2B3', b: '#465063', k: '#262E3B', s: '#CBD2DD' },
  fire: { l: '#FFD0A8', m: '#FF8A4C', d: '#D9501F', b: '#741F0B', k: '#430F04', s: '#F58248' },
};
type Side = 1 | -1;
type P = readonly [number, number];
type Pose = readonly [upper: number, fore: number];

/** Cuerpo de cada dios (ajustado a mano) y su pose: ángulos de brazo y antebrazo, izquierda y derecha. */
const GOD_FIGURE: Record<GodId, { sex: FormSex; shape: FigureShape; left: Pose; right: Pose }> = {
  hercules: { sex: 'm', shape: { sh: 56, lat: 46, wa: 34, hip: 37, arm: 29, th: 42, calf: 29 }, left: [40, -44], right: [13, 5] },
  poseidon: { sex: 'm', shape: { sh: 54, lat: 44, wa: 28, hip: 31, arm: 24, th: 35, calf: 24.5 }, left: [12, 6], right: [32, 156] },
  apolo: { sex: 'm', shape: { sh: 48, lat: 39, wa: 28, hip: 30.5, arm: 21, th: 33, calf: 23.5 }, left: [16, -4], right: [20, 14] },
  hermes: { sex: 'm', shape: { sh: 43, lat: 34, wa: 25, hip: 28.5, arm: 17.5, th: 31, calf: 23 }, left: [12, 8], right: [20, 142] },
  eros: { sex: 'm', shape: { sh: 41, lat: 32, wa: 23.5, hip: 27.5, arm: 15.5, th: 29, calf: 20.5 }, left: [14, 8], right: [20, 12] },
  atenea: { sex: 'f', shape: { sh: 36, lat: 27.5, wa: 21.5, hip: 35, arm: 14.2, th: 37, calf: 23 }, left: [14, 6], right: [36, 152] },
  artemisa: { sex: 'f', shape: { sh: 34.5, lat: 26.5, wa: 20.5, hip: 33.5, arm: 13.2, th: 35.5, calf: 22.5 }, left: [38, -46], right: [20, 12] },
  afrodita: { sex: 'f', shape: { sh: 34, lat: 27.5, wa: 21.5, hip: 38, arm: 14, th: 40, calf: 23.5 }, left: [40, -48], right: [14, 10] },
};

const f1 = (v: number) => String(Math.round(v * 10) / 10);
/** Plantilla de trazo: redondea los números a un decimal. */
const t = (s: TemplateStringsArray, ...v: Array<number | string>) => s.reduce((o, x, i) => o + x + (i < v.length ? (typeof v[i] === 'number' ? f1(v[i] as number) : v[i]) : ''), '');
const rad = (a: number) => (a * Math.PI) / 180;
const dir = (a: number, l: number): P => [Math.sin(rad(a)) * l, Math.cos(rad(a)) * l];
const mirror = (p: readonly P[]): P[] => p.map(([x, y]) => [-x, y]);

/** Curva suave que pasa por todos los puntos (Catmull-Rom → Bézier). */
function curve(p: readonly P[], closed = true): string {
  const n = p.length; const k = 1 / 6;
  let d = t`M${p[0]![0]} ${p[0]![1]}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p1 = p[i]!, p2 = p[(i + 1) % n]!;
    const p0 = closed || i > 0 ? p[(i - 1 + n) % n]! : p1; const p3 = closed || i + 2 < n ? p[(i + 2) % n]! : p2;
    d += t`C${p1[0] + (p2[0] - p0[0]) * k} ${p1[1] + (p2[1] - p0[1]) * k} ${p2[0] - (p3[0] - p1[0]) * k} ${p2[1] - (p3[1] - p1[1]) * k} ${p2[0]} ${p2[1]}`;
  }
  return closed ? `${d}Z` : d;
}

type Row = readonly [at: number, outer: number, inner: number];
function widthAt(rows: readonly Row[], at: number): P {
  if (at <= rows[0]![0]) return [rows[0]![1], rows[0]![2]];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]!, b = rows[i]!;
    if (at <= b[0]) { let s = (at - a[0]) / (b[0] - a[0]); s = s * s * (3 - 2 * s); return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]; }
  }
  const z = rows[rows.length - 1]!; return [z[1], z[2]];
}

/** Un segmento del cuerpo. En sus coordenadas, u va de -1 (adentro) a 1 (afuera) y v de 0 (inicio) a 1 (fin). */
class Limb {
  constructor(readonly a: P, readonly b: P, readonly rows: readonly Row[], readonly side: Side) {}
  at(u: number, v: number): P {
    const dx = this.b[0] - this.a[0], dy = this.b[1] - this.a[1]; const l = Math.hypot(dx, dy);
    const nx = (dy / l) * this.side, ny = (-dx / l) * this.side; const [o, i] = widthAt(this.rows, v); const w = u * (u > 0 ? o : i);
    return [this.a[0] + dx * v + nx * w, this.a[1] + dy * v + ny * w];
  }
  outline(): P[] { return [...this.rows.map((r) => this.at(1, r[0])), ...[...this.rows].reverse().map((r) => this.at(-1, r[0]))]; }
  map(p: readonly P[]): P[] { return p.map(([u, v]) => this.at(u, v)); }
}
const scaled = (rows: readonly Row[], k: number): Row[] => rows.map(([v, o, i]) => [v, o * k, i * k]);
const ARM: Row[] = [[-.16, .35, .2], [-.06, .95, .5], [.1, 1.22, .75], [.26, 1.2, .85], [.45, .98, .98], [.65, .95, .95], [.85, .78, .78], [1, .72, .72]];
const FORE: Row[] = [[-.08, .4, .4], [.02, .74, .72], [.1, .86, .84], [.25, .94, .88], [.45, .84, .78], [.7, .6, .58], [.92, .44, .44], [1.03, .42, .42]];
const THIGH: Row[] = [[-.14, .8, .7], [.02, 1.02, .92], [.2, 1.06, .98], [.42, 1, .93], [.65, .84, .8], [.84, .67, .7], [.95, .61, .66], [1.04, .5, .54]];

// Mujer: contornos continuos, sin bultos de músculo.
const ARM_F: Row[] = [[-.16, .3, .2], [-.05, .8, .5], [.1, 1.02, .74], [.3, 1, .9], [.55, .92, .92], [.8, .8, .8], [1, .7, .7]];
const FORE_F: Row[] = [[-.08, .4, .4], [.02, .7, .7], [.2, .82, .8], [.5, .7, .68], [.8, .5, .5], [1.03, .4, .4]];
const THIGH_F: Row[] = [[-.02, .5, .7], [.06, .9, .86], [.16, 1.02, .95], [.28, 1.03, .98], [.5, .93, .91], [.72, .77, .78], [.9, .63, .66], [.98, .57, .6]];

const UPPER_MUSCLES: P[][] = [
  [[.1, -.12], [.72, -.07], [.93, .08], [.92, .26], [.66, .4], [.42, .43], [.3, .25], [.12, .05]], // deltoide lateral
  [[-.25, -.1], [.02, -.12], [.05, .05], [.2, .24], [.3, .42], [0, .36], [-.35, .2], [-.55, .03]], // deltoide frontal
  [[-.1, .42], [.36, .5], [.5, .66], [.38, .86], [.05, .95], [-.45, .86], [-.86, .66], [-.82, .46], [-.45, .36]], // bíceps
  [[.62, .5], [.9, .42], [.9, .65], [.85, .85], [.62, .9], [.62, .7]], // tríceps
];
const FORE_MUSCLES: P[][] = [
  [[.2, -.02], [.78, .02], [.9, .2], [.88, .42], [.7, .68], [.4, .86], [.3, .55], [.12, .25]],
  [[-.05, .08], [-.78, .06], [-.9, .25], [-.84, .5], [-.6, .76], [-.1, .88], [.15, .68], [.02, .35]],
];
const THIGH_MUSCLES: P[][] = [
  [[.05, .03], [.4, .1], [.5, .35], [.4, .6], [.15, .82], [-.12, .8], [-.3, .55], [-.28, .25]],
  [[.62, .08], [.92, .12], [.93, .4], [.9, .62], [.8, .84], [.45, .9], [.32, .82], [.55, .6], [.65, .35]],
  [[-.4, .5], [-.72, .52], [-.93, .68], [-.95, .84], [-.6, .93], [-.28, .88], [-.3, .74]],
  [[-.4, .18], [-.86, .1], [-.92, .3], [-.84, .48], [-.5, .46]],
  [[0, .9], [.42, .95], [.36, 1.05], [0, 1.09], [-.4, 1.05], [-.45, .95]], // rodilla
];
const CALF_MUSCLES: P[][] = [
  [[.18, .14], [.7, .12], [.92, .26], [.9, .45], [.7, .68], [.4, .86], [.15, .7], [.1, .4]],
  [[-.3, .15], [-.75, .14], [-.93, .32], [-.92, .48], [-.65, .62], [-.35, .6], [-.22, .4]],
  [[-.3, .65], [-.7, .67], [-.75, .82], [-.35, .88]],
];

type Body = FigureShape & {
  female: boolean; base: P[][]; muscles: P[][];
  thighs: Record<Side, Limb>; fores: Record<Side, Limb>; arms: Record<Side, Limb>; calves: Record<Side, Limb>; hands: Record<Side, { limb: Limb; r: number; at: P }>;
};
const SIDES: readonly Side[] = [-1, 1];

function buildBody(sex: FormSex, shape: FigureShape, left: Pose, right: Pose): Body {
  const { sh, lat, wa, hip, arm, th, calf } = shape; const female = sex === 'f'; const nk = female ? 8 : 11;
  const base: P[][] = [], muscles: P[][] = [];
  const thighs = {} as Body['thighs'], fores = {} as Body['fores'], arms = {} as Body['arms'], calves = {} as Body['calves'], hands = {} as Body['hands'];
  const half: P[] = [[nk * .95, 56], [nk, 67], [nk + 5, 74], [sh * .62, 80], [sh * .95, 85], [sh, 96], [lat, 112], [lat, 125], [lat * .95, 141], [wa + (lat - wa) * .38, 158], [wa, 175],
    [wa + (hip - wa) * .2, 187], [wa + (hip - wa) * .75, 200], [hip, 213], [hip * .9, 226], [4, 226]];
  const soft: P[] = [[nk * .9, 56], [nk * .94, 68], [nk + 4, 76], [sh * .62, 81], [sh * .93, 86], [sh * .96, 97], [lat * .98, 111], [lat * 1.03, 124], [lat * .96, 138], [wa + (lat - wa) * .32, 153], [wa, 170],
    [wa + (hip - wa) * .22, 183], [wa + (hip - wa) * .68, 197], [hip * .97, 211], [hip, 222], [hip * .9, 234], [4, 230]];
  const trunk = female ? soft : half; base.push([...trunk, ...mirror(trunk).reverse()]);
  const a = arm / 2;
  for (const side of SIDES) {
    const [up, fo] = side === 1 ? right : left;
    const S: P = [side * (sh - a * .25), 92]; const u = dir(up, female ? 60 : 63); const E: P = [S[0] + side * u[0], S[1] + u[1]];
    const w = dir(fo, female ? 53 : 56); const W: P = [E[0] + side * w[0], E[1] + w[1]]; const h = dir(fo, 20);
    const upper = new Limb(S, E, scaled(female ? ARM_F : ARM, a), side), fore = new Limb(E, W, scaled(female ? FORE_F : FORE, a), side), hand = new Limb(W, [W[0] + side * h[0], W[1] + h[1]], [[0, 1, 1], [1, 1, 1]], side);
    base.push(upper.outline(), fore.outline()); arms[side] = upper; fores[side] = fore; hands[side] = { limb: hand, r: a * .3 + 3.6, at: hand.at(0, .62) };
    if (!female) muscles.push(...UPPER_MUSCLES.map((m) => upper.map(m)), ...FORE_MUSCLES.map((m) => fore.map(m)));
  }
  const T = th / 2, cx = Math.max(T * .96, hip - T * 1.03), c = calf / 2, k = T * .62;
  const CALF: Row[] = [[-.08, k * (female ? .88 : .7), k * (female ? .9 : .7)], [0, k * .94, k * .97], [.07, k * .93, k * .96], [.2, c * (female ? 1.02 : 1.12), c], [.34, c * (female ? 1.06 : 1.18), c * (female ? 1.08 : 1.16)], [.5, c * .95, c * .98], [.7, c * .62, c * .6], [.88, c * .44, c * .43], [1.02, c * .5, c * .52]];
  for (const side of SIDES) {
    const K: P = [side * (cx + 4), 301], B: P = [side * (cx + 7), 379];
    const thigh = new Limb([side * cx, 208], K, scaled(female ? THIGH_F : THIGH, T), side), low = new Limb(K, B, CALF, side); calves[side] = low; thighs[side] = thigh;
    const foot: P[] = [[-c * .5, -6], [-c * .62, 4], [-c * .6, 12], [-2, 16], [6, 17], [13, 16], [15, 12], [10, 5], [c * .52, -5]];
    base.push(thigh.outline(), low.outline(), foot.map(([x, y]): P => [B[0] + side * x, B[1] + y]));
    if (!female) muscles.push(...THIGH_MUSCLES.map((m) => thigh.map(m)), ...CALF_MUSCLES.map((m) => low.map(m)));
  }
  if (female) return { ...shape, female, base, muscles, thighs, fores, arms, calves, hands };
  const both = (p: P[]) => muscles.push(p, mirror(p));
  both([[nk * .2, 71], [nk * .9, 60], [nk * .95, 68], [nk * .5, 78], [1.6, 83]]);
  both([[nk + 1, 70], [nk + 6, 76], [sh * .66, 82], [sh * .6, 85], [nk + 2, 83], [nk * .7, 80]]);
  const ab = wa * .46;
    both([[1.4, 91], [sh * .32, 87.5], [sh * .62, 88], [sh * .76, 97], [sh * .8, 110], [lat * .8, 120], [lat * .5, 127.5], [lat * .22, 127.5], [1.4, 121]]); // pectoral
    both([[1.3, 131], [ab * .6, 131], [ab * 1.05, 134], [ab * 1.05, 143], [ab * .6, 145], [1.3, 144.5]]); // abdomen
    both([[1.3, 147.5], [ab * .6, 148], [ab * 1.08, 146.5], [ab * 1.06, 157], [ab * .6, 159.5], [1.3, 159]]);
    both([[1.3, 162], [ab * .6, 162.5], [ab * 1.05, 160.5], [ab * 1.02, 173], [ab * .6, 176], [1.3, 175.5]]);
    const side: Row[] = [[125, lat, 0], [141, lat * .95, 0], [158, wa + (lat - wa) * .38, 0], [175, wa, 0]];
    for (let j = 0; j < 3; j++) { const y = 130 + j * 8.5, e = widthAt(side, y + 4)[0]; both([[e * .62, y + 3], [e * .78, y - 1], [e * .9, y + 1], [e * .88, y + 5], [e * .72, y + 8]]); }
    both([[lat * .97, 115], [lat * .965, 126], [lat * .93, 140], [lat * .89, 128], [lat * .86, 119]]); // dorsal
  both([[wa * .62, 156], [wa * .93, 157], [wa * .9, 172], [wa * .95, 184], [wa + (hip - wa) * .45, 195], [wa * .72, 191], [wa * .6, 176]]);
  both([[1.3, 178.5], [ab * .9, 179], [wa * .62, 194], [wa * .5, 206], [1.3, 214]]);
  return { ...shape, female, base, muscles, thighs, fores, arms, calves, hands };
}

/** Junta los trazos del dibujo. */
class Pen {
  readonly out: string[] = [];
  constructor(readonly p: Pal) {}
  fill(d: string | readonly P[], color = 'url(#m)', extra = '') { this.out.push(`<path d="${typeof d === 'string' ? d : curve(d)}" fill="${color}"${extra}/>`); }
  line(d: string | readonly P[], w: number, color: string) { this.out.push(`<path d="${typeof d === 'string' ? d : curve(d, false)}" fill="none" stroke="${color}" stroke-width="${f1(w)}" stroke-linecap="round" stroke-linejoin="round"/>`); }
  group(x: number, y: number, draw: () => void) { this.out.push(`<g transform="translate(${f1(x)} ${f1(y)})">`); draw(); this.out.push('</g>'); }
}

/** Cuerpo de mujer: luz y sombra suaves en lugar de músculos separados. La luz entra por la izquierda. */
function softBody(s: Pen, b: Body) {
  const { p } = s; const { sh, lat, wa, hip } = b;
  const shade = (d: string | readonly P[], o = .5) => s.fill(d, p.d, ` fill-opacity="${o}"`);
  const light = (d: string | readonly P[], o = .5) => s.fill(d, p.l, ` fill-opacity="${o}"`);
  const limb = (l: Limb, v0: number, v1: number, o = .45) => {
    const q = l.side, m = (v0 + v1) / 2; const at = (k: number) => v0 + (v1 - v0) * k; // q orienta el lado de la sombra
    shade(l.map([[q * .99, at(0)], [q * .99, at(.3)], [q * .99, at(.6)], [q * .97, at(1)], [q * .5, at(.8)], [q * .42, m], [q * .55, at(.2)]]), o);
    light(l.map([[-q * .3, at(.08)], [-q * .08, at(.3)], [-q * .1, at(.65)], [-q * .32, at(.9)], [-q * .52, at(.6)], [-q * .55, at(.3)]]), .36);
  };
  for (const q of SIDES) { limb(b.thighs[q], .06, .86); limb(b.calves[q], .06, .8); limb(b.arms[q], .02, .92, .4); limb(b.fores[q], .04, .92, .4); }
  // costado en sombra, pecho alto y vientre con luz
  shade([[lat * .98, 128], [lat * .93, 140], [wa + (lat - wa) * .3, 154], [wa * .99, 170], [wa + (hip - wa) * .24, 184], [hip * .9, 206], [hip * .62, 200], [wa * .66, 182], [wa * .62, 164], [lat * .6, 144]], .42);
  light([[-lat * .56, 144], [-wa * .3, 148], [-wa * .26, 162], [-wa * .34, 178], [-wa * .56, 182], [-wa * .7, 166]], .32);
  light([[-sh * .74, 88.5], [-sh * .4, 88.5], [-sh * .16, 91], [-sh * .36, 95], [-sh * .66, 95]], .32);
  for (const q of SIDES) {
    s.line(t`M${q * 3} 86C${q * sh * .25} 83.5 ${q * sh * .5} 85 ${q * sh * .74} 83`, 1.5, p.d); // clavículas
    s.line(t`M${q * wa * .42} 145C${q * wa * .5} 156 ${q * wa * .44} 166 ${q * wa * .46} 174`, 1.2, p.d); // abdomen firme, apenas marcado
    s.line(t`M${q * hip * .78} 199C${q * hip * .56} 206 ${q * hip * .34} 214 ${q * hip * .2} 222`, 1.3, p.d);
    const k = b.thighs[q]; s.line([k.at(-.42, .95), k.at(0, .985), k.at(.42, .95)], 1.3, p.d); // rodilla
  }
  s.line('M0 145V166', 1.1, p.d); s.fill('M0 170.6a1.5 2.3 0 1 0 .1 0Z', p.b);
  s.line(t`M${-wa * .42} 187C${-wa * .2} 191.5 ${wa * .2} 191.5 ${wa * .42} 187`, 1.2, p.d); // vientre natural
  s.fill('M-7.4 62C-4 66.5 4 66.5 7.4 62L7.6 68C3 72.5 -3 72.5 -7.6 68Z', p.d, ' fill-opacity="0.7"');
}

/** Rostro de mujer: ojos más grandes, pestañas y labios. */
function softFace(s: Pen) {
  const { p } = s;
  s.fill('M0 14C10 14 14 21 14 32C14 44 8 56 0 60C-8 56 -14 44 -14 32C-14 21 -10 14 0 14Z', p.s, ` stroke="${p.b}" stroke-width="1"`);
  s.fill('M14 27C14 44 8 56 0 60C5 53 8.5 45 9 35Z', p.d, ' fill-opacity="0.45"');
  for (const q of SIDES) {
    s.line(t`M${q * 3.6} 31C${q * 6} 28.8 ${q * 9} 29 ${q * 11} 31`, 1.2, p.b);
    s.fill(t`M${q * 3.6} 36.2C${q * 5.4} 33.4 ${q * 8.8} 33.4 ${q * 11} 35C${q * 9.4} 37.6 ${q * 5.8} 38.2 ${q * 3.6} 36.2Z`, p.b);
    s.fill(t`M${q * 7.6} 35a.8 .8 0 1 0 .1 0Z`, p.l);
  }
  s.line('M.8 38L1.6 44C.8 45 -.8 45 -1.6 44.4', 1.1, p.b);
  s.fill('M-4.4 50C-2.6 48.2 -1 48.2 0 49C1 48.2 2.6 48.2 4.4 50C2.6 53 -2.6 53 -4.4 50Z', p.b); s.line('M-3.6 50.1H3.6', .7, p.d);
}

function face(s: Pen, beard: boolean) {
  const { p } = s;
  s.fill('M0 14C10 14 14.5 21 14.5 33C14.5 45 9 58 0 60.5C-9 58 -14.5 45 -14.5 33C-14.5 21 -10 14 0 14Z');
  s.fill('M14.5 28C14.5 45 9 58 0 60.5C4 54 8 46 8.5 36Z', p.d, ' fill-opacity="0.55"');
  for (const q of SIDES) {
    s.line(t`M${q * 3.4} 32.6C${q * 6} 30.8 ${q * 9} 31 ${q * 10.8} 32.8`, 1.7, p.b);
    s.fill(t`M${q * 4} 36C${q * 6} 34.4 ${q * 8.6} 34.6 ${q * 9.8} 36.2C${q * 8} 37.6 ${q * 5.6} 37.6 ${q * 4} 36Z`, p.b);
  }
  s.line('M1.8 34L2.4 43.5C1.4 44.8 -.8 44.8 -2 44', 1.3, p.b); s.line('M-3.8 49.6C-1.5 50.6 1.8 50.6 4 49.6', 1.5, p.b);
  if (!beard) return;
  s.fill('M-14.3 34C-15 48 -10 62 -5 67C-2 70 2 70 5 67C10 62 15 48 14.3 34C12.5 42 10 45 5.5 45.6C2 45 -2 45 -5.5 45.6C-10 45 -12.5 42 -14.3 34Z', p.b);
  for (const x of [-8, -3.2, 1.6, 6.4]) s.line(t`M${x} 50C${x + 3} 54 ${x - 1} 58 ${x * .7 + 1} 63`, 1.5, p.m);
  s.line('M-3.4 49.3C-1.5 50.2 1.8 50.2 3.6 49.3', 1.3, p.l);
}
function curls(s: Pen) {
  s.fill('M-15 34C-21 26 -17 12 -9 10C-5 5 5 5 9 10C17 12 21 26 15 34C14 27 11 23 6 23C2 25 -2 25 -6 23C-11 23 -14 27 -15 34Z', s.p.b);
  for (const [x, y] of [[-13.5, 24], [-10.5, 16], [-4, 11.5], [4, 11.5], [10.5, 16], [13.5, 24], [-5, 19], [4.5, 19]] as P[])
    s.line(t`M${x - 2.6} ${y + 1.6}C${x - 3} ${y - 3} ${x + 3} ${y - 3} ${x + 2.4} ${y + .8}C${x + 1.6} ${y + 2.4} ${x - .4} ${y + 1.6} ${x} ${y}`, 1.5, s.p.m);
}
function hairBack(s: Pen) {
  s.fill('M0 7C20 6 23 25 22 42C21 58 32 66 31 82C30 96 36 104 28 118C20 112 -20 112 -28 118C-36 104 -30 96 -31 82C-32 66 -21 58 -22 42C-23 25 -20 6 0 7Z', s.p.b);
  for (const q of SIDES) s.line(t`M${q * 17.5} 34C${q * 16} 56 ${q * 28} 66 ${q * 26} 84C${q * 25} 96 ${q * 29} 102 ${q * 26} 112`, 1.6, s.p.d);
}
function hairFront(s: Pen) {
  s.fill('M0 9C13 8 18 19 15.4 38C14 29 9 22 1 18.5C-7 22 -14 29 -15.4 38C-18 19 -13 8 0 9Z', s.p.b);
  for (const q of SIDES) s.line(t`M${q * 2} 14C${q * 9} 15 ${q * 13} 21 ${q * 14.3} 29`, 1.4, s.p.d);
}
const fistShape = (r: number): P[] => [[-r * .8, -.1], [r * .8, -.1], [r * 1.05, .4], [r * .95, 1], [0, 1.12], [-r * .95, 1], [-r * 1.05, .4]];
function fist(s: Pen, b: Body, side: Side) {
  const { limb: h, r } = b.hands[side]; s.fill(h.map(fistShape(r)));
  for (const v of [.42, .64, .86]) s.line([h.at(-r * .75, v), h.at(r * .45, v)], 1.2, s.p.b);
}
function openHand(s: Pen, b: Body, side: Side) {
  const { limb: h, r } = b.hands[side];
  s.fill(h.map([[-r * .7, -.12], [r * .7, -.12], [r * .95, .5], [r * .8, 1.1], [r * .3, 1.6], [-r * .35, 1.55], [-r * .75, 1.1], [-r * 1.25, .95], [-r * 1.2, .55]]));
  s.line([h.at(r * .1, .95), h.at(r * .05, 1.5)], 1.1, s.p.b); s.line([h.at(r * .5, .9), h.at(r * .4, 1.4)], 1.1, s.p.b); s.line([h.at(-r * .5, .6), h.at(-r * .55, 1.05)], 1.1, s.p.b);
}
/** Falda corta de guerrero: de tiras de cuero o de tela. */
function kilt(s: Pen, b: Body, length: number, strips: boolean, flare = 3) {
  const { p } = s; const h = b.hip, a = b.wa + (h - b.wa) * .55;
  const d = t`M${-a} 193C${-a * .4} 198 ${a * .4} 198 ${a} 193C${h + 1} 206 ${h + flare} 224 ${h + flare} ${length - 3}C${h * .5} ${length + 4} ${-h * .5} ${length + 4} ${-h - flare} ${length - 3}C${-h - flare} 224 ${-h - 1} 206 ${-a} 193Z`;
  s.fill(d, strips ? p.b : 'url(#c)');
  if (strips) for (let i = 0; i < 7; i++) {
    const u0 = -1 + (2 * i) / 7 + .035, u1 = -1 + (2 * (i + 1)) / 7 - .035, um = (u0 + u1) / 2, L = length - 1 + 3 * (1 - um * um), X0 = u0 * (h + flare), X1 = u1 * (h + flare);
    s.fill(t`M${u0 * (a + 1)} 204L${u1 * (a + 1)} 204L${X1} ${L - 4}L${(X0 + X1) / 2} ${L}L${X0} ${L - 4}Z`);
  } else for (let i = -4; i < 5; i++) s.line(t`M${(i * a) / 5.2 + 3} 204C${(i * a) / 4.6} 218 ${(i * h) / 4.5} 230 ${(i * h) / 4.3} ${length - 2}`, 1.3, p.b);
  s.fill(t`M${-a - 1} 191C${-a * .4} 197 ${a * .4} 197 ${a + 1} 191L${a + 2.4} 199C${a * .4} 205 ${-a * .4} 205 ${-a - 2.4} 199Z`, p.l);
  s.fill('M0 194.5a5.2 5.2 0 1 0 .1 0Z', p.b); s.fill('M0 197a2.7 2.7 0 1 0 .1 0Z', p.m);
}
function loincloth(s: Pen, b: Body) {
  const { p } = s; const h = b.hip, a = b.wa + (h - b.wa) * .6;
  s.fill(t`M${-a} 194C${-a * .3} 204 ${a * .4} 204 ${a} 193C${h + 1} 204 ${h + 2} 216 ${h + 1.5} 236C${h * .6} 238 ${h * .3} 246 ${h * .1} 262C${-h * .1} 252 ${-h * .6} 240 ${-h - 1.5} 232C${-h - 2} 214 ${-h - 1} 204 ${-a} 194Z`, 'url(#c)');
  for (const [x, y, X, Y] of [[-.8, 199, -.35, 243], [-.5, 203, -.05, 250], [.75, 199, .14, 254], [.9, 203, .45, 239], [-.9, 206, -.7, 234]] as const)
    s.line(t`M${x * a} ${y}C${x * a} ${y + 18} ${X * h} ${Y - 20} ${X * h} ${Y}`, 1.4, p.b);
  s.line(t`M${-a} 195C${-a * .3} 205 ${a * .4} 205 ${a} 194`, 3.6, p.l);
}
function longSkirt(s: Pen, b: Body) {
  const { p } = s; const h = b.hip, a = b.wa + (h - b.wa) * .72;
  s.fill(t`M${-a} 199C${-a * .2} 212 ${a * .5} 208 ${a} 197C${h + 2} 210 ${h + 3} 222 ${h + 3} 236C${h + 6} 290 ${h + 3} 340 ${h + 7} 380C${h * .8} 386 ${h * .4} 384 ${h * .18} 378C${h * .34} 330 ${h * .2} 270 ${-h * .25} 238C${-h * .6} 246 ${-h} 240 ${-h - 2} 232C${-h - 2} 218 ${-h} 208 ${-a} 199Z`, 'url(#c)');
  for (const d of [t`M${a * .9} 204C${h * .8} 260 ${h * 1.05} 320 ${h} 380`, t`M${a * .7} 207C${h * .4} 250 ${h * .8} 320 ${h * .72} 381`, t`M${a * .45} 209C0 240 ${h * .55} 290 ${h * .46} 380`,
    t`M${-a * .7} 207C${-h * .6} 222 ${-h * .2} 230 ${h * .1} 244`, t`M${-a * .95} 206C${-h * .9} 226 ${-h * .5} 236 ${-h * .25} 236`]) s.line(d, 1.4, p.b);
  s.line(t`M${-a} 200C${-a * .2} 213 ${a * .5} 209 ${a} 198`, 3.6, p.l);
}
function sportTop(s: Pen, b: Body, straps: 0 | 1 | 2) {
  const { p } = s; const l = b.lat, w = l + 1.2;
  for (const q of SIDES) if (straps === 2 || (straps === 1 && q === 1)) s.fill(t`M${q * l * .52} 106L${q * b.sh * .62} 80L${q * b.sh * .8} 82L${q * l * .86} 108Z`, 'url(#c)');
  s.fill(t`M${-w} 113C${-w * .75} 101 ${-w * .35} 101 0 108C${w * .35} 101 ${w * .75} 101 ${w} 113C${w + 1} 122 ${w - .4} 130 ${w - 2} 137C${w * .4} 141 ${-w * .4} 141 ${-w + 2} 137C${-w + .4} 130 ${-w - 1} 122 ${-w} 113Z`, 'url(#c)');
  for (const q of SIDES) s.line(t`M${q * 3} 127C${q * w * .3} 133 ${q * w * .7} 132 ${q * w * .92} 123`, 1.5, p.b);
  if (straps === 2) { s.line(t`M${-w + 2} 137C${-w * .4} 141 ${w * .4} 141 ${w - 2} 137`, 3, p.l); s.fill('M0 112a5.5 5.5 0 1 0 .1 0Z', p.l); s.fill('M0 114.6a2.8 2.8 0 1 0 .1 0Z', p.b); }
  else for (const q of SIDES) for (const k of [.25, .5, .75]) s.line(t`M${q * w * k * .5} ${108 - 3 * k}C${q * w * k * .7} 116 ${q * w * k * .9} 120 ${q * w * k} 126`, 1.1, p.b);
}
function staff(s: Pen, x: number, y0: number, y1: number, w = 4.6) { s.line(t`M${x} ${y0}V${y1}`, w, s.p.m); s.line(t`M${x + w * .28} ${y0}V${y1}`, w * .32, s.p.d); }
function bow(s: Pen, x: number, y: number, h: number, b: number) {
  s.line(t`M${x} ${y - h}V${y + h}`, 1.1, s.p.l);
  s.line(t`M${x} ${y - h}C${x + b * 1.1} ${y - h * .6} ${x + b * .75} ${y - h * .2} ${x + b * .55} ${y}C${x + b * .75} ${y + h * .2} ${x + b * 1.1} ${y + h * .6} ${x} ${y + h}`, 4.6, s.p.m);
}
/** Ala de plumas en abanico. */
function wing(s: Pen, q: Side, k: number, ox: number, oy: number) {
  const feather = (l: number, angle: number, w: number, color: string, shape: P[]) => {
    const ux = Math.cos(rad(angle)), uy = Math.sin(rad(angle));
    s.fill(shape.map(([a, b]): P => { const A = a * l * k, B = b * w * k; return [q * (ox + ux * A - uy * B), oy + uy * A + ux * B]; }), color, ` stroke="${s.p.b}" stroke-width="1.6"`);
  };
  for (const [l, a, w] of [[104, -62, 15], [100, -50, 15], [94, -38, 15], [84, -26, 14], [72, -13, 13], [58, 2, 12], [46, 18, 11]] as const)
    feather(l, a, w, 'url(#m)', [[0, -.3], [.5, -.6], [.9, -.42], [1, .1], [.85, .5], [.45, .55], [0, .3]]);
  for (const [l, a, w] of [[52, -54, 15], [48, -36, 15], [42, -16, 14], [34, 6, 13]] as const) feather(l, a, w, s.p.l, [[0, -.4], [.6, -.6], [1, 0], [.6, .6], [0, .4]]);
}

function behind(s: Pen, god: GodId, b: Body) {
  const { p } = s;
  if (god === 'eros') { wing(s, 1, 1, 20, 104); wing(s, -1, 1, 20, 104); }
  if (god === 'apolo' || god === 'artemisa') { // carcaj
    const q = god === 'apolo' ? -1 : 1; s.fill(t`M${q * 22} 100L${q * 40} 50L${q * 52} 54L${q * 36} 106Z`, p.d);
    for (let i = 0; i < 3; i++) s.line(t`M${q * (42 + i * 4)} ${52 + i}L${q * (47 + i * 5)} ${34 + i * 3}`, 2.4, p.l);
  }
  if (god === 'hercules') { // capa de piel
    const e = b.sh - 56;
    s.fill(t`M${-50 - e} 88C${-66 - e} 150 ${-62 - e} 240 ${-44 - e} 300C-34 286 -28 300 -20 288V120Z M${50 + e} 88C${62 + e} 140 ${60 + e} 220 ${46 + e} 290C36 280 30 292 22 282V120Z`, p.b);
    s.line(t`M${-50 - e} 130C${-56 - e} 190 ${-50 - e} 240 ${-44 - e} 280M-42 200C-42 240 -38 262 -34 284M${49 + e} 210C${50 + e} 240 ${46 + e} 262 ${42 + e} 278`, 1.8, p.d);
  }
  if (!b.female) return;
  if (god === 'artemisa') { s.fill('M8 16C24 6 38 18 35 40C34 56 27 66 20 72C24 54 21 34 6 26Z', p.b); s.line('M14 17C28 16 31 34 27 56', 1.6, p.d); }
  else if (god === 'atenea' || god === 'hermes') {
    s.fill('M-13 30C-20 50 -20 62 -27 74C-33 86 -30 100 -20 108H20C30 100 33 86 27 74C20 62 20 50 13 30Z', p.b);
    for (const q of SIDES) s.line(t`M${q * 15} 56C${q * 17} 72 ${q * 27} 80 ${q * 24} 100`, 1.6, p.d);
  } else hairBack(s);
}

function headgear(s: Pen, god: GodId, b: Body) {
  const { p } = s;
  if (god === 'poseidon') s.fill('M-15.5 22L-17 9L-10 15L-6 5L0 13L6 5L10 15L17 9L15.5 22C8 18 -8 18 -15.5 22Z', p.l);
  if (god === 'apolo' || god === 'eros') for (const q of SIDES) for (const [x, y, r] of [[16, 26, -75], [14, 18, -50], [9, 12, -28], [3.5, 9.5, -8]] as const)
    s.fill('M0 0C3 -3 4 -7 0 -11C-4 -7 -3 -3 0 0Z', p.l, ` transform="translate(${q * x} ${y}) rotate(${Math.round(-q * r * .9)})"`);
  if (god === 'hermes') {
    s.fill('M-17 31C-18 15 -9 8 0 8C9 8 18 15 17 31C8 25 -8 25 -17 31Z'); s.line('M-21 31C-9 24 9 24 21 31', 3.2, p.l); wing(s, 1, .36, 14, 24); wing(s, -1, .36, 14, 24);
    for (const q of SIDES) { const B = b.calves[q].at(1, .93); wing(s, q, .3, Math.abs(B[0]), B[1]); }
  }
  if (god === 'artemisa') s.fill('M-9 -1C-8 9 8 9 9 -1C10 13 5 17 0 17C-5 17 -10 13 -9 -1Z', p.l);
  if (god === 'afrodita') s.line('M-14.5 21C-8 15 8 15 14.5 21', 2.6, p.l);
  if (god === 'atenea') {
    s.fill('M-4 12C-12 -8 8 -16 22 -4C34 6 36 34 28 58C27 36 20 20 4 12Z', p.d); s.line('M4 8C16 8 26 24 28 46', 1.6, p.b); s.line('M4 1C18 0 30 16 31 34', 1.6, p.b);
    s.fill('M0 9C12 9 18 18 17.5 34C17.5 42 16 48 14 53C11.5 48 12 40 11 33C7 28.5 3 28 0 30C-3 28 -7 28.5 -11 33C-11.5 40 -11 50 -14 53C-16 48 -17.5 42 -17.5 34C-18 18 -12 9 0 9Z', 'url(#m)', ` stroke="${p.b}" stroke-width="1.4"`);
    s.line('M-15 25C-6 20 6 20 15 25', 1.6, p.b);
  }
}

function props(s: Pen, god: GodId, b: Body) {
  const { p } = s; const [x, y] = b.hands[1].at, left = b.hands[-1].at;
  if (god === 'hercules') {
    s.fill(t`M${x - 4} ${y - 12}H${x + 4}L${x + 9} ${y + 70}C${x + 18} ${y + 110} ${x + 20} 392 ${x + 6} 395H${x - 6}C${x - 20} 392 ${x - 18} ${y + 110} ${x - 9} ${y + 70}Z`);
    for (const [a, h] of [[-9, 330], [3, 345], [-10, 362], [2, 374], [-4, 312]] as P[]) s.fill(t`M${x + a} ${h}a3.2 4.2 0 1 0 6.4 0a3.2 4.2 0 1 0 -6.4 0Z`, p.b);
    fist(s, b, 1); fist(s, b, -1);
  } else if (god === 'poseidon') {
    staff(s, x, 24, 394); s.line(t`M${x - 15} 18V34C${x - 15} 50 ${x + 15} 50 ${x + 15} 34V18`, 4.6, p.m);
    for (const [a, h] of [[0, -6], [-15, 4], [15, 4]] as P[]) s.fill(t`M${x + a} ${h}L${x + a + 6.5} ${h + 19}L${x + a} ${h + 14}L${x + a - 6.5} ${h + 19}Z`, p.l);
    s.line(t`M${x} 24V12`, 4.6, p.m); fist(s, b, 1); openHand(s, b, -1);
  } else if (god === 'apolo' || god === 'eros' || god === 'artemisa') {
    const w = god === 'eros' ? 26 : 34; bow(s, x - w * .55, y, god === 'eros' ? 62 : 100, w); fist(s, b, 1); if (god === 'artemisa') fist(s, b, -1); else openHand(s, b, -1);
  } else if (god === 'hermes') { // caduceo
    staff(s, x, 34, y + 70, 3.6);
    const snake = (q: Side) => t`M${x} ${y - 12}C${x + q * 15} ${y - 22} ${x + q * 13} ${y - 36} ${x} ${y - 42}C${x - q * 11} ${y - 48} ${x - q * 11} ${y - 60} ${x - q * 2} ${y - 66}`;
    s.line(snake(1) + snake(-1), 2.6, p.l);
    s.group(x, 38, () => { wing(s, 1, .26, 1, 0); wing(s, -1, .26, 1, 0); s.fill('M0 -9a5 5 0 1 0 .1 0Z', p.l); });
    fist(s, b, 1); openHand(s, b, -1);
  } else if (god === 'atenea') { // lanza y escudo con búho
    staff(s, x, 20, 394, 4.2); s.fill(t`M${x} -10L${x + 7} 14L${x} 24L${x - 7} 14Z`, p.l); fist(s, b, 1);
    s.group(left[0] - 14, left[1] - 4, () => {
      for (const [r, c] of [[39, p.b], [37, 'url(#m)'], [29, p.b], [27.4, 'url(#c)']] as const) s.fill(`M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, c);
      s.fill('M0 -17C9 -17 13 -21 14 -20C15 -10 14 2 9 10C6 15 3 17 0 19C-3 17 -6 15 -9 10C-14 2 -15 -10 -14 -20C-13 -21 -9 -17 0 -17Z', p.l);
      for (const q of SIDES) { s.fill(`M${q * 6 - 5} -8a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z`, p.b); s.fill(`M${q * 6 - 2} -8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z`, p.l); }
      s.fill('M0 -5L3 1L0 5L-3 1Z', p.b);
    });
  } else {
    openHand(s, b, 1); fist(s, b, -1); const u = b.arms[1]; const A = u.at(-1, .42), B = u.at(1, .42); s.line(t`M${A[0]} ${A[1]}L${B[0]} ${B[1]}`, 2.6, p.l);
  }
}

export type FigureOptions = {
  god: GodId; color?: FigureColor;
  /** Cuerpo propio (de `figureShape`). Sin él se dibuja al dios. */
  body?: { sex: FormSex; shape: FigureShape };
  /** Encima, en línea punteada, el contorno de otro cuerpo en la misma pose (para comparar). */
  ghost?: { sex: FormSex; shape: FigureShape };
};

export function figureSvg({ god, color = 'gold', body, ghost }: FigureOptions): string {
  const g = GOD_FIGURE[god]; const p = PALETTE[color]; const s = new Pen(p);
  const b = buildBody(body?.sex ?? g.sex, body?.shape ?? g.shape, g.left, g.right);
  behind(s, god, b);
  for (const part of b.base) s.line(curve(part), 2.6, p.b);
  for (const part of b.base) s.fill(part, b.female ? p.s : p.b);
  if (b.female) softBody(s, b); else for (const m of b.muscles) s.fill(m);
  if (!b.female) { for (const q of SIDES) s.fill(t`M${q * b.lat * .55 - 1.5} 120a1.7 1.4 0 1 0 3.4 0a1.7 1.4 0 1 0 -3.4 0Z`, p.b); s.fill('M0 168.4a1.5 2.2 0 1 0 .1 0Z', p.k); }
  const laced = god !== 'hercules' && god !== 'poseidon' && god !== 'afrodita';
  for (const q of SIDES) { // sandalias
    const c = b.calves[q];
    for (const [v, w] of laced ? [[.98, .9], [.86, .78], [.74, .66]] as const : [[.98, .9]] as const) s.line([c.at(-1.02, v), c.at(0, (v + w) / 2 + .02), c.at(1.02, w)], 2.2, p.l);
    const B = c.at(0, 1); s.fill(([[-5, 3], [3, 2], [10, 7], [13.5, 12.5], [4, 14], [-5, 12]] as P[]).map(([x, y]): P => [B[0] + q * x, B[1] + y]));
    s.line([[B[0] - q * 6, B[1] + 16], [B[0] + q * 15, B[1] + 16]], 2.4, p.l);
  }
  if (god === 'atenea') kilt(s, b, 244, true);
  else if (god === 'hercules' || god === 'hermes') kilt(s, b, god === 'hercules' ? 246 : 240, false);
  else if (god === 'afrodita' && b.female) longSkirt(s, b);
  else if (b.female) kilt(s, b, 242, false, 6);
  else loincloth(s, b);
  if (b.female) sportTop(s, b, god === 'atenea' || god === 'hercules' || god === 'poseidon' || god === 'hermes' ? 2 : god === 'afrodita' ? 0 : 1);
  if (b.female) softFace(s); else face(s, god === 'hercules' || god === 'poseidon');
  if (b.female) { if (god !== 'atenea' && god !== 'hermes') hairFront(s); } else if (god !== 'hermes') curls(s);
  headgear(s, god, b); props(s, god, b);
  if (ghost) {
    const o = buildBody(ghost.sex, ghost.shape, g.left, g.right); const rim = '#FFFFFF';
    for (const line of ghostLines(o)) s.out.push(`<path d="${line}" fill="none" stroke="${rim}" stroke-width="2.6" stroke-dasharray="7 6" stroke-linecap="round"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}"><defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.l}"/><stop offset="0.45" stop-color="${p.m}"/><stop offset="1" stop-color="${p.d}"/></linearGradient>`
    + `<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.m}"/><stop offset="1" stop-color="${p.d}"/></linearGradient></defs>${s.out.join('')}</svg>`;
}

const insideOf = (poly: readonly P[]) => ([x, y]: P) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i]!, b = poly[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit; }
  return hit;
};
/** Puntos sobre la curva suave de un contorno. */
function sample(p: readonly P[], k = 8): P[] {
  const n = p.length; const out: P[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const a = p[(i - 1 + n) % n]!, b = p[i]!, c = p[(i + 1) % n]!, d = p[(i + 2) % n]!, s = j / k;
    const at = (q: 0 | 1) => .5 * (2 * b[q] + (c[q] - a[q]) * s + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * s * s + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * s ** 3);
    out.push([at(0), at(1)]);
  }
  return out;
}
/** Contorno exterior del cuerpo: de cada parte, solo los tramos que no quedan dentro de otra. */
function ghostLines(b: Body): string[] {
  const polys = b.base.map((x) => sample(x)); const tests = polys.map(insideOf); const lines: string[] = [];
  polys.forEach((poly, i) => {
    const free = poly.map((pt) => !tests.some((inside, j) => j !== i && inside(pt)) && pt[1] > 62); const n = poly.length;
    let start = free.findIndex((v, k) => v && !free[(k - 1 + n) % n]); if (start < 0) start = 0;
    let run: P[] = [];
    const flush = () => { if (run.length > 5) lines.push(run.map(([x, y], k) => t`${k ? 'L' : 'M'}${x} ${y}`).join('')); run = []; };
    for (let k = 0; k <= n; k++) { const j = (start + k) % n; if (free[j] && k < n) run.push(poly[j]!); else flush(); }
  });
  return lines;
}
/** Cuerpo de cada dios para el contorno de comparación. */
export const godBody = (god: GodId) => ({ sex: GOD_FIGURE[god].sex, shape: GOD_FIGURE[god].shape });
