import { add, along, basis, cross, dot, mix, mul, pose, sub, unit, SIZE, type Body, type Foot, type Limb, type Turn, type V } from './body';
import { lengthOf, poseAt, type Key } from './time';

/**
 * Drawing the figure and its equipment (24 Dec 2026). Every shape is worked out from the body's joints for the camera
 * chosen, as SVG paths and nothing else: no image file, no library, nothing fetched. Colors are names, which the page's
 * style gives (styles in Figure.tsx), so one drawing serves light and dark.
 */
export type Color =
  | 'ink' | 'skin' | 'skinFar' | 'top' | 'topFar' | 'shorts' | 'shortsFar' | 'hair' | 'shoe' | 'shoeFar' | 'sole' | 'shadow' | 'mark'
  | 'pad1' | 'pad2' | 'pad3' | 'steel1' | 'steel2' | 'steel3' | 'iron1' | 'iron2' | 'iron3' | 'mat1' | 'mat2' | 'mat3' | 'wall1' | 'wall2' | 'wall3' | 'band' | 'cable' | 'ball' | 'ballLine' | 'ballLight' | 'none';
export interface Shape { d: string; fill: Color; stroke?: Color; w?: number }
interface Part { z: number; shapes: Shape[] }

/** A place: a point, or a name: a joint, a grip, `hands` (between them), or a moving place in the pose (`x.name`). */
export type At = V | string;
export type Gear =
  | { k: 'dumbbell'; at: 'R' | 'L'; axis: V }
  | { k: 'kettlebell'; at: At; hang: 'arms' | 'down' }
  | { k: 'bar'; at: At; half: number; plates?: number; color?: 'iron' | 'steel'; bend?: number }
  | { k: 'box'; at: At; half: V; turn?: Turn; color: 'pad' | 'steel' | 'iron' | 'mat' | 'wall'; z?: number }
  | { k: 'rod'; a: At; b: At; r: number; color: 'steel' | 'iron' | 'pad'; z?: number }
  | { k: 'line'; a: At; b: At; color: 'band' | 'cable'; w: number; z?: number }
  | { k: 'ball'; at: At; r: number; roll?: At; z?: number }
  | { k: 'disc'; at: At; axis: V; r: number; half: number; color: 'iron' | 'steel' | 'pad'; z?: number }
  | { k: 'stand'; x: number; z: number; top: number; pulley: number };

/** What to watch: an arrow or a ring, shown for part of the repetition or all of it. */
export type Mark =
  | { k: 'arrow'; a: At; b: At; bow?: number; from?: number; to?: number }
  | { k: 'ring'; at: At; r: number; from?: number; to?: number }
  | { k: 'line'; a: At; b: At; from?: number; to?: number };

export interface Move {
  id: string;
  who: 'long' | 'short';
  /** Where the viewer stands: 0 is square to the figure's right side, 90 is in front of it; then degrees above. */
  camera: [turn: number, above: number];
  keys: Key[];
  gear?: Gear[];
  marks?: Mark[];
  /** Seconds at which the start and the finish are shown when nothing moves. */
  start: number; finish?: number;
  /** Holds still: only the breathing moves. */
  hold?: true;
  /** Nudges the order in which parts are drawn, for one that the depth alone gets wrong. */
  bias?: Partial<Record<'aR' | 'aL' | 'lR' | 'lL' | 'head' | 'torso', number>>;
  /** What the movement is, for a reader who cannot see it. */
  says: string;
  /** The one thing to watch. */
  watch: string;
  /** Where the floor is not drawn. */
  noFloor?: true;
}

const U = 100;
interface P2 { x: number; y: number; r: number }
interface Cam { s: V; t: V; d: V }
const RAD = Math.PI / 180;
export function camera([turn, above]: [number, number]): Cam {
  const c = turn * RAD, e = above * RAD;
  const d: V = [Math.sin(c) * Math.cos(e), Math.sin(e), Math.cos(c) * Math.cos(e)], s: V = [Math.cos(c), 0, -Math.sin(c)];
  return { s, t: cross(d, s), d };
}
let bounds = [1e9, 1e9, -1e9, -1e9];
const seen = (x: number, y: number, r = 0): void => {
  if (x - r < bounds[0]) bounds[0] = x - r; if (y - r < bounds[1]) bounds[1] = y - r;
  if (x + r > bounds[2]) bounds[2] = x + r; if (y + r > bounds[3]) bounds[3] = y + r;
};
const n = (x: number): number => Math.round(x * 100) / 100;
const at2 = (c: Cam, v: V, r = 0): P2 => ({ x: dot(v, c.s) * U, y: -dot(v, c.t) * U, r: r * U });

