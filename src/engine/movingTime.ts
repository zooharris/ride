import { PAUSE_S, SMART_GAP_S } from './ownNumbers';

/**
 * Moving time from a recording that does not say when its timer was stopped (.gpx, .tcx, a .fit file with no timer
 * figure), 23 Dec 2026. Stopped time is left out of a ride's figures, moving time and so load among them, by the rule its
 * averages already follow: a gap of more than five seconds between one recorded point and the next is a stop.
 *
 * One kind of file needs care. A device that writes a point only now and then (every ten seconds, or when something
 * changes) leaves gaps all through the riding, and by the five-second rule nearly the whole ride would be stops. Where
 * more than one gap in fifty is over five seconds, the file is taken to be of that kind, and only a gap of more than a
 * minute (and more than three of the file's usual gaps) is a stop.
 */
const SPARSE = 0.02;

/** Seconds stopped in a recording, and its longest gap. `time` in seconds, rising. */
export function stoppedIn(time: number[]): { stopped: number; longest: number } {
  const gaps: number[] = [];
  for (let i = 1; i < time.length; i++) { const g = Math.round(time[i]) - Math.round(time[i - 1]); if (g > 0) gaps.push(g); }
  if (!gaps.length) return { stopped: 0, longest: 0 };
  const long = gaps.filter((g) => g > PAUSE_S).length;
  const sparse = long >= 3 && long > gaps.length * SPARSE;
  const limit = sparse ? Math.max(SMART_GAP_S, 3 * [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]) : PAUSE_S;
  let stopped = 0, longest = 0;
  // The second in which recording began again was ridden, as the averages count it.
  for (const g of gaps) { if (g > limit) stopped += g - 1; if (g > longest) longest = g; }
  return { stopped, longest };
}

/** Seconds ridden in a recording: what is left of it without its stops. */
export function riddenIn(time: number[]): number {
  return time.length < 2 ? 0 : Math.round(time[time.length - 1]) - Math.round(time[0]) - stoppedIn(time).stopped;
}

/**
 * A .tcx file's moving time. Its laps carry a time of their own, and most devices write the timer's there: it leaves the
 * stops out already, and says more than the points can, so it is taken as it stands. Two cases are told apart from that:
 *  - Some programs write the time from the lap's start to its end instead, stops included. The laps then add up to the
 *    whole time though the points show a stop of more than a minute; the stops are taken off.
 *  - Laps that add up to more than the time from start to finish cannot be right; the points decide.
 * `elapsed`: from the start to the last point or the last lap's end, whichever is later.
 */
export function movingFromLaps(laps: number, elapsed: number, time: number[]): number {
  if (time.length < 2) return laps;
  const { stopped, longest } = stoppedIn(time);
  if (!laps || laps > elapsed + SMART_GAP_S) return riddenIn(time);
  if (longest > SMART_GAP_S && stopped > 0 && laps > elapsed - stopped / 2) return Math.max(1, laps - stopped);
  return laps;
}
