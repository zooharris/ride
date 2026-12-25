/** Working on returned pictures (25 Dec 2026): cutting out, lining up on the pose guide, and comparing with it. No library but sharp, which only reads and writes files. */
export interface Pic { w: number; h: number; d: Uint8ClampedArray | Uint8Array | Buffer }
export type Mask = Uint8Array;
const N = 256;

/** The color round the edge of a picture, and how even it is. */
export function edgeColor({ w, h, d }: Pic): { c: [number, number, number, number]; even: number } {
  const px: number[][] = []; for (let i = 0; i < w; i += 3) for (const y of [1, h - 2]) px.push([...d.subarray((y * w + i) * 4, (y * w + i) * 4 + 4)]); for (let i = 0; i < h; i += 3) for (const x of [1, w - 2]) px.push([...d.subarray((i * w + x) * 4, (i * w + x) * 4 + 4)]);
  const mid = (k: number) => px.map((p) => p[k]).sort((a, b) => a - b)[px.length >> 1], c = [mid(0), mid(1), mid(2), mid(3)] as [number, number, number, number];
  return { c, even: px.filter((p) => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) + Math.abs(p[3] - c[3]) < 40).length / px.length };
}
export type Way = 'transparent' | 'magenta' | 'white' | 'unknown';
/** Takes the background away. A clear one is kept; magenta is taken out everywhere, with its tint on the edges; white only from the outside in. */
export function cutOut(p: Pic): { pic: Pic; way: Way } {
  const { w, h } = p, d = new Uint8ClampedArray(p.d), { c, even } = edgeColor(p);
  if (c[3] < 10) return { pic: { w, h, d }, way: 'transparent' };
  const pink = Math.min(c[0], c[2]) - c[1];
  if (pink > 110) {
    for (let i = 0; i < d.length; i += 4) {
      const m = (Math.min(d[i], d[i + 2]) - d[i + 1]) / pink, a = m > 0.93 ? 0 : m < 0.06 ? 1 : 1 - m;
      if (a > 0 && a < 1) for (let k = 0; k < 3; k++) d[i + k] = (d[i + k] - (1 - a) * c[k]) / a;
      d[i + 3] = Math.round(a * 255);
      if (a === 0) d[i] = d[i + 1] = d[i + 2] = 0;
    }
    return { pic: { w, h, d }, way: 'magenta' };
  }
  if (even < 0.9 || Math.min(c[0], c[1], c[2]) < 225) return { pic: { w, h, d }, way: 'unknown' };
  const low = (i: number) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), limit = Math.min(c[0], c[1], c[2]) - 14, out = new Uint8Array(w * h), todo: number[] = [];
  const see = (i: number) => { if (!out[i] && low(i) >= limit) { out[i] = 1; todo.push(i); } };
  for (let x = 0; x < w; x++) { see(x); see((h - 1) * w + x); } for (let y = 0; y < h; y++) { see(y * w); see(y * w + w - 1); }
  while (todo.length) { const i = todo.pop()!, x = i % w; if (x) see(i - 1); if (x < w - 1) see(i + 1); if (i >= w) see(i - w); if (i < w * (h - 1)) see(i + w); }
  clear({ w, h, d }, out);
  return { pic: { w, h, d }, way: 'white' };
}
/** A thin floor line that runs to the side of the picture is not wanted: the guide's own line, copied. Returns whether one was taken out. */
export function clearFloorLine({ w, h, d }: Pic): boolean {
  const on = (x: number, y: number) => d[(y * w + x) * 4 + 3] > 40, thin = Math.max(3, Math.round(h * 0.014));
  const run = (x: number, y: number): [number, number] => { let a = y, b = y; while (a > 0 && on(x, a - 1)) a--; while (b < h - 1 && on(x, b + 1)) b++; return [a, b]; };
  for (const [x, way] of [0.002, 0.015, 0.03, 0.045].flatMap((f) => [[Math.round(f * w) + 1, 1], [w - 2 - Math.round(f * w), -1]])) for (let y = Math.round(h * 0.3); y < h - 2; y++) {
    if (!on(x, y)) continue; const [a, b] = run(x, y); y = b;
    // It must stay thin for a good way in from the side.
    let far = 0; for (let k = 0; k < w * 0.03; k++) { const u = x + k * way, m = (a + b) >> 1; if (on(u, m) && run(u, m)[1] - run(u, m)[0] < thin) far++; }
    if (b - a >= thin || far < w * 0.025) continue;
    const mid = (a + b) >> 1;
    for (let u = 0; u < w; u++) for (const v of [mid, mid - 1, mid + 1, mid - 2, mid + 2]) if (on(u, v)) { const [p, q] = run(u, v); if (q - p < thin) for (let k = p; k <= q; k++) d[(k * w + u) * 4 + 3] = 0; break; }
    return true;
  }
  return false;
}
/** Clears the marked pixels and softens the ones beside them, which were mixed with white. */
export function clear({ w, h, d }: Pic, out: Mask): void {
  const lum = (i: number) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), soft: Array<[number, number]> = [];
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x; if (out[i] || !(out[i - 1] || out[i + 1] || out[i - w] || out[i + w])) continue;
    let ink = 255; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const j = i + b * w + a; if (!out[j]) ink = Math.min(ink, lum(j)); }
    if (ink < 200) soft.push([i, Math.max(0, Math.min(1, (255 - lum(i)) / (255 - ink)))]);
  }
  for (const [i, a] of soft) { if (a > 0.02) for (let k = 0; k < 3; k++) d[i * 4 + k] = (d[i * 4 + k] - (1 - a) * 255) / a; d[i * 4 + 3] = Math.min(d[i * 4 + 3], Math.round(a * 255)); }
  for (let i = 0; i < out.length; i++) if (out[i]) d[i * 4 + 3] = 0;
}

