import type { Ride } from './types';
import { addDays } from './load';
import { hasRidePower } from './metrics';
import { bestCurve, CURVE_SECONDS } from './progress';

/**
 * A rider's best efforts, from Antogo's own record of every ride however it arrived: a file, the folder, Cockpit, Garmin,
 * Apple Health or Intervals.icu (24 Dec 2026). The plan, the daily re-check, Insights and what holds a rider back all
 * read them here. Until then the plan read only a curve that a sync with Intervals.icu saves, so a rider whose rides
 * came from files was told that they had no best efforts and no hard riding.
 *
 * What is read from each recording is worked out once, when the ride arrives (ui/powerCurves), corrections and all.
 */
export interface RideBests { id: string; date: string; /** Best average power at each of CURVE_SECONDS, 0 where the ride was shorter. */ w: number[]; /** The same for heart rate. */ hrc?: number[] }
export type Efforts = Array<{ seconds: number; watts: number }>;

/** The days, today among them, whose rides give a rider's best efforts. */
export const BESTS_DAYS = 90;
/** The days, today among them, in which a hard effort shows that the number in use is current. */
export const RECENT_DAYS = 42;

const counts = (r: Ride) => r.sport === 'ride' && !r.notTraining;
const since = (today: string, days: number) => addDays(today, -(days - 1));

/** The best average power at each length in the days to `today`; empty when none is on record. */
export function bestEfforts(rides: Ride[], record: RideBests[], today: string, days = BESTS_DAYS): Efforts {
  const from = since(today, days), ids = new Set(rides.filter((r) => counts(r) && r.date >= from && r.date <= today).map((r) => r.id));
  const own = record.filter((c) => ids.has(c.id) && c.w.length).map((c) => c.w);
  return own.length ? bestCurve(own).map((watts, k) => ({ seconds: CURVE_SECONDS[k], watts })).filter((e) => e.watts > 0) : [];
}

/** Whether every ride with power in those days has been read. */
export function allRead(rides: Ride[], record: RideBests[], today: string, days = BESTS_DAYS): boolean {
  const from = since(today, days), have = new Set(record.filter((c) => c.w.length).map((c) => c.id));
  return rides.every((r) => !counts(r) || r.date < from || r.date > today || !hasRidePower(r) || have.has(r.id));
}

/**
 * An effort that says whether the number in use is current, as a share of it: five minutes a little above it, ten at it,
 * or twenty just under it. A steady ride, or sweet spot, says nothing of it. By heart rate, which climbs through an effort,
 * five minutes at the threshold heart rate or twenty just under it.
 */
const POWER_SHOWS: Array<[number, number]> = [[300, 1.03], [600, 0.98], [1200, 0.95]];
const HEART_SHOWS: Array<[number, number]> = [[300, 1], [1200, 0.95]];
const reaches = (best: number[] | undefined, line: number, need: Array<[number, number]>) => line > 0 && !!best?.length && need.some(([s, share]) => (best[CURVE_SECONDS.indexOf(s)] ?? 0) >= share * line);

export function heldNearThreshold(r: Ride, record: RideBests | undefined, ftp: number, lthr: number): boolean {
  if (!record || !counts(r)) return false;
  return record.w.some((x) => x > 0) ? reaches(record.w, ftp, POWER_SHOWS) : reaches(record.hrc, lthr, HEART_SHOWS);
}