// Every outline runs the same way round, so that shapes laid over each other join instead of cutting holes.
const circle = (p: P2): string => { seen(p.x, p.y, p.r); return `M${n(p.x - p.r)} ${n(p.y)}a${n(p.r)} ${n(p.r)} 0 1 0 ${n(2 * p.r)} 0a${n(p.r)} ${n(p.r)} 0 1 0 ${n(-2 * p.r)} 0Z`; };
/** A rounded limb through circles of different sizes; `cut` ends it square, as a hem. */
export function tube(p: P2[], cut = false): string {
  const last = p.length - 1;
  if (Math.hypot(p[last].x - p[0].x, p[last].y - p[0].y) < 0.35 * Math.max(p[0].r, p[last].r)) return circle(p.reduce((a, b) => (b.r > a.r ? b : a)));
  const L: P2[] = [], R: P2[] = [];
  p.forEach((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(last, i + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    L.push({ x: q.x - (dy / l) * q.r, y: q.y + (dx / l) * q.r, r: 0 }); R.push({ x: q.x + (dy / l) * q.r, y: q.y - (dx / l) * q.r, r: 0 });
    seen(q.x, q.y, q.r);
  });
  const side = (s: P2[]): string => s.slice(1).map((q, i) => {
    const a = s[Math.max(0, i - 1)], b = s[i], c = q, d = s[Math.min(s.length - 1, i + 2)];
    return `C${n(b.x + (c.x - a.x) / 6)} ${n(b.y + (c.y - a.y) / 6)} ${n(c.x - (d.x - b.x) / 6)} ${n(c.y - (d.y - b.y) / 6)} ${n(c.x)} ${n(c.y)}`;
  }).join('');
  const back = [...R].reverse(), e = p[last];
  return `M${n(L[0].x)} ${n(L[0].y)}${side(L)}${cut ? `L${n(back[0].x)} ${n(back[0].y)}` : `A${n(e.r)} ${n(e.r)} 0 0 0 ${n(back[0].x)} ${n(back[0].y)}`}${side(back)}A${n(p[0].r)} ${n(p[0].r)} 0 0 0 ${n(L[0].x)} ${n(L[0].y)}Z`;
}
/** The outline round a set of points. */
export function hull(p: P2[], soft = false): string {
  const s = p.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (q: P2[]): P2[] => { const h: P2[] = []; for (const x of q) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop(); h.push(x); } h.pop(); return h; };
  const h = [...half(s), ...half([...s].reverse())].reverse();
  for (const q of h) seen(q.x, q.y);
  if (soft) {
    // Rounded: the line runs from the middle of one edge to the middle of the next, turning at the corner between.
    const half2 = (a: P2, b: P2) => `${n((a.x + b.x) / 2)} ${n((a.y + b.y) / 2)}`;
    return `M${half2(h[h.length - 1], h[0])}${h.map((q, i) => `Q${n(q.x)} ${n(q.y)} ${half2(q, h[(i + 1) % h.length])}`).join('')}Z`;
  }
  return `M${h.map((q) => `${n(q.x)} ${n(q.y)}`).join('L')}Z`;
}
const ringOf = (c: Cam, o: V, a: V, b: V, k = 14): P2[] => Array.from({ length: k }, (_, i) => { const t = (i / k) * 2 * Math.PI; return at2(c, add(o, add(mul(a, Math.cos(t)), mul(b, Math.sin(t))))); });
const DOZEN = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);
const roundHull = (p: P2[]): string => hull(p.flatMap((q) => DOZEN.map(([a, b]) => ({ x: q.x + q.r * 1.02 * a, y: q.y + q.r * 1.02 * b, r: 0 }))), true);