/** Where the picture is solid, on a grid of 256 by 256. */
export function solid({ w, h, d }: Pic): Mask { const m = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) m[y * N + x] = d[(Math.floor(((y + 0.5) / N) * h) * w + Math.floor(((x + 0.5) / N) * w)) * 4 + 3] > 127 ? 1 : 0; return m; }
export const boxOf = (m: Mask) => { let x0 = N, y0 = N, x1 = -1, y1 = -1; for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % N, y = (i - x) / N; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
/** A picture's place: a point p of the guide's square is found at (p - 0.5) × s + 0.5 + (x, y) in the picture. */
export interface Place { s: number; x: number; y: number }
export const HERE: Place = { s: 1, x: 0, y: 0 };
/** Share of the two shapes that they have in common. */
export function overlap(guide: Mask, pic: Mask, { s, x, y }: Place, step = 1): number {
  let both = 0, either = 0;
  for (let j = 0; j < N; j += step) for (let i = 0; i < N; i += step) {
    const g = guide[j * N + i], a = Math.floor((((i + 0.5) / N - 0.5) * s + 0.5 + x) * N), b = Math.floor((((j + 0.5) / N - 0.5) * s + 0.5 + y) * N), r = a >= 0 && b >= 0 && a < N && b < N ? pic[b * N + a] : 0;
    if (g || r) { either++; if (g && r) both++; }
  }
  return either ? both / either : 0;
}
/** The place at which the picture covers its guide best. */
export function fit(guide: Mask, pic: Mask): Place & { match: number } {
  const g = boxOf(guide), r = boxOf(pic); if (r.x1 < 0) return { ...HERE, match: 0 };
  const from = (s: number, ax: number, ay: number): Place => ({ s, x: (ax ? r.x0 + r.w / 2 : 0) / N - 0.5 - ((g.x0 + g.w / 2) / N - 0.5) * s, y: (ay ? r.y1 : r.y0 + r.h / 2) / N - 0.5 - ((ay ? g.y1 : g.y0 + g.h / 2) / N - 0.5) * s });
  const starts = [HERE, ...[r.w / g.w, r.h / g.h, (r.w / g.w + r.h / g.h) / 2].flatMap((s) => [from(s, 1, 0), from(s, 1, 1)])];
  let best: Place = HERE, m = -1;
  for (const p of starts) { let at = p, v = overlap(guide, pic, at, 2); for (let d = 0.04; d > 0.003; d /= 2) for (let k = 0; k < 14; k++) { let moved = false; for (const q of [{ ...at, x: at.x + d }, { ...at, x: at.x - d }, { ...at, y: at.y + d }, { ...at, y: at.y - d }, { ...at, s: at.s * (1 + d) }, { ...at, s: at.s / (1 + d) }]) { const u = overlap(guide, pic, q, 2); if (u > v + 1e-6) { v = u; at = q; moved = true; } } if (!moved) break; } if (v > m) { m = v; best = at; } }
  m = overlap(guide, pic, best);
  for (const d of [0.008, 0.004, 0.002, 0.001]) for (let k = 0; k < 10; k++) { let moved = false; for (const q of [{ ...best, x: best.x + d }, { ...best, x: best.x - d }, { ...best, y: best.y + d }, { ...best, y: best.y - d }, { ...best, s: best.s * (1 + d) }, { ...best, s: best.s / (1 + d) }]) { const u = overlap(guide, pic, q); if (u > m + 1e-6) { m = u; best = q; moved = true; } } if (!moved) break; }
  return { ...best, match: m };
}
/** Draws the picture at its place in a square of `size`, smoothly, with colors weighed by how solid they are. */
export function placed(p: Pic, { s, x, y }: Place, size: number): Pic {
  const o = new Uint8ClampedArray(size * size * 4), many = Math.max(1, Math.round((s * p.w) / size));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let R = 0, G = 0, B = 0, A = 0, n = 0;
    for (let b = 0; b < many; b++) for (let a = 0; a < many; a++) {
      const u = (((i + (a + 0.5) / many) / size - 0.5) * s + 0.5 + x) * p.w - 0.5, v = (((j + (b + 0.5) / many) / size - 0.5) * s + 0.5 + y) * p.h - 0.5, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0; n++;
      for (const [q, r, k] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]] as const) { if (q < 0 || r < 0 || q >= p.w || r >= p.h) continue; const t = (r * p.w + q) * 4, al = p.d[t + 3] * k; R += p.d[t] * al; G += p.d[t + 1] * al; B += p.d[t + 2] * al; A += al; }
    }
    const t = (j * size + i) * 4; if (A > 0) { o[t] = R / A; o[t + 1] = G / A; o[t + 2] = B / A; o[t + 3] = A / n; }
  }
  return { w: size, h: size, d: o };
}
/** Clears patches of plain white that are shut in by the figure where the guide shows only background. White shoes have shading, and are kept. */
export function clearPatches(p: Pic, guide: Mask, feet: number[][] = []): number {
  const { w, h, d } = p, seen = new Uint8Array(w * h), out = new Uint8Array(w * h); let cleared = 0;
  const white = (i: number) => d[i * 4 + 3] > 200 && Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= 246;
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !white(s)) continue; const area = [s]; seen[s] = 1; let bare = 0, pure = 0, shoe = 0;
    for (let k = 0; k < area.length; k++) { const i = area[k], x = i % w, y = (i - x) / w; if (!guide[Math.floor((y / h) * N) * N + Math.floor((x / w) * N)]) bare++; if (feet.some(([a, b]) => Math.hypot(x / w - a, y / h - b) < 0.06)) shoe++; if (Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= 252) pure++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && white(j)) { seen[j] = 1; area.push(j); } }
    const share = area.length / (w * h), n = area.length;
    if (pure / n > 0.8 && ((share > 0.0004 && bare / n > 0.55) || (share > 0.001 && shoe / n < 0.2 && pure / n > 0.9))) { for (const i of area) out[i] = 1; cleared++; }
  }
  if (cleared) clear(p, out);
  return cleared;
}
/** The small move that brings what stands still in `pic` exactly over the same thing in `first`. Both are placed already. */
export function steady(first: Pic, pic: Pic, still: Mask): Place & { before: number; after: number } {
  const pts: Array<[number, number]> = [], w = first.w, k = w / N;
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { let near = false; for (let b = -2; b <= 2 && !near; b++) for (let a = -2; a <= 2; a++) if (still[(y + b) * N + x + a]) { near = true; break; } if (near) pts.push([(x + 0.5) * k, (y + 0.5) * k]); }
  if (pts.length < 60) return { ...HERE, before: 0, after: 0 };
  const g = (p: Pic, x: number, y: number, c: number) => { const i = (Math.round(y) * w + Math.round(x)) * 4; if (x < 0 || y < 0 || x >= w - 1 || y >= w - 1) return 128; const a = p.d[i + 3] / 255; return p.d[i + c] * a + 128 * (1 - a); };
  const want = pts.map(([x, y]) => [g(first, x, y, 0), g(first, x, y, 1), g(first, x, y, 2)]);
  const off = ({ s, x, y }: Place) => { let t = 0; pts.forEach(([a, b], i) => { const u = (a - w / 2) * s + w / 2 + x * w, v = (b - w / 2) * s + w / 2 + y * w; t += Math.min(90, (Math.abs(g(pic, u, v, 0) - want[i][0]) + Math.abs(g(pic, u, v, 1) - want[i][1]) + Math.abs(g(pic, u, v, 2) - want[i][2])) / 3); }); return t / pts.length; };
  const before = off(HERE); let best = HERE, v = before;
  for (const r of [8, 2]) { const c = best; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) for (const s of r === 8 ? [0.97, 1, 1.03] : [0.985, 0.995, 1, 1.005, 1.015]) { const q = { s: c.s * s, x: c.x + (a * r) / 1024, y: c.y + (b * r) / 1024 }, u = off(q); if (u < v - 0.01) { v = u; best = q; } } }
  // Moved only when it helps clearly: a picture whose still parts were redrawn differently is better left where its outline fits.
  return v < before * 0.92 ? { ...best, before, after: v } : { ...HERE, before, after: before };
}
export const joinPlaces = (a: Place, b: Place): Place => ({ s: a.s * b.s, x: a.x + a.s * b.x, y: a.y + a.s * b.y });

