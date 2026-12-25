/** The mannequin and the equipment, built from the app's exercise poses (25 Dec 2026). */
import { add, along, cross, dot, mix, mul, sub, unit, SIZE, type Body, type Foot, type Limb, type V } from '../../src/art/figures/body';
import { box, cylinder, ellipsoid, skin, sphere, tube, type Rgb, type Ring, type Solid } from './mesh';

/** The mannequin's right side is light and its left side dark, in every guide. */
export const RIGHT: Rgb = [226, 228, 231], LEFT: Rgb = [138, 142, 148], TRUNK: Rgb = [196, 199, 203], JOINT: Rgb = [104, 108, 115];
export const PAD: Rgb = [92, 116, 150], STEEL: Rgb = [150, 172, 200], IRON: Rgb = [66, 84, 112], MAT: Rgb = [176, 204, 236], BAND: Rgb = [66, 170, 100], BALL: Rgb = [150, 184, 222];

type Flesh = Array<[t: number, front: number, r: number]>;
const THIGH: Flesh = [[0, 0, 0.08], [0.2, 0.004, 0.083], [0.5, 0.008, 0.073], [0.8, 0.004, 0.056], [1, 0, 0.05]];
const SHIN: Flesh = [[0, 0, 0.049], [0.15, -0.006, 0.05], [0.33, -0.014, 0.053], [0.6, -0.008, 0.042], [0.85, 0, 0.032], [1, 0, 0.033]];
const UPPER: Flesh = [[0, 0, 0.05], [0.25, 0.002, 0.049], [0.55, 0.004, 0.044], [0.85, 0, 0.037], [1, 0, 0.036]];
const FORE: Flesh = [[0, 0, 0.036], [0.25, 0.002, 0.04], [0.6, 0, 0.033], [1, 0, 0.024]];
function limb(a: V, b: V, front: V, f: Flesh) {
  const d = unit(sub(b, a)), w = unit(sub(front, mul(d, dot(front, d)))), s = cross(d, w), rings: Ring[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16; let k = 1; while (k < f.length - 1 && f[k][0] < t) k++;
    const u = (t - f[k - 1][0]) / (f[k][0] - f[k - 1][0]), e = u * u * (3 - 2 * u), at = (n: 1 | 2) => f[k - 1][n] + (f[k][n] - f[k - 1][n]) * e;
    rings.push({ o: along(mix(a, b, t), w, at(1)), a: mul(w, at(2)), b: mul(s, at(2)) });
  }
  return skin(rings);
}

