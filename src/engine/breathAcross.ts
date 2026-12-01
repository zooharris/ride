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
function at(pts: Array<[number, number]>, x: number): number | undefined {
  for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; if (x >= x0 && x <= x1) return x1 === x0 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
  return undefined;
}
/** The lowest x from which the line stays at or above y: where a rising line reaches a level for good. */
function reaches(pts: Array<[number, number]>, y: number): number | undefined {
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