const grow = (m: Mask, r: number): Mask => { const o = new Uint8Array(m.length); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x]) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r && x + a >= 0 && x + a < N && y + b >= 0 && y + b < N) o[(y + b) * N + x + a] = 1; return o; };
export interface Look { match: number; extra: number; missing: number; mirrored: boolean; bare: string[]; pieces: number; blue: number | undefined; touches: boolean; notes: string[]; verdict: 'good' | 'look' | 'wrong' }
const SAYS: Record<string, string> = { head: 'the head', handR: 'the right hand', handL: 'the left hand', elbowR: 'the right elbow', elbowL: 'the left elbow', kneeR: 'the right knee', kneeL: 'the left knee', ankleR: 'the right foot', ankleL: 'the left foot', toeR: 'the right toes', toeL: 'the left toes', hip: 'the hips', shoulderR: 'the right shoulder', shoulderL: 'the left shoulder' };
/** Compares a placed picture with its guide. It finds a wrong pose, a missing limb or piece of equipment, a turned view and a wrong blue; it does not see faces or count fingers. */
export function compare(p: Pic, guide: Mask, joints: Record<string, number[]>, original: Pic): Look {
  const m = solid(p), match = overlap(guide, m, HERE), wide = grow(guide, 9), wideR = grow(m, 7); let extra = 0, missing = 0, g = 0, r = 0;
  const [hx, hy] = joints.head;
  for (let i = 0; i < m.length; i++) { const x = (i % N) / N, y = Math.floor(i / N) / N; if (guide[i]) { g++; if (!wideR[i]) missing++; } if (m[i]) { r++; if (!wide[i] && Math.hypot(x - hx, y - hy) > 0.15) extra++; } }
  const bare = Object.entries(joints).filter(([n, [x, y]]) => SAYS[n] && !grow1(m, x, y, 4)).map(([n]) => SAYS[n]);
  const flip = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) flip[i] = m[Math.floor(i / N) * N + N - 1 - (i % N)];
  const mirrored = match < 0.75 && fit(guide, flip).match > match + 0.08;
  // Separate pieces of a size that matters.
  const seen = new Uint8Array(m.length); let pieces = 0; for (let s = 0; s < m.length; s++) if (m[s] && !seen[s]) { const a = [s]; seen[s] = 1; for (let k = 0; k < a.length; k++) for (const j of [a[k] - 1, a[k] + 1, a[k] - N, a[k] + N]) if (j >= 0 && j < m.length && m[j] && !seen[j]) { seen[j] = 1; a.push(j); } if (a.length > 60) pieces++; }
  const blues: number[][] = []; for (let i = 0; i < p.d.length; i += 28) if (p.d[i + 3] > 250 && p.d[i + 2] - p.d[i] > 90 && p.d[i + 2] > 110) blues.push([p.d[i], p.d[i + 1], p.d[i + 2]]);
  const mid = (k: number) => blues.map((b) => b[k]).sort((a, b) => a - b)[blues.length >> 1], blue = blues.length > 200 ? Math.round(Math.hypot(mid(0) - 42, mid(1) - 120, mid(2) - 214)) : undefined;
  let touches = false; const { w, h, d } = original; for (let i = 0; i < w; i++) if (d[i * 4 + 3] > 127 || d[((h - 1) * w + i) * 4 + 3] > 127) touches = true; for (let i = 0; i < h; i++) if (d[i * w * 4 + 3] > 127 || d[(i * w + w - 1) * 4 + 3] > 127) touches = true;
  let cut = false; for (let i = 0; i < N; i++) if (m[i] || m[(N - 1) * N + i] || m[i * N] || m[i * N + N - 1]) cut = true;
  const E = extra / Math.max(1, r), M = missing / Math.max(1, g), notes: string[] = [];
  if (mirrored) notes.push('The picture looks turned the other way round.');
  if (bare.length) notes.push(`Nothing is drawn where the guide has ${bare.join(', ')}.`);
  if (M > 0.03) notes.push(`${Math.round(M * 100)}% of the guide is not covered: a limb or a piece of equipment may be missing or in another place.`);
  if (E > 0.03) notes.push(`${Math.round(E * 100)}% of the picture lies well outside the guide: a limb or a piece of equipment may be in the wrong place, or something was added.`);
  if (touches) notes.push('The drawing touches the edge of the picture and may be cut off.');
  if (cut) notes.push('Part of the drawing falls outside the square when it is lined up with the guide: its size or its place is wrong.');
  if (blue === undefined) notes.push('The blue of the top was not found.'); else if (blue > 60) notes.push('The blue of the top is not the blue of the character sheet.');
  const wrong = mirrored || cut || match < 0.62 || bare.length > 1 || M > 0.1 || E > 0.12;
  return { match, extra: E, missing: M, mirrored, bare, pieces, blue, touches, notes, verdict: wrong ? 'wrong' : match < 0.75 || notes.length ? 'look' : 'good' };
}
const grow1 = (m: Mask, x: number, y: number, r: number): boolean => { const a = Math.round(x * N), b = Math.round(y * N); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r && m[(b + j) * N + a + i]) return true; return false; };