/** How a hand is held: round a bar that runs along `axis`, or flat with the palm toward `palm`. */
export type Hold = { grip: V } | { flat: V };
function hand(l: Limb, way: V, hold: Hold, side: 1 | -1) {
  const wrist = l.end, out = [];
  if ('flat' in hold) {
    const p = unit(sub(hold.flat, mul(way, dot(hold.flat, way)))), s = cross(way, p);
    out.push(...ellipsoid(along(wrist, way, 0.052), mul(s, 0.042), mul(p, 0.016), mul(way, 0.056)));
    [-0.03, -0.0105, 0.0095, 0.029].forEach((o, i) => { const a = add(along(wrist, way, 0.085), mul(s, o)), b = add(along(wrist, way, [0.155, 0.172, 0.168, 0.15][side > 0 ? i : 3 - i]), mul(s, o * 1.25)); out.push(...tube([a, b], [0.0105, 0.008], 10)); });
    // The thumb is on the side nearer the middle of the body when the palm faces down or forward.
    const t = mul(s, 1); const toMid = dot(t, [0, 0, -side]) >= 0 ? 1 : -1;
    out.push(...tube([add(along(wrist, way, 0.03), mul(s, toMid * 0.03)), add(along(wrist, way, 0.085), mul(s, toMid * 0.066))], [0.014, 0.01], 10));
    return out;
  }
  const g = along(wrist, way, SIZE.hand), a = unit(sub(hold.grip, mul(way, dot(hold.grip, way)))), n = cross(a, way);
  // The palm lies against one side of the bar and the fingers close round it.
  const toBody = mul(n, 1);
  out.push(...ellipsoid(add(along(wrist, way, 0.042), mul(toBody, 0.02)), mul(a, 0.041), mul(toBody, 0.02), mul(way, 0.048)));
  for (const o of [-0.031, -0.0105, 0.0105, 0.031]) {
    const path: V[] = []; for (let i = 0; i <= 8; i++) { const t = (-20 + i * 30) * Math.PI / 180; path.push(add(add(g, mul(a, o)), add(mul(toBody, 0.027 * Math.cos(t)), mul(way, 0.027 * Math.sin(t))))); }
    out.push(...tube(path, 0.0112, 10));
  }
  out.push(...tube([add(along(wrist, way, 0.03), mul(a, 0.03)), add(along(g, way, -0.026), add(mul(a, 0.03), mul(toBody, -0.012))), add(along(g, way, 0.004), add(mul(a, 0.016), mul(toBody, -0.033)))], [0.013, 0.012, 0.01], 10));
  return out;
}
/** A shoe: the back part turns with the ankle; `bent` toes stay flat on the floor while the heel is up. */
function shoe({ ankle, b }: Foot, bent: V | undefined) {
  const at = (f: number, u: number): V => add(ankle, add(mul(b.f, f), mul(b.u, u))), ring = (o: V, up: V, wide: number, tall: number): Ring => ({ o, a: mul(b.r, wide), b: mul(up, tall) });
  const S = -SIZE.sole, back = [ring(at(-0.072, S + 0.035), b.u, 0.012, 0.022), ring(at(-0.062, S + 0.042), b.u, 0.03, 0.04), ring(at(-0.03, S + 0.052), b.u, 0.036, 0.051), ring(at(0.015, S + 0.05), b.u, 0.037, 0.05), ring(at(0.06, S + 0.038), b.u, 0.041, 0.038), ring(at(0.105, S + 0.029), b.u, 0.046, 0.029)];
  const ball = at(0.115, S + 0.026), toe = bent ?? b.f, up = bent ? unit(sub([0, 1, 0], mul(toe, toe[1]))) : b.u;
  const front = [ring(ball, unit(add(b.u, up)), 0.046, 0.027), ring(along(ball, toe, 0.035), up, 0.043, 0.024), ring(along(ball, toe, 0.062), up, 0.031, 0.02), ring(along(ball, toe, 0.074), up, 0.012, 0.012)];
  return [...skin([...back, ...front]), ...sphere(at(0, -0.012), 0.036)];
}

type Slice = [s: number, a: number, b: number, front: number];
const HIPS: Slice[] = [[-0.07, 0.07, 0.06, -0.012], [-0.05, 0.12, 0.085, -0.014], [0, 0.162, 0.108, -0.014], [0.06, 0.153, 0.102, -0.01], [0.12, 0.134, 0.088, 0]];
const RIBS: Slice[] = [[0.12, 0.13, 0.086, 0], [0.19, 0.128, 0.086, 0.006], [0.27, 0.143, 0.097, 0.01], [0.35, 0.156, 0.107, 0.012], [0.42, 0.156, 0.1, 0.008], [0.47, 0.135, 0.08, 0], [0.505, 0.088, 0.058, -0.004], [0.53, 0.05, 0.045, -0.004]];
function trunk(b: Body, list: Slice[]) {
  const rings: Ring[] = [];
  for (let i = 0; i <= 28; i++) {
    const s = list[0][0] + (i / 28) * (list[list.length - 1][0] - list[0][0]); let k = 1; while (k < list.length - 1 && list[k][0] < s) k++;
    const p = list[k - 1], q = list[k], u = (s - p[0]) / (q[0] - p[0]), e = u * u * (3 - 2 * u), at = (n: 1 | 2 | 3) => p[n] + (q[n] - p[n]) * e;
    const x = Math.max(0, (s / SIZE.spine) * (b.spine.length - 1)), j = Math.min(b.spine.length - 2, Math.floor(x)), A = b.spine[j], B = b.spine[j + 1], f = unit(mix(A.b.f, B.b.f, x - j)), up = unit(mix(A.b.u, B.b.u, x - j));
    rings.push({ o: add(s < 0 ? along(b.hip, b.pel.u, s) : mix(A.p, B.p, x - j), mul(f, at(3))), a: mul(cross(f, up), at(1)), b: mul(f, at(2)) });
  }
  return skin(rings, 32);
}

