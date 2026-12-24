/**
 * Climbs (5 Dec, boards 147 to 152, with Fable's review): which of a route's climbs count, the climb drawn in bands of
 * steepness, the gradient now from the route, a climb noticed with no route, and what each climb took once you reach the
 * top. Pure arithmetic, tested without a phone. Every number is in CLIMB.
 */
import { findClimbs, heightAt, type Climb, type Route } from './route';

export const CLIMB = {
  /** Which climbs count: a climb's score is its length in metres times its average gradient in per cent. */
  score: { all: 1500, medium: 4000, big: 8000 } as Record<ClimbLevel, number>,
  /** Two climbs with a dip between them this short, losing no more than this, are one climb. */
  mergeGapM: 300, mergeDropM: 10,
  /** The climb is drawn in stretches of this length, then neighbours of the same steepness are joined; no band is shorter than bandMinM. */
  stretchM: 100, bandMinM: 200,
  /** The gradient now, on a route: the route's own, over this far either side of you. */
  gradeHalfM: 50,
  /** The drawer: tall for this many seconds when a climb is called, then small; the result at the top stays this long. */
  drawerTallSecs: 10, topSecs: 20,
  /** With no route: a climb begins once the road has risen this much over this far behind you. */
  freeStartM: 200, freeStartRiseM: 8,
  /** It ends once you are this far below its highest point, or this far past it without climbing higher. */
  freeEndDropM: 10, freeEndFlatM: 400,
  /** And it is kept only if it climbed at least this much. Its road is drawn in stretches of freeStepM. */
  freeMinGainM: 15, freeMinGrade: 3, freeStepM: 50,
  /** The gradient from the phone's height (no route): over at least this far, eased this much each second; none when slower than this. */
  sensorRunM: 40, sensorSamples: 30, sensorEase: 0.25, sensorSlowMs: 1.5,
  /** The steepness bands, in per cent: under 3, 3 to 6, 6 to 9, 9 to 12, and 12 and up. */
  bands: [3, 6, 9, 12],
};
export type ClimbLevel = 'all' | 'medium' | 'big';

/** Which band of steepness a gradient falls in, 0 (under 3%) to 4 (12% and up). Downhill and flat are band 0. */
export const bandOf = (g: number): number => CLIMB.bands.filter((b) => g >= b).length;

/** The colours of the bands for each look; the part already ridden is grey. Red night uses steps of brightness, not hue. */
export const BAND_COLOURS: Record<'vivid' | 'day' | 'red', { bands: string[]; ridden: string; down: string }> = {
  vivid: { bands: ['#2EE6A6', '#FFE04D', '#FF9636', '#FF4A3D', '#C04CFF'], ridden: '#7d8799', down: '#5a80cc' },
  day: { bands: ['#14A86A', '#D9A400', '#F07800', '#E02A1C', '#9A2BD8'], ridden: '#b4bcc8', down: '#8fa2bf' },
  red: { bands: ['#4a0c08', '#7a160f', '#a82018', '#d42a20', '#ff4a3d'], ridden: '#260504', down: '#3a0a08' },
};
export const bandColoursFor = (theme: string) => BAND_COLOURS[theme === 'day' ? 'day' : theme === 'red' ? 'red' : 'vivid'];
/** The same colors for a climb drawn in a field: the look's own unless styles.css gives a set for a dark tile (a car behind). */
export const bandInk = (theme: string) => { const c = bandColoursFor(theme); return { bands: c.bands.map((x, i) => `var(--cb${i}, ${x})`), ridden: `var(--cb-ridden, ${c.ridden})`, down: `var(--cb-down, ${c.down})` }; };

const scoreOf = (c: { to: number; from: number; grade: number }) => (c.to - c.from) * c.grade;

/** A climb measured afresh between two points of the route. */
function measure(r: Route, from: number, to: number): Climb {
  const gain = heightAt(r, to) - heightAt(r, from), len = Math.max(1, to - from);
  let steepest = 0, steepAt = from;
  for (let d = from; d + CLIMB.stretchM <= to + 1; d += CLIMB.stretchM / 2) {
    const g = ((heightAt(r, d + CLIMB.stretchM) - heightAt(r, d)) / CLIMB.stretchM) * 100;
    if (g > steepest) { steepest = g; steepAt = d; }
  }
  const grade = (gain / len) * 100;
  return { from, to, gain, grade, steepest: Math.max(steepest, grade), steepAt };
}

/** Climbs split by a short, shallow dip are joined into one, and each is measured with its score and steepest stretch. */
export function mergeClimbs(r: Route, list: Climb[]): Climb[] {
  const out: Climb[] = [];
  for (const c of list) {
    const last = out[out.length - 1];
    if (last && c.from - last.to <= CLIMB.mergeGapM) {
      let low = Infinity;
      for (let d = last.to; d <= c.from; d += 10) low = Math.min(low, heightAt(r, d));
      if (heightAt(r, last.to) - low <= CLIMB.mergeDropM) { out[out.length - 1] = measure(r, last.from, c.to); continue; }
    }
    out.push(measure(r, c.from, c.to));
  }
  return out;
}