const LINE = 1.15;
/** Shapes joined into one, with a line round the whole: the line is painted first and the color over it (paint-order in figures.css). */
const joined = (d: string, fill: Color, w = LINE): Shape[] => [{ d, fill, stroke: 'ink', w: Math.round(200 * w) / 100 }];

// Each length of limb: how far along, how far toward the front (or, below the knee, the calf at the back), and how thick.
type Flesh = Array<[t: number, front: number, r: number]>;
const THIGH: Flesh = [[0, -0.004, 0.082], [0.22, 0.004, 0.084], [0.5, 0.01, 0.075], [0.78, 0.007, 0.06], [1, 0.002, 0.051]];
const SHIN: Flesh = [[0, 0.002, 0.05], [0.14, -0.006, 0.05], [0.32, -0.015, 0.053], [0.58, -0.01, 0.043], [0.84, -0.002, 0.032], [1, 0, 0.032]];
const UPPER: Flesh = [[0, 0, 0.056], [0.22, 0.002, 0.052], [0.52, 0.004, 0.044], [0.84, 0, 0.037], [1, 0, 0.035]];
const FORE: Flesh = [[0, 0, 0.035], [0.24, 0.003, 0.039], [0.6, 0.001, 0.032], [1, 0, 0.025]];
function flesh(c: Cam, a: V, b: V, front: V, f: Flesh, k = 1, upTo = 1, grow = 0): P2[] {
  const dir = unit(sub(b, a)), w = unit(sub(front, mul(dir, dot(front, dir))));
  const full = f.map(([t, o, r]) => at2(c, along(mix(a, b, t), w, o), r * k + grow));
  if (upTo >= 1) return full;
  const out: P2[] = [];
  for (let i = 0; i < f.length; i++) {
    if (f[i][0] < upTo) { out.push(full[i]); continue; }
    const u = (upTo - f[i - 1][0]) / (f[i][0] - f[i - 1][0]), p = full[i - 1], q = full[i];
    out.push({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, r: p.r + (q.r - p.r) * u });
    break;
  }
  return out;
}

function legShapes(c: Cam, l: Limb, foot: Foot, far: boolean, long: boolean): Shape[] {
  const k = long ? 0.94 : 1, skin: Color = far ? 'skinFar' : 'skin', shorts: Color = far ? 'shortsFar' : 'shorts';
  const shape = tube(flesh(c, l.top, l.mid, l.out, THIGH, k)) + tube(flesh(c, l.mid, l.end, l.out, SHIN, k));
  const o: Shape[] = joined(shape, skin);
  if (long) o.push(...joined(tube(flesh(c, l.top, l.mid, l.out, THIGH, k, 1, 0.003)) + tube(flesh(c, l.mid, l.end, l.out, SHIN, k, 0.9, 0.003), true), shorts));
  else o.push(...joined(tube(flesh(c, l.top, l.mid, l.out, THIGH, 1, 0.6, 0.009), true), shorts));
  const { ankle, b } = foot, p = (f: number, u: number, r: number): P2[] => [-0.018, 0.018].map((s) => at2(c, add(ankle, add(add(mul(b.f, f), mul(b.u, u)), mul(b.r, s))), r));
  const shoe = roundHull([...p(-0.038, -0.032, 0.036), ...p(0, 0, 0.034), ...p(0.1, -0.042, 0.031)]) + roundHull([...p(-0.038, -0.036, 0.034), ...p(0.1, -0.044, 0.03), ...p(0.152, -0.05, 0.024)]);
  const sole = roundHull([...p(-0.052, -0.066, 0.013), ...p(0.155, -0.067, 0.012)]);
  o.push(...joined(shoe + sole, far ? 'shoeFar' : 'shoe'), { d: sole, fill: 'sole' });
  return o;
}
function armShapes(c: Cam, l: Limb, hand: V, open: boolean, far: boolean, k: number): Shape[] {
  // The front of the arm is the side the elbow does not point to.
  const front = mul(l.out, -1);
  const palm = open ? tube([at2(c, l.end, 0.026), at2(c, along(l.end, hand, 0.05), 0.031), at2(c, along(l.end, hand, 0.12), 0.02)]) : tube([at2(c, l.end, 0.027), at2(c, along(l.end, hand, 0.045), 0.038), at2(c, along(l.end, hand, 0.075), 0.037)]);
  return joined(tube(flesh(c, l.top, l.mid, front, UPPER, k)) + tube(flesh(c, l.mid, l.end, front, FORE, k)) + palm, far ? 'skinFar' : 'skin');
}

