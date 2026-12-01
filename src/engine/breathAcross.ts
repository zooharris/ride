/**
 * Breathing across power (1 Dec 2026): what the Lab's breathing chart draws. Every ride with the strap in a period
 * gives its steady riding in 5%-of-FTP bands (see breathAtPower); here they are joined across the rides (historyBands)
 * into two lines over power, heart rate and air breathed, and each breathing threshold the rider has set, which is a
 * rate of air, is placed at the power where the air line reaches it. Pure. Nothing is drawn from a guess: a threshold
 * the line never reaches in the period is reported as not reached.
 */
import { historyBands, type HistoryRide } from './breathHistory';

export interface AcrossPoint { watts: number; ve: number; hr?: number; seconds: number; rides: number }
export interface AcrossMark { which: 'vt1' | 'vt2'; ve: number; watts?: number; hr?: number }
export interface BreathAcross { points: AcrossPoint[]; rides: number; minutes: number; marks: AcrossMark[] }

/** A band is drawn with this much steady riding behind it in the period. */
export const ACROSS_BAND_SECONDS = 240;

/** y at x on a line through points sorted by x; undefined outside them. */
export function at(pts: Array<[number, number]>, x: number): number | undefined {
  for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; if (x >= x0 && x <= x1) return x1 === x0 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
  return undefined;
}
/** The lowest x from which the line stays at or above y: where a rising line reaches a level for good. */
export function reaches(pts: Array<[number, number]>, y: number): number | undefined {
  let found: number | undefined;
  for (let i = pts.length - 1; i >= 1; i--) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (y1 < y) break;
    if (y0 < y) { found = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0); break; }
    found = undefined;
  }
  return found;
}

export function breathAcross(rides: HistoryRide[], ftp: number, from: string, to: string, set: { vt1Ve?: number; vt2Ve?: number }): BreathAcross {
  if (!(ftp > 0)) return { points: [], rides: 0, minutes: 0, marks: [] };
  const h = historyBands(rides, ftp, to, from);
  const points = h.bands.filter((b) => b.seconds >= ACROSS_BAND_SECONDS).map((b) => ({ watts: b.watts, ve: b.ve, ...(b.hr != null ? { hr: b.hr } : {}), seconds: b.seconds, rides: b.rides })).sort((a, b) => a.watts - b.watts);
  const air = points.map((p) => [p.watts, p.ve] as [number, number]), heart = points.filter((p) => p.hr != null).map((p) => [p.watts, p.hr!] as [number, number]);
  const marks: AcrossMark[] = [];
  for (const which of ['vt1', 'vt2'] as const) {
    const ve = which === 'vt1' ? set.vt1Ve : set.vt2Ve;
    if (!ve || !(ve > 0)) continue;
    const w = reaches(air, ve), hr = w != null ? at(heart, w) : undefined;
    marks.push({ which, ve, ...(w != null ? { watts: Math.round(w) } : {}), ...(hr != null ? { hr: Math.round(hr) } : {}) });
  }
  return { points, rides: h.rides, minutes: h.minutes, marks };
}

/** Breathing against heart rate, joined across the rides of a period: one point for each 5-beat slice with enough steady riding. */
export function breathAcrossHr(rides: Array<{ date: string; breathAtHr?: Array<{ lo: number; hi: number; seconds: number; ve: number }>; breathOffset?: number }>, from: string, to: string): { points: Array<{ hr: number; ve: number; seconds: number; rides: number }>; rides: number; minutes: number } {
  const acc = new Map<number, { s: number; rides: number; ve: Array<[number, number]> }>();
  let n = 0, total = 0;
  for (const r of rides) {
    if (r.date < from || r.date > to || !r.breathAtHr?.length) continue;
    n++;
    const off = r.breathOffset && r.breathOffset > 0 ? r.breathOffset : 1;
    for (const b of r.breathAtHr) { const a = acc.get(b.lo) ?? { s: 0, rides: 0, ve: [] }; a.s += b.seconds; a.rides++; a.ve.push([b.ve / off, b.seconds]); acc.set(b.lo, a); total += b.seconds; }
  }
  const median = (xs: Array<[number, number]>) => { const s = [...xs].sort((x, y) => x[0] - y[0]), t = s.reduce((q, x) => q + x[1], 0); let c = 0; for (const [v, w] of s) { c += w; if (c >= t / 2) return v; } return s[s.length - 1][0]; };
  const points = [...acc].filter(([, a]) => a.s >= ACROSS_BAND_SECONDS).map(([lo, a]) => ({ hr: lo + 2.5, ve: Math.round(median(a.ve) * 10) / 10, seconds: a.s, rides: a.rides })).sort((x, y) => x.hr - y.hr);
  return { points, rides: n, minutes: Math.round(total / 60) };
}

/** A boundary and a threshold this close (as a share of the boundary) are said to agree, and the boundary is left where it is. */
export const AGREE = 0.02;
/** The general rule the suggestion rests on: the first breathing threshold is the top of zone 2, the second the top of zone 4. */
export const ANCHOR = { vt1: 1, vt2: 3 } as const;

export interface Suggested { tops: number[]; why: Array<'vt1' | 'vt2' | 'scaled' | 'same'>; agrees: { vt1?: boolean; vt2?: boolean } }

/**
 * Zone tops as the breathing thresholds would set them (1 Dec 2026). The thresholds fix the two boundaries of ANCHOR;
 * a boundary within AGREE of its threshold stays where it is. The others keep their place in proportion: below the
 * first anchor by its ratio, between the two along the line between them, above the second by its ratio. With one
 * threshold only, that boundary and those below it move and the rest stay. Undefined when the result would not rise
 * from each zone to the next (a threshold far from where the rule expects it), so nothing absurd is ever suggested.
 */
export function suggestTops(tops: number[], v1: number | undefined, v2: number | undefined): Suggested | undefined {
  if (tops.length < 4 || (v1 == null && v2 == null)) return undefined;
  const i1 = ANCHOR.vt1, i2 = ANCHOR.vt2, t1 = tops[i1], t2 = tops[i2];
  const a1 = v1 != null && Math.abs(v1 - t1) <= AGREE * t1, a2 = v2 != null && Math.abs(v2 - t2) <= AGREE * t2;
  const n1 = v1 == null || a1 ? t1 : v1, n2 = v2 == null || a2 ? t2 : v2;
  const out = tops.map((t, i) => (i < i1 ? (t * n1) / t1 : i === i1 ? n1 : i < i2 ? n1 + ((t - t1) / (t2 - t1)) * (n2 - n1) : i === i2 ? n2 : (t * n2) / t2)).map(Math.round);
  for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) return undefined;
  const why = out.map((t, i) => (t === Math.round(tops[i]) ? 'same' as const : i === i1 && v1 != null ? 'vt1' as const : i === i2 && v2 != null ? 'vt2' as const : 'scaled' as const));
  return { tops: out, why, agrees: { ...(v1 != null ? { vt1: a1 } : {}), ...(v2 != null ? { vt2: a2 } : {}) } };
}
