/**
 * A route's page (7 Dec, approved board "Route page proposal"): the facts under its name and what its height chart
 * shows. Pure arithmetic, tested without a phone. Every number is in THRESHOLDS.
 */
import { THRESHOLDS as T } from './thresholds';
import { heightAt, metres, type Route } from './route';
import type { RideRecord } from './recorder';

/** The rider's usual moving pace (metres a second): the middle of their recent rides of some length; none without rides. */
export function usualPace(rides: Pick<RideRecord, 'start' | 'summary'>[]): number | undefined {
  const paces = rides
    .filter((r) => r.summary.dist >= T.usualPaceMinM && r.summary.movSecs >= T.usualPaceMinS)
    .sort((a, b) => b.start - a.start)
    .slice(0, T.usualPaceRides)
    .map((r) => r.summary.dist / r.summary.movSecs)
    .sort((a, b) => a - b);
  if (!paces.length) return undefined;
  const m = paces.length >> 1;
  return paces.length % 2 ? paces[m] : (paces[m - 1] + paces[m]) / 2;
}

/** Whether the route ends where it starts. */
export const isLoop = (r: Route) => r.lat.length > 1 && metres(r.lat[0], r.lon[0], r.lat[r.lat.length - 1], r.lon[r.lon.length - 1]) <= T.routeLoopM;

/** The gradient (per cent) at a distance along the route, over THRESHOLDS.routeGradeOverM centred on it. */
export function gradeAt(r: Pick<Route, 'dist' | 'ele' | 'length'>, along: number): number {
  const h = T.routeGradeOverM / 2, a = Math.max(0, along - h), b = Math.min(r.length, along + h);
  return b - a < T.routeGradeMinM ? 0 : ((heightAt(r, b) - heightAt(r, a)) / (b - a)) * 100;
}

export interface Profile {
  /** The lowest and highest points (metres), the chart's range (metres), and the steepest stretch, up or down (per cent). */
  lo: number; hi: number; bottom: number; top: number; /** The steepest climbing (per cent). */ steepest: number;
  /** "Mostly flat", "Rolling" or "Hilly". */
  words: string;
}

/** A line of heights along a distance: a route, or a ride's heights as the height chart reads them. */
export type HeightLine = Pick<Route, 'dist' | 'ele' | 'length' | 'ascent'>;

/**
 * The height chart's scale (brief of 7 Dec, 2.3), the one rule for routes and rides: it fits the ride, but its range
 * is never less than THRESHOLDS.chartMinRangeFt (or its metric equivalent, for a metric rider), so a flat ride looks
 * flat. The range is the larger of that and chartRangeOverRide times the ride's own range, with chartRoomUnder of it
 * kept under the low point. Metres in and out.
 */
export function chartRange(lo: number, hi: number, imperial: boolean): { bottom: number; top: number } {
  const least = imperial ? T.chartMinRangeFt / 3.28084 : T.chartMinRangeM;
  const range = Math.max(least, T.chartRangeOverRide * Math.max(0, hi - lo));
  const bottom = lo - T.chartRoomUnder * range;
  return { bottom, top: lo + range };
}

/** What the height chart shows: its range, and the route or ride in a word. */
export function profileOf(r: HeightLine, imperial: boolean): Profile {
  const n = Math.max(2, Math.min(T.routeSamplesMax, Math.ceil(r.length / T.routeSampleM)));
  let lo = Infinity, hi = -Infinity, steepest = 0;
  for (let i = 0; i <= n; i++) { const v = heightAt(r, (r.length * i) / n); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  // The steepest climbing, as on the climbs page; descents are not counted.
  for (let d = 0; d <= r.length; d += T.routeGradeOverM / 2) steepest = Math.max(steepest, gradeAt(r, d));
  const { bottom, top } = chartRange(lo, hi, imperial);
  const perKm = r.length > 0 ? r.ascent / (r.length / 1000) : 0;
  const words = perKm <= T.routeFlatPerKmM && steepest < T.routeFlatSteepest ? 'Mostly flat' : perKm <= T.routeRollingPerKmM ? 'Rolling' : 'Hilly';
  return { lo, hi, bottom, top, steepest, words };
}