// Slices through the trunk: how far up the spine, half its breadth, half its depth, and how far forward.
type Slice = [s: number, a: number, b: number, front: number];
const HIPS: Slice[] = [[-0.055, 0.12, 0.075, -0.012], [0, 0.17, 0.112, -0.014], [0.06, 0.16, 0.107, -0.01], [0.115, 0.14, 0.092, 0], [0.135, 0.137, 0.088, 0.002]];
const RIBS: Slice[] = [[0.115, 0.139, 0.09, 0.002], [0.18, 0.132, 0.086, 0.006], [0.26, 0.146, 0.094, 0.008], [0.34, 0.163, 0.106, 0.01], [0.41, 0.171, 0.106, 0.008], [0.46, 0.163, 0.09, 0], [0.505, 0.1, 0.064, -0.004]];
/** The same slices with one more between each pair, on a curve, so that the outline has no corners. */
const finer = (l: Slice[]): Slice[] => l.flatMap((s, i) => {
  if (!i) return [s];
  const a = l[Math.max(0, i - 2)], b = l[i - 1], d = l[Math.min(l.length - 1, i + 1)];
  return [s.map((x, j) => (9 * (b[j] + x) - a[j] - d[j]) / 16) as Slice, s];
});
const HIPS2 = finer(HIPS), RIBS2 = finer(RIBS);
function slices(c: Cam, b: Body, list: Slice[], k: number, breath: number, shrink = 0): string {
  const rings = list.map(([s, a, dp, front]) => {
    const i = s <= 0 ? 0 : Math.round((s / SIZE.spine) * (b.spine.length - 1)), sp = b.spine[Math.min(i, b.spine.length - 1)];
    const o = add(s < 0 ? along(sp.p, sp.b.u, s) : sp.p, mul(sp.b.f, front));
    const swell = s > 0.2 && s < 0.47 ? breath : 1;
    return ringOf(c, o, mul(sp.b.r, (a * k - shrink) * (1 + (swell - 1) * 0.5)), mul(sp.b.f, dp * swell - shrink));
  });
  return rings.slice(1).map((r, i) => hull([...rings[i], ...r])).join('');
}
function headShapes(c: Cam, b: Body, long: boolean): Shape[] {
  const { f, u, r } = b.headB, K = 1.07, h = along(b.head, u, 0.006), q = (x: number, y: number, z: number): V => add(h, add(add(mul(f, x * K), mul(u, y * K)), mul(r, z * K)));
  const facing = dot(f, c.d);
  const hair = roundHull([at2(c, q(-0.022, 0.022, 0), 0.098 * K), at2(c, q(0.02, 0.05, 0), 0.078 * K), at2(c, q(-0.03, -0.03, 0), 0.075 * K)]);
  const face = roundHull([at2(c, q(0.03, -0.005, 0), 0.08 * K), at2(c, q(0.042, -0.062, 0), 0.047 * K), at2(c, q(0.01, -0.05, 0), 0.05 * K)]) + circle(at2(c, q(0.108, -0.022, 0), 0.016 * K));
  const out: Shape[] = [];
  const tail = (): Shape[] => {
    // The ponytail hangs: it leaves the back of the head and falls.
    const root = q(-0.1, 0.045, 0), down: V = [0, -1, 0], back = mul(f, -1);
    const lay = (v: V): V => [v[0] - Math.max(0, 0.045 - v[1]) * 0.9, Math.max(0.045, v[1]), v[2]];
    const m = lay(add(root, add(mul(back, 0.055), mul(down, 0.03)))), e = lay(add(root, add(mul(back, 0.05), mul(down, 0.19))));
    return joined(tube([at2(c, root, 0.03), at2(c, m, 0.052), at2(c, mix(m, e, 0.55), 0.045), at2(c, e, 0.012)]), 'hair');
  };
  const skull = joined(hair, 'hair'), skin = joined(face, 'skin');
  const fringe: Shape = { d: roundHull([at2(c, q(0.045, 0.075, 0), 0.034 * K), at2(c, q(0.02, 0.07, 0.045), 0.034 * K), at2(c, q(0.02, 0.07, -0.045), 0.034 * K), at2(c, q(-0.045, 0.06, 0), 0.05 * K)]), fill: 'hair' };
  const ears = ([1, -1] as const).filter((s) => s * dot(r, c.d) > 0.25).flatMap((s) => [...joined(tube([at2(c, q(-0.014, -0.01, s * 0.08), 0.017 * K), at2(c, q(-0.01, -0.03, s * 0.076), 0.011 * K)]), 'skin', 0.8)]);
  const eyes = ([1, -1] as const).filter((s) => dot(unit(add(mul(f, 0.9), mul(r, s * 0.45))), c.d) > 0.22).map((s): Shape => ({ d: tube([at2(c, q(0.088, 0.012, s * 0.038), 0.0085 * K), at2(c, q(0.089, -0.004, s * 0.038), 0.0085 * K)]), fill: 'ink' }));
  if (facing < -0.15) out.push(...skin, ...skull, ...(long ? tail() : []));
  else out.push(...(long ? tail() : []), ...skull, ...skin, fringe, ...eyes, ...ears);
  return out;
}

