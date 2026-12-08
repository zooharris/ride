/**
 * The one height chart of the activity and route pages (brief of 7 Dec, 2.3): a ride's heights as the chart reads
 * them, what a finger on it reads at a point, the distance marks along its bottom and its color bands. Pure
 * arithmetic, tested without a phone. Every number is in THRESHOLDS.
 */
import { THRESHOLDS as T } from './thresholds';
import { fill, indexAt, smooth } from './route';
import { BAND_COLOURS } from './climb';
import type { RideRecord } from './recorder';
import type { HeightLine } from './routeFacts';

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A ride's line for the chart: its heights by distance, where each point is on the map, and which sample it came from. */
export interface RideLine extends HeightLine {
  /** Where each point is on the map; NaN where the ride had no position there (indoors, or no GPS). */
  lat: number[]; lon: number[];
  /** The sample of the ride each point was taken from. */
  idx: number[];
  /** What the ride recorded, for the finger's readout. */
  has: { spd: boolean; pw: boolean; hr: boolean };
}

/**
 * The ride's line from its samples, in the order ridden, so a point is found by how far along the ride it is (on an
 * out-and-back, the way back is told from the way out). None when the ride has too few heights, or is too short.
 */
export function rideLine(r: Pick<RideRecord, 'samples'>): RideLine | undefined {
  const s = r.samples, n = s.t?.length ?? 0;
  if (!n) return undefined;
  const lat: number[] = [], lon: number[] = [], raw: number[] = [], dist: number[] = [], idx: number[] = [];
  let withEle = 0;
  for (let i = 0; i < n; i++) {
    // The chart needs only distance and height; a position is kept for the map's dot where the ride has one.
    if (!fin(s.dist[i])) continue;
    const k = dist.length;
    // Points closer than this add nothing (as on a route): a stop is one point.
    if (k && s.dist[i] - dist[k - 1] < T.chartRidePointM) continue;
    lat.push(fin(s.lat[i]) ? s.lat[i] : NaN); lon.push(fin(s.lon[i]) ? s.lon[i] : NaN); dist.push(s.dist[i]); idx.push(i);
    raw.push(fin(s.alt[i]) ? s.alt[i] : NaN); if (fin(s.alt[i])) withEle++;
  }
  if (dist.length < T.chartRideMinPoints || withEle < dist.length * T.chartRideEleShare) return undefined;
  const length = dist[dist.length - 1] - dist[0];
  if (!(length >= T.chartRideMinM)) return undefined;
  // Distances from where the line starts, so the chart starts at nought.
  const d0 = dist[0];
  for (let k = 0; k < dist.length; k++) dist[k] -= d0;
  const ele = smooth(fill(raw), dist, T.chartRideSmoothM);
  // Climbing counted as on a route: once a rise passes chartClimbStepM.
  let ascent = 0, low = ele[0];
  for (const e of ele) { if (e > low + T.chartClimbStepM) { ascent += e - low; low = e; } else if (e < low) low = e; }
  const any = (a: number[] | undefined, positive: boolean) => !!a && a.some((v) => fin(v) && (!positive || v > 0));
  return { dist, ele, length, ascent, lat, lon, idx, has: { spd: any(s.spd, false), pw: any(s.pw, true), hr: any(s.hr, true) } };
}

/** Where a point along the ride is on the map: [lat, lon]. Found by distance along the ride, never by nearness. None
 *  where the ride had no position (an indoor ride, or a stretch with no GPS): the map shows no dot. */
export function placeAt(l: RideLine, along: number): [number, number] | undefined {
  const i = indexAt(l, along);
  return fin(l.lat[i]) && fin(l.lon[i]) ? [l.lat[i], l.lon[i]] : undefined;
}

/** Speed (metres a second), power and heart rate at a point along the ride, averaged over a few seconds around it;
 *  only what the ride recorded. A measure missing around the point (a dropout) is left out, never shown as 0; a real
 *  recorded 0 (power while coasting) is kept. */
export function readAt(r: Pick<RideRecord, 'samples'>, l: RideLine, along: number): { spd?: number; pw?: number; hr?: number } {
  const s = r.samples, at = l.idx[indexAt(l, along)], half = Math.floor(T.chartReadoutAvgS / 2);
  const mean = (a: number[], positive: boolean) => {
    let sum = 0, k = 0;
    for (let i = Math.max(0, at - half); i <= Math.min(s.t.length - 1, at + half); i++) if (fin(a[i]) && (!positive || a[i] > 0)) { sum += a[i]; k++; }
    return k ? sum / k : undefined;
  };
  return { spd: l.has.spd ? mean(s.spd, false) : undefined, pw: l.has.pw ? mean(s.pw, false) : undefined, hr: l.has.hr ? mean(s.hr, true) : undefined };
}

/** Distance marks along the bottom, in the rider's units: a round step that gives no more than routeChartTicksMax steps. */
export function distanceMarks(len: number, imperial: boolean): number[] {
  const whole = len / (imperial ? 1609.344 : 1000);
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => whole / s <= T.routeChartTicksMax) ?? 200;
  const out: number[] = [];
  for (let v = 0; v <= whole + 1e-6; v += step) out.push(Math.round(v * 10) / 10);
  return out;
}

/** The chart's color band for a gradient: 0 under the first band (level and downhill too), up to the last band. */
export const chartBand = (grade: number): number => T.elevationBands.filter((b) => grade >= b).length;

/** The words of each band in the color key: "under 3%", "3–6%", "6–9%", "9%+". */
export function bandWords(b: number): string {
  const e = T.elevationBands;
  return b === 0 ? `under ${e[0]}%` : b < e.length ? `${e[b - 1]}–${e[b]}%` : `${e[e.length - 1]}%+`;
}

/** The chart's four colors in a look: the climbs page's colors; in red night, its four brightest steps, so the lowest
 *  band still shows on the dark red card. */
export function chartColours(theme: string): string[] {
  const n = T.elevationBands.length + 1;
  return theme === 'red' ? BAND_COLOURS.red.bands.slice(-n) : BAND_COLOURS[theme === 'day' ? 'day' : 'vivid'].bands.slice(0, n);
}
