import { addDays } from './load';
import type { Ride } from './types';

/**
 * Activities that arrived without their detail (30 Nov 2026). Garmin has changed what Intervals.icu may pass on to
 * other apps, and Intervals.icu expects to send Garmin activities as it already sends Strava's: the fact of the
 * activity and when it began, and nothing else. Such an entry has no length of time at all, which no real activity
 * lacks. It adds nothing to fitness or load, so until it is filled (from Garmin with the rider's own key, or from its
 * file) the rider is told, once, rather than left with numbers that have quietly gone wrong.
 */
export const EMPTY_DAYS = 14;

/** An activity from the data service with no duration: the entry came, its detail did not. Never one brought from a file or recorded here. */
export const arrivedEmpty = (r: Ride): boolean => r.source !== 'file' && !r.id.startsWith('local-') && !(r.seconds > 0) && !((r.movingSeconds ?? 0) > 0) && !((r.elapsedSeconds ?? 0) > 0);

/** Those of the last EMPTY_DAYS days, newest first. */
export function emptyArrivals(rides: Ride[], today: string): Ride[] {
  const from = addDays(today, -EMPTY_DAYS);
  return rides.filter((r) => r.date >= from && r.date <= today && arrivedEmpty(r)).sort((a, b) => b.date.localeCompare(a.date));
}
