/**
 * A ramp test drawn (approved from the mockup, 1 Dec 2026): breathing through the test, smoothed, beside the power
 * ridden or the heart rate, with each threshold placed in time and the zones laid along the test beneath. Pure.
 *
 * The recording is read in quarter-minutes. Breathing is the average of each, the strap's placeholder readings left
 * out; the line is that, averaged again over the quarter-minutes within a minute either side (about two minutes in
 * all), which keeps the rise and the bends and loses the breath-to-breath scatter.
 */
import { isPlaceholder } from './breathThresholds';

export const RAMP_STEP = 15;
/** Quarter-minutes either side that the breathing line is averaged over. */
export const RAMP_SMOOTH = 4;

export interface RampPoint { t: number; watts: number; hr?: number; ve?: number; line?: number; wattsLine: number; hrLine?: number }
export interface RampSeries { points: RampPoint[]; seconds: number; hasBreath: boolean; hasHr: boolean }

const ok = (v: number | undefined | null): v is number => typeof v === 'number' && isFinite(v);

export function rampSeries(s: { time: number[]; watts?: number[]; heartrate?: number[]; ve?: number[]; br?: number[]; tv?: number[] }): RampSeries {
  const n = s.time.length, end = n ? s.time[n - 1] : 0;
  const rows: Array<{ t: number; watts: number; hr?: number; ve?: number }> = [];
  let i = 0;
  for (let a = 0; a < end; a += RAMP_STEP) {
    let w = 0, wc = 0, h = 0, hc = 0, v = 0, vc = 0;
    for (; i < n && s.time[i] < a + RAMP_STEP; i++) {
      const p = s.watts?.[i], q = s.heartrate?.[i], x = s.ve?.[i];
      if (ok(p) && p >= 0) { w += p; wc++; }
      if (ok(q) && q > 0) { h += q; hc++; }
      if (ok(x) && x > 0 && !isPlaceholder(x, s.br?.[i], s.tv?.[i])) { v += x; vc++; }
    }
    if (wc || hc || vc) rows.push({ t: a, watts: wc ? w / wc : 0, ...(hc ? { hr: h / hc } : {}), ...(vc >= 3 ? { ve: v / vc } : {}) });
  }
  const around = (k: number, get: (r: (typeof rows)[number]) => number | undefined, half: number): number | undefined => {
    let t = 0, c = 0;
    for (let j = Math.max(0, k - half); j <= Math.min(rows.length - 1, k + half); j++) { const x = get(rows[j]); if (x != null) { t += x; c++; } }
    return c >= Math.min(3, half + 1) ? t / c : undefined;
  };
  const points = rows.map((r, k) => ({ ...r, line: around(k, (q) => q.ve, RAMP_SMOOTH), wattsLine: around(k, (q) => q.watts, 1) ?? r.watts, hrLine: around(k, (q) => q.hr, 1) }));
  return { points, seconds: end, hasBreath: points.filter((p) => p.line != null).length >= 8, hasHr: points.some((p) => p.hr != null) };
}

/** The moment in the test a rising line (power or heart rate) first reaches a value; undefined if it never does. */
export function whenReached(points: RampPoint[], value: number, of: 'watts' | 'hr'): number | undefined {
  const get = (p: RampPoint) => (of === 'watts' ? p.wattsLine : p.hrLine);
  for (let i = 0; i < points.length; i++) {
    const v = get(points[i]);
    if (v == null || v < value) continue;
    const before = i > 0 ? get(points[i - 1]) : undefined;
    if (before == null || before >= value || v === before) return points[i].t;
    return points[i - 1].t + ((value - before) / (v - before)) * (points[i].t - points[i - 1].t);
  }
  return undefined;
}

/** The moment from which the breathing line stays at or above a level: where the test reaches a threshold set as a rate of air. */
export function whenBreathing(points: RampPoint[], level: number): number | undefined {
  const ps = points.filter((p) => p.line != null);
  let found: number | undefined;
  for (let i = ps.length - 1; i >= 1; i--) {
    const a = ps[i - 1].line!, b = ps[i].line!;
    if (b < level) break;
    if (a < level) { found = ps[i - 1].t + ((level - a) / (b - a)) * (ps[i].t - ps[i - 1].t); break; }
    found = undefined;
  }
  return found;
}

/** A line's value at a moment of the test. */
export function valueAt(points: RampPoint[], t: number, of: 'watts' | 'hr' | 'line'): number | undefined {
  const get = (p: RampPoint) => (of === 'watts' ? p.wattsLine : of === 'hr' ? p.hrLine : p.line);
  const ps = points.filter((p) => get(p) != null);
  for (let i = 1; i < ps.length; i++) if (ps[i].t >= t) { const a = get(ps[i - 1])!, b = get(ps[i])!, f = (t - ps[i - 1].t) / (ps[i].t - ps[i - 1].t); return a + Math.max(0, Math.min(1, f)) * (b - a); }
  return ps.length ? get(ps[ps.length - 1]) : undefined;
}
