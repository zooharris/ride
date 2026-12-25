/**
 * The exercise figure's body (24 Dec 2026): a jointed skeleton in metres, posed from numbers. The trunk is posed by
 * angles; hands and feet are given places, and the arm or leg is solved to reach them, so that a planted foot does not
 * slide and a hand stays on its bar.
 *
 * The figure faces +x, y is up, and +z is its right-hand side.
 */
export type V = [number, number, number];

export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
/** a + b × k */
export const along = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const RAD = Math.PI / 180;

/** Forward, up and right of a part of the body. */
export interface Basis { f: V; u: V; r: V }
/** Angles in degrees: pitch (forward and down), yaw (turn to the left), roll (lean to the right). */
export type Turn = [pitch: number, yaw: number, roll: number];

export function basis([pitch, yaw, roll]: Turn): Basis {
  const p = pitch * RAD, y = yaw * RAD, q = roll * RAD;
  const f: V = [Math.cos(p), -Math.sin(p), 0];
  const u0: V = [Math.sin(p), Math.cos(p), 0], r0: V = [0, 0, 1];
  const u = add(mul(u0, Math.cos(q)), mul(r0, Math.sin(q))), r = sub(mul(r0, Math.cos(q)), mul(u0, Math.sin(q)));
  const turn = (v: V): V => [v[0] * Math.cos(y) + v[2] * Math.sin(y), v[1], -v[0] * Math.sin(y) + v[2] * Math.cos(y)];
  return { f: turn(f), u: turn(u), r: turn(r) };
}

/** Lengths in metres of a rider 1.72 m tall. */
export const SIZE = { thigh: 0.42, shin: 0.42, sole: 0.08, upperArm: 0.29, foreArm: 0.25, hand: 0.07, hipHalf: 0.09, shoulderHalf: 0.178, shoulderUp: 0.47, spine: 0.535, neck: 0.135 };
export const LEG = SIZE.thigh + SIZE.shin;

export interface ArmPose {
  /** Where the middle of the grip (or the palm) is. */
  h?: V;
  /** Or: swung round the shoulder: degrees forward from straight down, distance from the shoulder, and z. */
  swing?: V;
  /** Which way the elbow points. */
  e: V;
  /** Which way the hand points from the wrist, when it is not in line with the forearm. */
  g?: V;
}
export interface LegPose {
  /** Where the ankle joint is: 0.08 above the floor when the foot is flat. */
  a: V;
  /** Which way the knee points. */
  k: V;
  /** The foot: toes down (degrees), and turned to the left (degrees). */
  f: [number, number];
}
export interface Pose {
  /** The middle of the two hip joints. */
  hip?: V;
  /** Or: a rod turning about a fixed point (toes of a push-up, shoulders of a bridge): x, y, then angle (as the trunk's pitch) and length. */
  rod?: [x: number, y: number, pitch: number, length: number];
  pel: Turn;
  chest: Turn;
  /** The head's nod (down is positive) and turn against the chest. */
  head: [number, number];
  aR: ArmPose; aL: ArmPose; lR: LegPose; lL: LegPose;
  /** Chest breadth, 1 at rest: how a hold shows breathing. */
  breath?: number;
  /** Places of moving equipment. */
  x?: Record<string, V>;
}

export interface Limb { top: V; mid: V; end: V; /** The way the joint in the middle points, square to the line of the limb. */ out: V; bend: number; short: number }
export interface Foot { ankle: V; b: Basis }
export interface Body {
  hip: V; pel: Basis; chestB: Basis; headB: Basis;
  /** Points up the spine with the direction the body faces there. */
  spine: Array<{ at: number; p: V; b: Basis }>;
  neck: V; head: V;
  armR: Limb; armL: Limb; handR: V; handL: V; gripR: V; gripL: V;
  legR: Limb; legL: Limb; footR: Foot; footL: Foot;
  breath: number; x: Record<string, V>;
}

/** Two bones from `top` to `end`, the joint between them pointing toward `pole`. `short` is how far the limb fell short. */
export function solve(top: V, end: V, a: number, b: number, pole: V): Limb {
  const d = sub(end, top), full = len(d), dir = unit(d);
  const l = Math.min(full, (a + b) * 0.9999);
  const reach = along(top, dir, l);
  const c = (a * a + l * l - b * b) / (2 * a * l);
  const flat = sub(pole, mul(dir, dot(pole, dir)));
  const out = unit(flat);
  const mid = add(along(top, dir, a * c), mul(out, a * Math.sqrt(Math.max(0, 1 - c * c))));
  const bend = 180 - Math.acos(Math.max(-1, Math.min(1, (a * a + b * b - l * l) / (2 * a * b)))) / RAD;
  return { top, mid, end: reach, out, bend, short: full - l };
}

