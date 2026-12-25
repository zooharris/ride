/**
 * A recording's laps with their averages (24 Dec 2026). The laps of Antogo's own rides, and of files, are a start and an
 * end only; the activity page used to show them with no power, no heart rate and "0%". Each average is worked out from
 * the recording, by the calculations the activity's own page is made with: coasting counts, stopped time does not.
 */
import { averageHeart, ridingSeconds } from './ownNumbers';
import { averagePower, ridePower, type Stops } from './ridePower';

export interface LapIn { label?: string; type?: string; start: number; end: number; avgWatts?: number; avgHr?: number }
type Nums = Array<number | null | undefined>;
export interface LapStreams { time: number[]; watts?: Nums; heartrate?: Nums; pauses?: Stops }

const ok = (x: number | null | undefined): x is number => x != null && isFinite(x);

/**
 * The one calculation of what was ridden over stretches of a recording (24 Dec 2026): the laps of an activity, the steps
 * of its plan and the steps in the player's own summary all take their averages from here, so they cannot disagree.
 * Coasting is zero power and counts; a missing reading and stopped time do not (engine/ridePower). Heart rate is averaged
 * over the readings above zero, with stopped time left out (engine/ownNumbers). A recording whose power is never above
 * zero has no power meter behind it, so it has no average. A stretch ends as the next begins: its last second is the one before.
 */
export function averagesOver(s: LapStreams, stretches: Array<{ start: number; end: number }>): Array<{ watts?: number; hr?: number }> {
  if (!stretches.length || !s.time.length) return stretches.map(() => ({}));
  const clean = (xs: Nums) => xs.map((x) => (ok(x) ? x : null));
  const above = (xs?: Nums): xs is Nums => !!xs?.some((x) => ok(x) && x > 0);
  const last = (i: number) => (stretches[i + 1]?.start === stretches[i].end ? stretches[i].end - 1 : stretches[i].end);
  const parts = above(s.watts) ? ridePower({ time: s.time, watts: clean(s.watts), stops: s.pauses }, stretches.map((l, i) => ({ from: l.start, to: last(i) }))).parts : undefined;
  const H = above(s.heartrate) ? ridingSeconds(s.time, clean(s.heartrate), s.pauses) : undefined, at = (t: number) => Math.max(0, Math.round(t - s.time[0]));
  return stretches.map((l, i) => {
    if (l.end <= l.start) return {};
    const watts = parts?.[i].n ? averagePower(parts[i]) : undefined, hr = H && averageHeart(H.slice(at(l.start), at(last(i) + 1)));
    return { ...(watts != null ? { watts } : {}), ...(hr != null ? { hr } : {}) };
  });
}

/** The laps, with the averages they lack filled in where the recording has them. One that came with its lap is kept. */
export function withAverages(laps: LapIn[], s: LapStreams): LapIn[] {
  if (!laps.length || s.time.length < 2 || laps.every((l) => l.avgWatts != null && l.avgHr != null)) return laps;
  const got = averagesOver(s, laps);
  return laps.map((l, i) => ({ ...l, avgWatts: l.avgWatts ?? got[i].watts, avgHr: l.avgHr ?? got[i].hr }));
}

/** A lap's average as a share of the threshold it is read against; nothing where either is not there. */
export const lapShare = (value: number | undefined, ref: number | undefined): number | undefined => (value != null && value >= 0 && ref && ref > 0 ? value / ref : undefined);

/** A lap's length as it was ridden: a stop inside it left out, as moving time and the lap's averages leave it out, so the laps add up to the ride (24 Dec 2026). */
export function lapSeconds(l: { start: number; end: number }, stops?: Stops): number {
  const out = (stops ?? []).reduce((n, [a, b]) => n + Math.max(0, Math.min(l.end, b) - Math.max(l.start, a + 1)), 0);
  return Math.max(0, l.end - l.start - out);
}
