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

/** The laps, with the averages they lack filled in where the recording has them. One that came with its lap is kept. */
export function withAverages(laps: LapIn[], s: LapStreams): LapIn[] {
  if (!laps.length || s.time.length < 2) return laps;
  const needW = !!s.watts?.some(ok) && laps.some((l) => l.avgWatts == null), needH = !!s.heartrate?.some((x) => ok(x) && x > 0) && laps.some((l) => l.avgHr == null);
  if (!needW && !needH) return laps;
  const clean = (xs: Nums) => xs.map((x) => (ok(x) ? x : null));
  // A lap ends as the next begins: its last second is the one before.
  const last = (i: number) => (laps[i + 1]?.start === laps[i].end ? laps[i].end - 1 : laps[i].end);
  const parts = needW ? ridePower({ time: s.time, watts: clean(s.watts!), stops: s.pauses }, laps.map((l, i) => ({ from: l.start, to: last(i) }))).parts : undefined;
  const H = needH ? ridingSeconds(s.time, clean(s.heartrate!), s.pauses) : undefined;
  return laps.map((l, i) => {
    const w = l.avgWatts ?? (parts?.[i]?.n ? averagePower(parts[i]) : undefined);
    const h = l.avgHr ?? (H ? averageHeart(H.slice(Math.round(l.start - s.time[0]), Math.round(last(i) - s.time[0]) + 1)) : undefined);
    return { ...l, avgWatts: w, avgHr: h };
  });
}

/** A lap's average as a share of the threshold it is read against; nothing where either is not there. */
export const lapShare = (value: number | undefined, ref: number | undefined): number | undefined => (value != null && value >= 0 && ref && ref > 0 ? value / ref : undefined);

/** A lap's length as it was ridden: a stop inside it left out, as moving time and the lap's averages leave it out, so the laps add up to the ride (24 Dec 2026). */
export function lapSeconds(l: { start: number; end: number }, stops?: Stops): number {
  const out = (stops ?? []).reduce((n, [a, b]) => n + Math.max(0, Math.min(l.end, b) - Math.max(l.start, a + 1)), 0);
  return Math.max(0, l.end - l.start - out);
}