export interface Hands { R: Hold; L: Hold }
/** The whole mannequin. `toes` keeps the front of a raised-heel foot flat on the floor. */
export function mannequin(b: Body, hands: Hands, toes: { R?: V; L?: V } = {}): Solid[] {
  const o: Solid[] = [], put = (part: string, color: Rgb, tris: Solid['tris']) => o.push({ part, color, kind: 'body', tris });
  put('hips', TRUNK, trunk(b, HIPS)); put('chest', TRUNK, trunk(b, RIBS));
  put('neck', TRUNK, tube([along(b.neck, b.chestB.u, -0.03), mix(b.neck, b.head, 0.75)], 0.045, 20));
  // One egg-shaped solid with the chin forward, so that the way the head points can be read without a face.
  const { f, u, r } = b.headB, h = b.head;
  const HEAD: Array<[up: number, wide: number, deep: number, front: number]> = [[-0.112, 0.012, 0.014, 0.062], [-0.104, 0.03, 0.03, 0.054], [-0.085, 0.046, 0.05, 0.04], [-0.055, 0.058, 0.068, 0.024], [-0.02, 0.068, 0.083, 0.008], [0.02, 0.074, 0.092, -0.002], [0.055, 0.072, 0.09, -0.006], [0.085, 0.059, 0.074, -0.008], [0.105, 0.036, 0.046, -0.008], [0.113, 0.012, 0.016, -0.008]];
  put('head', TRUNK, skin(HEAD.map(([y, w, d, o2]) => ({ o: add(h, add(mul(f, o2), mul(u, y))), a: mul(r, w), b: mul(f, d) })), 32));
  for (const s of ['R', 'L'] as const) {
    const c = s === 'R' ? RIGHT : LEFT, arm = s === 'R' ? b.armR : b.armL, leg = s === 'R' ? b.legR : b.legL, way = s === 'R' ? b.handR : b.handL, foot = s === 'R' ? b.footR : b.footL;
    put(`thigh${s}`, c, limb(leg.top, leg.mid, leg.out, THIGH)); put(`shin${s}`, c, limb(leg.mid, leg.end, leg.out, SHIN)); put(`knee${s}`, JOINT, sphere(leg.mid, 0.0515));
    put(`foot${s}`, c, shoe(foot, toes[s]));
    const front = mul(arm.out, -1);
    put(`upper${s}`, c, [...limb(arm.top, arm.mid, front, UPPER), ...sphere(arm.top, 0.057)]); put(`fore${s}`, c, limb(arm.mid, arm.end, front, FORE)); put(`elbow${s}`, JOINT, sphere(arm.mid, 0.039));
    put(`hand${s}`, c, hand(arm, way, hands[s], s === 'R' ? 1 : -1));
  }
  return o;
}

export const gear = (part: string, color: Rgb, ...tris: Array<Solid['tris']>): Solid => ({ part, color, kind: 'gear', tris: tris.flat() });
export const dumbbell = (at: V, axis: V, part: string): Solid[] => { const a = unit(axis); return [gear(`${part}-bar`, STEEL, cylinder(at, a, 0.015, 0.08)), ...[-1, 1].map((s) => gear(`${part}-end${s}`, IRON, cylinder(along(at, a, s * 0.1), a, 0.055, 0.036, 6)))]; };
export function kettlebell(at: V, dir: V, side: V): Solid[] {
  const d = unit(dir), r = unit(sub(side, mul(d, dot(side, d)))), p = (x: number, y: number): V => add(along(at, d, y), mul(r, x));
  return [gear('bell-handle', STEEL, tube([p(-0.055, 0.1), p(-0.066, 0.05), p(-0.056, 0.012), p(-0.03, 0), p(0.03, 0), p(0.056, 0.012), p(0.066, 0.05), p(0.055, 0.1)], 0.015, 14)), gear('bell', IRON, sphere(along(at, d, 0.165), 0.092))];
}
export const block = (part: string, color: Rgb, at: V, half: V, pitch = 0): Solid => { const p = pitch * Math.PI / 180, f: V = [Math.cos(p), -Math.sin(p), 0], u: V = [Math.sin(p), Math.cos(p), 0]; return gear(part, color, box(at, mul(f, half[0]), mul(u, half[1]), [0, 0, half[2]])); };
export const rod = (part: string, color: Rgb, a: V, b: V, r: number): Solid => gear(part, color, tube([a, b], r, 14));
export { cylinder, sphere };