/** Every climb of a route, joined where a short dip splits one. */
export const routeClimbs = (r: Route): Climb[] => (r.hasEle ? mergeClimbs(r, findClimbs(r)) : []);

/** The route's climbs that count at the level chosen. */
export const climbsAt = (list: Climb[], level: ClimbLevel = 'medium'): Climb[] => list.filter((c) => scoreOf(c) >= CLIMB.score[level]);

/** One band of a climb's drawing: where it runs and its gradient. */
export interface Band { from: number; to: number; grade: number }
/** A climb in bands: stretches of 100 metres, neighbours of the same steepness joined, and no band shorter than 200 metres. */
export function climbBands(r: Route, c: { from: number; to: number }): Band[] {
  const pieces: Band[] = [];
  for (let d = c.from; d < c.to - 1; d += CLIMB.stretchM) {
    const e = Math.min(c.to, d + CLIMB.stretchM);
    pieces.push({ from: d, to: e, grade: ((heightAt(r, e) - heightAt(r, d)) / Math.max(1, e - d)) * 100 });
  }
  return joinBands(pieces);
}
/** Join neighbouring pieces in the same band, then fold any band shorter than the least into the neighbour nearest in steepness. */
export function joinBands(pieces: Band[]): Band[] {
  const join = (a: Band, b: Band): Band => ({ from: a.from, to: b.to, grade: (a.grade * (a.to - a.from) + b.grade * (b.to - b.from)) / (b.to - a.from) });
  let out: Band[] = [];
  for (const p of pieces) { const l = out[out.length - 1]; if (l && bandOf(l.grade) === bandOf(p.grade)) out[out.length - 1] = join(l, p); else out.push({ ...p }); }
  for (let guard = 0; guard < 50 && out.length > 1; guard++) {
    const i = out.findIndex((b) => b.to - b.from < CLIMB.bandMinM - 1);
    if (i < 0) break;
    const prev = out[i - 1], next = out[i + 1], b = out[i];
    const toPrev = !next || (prev && Math.abs(prev.grade - b.grade) <= Math.abs(next.grade - b.grade));
    const merged = toPrev ? join(prev!, b) : join(b, next!);
    out = toPrev ? [...out.slice(0, i - 1), merged, ...out.slice(i + 1)] : [...out.slice(0, i), merged, ...out.slice(i + 2)];
    // Joined neighbours that now share a band become one.
    const again: Band[] = [];
    for (const x of out) { const l = again[again.length - 1]; if (l && bandOf(l.grade) === bandOf(x.grade)) again[again.length - 1] = join(l, x); else again.push(x); }
    out = again;
  }
  return out;
}

/** The gradient where you are on the route, in per cent: the route's own heights 50 metres either side. */
export function routeGradeAt(r: Route, along: number): number | undefined {
  if (!r.hasEle) return undefined;
  const a = Math.max(0, along - CLIMB.gradeHalfM), b = Math.min(r.length, along + CLIMB.gradeHalfM);
  return b - a < 20 ? undefined : ((heightAt(r, b) - heightAt(r, a)) / (b - a)) * 100;
}

// ── A climb being ridden, and what it took ──────────────────────────────────

/** What a climb took, kept with the ride. */
export interface ClimbResult {
  /** Metres into the ride where it began, and its length. */ at: number; len: number;
  gain: number; grade: number; secs: number;
  /** Average power, watts, when there was a power meter; climbing rate, metres an hour. */ watts?: number; vam: number;
  /** On a route: which climb of how many. */ n?: number; of?: number;
}

/** One second of riding, as the climb tracker needs it. */
export interface ClimbTick { t: number; dist: number; alt?: number; power?: number }

/** A climb under way: where and when it began, and the seconds since. */
export interface Ongoing { startT: number; startDist: number; startAlt: number; maxAlt: number; maxDist: number; maxT: number; sumW: number; nW: number; sumWAtMax: number; nWAtMax: number; trace: number[] }

export function begin(t: ClimbTick): Ongoing {
  return { startT: t.t, startDist: t.dist, startAlt: t.alt ?? 0, maxAlt: t.alt ?? 0, maxDist: t.dist, maxT: t.t, sumW: 0, nW: 0, sumWAtMax: 0, nWAtMax: 0, trace: [] };
}
/** Add a second to a climb under way. */
export function extend(o: Ongoing, t: ClimbTick): Ongoing {
  const n = { ...o };
  if (t.power != null) { n.sumW += t.power; n.nW++; }
  if (t.alt != null && t.alt >= n.maxAlt) { n.maxAlt = t.alt; n.maxDist = t.dist; n.maxT = t.t; n.sumWAtMax = n.sumW; n.nWAtMax = n.nW; }
  return n;
}
/** What the climb took, to its highest point. */
export function result(o: Ongoing, extra: Partial<ClimbResult> = {}): ClimbResult {
  const len = Math.max(1, o.maxDist - o.startDist), gain = Math.max(0, o.maxAlt - o.startAlt), secs = Math.max(1, o.maxT - o.startT);
  return { at: o.startDist, len, gain, grade: (gain / len) * 100, secs, watts: o.nWAtMax ? Math.round(o.sumWAtMax / o.nWAtMax) : undefined, vam: (gain / secs) * 3600, ...extra };
}