const where = (b: Body, a: At): V => {
  if (typeof a !== 'string') return a;
  if (a.startsWith('x.')) return b.x[a.slice(2)];
  switch (a) {
    case 'gripR': return b.gripR; case 'gripL': return b.gripL; case 'hands': return mix(b.gripR, b.gripL, 0.5);
    case 'kneeR': return b.legR.mid; case 'kneeL': return b.legL.mid; case 'ankleR': return b.legR.end; case 'ankleL': return b.legL.end;
    case 'elbowR': return b.armR.mid; case 'elbowL': return b.armL.mid; case 'shoulderR': return b.armR.top; case 'shoulderL': return b.armL.top;
    case 'hip': return b.hip; case 'chest': return b.spine[12].p; case 'back': return along(b.spine[8].p, b.spine[8].b.f, -0.12); case 'seat': return along(b.hip, b.pel.f, -0.13);
    case 'neck': return b.neck; case 'head': return b.head;
    default: throw new Error(`no such place: ${a}`);
  }
};

function boxShapes(c: Cam, o: V, h: V, t: Turn, color: string): Shape[] {
  const b = basis(t), ax: V[] = [mul(b.f, h[0]), mul(b.u, h[1]), mul(b.r, h[2])];
  const corner = (i: number, j: number, k: number): P2 => at2(c, add(o, add(add(mul(ax[0], i), mul(ax[1], j)), mul(ax[2], k))));
  const all = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => corner(i, j, k))));
  const out: Shape[] = [{ d: hull(all), fill: `${color}3` as Color, stroke: 'ink', w: 2 * LINE * 0.8 }];
  const shade = [2, 1, 3];
  [b.f, b.u, b.r].forEach((nrm, a) => {
    const s = dot(nrm, c.d); if (Math.abs(s) < 0.02) return;
    const g = Math.sign(s), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([m, k]) => (a === 0 ? corner(g, m, k) : a === 1 ? corner(m, g, k) : corner(m, k, g)));
    out.push({ d: hull(q), fill: `${color}${shade[a]}` as Color });
  });
  return out;
}
function discShapes(c: Cam, o: V, axis: V, r: number, half: number, color: string, sides = 20): Shape[] {
  const a = unit(axis), e = unit(cross(a, Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), g = cross(a, e), s = dot(a, c.d) >= 0 ? 1 : -1;
  const near = ringOf(c, along(o, a, s * half), mul(e, r), mul(g, r), sides), farRing = ringOf(c, along(o, a, -s * half), mul(e, r), mul(g, r), sides);
  return [...joined(hull([...near, ...farRing]), `${color}3` as Color, LINE * 0.8), { d: hull(near), fill: `${color}2` as Color },
    { d: hull(ringOf(c, along(o, a, s * half), mul(e, r * 0.45), mul(g, r * 0.45), sides)), fill: `${color}1` as Color }];
}

function gearParts(c: Cam, b: Body, g: Gear, armZ: { R: number; L: number }): Part[] {
  const depth = (v: V) => dot(v, c.d);
  switch (g.k) {
    case 'dumbbell': {
      const p = g.at === 'R' ? b.gripR : b.gripL, a = unit(g.axis), z = armZ[g.at];
      return [{ z: z - 0.001, shapes: joined(tube([at2(c, along(p, a, -0.09), 0.014), at2(c, along(p, a, 0.09), 0.014)]), 'steel2', 1.2) },
        ...[-1, 1].map((s) => ({ z: z + (depth(mul(a, s)) > 0 ? 0.0015 : -0.002), shapes: discShapes(c, along(p, a, s * 0.092), a, 0.058, 0.034, 'iron', 6) }))];
    }
    case 'kettlebell': {
      const p = where(b, g.at), dir: V = g.hang === 'down' ? [0, -1, 0] : unit(sub(p, mix(b.armR.top, b.armL.top, 0.5)));
      const o = along(p, dir, 0.165), r = b.chestB.r, side = (s: number, k: number): V => add(along(p, dir, k), mul(r, s));
      const ring = [side(-0.06, 0.1), side(-0.062, 0.03), side(-0.035, 0), side(0.035, 0), side(0.062, 0.03), side(0.06, 0.1)].map((v) => at2(c, v));
      const d = `M${ring.map((q) => `${n(q.x)} ${n(q.y)}`).join('L')}`;
      const z = Math.max(armZ.R, armZ.L) - 0.001;
      const ball = at2(c, o, 0.092);
      return [{ z, shapes: [{ d, fill: 'none', stroke: 'ink', w: 6.2 }, { d, fill: 'none', stroke: 'iron2', w: 3.6 }, ...joined(circle(ball), 'iron2'), { d: circle({ x: ball.x - 2.4, y: ball.y - 2.6, r: 4 }), fill: 'iron1' }] }];
    }
    case 'bar': {
      const p = where(b, g.at), z = Math.max(armZ.R, armZ.L) - 0.001, r: V = typeof g.at === 'string' && g.at === 'hands' ? unit(sub(b.gripR, b.gripL)) : [0, 0, 1];
      const a = along(p, r, -g.half), e = along(p, r, g.half), col = (g.color ?? 'steel') as string;
      const pts = g.bend ? [add(a, [0, -g.bend, 0]), along(p, r, -g.half * 0.72), along(p, r, g.half * 0.72), add(e, [0, -g.bend, 0])] : [a, e];
      const shape = pts.slice(1).map((q, i) => tube([at2(c, pts[i], 0.014), at2(c, q, 0.014)])).join('');
      return [{ z, shapes: joined(shape, `${col}2` as Color, 1.2) }, ...(g.plates ? [-1, 1].map((s) => ({ z: depth(along(p, r, s * g.half * 0.86)), shapes: discShapes(c, along(p, r, s * g.half * 0.86), r, g.plates!, 0.03, 'iron') })) : [])];
    }
    case 'box': { const o = where(b, g.at); return [{ z: g.z ?? depth(o), shapes: boxShapes(c, o, g.half, g.turn ?? [0, 0, 0], g.color) }]; }
    case 'rod': { const p = where(b, g.a), q = where(b, g.b); return [{ z: g.z ?? depth(mix(p, q, 0.5)), shapes: joined(tube([at2(c, p, g.r), at2(c, q, g.r)]), `${g.color}2` as Color, 1.3) }]; }
    case 'line': {
      const p = at2(c, where(b, g.a)), q = at2(c, where(b, g.b)), d = `M${n(p.x)} ${n(p.y)}L${n(q.x)} ${n(q.y)}`; seen(p.x, p.y); seen(q.x, q.y);
      return [{ z: g.z ?? depth(mix(where(b, g.a), where(b, g.b), 0.5)), shapes: g.color === 'band' ? [{ d, fill: 'none', stroke: 'ink', w: g.w + 1.6 }, { d, fill: 'none', stroke: 'band', w: g.w }] : [{ d, fill: 'none', stroke: 'cable', w: g.w }] }];
    }
    case 'ball': {
      const o = where(b, g.at), p = at2(c, o, g.r), a = (g.roll ? where(b, g.roll)[0] : 0);
      // Two seams that turn as it rolls.
      const seam = (t: number): string => { const e: V = [Math.cos(t) * g.r, Math.sin(t) * g.r, 0], pts = Array.from({ length: 13 }, (_, i) => { const v = Math.PI * (i / 12) - Math.PI / 2; return at2(c, add(o, add(mul(e, Math.cos(v)), [0, 0, g.r * Math.sin(v)]))); }); return `M${pts.map((q) => `${n(q.x)} ${n(q.y)}`).join('L')}`; };
      return [{ z: g.z ?? depth(o), shapes: [...joined(circle(p), 'ball'), { d: circle({ x: p.x - p.r * 0.3, y: p.y - p.r * 0.36, r: p.r * 0.42 }), fill: 'ballLight' }, ...[0, 1, 2, 3, 4, 5].map((i): Shape => ({ d: seam(-a / g.r + (i * Math.PI) / 3), fill: 'none', stroke: 'ballLine', w: 1 }))] }];
    }
    case 'disc': { const o = where(b, g.at); return [{ z: g.z ?? depth(o), shapes: discShapes(c, o, g.axis, g.r, g.half, g.color) }]; }
    case 'stand': {
      // The cable machine: a foot, a column and a pulley block at the height set.
      const o: V = [g.x, 0, g.z];
      return [{ z: depth([g.x, g.top / 2, g.z]), shapes: [...boxShapes(c, add(o, [0, 0.02, 0]), [0.17, 0.02, 0.17], [0, 0, 0], 'iron'), ...boxShapes(c, add(o, [0, g.top / 2, 0]), [0.035, g.top / 2, 0.05], [0, 0, 0], 'steel'), ...boxShapes(c, add(o, [0, g.pulley, 0]), [0.06, 0.07, 0.07], [0, 0, 0], 'iron')] }];
    }
  }
}

function markShapes(c: Cam, b: Body, m: Mark): Shape[] {
  if (m.k === 'ring') { const p = at2(c, where(b, m.at), m.r); return [{ d: circle(p), fill: 'none', stroke: 'mark', w: 2.4 }]; }
  const p = at2(c, where(b, m.a)), q = at2(c, where(b, m.b)); seen(p.x, p.y, 3); seen(q.x, q.y, 3);
  if (m.k === 'line') return [{ d: `M${n(p.x)} ${n(p.y)}L${n(q.x)} ${n(q.y)}`, fill: 'none', stroke: 'mark', w: 2.6 }];
  const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, bow = (m.bow ?? 0) * U;
  const cx = (p.x + q.x) / 2 - (dy / l) * bow, cy = (p.y + q.y) / 2 + (dx / l) * bow, tx = q.x - cx, ty = q.y - cy, tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
  return [{ d: `M${n(p.x)} ${n(p.y)}Q${n(cx)} ${n(cy)} ${n(q.x - ux * 5)} ${n(q.y - uy * 5)}`, fill: 'none', stroke: 'mark', w: 3.4 },
    { d: `M${n(q.x + ux * 2)} ${n(q.y + uy * 2)}L${n(q.x - ux * 8 - uy * 5.6)} ${n(q.y - uy * 8 + ux * 5.6)}L${n(q.x - ux * 8 + uy * 5.6)} ${n(q.y - uy * 8 - ux * 5.6)}Z`, fill: 'mark' }];
}

/** Everything in the picture at one moment, back to front. */
export function shapesAt(m: Move, time: number, marks = true): Shape[] {
  const c = camera(m.camera), poseNow = poseAt(m.keys, time), b = pose(poseNow), depth = (v: V) => dot(v, c.d), long = m.who === 'long';
  const far = Math.cos(m.camera[0] * RAD) > 0.6 ? 'L' : Math.cos(m.camera[0] * RAD) < -0.6 ? 'R' : '';
  const armW = long ? 0.88 : 1, k = long ? 0.93 : 1, bias = m.bias ?? {};
  const mid = (l: Limb) => (depth(l.top) + 2 * depth(l.mid) + depth(l.end)) / 4;
  const zT = depth(b.spine[9].p) + (bias.torso ?? 0);
  const armZ = { R: mid(b.armR) + 0.03 + (bias.aR ?? 0), L: mid(b.armL) + 0.03 + (bias.aL ?? 0) }, legZ = { R: mid(b.legR) + (bias.lR ?? 0), L: mid(b.legL) + (bias.lL ?? 0) };
  const parts: Part[] = [];
  for (const s of ['R', 'L'] as const) {
    const leg = s === 'R' ? b.legR : b.legL, shapes = legShapes(c, leg, s === 'R' ? b.footR : b.footL, far === s, long);
    // Where the leg meets the hips, the shorts are one garment: a patch covers the line across the joint.
    if (far !== s) shapes.push({ d: slices(c, b, HIPS2.slice(0, 7), long ? 1.03 : 1, 1, 0.01), fill: 'shorts' });
    parts.push({ z: legZ[s], shapes });
    parts.push({ z: armZ[s], shapes: armShapes(c, s === 'R' ? b.armR : b.armL, s === 'R' ? b.handR : b.handL, !!(s === 'R' ? poseNow.aR : poseNow.aL).g, far === s, armW) });
  }
  const hipsZ = Math.min(zT, ...(['R', 'L'] as const).filter((s) => far !== s).map((s) => legZ[s])) - 0.0005;
  parts.push({ z: hipsZ, shapes: joined(slices(c, b, HIPS2, long ? 1.03 : 1, 1), 'shorts') });
  parts.push({ z: zT, shapes: [...joined(slices(c, b, RIBS2, k, b.breath), 'top'),
    ...joined(tube([at2(c, along(b.neck, b.chestB.u, -0.035), long ? 0.046 : 0.054), at2(c, mix(b.neck, b.head, 0.6), long ? 0.04 : 0.047)]), 'skin')] });
  parts.push({ z: depth(b.head) + 0.02 + (bias.head ?? 0), shapes: headShapes(c, b, long) });
  for (const g of m.gear ?? []) parts.push(...gearParts(c, b, g, armZ));
  parts.sort((x, y) => x.z - y.z);
  const out: Shape[] = [];
  if (!m.noFloor) {
    const down = [b.hip, b.head, b.gripR, b.gripL, b.legR.mid, b.legL.mid, b.legR.end, b.legL.end, along(b.legR.end, b.footR.b.f, 0.1), along(b.legL.end, b.footL.b.f, 0.1)].map((v): V => [v[0], 0, v[2]]);
    const xs = down.map((v) => v[0]), zs = down.map((v) => v[2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    out.push({ d: hull(ringOf(c, [(x0 + x1) / 2, 0, (z0 + z1) / 2], [(x1 - x0) / 2 + 0.12, 0, 0], [0, 0, (z1 - z0) / 2 + 0.1], 36)), fill: 'shadow' });
  }
  for (const p of parts) out.push(...p.shapes);
  if (marks) { const T = lengthOf(m.keys), t = (((time % T) + T) % T) / T; for (const k2 of m.marks ?? []) if (t >= (k2.from ?? 0) && t <= (k2.to ?? 1)) out.push(...markShapes(c, b, k2)); }
  return out;
}

const fits = new Map<string, string>();
/** A square window that holds the whole repetition, with a little room round it. */
export function windowFor(m: Move): string {
  const had = fits.get(m.id); if (had) return had;
  bounds = [1e9, 1e9, -1e9, -1e9];
  const T = lengthOf(m.keys); for (let i = 0; i < 24; i++) shapesAt(m, (i / 24) * T);
  for (const t of [m.start, m.finish ?? m.start]) shapesAt(m, t);
  const [x0, y0, x1, y1] = bounds, s = Math.max(x1 - x0, y1 - y0) + 14;
  const v = `${n((x0 + x1) / 2 - s / 2)} ${n((y0 + y1) / 2 - s / 2)} ${n(s)} ${n(s)}`;
  fits.set(m.id, v); return v;
}
export const bodyAt = (m: Move, time: number): Body => pose(poseAt(m.keys, time));
