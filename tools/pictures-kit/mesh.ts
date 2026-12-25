/**
 * A plain jointed mannequin and simple equipment as solid shapes, drawn from any side with true depth (25 Dec 2026).
 * It makes construction drawings for an image generator to follow. Nothing here is part of the app.
 */
import { add, along, cross, dot, len, mul, sub, unit, type V } from '../../src/art/figures/body';

export type Rgb = [number, number, number];
/** What a pixel belongs to: read by the checking tool, which compares a returned picture with its guide. */
export type Kind = 'body' | 'gear' | 'floor';
interface Tri { a: V; b: V; c: V; na: V; nb: V; nc: V }
export interface Solid { tris: Tri[]; color: Rgb; kind: Kind; part: string }
export interface Ring { o: V; a: V; b: V }

/** A skin stretched over rings, closed at both ends. */
export function skin(rings: Ring[], n = 24): Tri[] {
  const p = rings.map((r) => Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * Math.PI; return add(r.o, add(mul(r.a, Math.cos(t)), mul(r.b, Math.sin(t)))); }));
  const normal = (i: number, j: number): V => {
    const u = sub(p[i][(j + 1) % n], p[i][(j + n - 1) % n]), v = sub(p[Math.min(i + 1, p.length - 1)][j], p[Math.max(i - 1, 0)][j]);
    const x = unit(cross(u, v)); return dot(x, sub(p[i][j], rings[i].o)) < 0 ? mul(x, -1) : x;
  };
  const N = p.map((r, i) => r.map((_, j) => normal(i, j))), out: Tri[] = [];
  for (let i = 1; i < p.length; i++) for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    out.push({ a: p[i - 1][j], b: p[i][j], c: p[i][k], na: N[i - 1][j], nb: N[i][j], nc: N[i][k] }, { a: p[i - 1][j], b: p[i][k], c: p[i - 1][k], na: N[i - 1][j], nb: N[i][k], nc: N[i - 1][k] });
  }
  for (const [i, s] of [[0, -1], [p.length - 1, 1]] as const) {
    const to = p.length > 1 ? unit(mul(sub(rings[p.length - 1].o, rings[0].o), s)) : ([0, 1, 0] as V);
    for (let j = 0; j < n; j++) out.push({ a: rings[i].o, b: p[i][j], c: p[i][(j + 1) % n], na: to, nb: to, nc: to });
  }
  return out;
}
const across = (d: V, hint?: V): [V, V] => { const h = hint && len(cross(d, hint)) > 1e-3 ? hint : Math.abs(d[1]) > 0.9 ? ([1, 0, 0] as V) : ([0, 1, 0] as V); const a = unit(sub(h, mul(d, dot(h, d)))); return [a, cross(d, a)]; };

export function ellipsoid(o: V, a: V, b: V, c: V): Tri[] {
  const rings: Ring[] = [];
  for (let i = 0; i <= 14; i++) { const t = (i / 14) * Math.PI, s = Math.max(0.001, Math.sin(t)); rings.push({ o: along(o, c, -Math.cos(t)), a: mul(a, s), b: mul(b, s) }); }
  return skin(rings);
}
export const sphere = (o: V, r: number): Tri[] => ellipsoid(o, [r, 0, 0], [0, 0, r], [0, r, 0]);

/** A round tube through points; its thickness may change along the way. */
export function tube(p: V[], r: number | number[], n = 16, round = true): Tri[] {
  const R = (i: number) => (typeof r === 'number' ? r : r[i]);
  let hint: V | undefined;
  const rings = p.map((o, i) => { const d = unit(sub(p[Math.min(i + 1, p.length - 1)], p[Math.max(i - 1, 0)])), [a, b] = across(d, hint); hint = a; return { o, a: mul(a, R(i)), b: mul(b, R(i)) }; });
  return [...skin(rings, n), ...(round ? [...sphere(p[0], R(0)), ...sphere(p[p.length - 1], R(p.length - 1))] : [])];
}
export function cylinder(o: V, axis: V, r: number, half: number, n = 28): Tri[] {
  const d = unit(axis), [a, b] = across(d);
  return skin([-half, half].map((h) => ({ o: along(o, d, h), a: mul(a, r), b: mul(b, r) })), n);
}
/** A box with its three half-sides as arrows. */
export function box(o: V, f: V, u: V, r: V): Tri[] {
  const out: Tri[] = [];
  for (const [n, p, q] of [[f, u, r], [u, r, f], [r, f, u]] as const) for (const s of [1, -1]) {
    const m = add(o, mul(n, s)), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(m, add(mul(p, i), mul(q, j)))), N = unit(mul(n, s));
    out.push({ a: c[0], b: c[1], c: c[2], na: N, nb: N, nc: N }, { a: c[0], b: c[2], c: c[3], na: N, nb: N, nc: N });
  }
  return out;
}