const blend = (a: Basis, b: Basis, t: number): Basis => {
  const u = unit(mix(a.u, b.u, t)), f0 = mix(a.f, b.f, t), f = unit(sub(f0, mul(u, dot(f0, u))));
  return { u, f, r: cross(f, u) };
};

export function pose(p: Pose): Body {
  const pel = basis(p.pel), chestB = basis(p.chest);
  const hip: V = p.rod ? (() => { const a = p.rod[2] * RAD; return [p.rod[0] + p.rod[3] * Math.sin(a), p.rod[1] + p.rod[3] * Math.cos(a), p.hip?.[2] ?? 0] as V; })() : p.hip!;
  const spine: Body['spine'] = [{ at: 0, p: hip, b: pel }];
  const steps = 18, ds = SIZE.spine / steps;
  let at = hip;
  for (let i = 1; i <= steps; i++) {
    const s = i * ds, t = Math.max(0, Math.min(1, (s - 0.06) / 0.24)), b = blend(pel, chestB, t * t * (3 - 2 * t));
    at = along(at, b.u, ds);
    spine.push({ at: s, p: at, b });
  }
  const neck = at;
  const hb = basis([p.chest[0] + p.head[0], p.chest[1] + p.head[1], p.chest[2]]);
  const head = add(along(neck, unit(add(chestB.u, hb.u)), SIZE.neck), mul(hb.f, 0.015));
  const upTo = spine.reduce((a, s) => (Math.abs(s.at - SIZE.shoulderUp) < Math.abs(a.at - SIZE.shoulderUp) ? s : a)).p;
  const arm = (a: ArmPose, side: 1 | -1): { limb: Limb; hand: V; grip: V } => {
    const rest = along(upTo, chestB.r, side * SIZE.shoulderHalf);
    const target: V = a.h ?? (() => { const g = a.swing![0] * RAD; return [rest[0] + Math.sin(g) * a.swing![1], rest[1] - Math.cos(g) * a.swing![1], a.swing![2]] as V; })();
    // The shoulder blade follows the hand a little: up when the arm goes up, forward when it reaches.
    const way = unit(sub(target, rest)), far = Math.min(1, len(sub(target, rest)) / 0.55);
    const sh = add(along(rest, chestB.u, 0.045 * Math.max(0, dot(way, chestB.u)) * far), mul(chestB.f, 0.025 * dot(way, chestB.f) * far));
    if (a.g) {
      const g = unit(a.g), wrist = along(target, g, -SIZE.hand);
      const l = solve(sh, wrist, SIZE.upperArm, SIZE.foreArm, a.e);
      return { limb: l, hand: g, grip: along(l.end, g, SIZE.hand) };
    }
    const l = solve(sh, target, SIZE.upperArm, SIZE.foreArm + SIZE.hand, a.e);
    const way2 = unit(sub(l.end, l.mid));
    return { limb: { ...l, end: along(l.mid, way2, SIZE.foreArm) }, hand: way2, grip: l.end };
  };
  const leg = (l: LegPose, side: 1 | -1): { limb: Limb; foot: Foot } => {
    const limb = solve(along(hip, pel.r, side * SIZE.hipHalf), l.a, SIZE.thigh, SIZE.shin, l.k);
    return { limb, foot: { ankle: limb.end, b: basis([l.f[0], l.f[1], 0]) } };
  };
  const R = arm(p.aR, 1), L = arm(p.aL, -1), lr = leg(p.lR, 1), ll = leg(p.lL, -1);
  return {
    hip, pel, chestB, headB: hb, spine, neck, head, armR: R.limb, armL: L.limb, handR: R.hand, handL: L.hand, gripR: R.grip, gripL: L.grip,
    legR: lr.limb, legL: ll.limb, footR: lr.foot, footL: ll.foot, breath: p.breath ?? 1, x: p.x ?? {},
  };
}

/** Angle in degrees at the hip between the trunk and the thigh: 0 standing straight, 90 seated upright. */
export const hipBend = (b: Body, side: 'R' | 'L'): number => {
  const leg = side === 'R' ? b.legR : b.legL;
  return Math.acos(Math.max(-1, Math.min(1, -dot(unit(sub(leg.mid, leg.top)), b.pel.u)))) / RAD;
};
/** How far the lower back is bent, in degrees, between the pelvis and the ribs (0 is flat). */
export const backBend = (b: Body): number => Math.acos(Math.max(-1, Math.min(1, dot(b.pel.u, b.chestB.u)))) / RAD;