// ── A climb noticed with no route ───────────────────────────────────────────

export interface FreeState {
  /** The road just behind: distance and height, for noticing a climb begin. */ behind: { d: number; a: number; t: number; w?: number }[];
  climb?: Ongoing;
  /** Heights at each 50 metres of the climb, for drawing its road so far. */ marks: number[];
}
export const startFree = (): FreeState => ({ behind: [], marks: [] });

/**
 * One second of a ride with no route. A climb begins once the road has risen 8 metres over the last 200, from the foot
 * of that stretch (so a bridge or an overpass, too short to rise that far, is not a climb). It ends 10 metres below its
 * highest point or 400 metres past it, and is kept if it climbed 15 metres at 3 per cent or more.
 */
export function stepFree(s: FreeState, t: ClimbTick): { state: FreeState; done?: ClimbResult } {
  if (t.alt == null) return { state: s };
  const behind = [...s.behind, { d: t.dist, a: t.alt, t: t.t, w: t.power }].filter((p) => t.dist - p.d <= CLIMB.freeStartM * 1.5);
  if (!s.climb) {
    const foot = behind.find((p) => t.dist - p.d <= CLIMB.freeStartM);
    if (foot && t.dist - foot.d >= CLIMB.freeStartM * 0.75 && t.alt - foot.a >= CLIMB.freeStartRiseM) {
      // Begin from the lowest point of that stretch, with the seconds since counted in.
      const low = behind.filter((p) => p.d >= foot.d).reduce((m, p) => (p.a < m.a ? p : m));
      let o = begin({ t: low.t, dist: low.d, alt: low.a });
      for (const p of behind.filter((q) => q.d > low.d)) o = extend(o, { t: p.t, dist: p.d, alt: p.a, power: p.w });
      return { state: { behind, climb: o, marks: marksOf(o, behind) } };
    }
    return { state: { ...s, behind } };
  }
  const o = extend(s.climb, t);
  if (t.alt < o.maxAlt - CLIMB.freeEndDropM || t.dist - o.maxDist > CLIMB.freeEndFlatM) {
    const r = result(o);
    return { state: { behind, marks: [] }, done: r.gain >= CLIMB.freeMinGainM && r.grade >= CLIMB.freeMinGrade ? r : undefined };
  }
  const marks = s.marks.slice();
  const k = Math.floor((t.dist - o.startDist) / CLIMB.freeStepM);
  while (marks.length <= k) marks.push(t.alt);
  return { state: { behind, climb: o, marks } };
}
function marksOf(o: Ongoing, pts: { d: number; a: number }[]): number[] {
  const out: number[] = [o.startAlt];
  for (const p of pts) { const k = Math.floor((p.d - o.startDist) / CLIMB.freeStepM); if (k >= 1) while (out.length <= k) out.push(p.a); }
  return out;
}
/** The road so far of a climb noticed with no route, as stretches of 50 metres. */
export const freeBands = (s: FreeState): Band[] => {
  const o = s.climb;
  if (!o || s.marks.length < 2) return [];
  return s.marks.slice(1).map((a, i) => ({ from: o.startDist + i * CLIMB.freeStepM, to: o.startDist + (i + 1) * CLIMB.freeStepM, grade: ((a - s.marks[i]) / CLIMB.freeStepM) * 100 }));
};

// ── The gradient from the phone's height ────────────────────────────────────

export interface SensorGrade { ring: { d: number; a: number }[]; grade?: number }
/** The gradient from the phone's height, steadied: over at least 40 metres, eased, and none when barely moving. */
export function stepSensorGrade(s: SensorGrade, dist: number, alt: number | undefined, spd: number | undefined): SensorGrade {
  if (alt == null) return s;
  const ring = [...s.ring, { d: dist, a: alt }].slice(-CLIMB.sensorSamples);
  if ((spd ?? 0) < CLIMB.sensorSlowMs) return { ring, grade: s.grade };
  const first = ring[0], run = dist - first.d;
  if (run < CLIMB.sensorRunM) return { ring, grade: s.grade };
  const g = Math.max(-30, Math.min(30, ((alt - first.a) / run) * 100));
  return { ring, grade: s.grade == null ? g : s.grade + CLIMB.sensorEase * (g - s.grade) };
}