export interface View { turn: number; above: number }
export interface Window { x: number; y: number; w: number; h: number }
const RAD = Math.PI / 180;
export function eye({ turn, above }: View) {
  const c = turn * RAD, e = above * RAD, d: V = [Math.sin(c) * Math.cos(e), Math.sin(e), Math.cos(c) * Math.cos(e)], s: V = [Math.cos(c), 0, -Math.sin(c)];
  return { s, t: cross(d, s), d };
}
/** Where a place in the scene falls in the picture, in metres right and up. */
export const flat = (v: V, e: ReturnType<typeof eye>): [number, number] => [dot(v, e.s), dot(v, e.t)];

export function extent(solids: Solid[], view: View): [number, number, number, number] {
  const e = eye(view), b: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
  for (const s of solids) for (const t of s.tris) for (const p of [t.a, t.b, t.c]) { const [x, y] = flat(p, e); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
}

/** Draws the solids: true depth, soft light, and a dark line wherever one part ends in front of another. */
export function draw(solids: Solid[], view: View, win: Window, W: number, H: number, floorY: number) {
  const SS = 2, w = W * SS, h = H * SS, e = eye(view), k = w / win.w;
  const z = new Float32Array(w * h).fill(-1e9), id = new Int16Array(w * h).fill(-1), lit = new Float32Array(w * h);
  const light = unit(add(add(mul(e.d, 0.75), mul(e.t, 0.75)), mul(e.s, -0.35)));
  solids.forEach((s, n) => {
    for (const t of s.tris) {
      const P = [t.a, t.b, t.c].map((p) => { const [x, y] = flat(p, e); return [(x - win.x) * k, (win.y + win.h - y) * k, dot(p, e.d)]; }), L = [t.na, t.nb, t.nc].map((q) => Math.max(0, dot(q, light)));
      const [A, B, C] = P, area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const u = ((B[0] - px) * (C[1] - py) - (B[1] - py) * (C[0] - px)) / area, v = ((C[0] - px) * (A[1] - py) - (C[1] - py) * (A[0] - px)) / area, q = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || q < -1e-6) continue;
        const d = u * A[2] + v * B[2] + q * C[2], i = y * w + x;
        if (d > z[i]) { z[i] = d; id[i] = n; lit[i] = u * L[0] + v * L[1] + q * L[2]; }
      }
    }
  });
  const rgb = new Float32Array(w * h * 3).fill(255);
  const fy = Math.round((win.y + win.h - floorY) * k);
  for (let y = fy - 2; y <= fy + 2; y++) if (y >= 0 && y < h) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = 150;
  const name = solids.map((s) => s.part), jump = 0.035;
  // The line lies inside the nearer part, three pixels wide before the picture is halved.
  const near = [1, -1, 2, -2, 3, -3].flatMap((d) => [d, d * w]);
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    const i = y * w + x, me = id[i]; if (me < 0) continue;
    let edge = false;
    for (let q = 0; q < 12; q++) { const j = i + near[q], it = id[j]; if (it < 0 || (it !== me && z[i] >= z[j] && name[it] !== name[me]) || z[i] - z[j] > jump) { edge = true; break; } }
    const c = solids[me].color, m = edge ? 0.22 : 0.74 + 0.3 * lit[i];
    rgb[i * 3] = Math.min(255, c[0] * m); rgb[i * 3 + 1] = Math.min(255, c[1] * m); rgb[i * 3 + 2] = Math.min(255, c[2] * m);
  }
  const out = Buffer.alloc(W * H * 3), kind = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * SS * w) + x * SS;
    for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = (rgb[i * 3 + c] + rgb[(i + 1) * 3 + c] + rgb[(i + w) * 3 + c] + rgb[(i + w + 1) * 3 + c]) / 4;
    const s = id[i] >= 0 ? solids[id[i]] : undefined;
    kind[y * W + x] = !s ? 0 : s.kind === 'body' ? 255 : 128;
  }
  /** Which part, and how near, at one place in the picture: tells what stays still between two moments. */
  const at = (x: number, y: number): [string, number] => { const i = Math.min(h - 1, Math.round(y * h)) * w + Math.min(w - 1, Math.round(x * w)); return id[i] < 0 ? ['', 0] : [name[id[i]], z[i]]; };
  return { rgb: out, kind, at };
}
