/**
 * The threshold heart-rate test (24 Dec 2026): thirty minutes as hard as the rider can hold evenly. Threshold heart rate
 * is the average heart rate of its last twenty minutes. Until now the rider had to work the number out and type it.
 *
 * What counts, the same for a ride in the player and one from any device:
 *  - The time is time ridden: seconds with the timer stopped are left out.
 *  - At least 29 of the 30 minutes were ridden, with no more than a minute stopped in between.
 *  - Heart rate was read for at least nine tenths of the last twenty minutes (a reading of 0 is no reading).
 *  - The effort was even: heart rate over the last ten minutes within 5% of the ten before them.
 * Where any of these is missing the test says which, and gives no number. Power, where there is any, is not used: this
 * test says nothing about FTP. Pure, so it is tested.
 */
import { averageHeart, ridingSeconds } from '../engine/ownNumbers';
import type { Stops } from '../engine/ridePower';
import type { Recording } from './types';
import type { TimelineStep } from './timeline';
import type { TestResult } from './tests';
import { stopsOf } from './summary';

export const LTHR_EFFORT_S = 30 * 60;
export const LTHR_READ_S = 20 * 60;
const LEAST_S = 29 * 60, STOPPED_MOST_S = 60, LEAST_READ = 0.9, EVEN = 0.05;

/** Why there is no number. */
export type LthrMissing = 'short' | 'stopped' | 'no-hr' | 'gaps' | 'uneven';

/** The heart rate of the effort's own seconds, in order, a second without a reading left empty; `stopped`: seconds stopped inside it. */
function readEffort(hr: Array<number | undefined>, stopped: number): Pick<TestResult, 'lthrEstimate' | 'lthrMissing'> {
  const has = (xs: Array<number | undefined>) => xs.filter((x) => x != null && x > 0).length;
  if (!has(hr)) return { lthrMissing: 'no-hr' };
  if (hr.length < LEAST_S) return { lthrMissing: 'short' };
  if (stopped > STOPPED_MOST_S) return { lthrMissing: 'stopped' };
  const last = hr.slice(-LTHR_READ_S), half = LTHR_READ_S / 2;
  if (has(last) < LTHR_READ_S * LEAST_READ) return { lthrMissing: 'gaps' };
  const first = averageHeart(last.slice(0, half)), then = averageHeart(last.slice(half));
  if (first == null || then == null) return { lthrMissing: 'gaps' };
  if (Math.abs(then - first) > first * EVEN) return { lthrMissing: 'uneven' };
  return { lthrEstimate: Math.round(averageHeart(last)!) };
}

/** The test ridden in the player: its step named "Test". */
export function lthrResult(rec: Pick<Recording, 'samples' | 'events' | 'simulated'>, timeline: TimelineStep[]): TestResult {
  const step = timeline.find((s) => /^test/i.test(s.name)), mine = step ? rec.samples.filter((s) => s.s === step.index) : [];
  const from = mine[0]?.t ?? 0, to = mine[mine.length - 1]?.t ?? 0;
  const stopped = stopsOf(rec.events).reduce((n, [a, b]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
  return { kind: 'lthr', ...(rec.simulated ? { simulated: true } : {}), ...(mine.length ? readEffort(mine.map((s) => s.hr), stopped) : { lthrMissing: 'short' as const }) };
}

/** A recording's heart rate over the seconds ridden, and how many stopped seconds came before each. */
function ridden(time: number[], heart: Array<number | null | undefined>, stops: Stops | undefined): { hr: Array<number | undefined>; stopped: number[] } {
  const on = ridingSeconds(time, time.map(() => 1), stops), H = ridingSeconds(time, heart.map((x) => (x != null && x > 0 ? x : null)), stops);
  const hr: Array<number | undefined> = [], stopped: number[] = [];
  let n = 0;
  on.forEach((x, i) => { if (x == null) n++; else { hr.push(H[i]); stopped.push(n); } });
  return { hr, stopped };
}
/** Where the hardest twenty minutes end, by heart rate, as an index into the seconds ridden; undefined on a ride with too little of either. */
function hardestEnd(hr: Array<number | undefined>): number | undefined {
  let sum = 0, n = 0, best = 0, end: number | undefined;
  for (let i = 0; i < hr.length; i++) {
    const x = hr[i], out = hr[i - LTHR_READ_S];
    if (x != null) { sum += x; n++; }
    if (i >= LTHR_READ_S && out != null) { sum -= out; n--; }
    if (i >= LTHR_READ_S - 1 && n >= LTHR_READ_S * LEAST_READ && sum / n > best) { best = sum / n; end = i + 1; }
  }
  return end;
}

/**
 * The test ridden on something else, from its recording. A device's own laps give the thirty minutes when one lap is that
 * long; otherwise they end where the hardest twenty minutes by heart rate end.
 */
export function lthrFromStreams(s: { time: number[]; heartrate?: Array<number | null>; pauses?: Stops; intervals?: Array<{ start: number; end: number }> }): TestResult {
  const none = (lthrMissing: LthrMissing): TestResult => ({ kind: 'lthr', fromStreams: true, lthrMissing });
  if (!s.heartrate?.some((x) => x != null && x > 0)) return none('no-hr');
  const { hr, stopped } = ridden(s.time, s.heartrate, s.pauses);
  if (hr.length < LEAST_S) return none('short');
  const lap = s.intervals?.filter((l) => Math.abs(l.end - l.start - LTHR_EFFORT_S) <= 30);
  let from: number, end: number | undefined;
  if (lap?.length === 1) {
    // The lap's own seconds, counted in time ridden.
    const at = (t: number) => { const sec = Math.round(t - s.time[0]); let i = 0; while (i < hr.length && i + stopped[i] < sec) i++; return i; };
    from = at(lap[0].start); end = at(lap[0].end);
  } else { end = hardestEnd(hr); if (end == null) return none('gaps'); from = end - LTHR_EFFORT_S; }
  // An effort that began before the recording had thirty minutes in it, or came up to its heart rate too late, was cut short.
  if (from < 0) from = 0;
  const effort = hr.slice(from, end), read = averageHeart(effort.slice(-LTHR_READ_S)), before = averageHeart(effort.slice(0, -LTHR_READ_S));
  if (!lap?.length && !(read && before && before >= read * 0.9)) return none('short');
  return { kind: 'lthr', fromStreams: true, ...readEffort(effort, (stopped[end - 1] ?? 0) - (stopped[from] ?? 0)) };
}

/** The rest of a ride is this share of the test's heart rate or lower: a long tempo effort in a ride of endurance pace is nearer than that. */
const MUCH_EASIER = 0.82;
/**
 * Whether a recording has the shape of this test: about thirty minutes at one high heart rate, far above the rest of the
 * ride, with nothing as hard before it. Heart rate alone cannot tell a hard half hour from a hardest one, so this errs toward no.
 */
export function shapedLikeLthrTest(heart: Array<number | null | undefined> | undefined, time: number[] | undefined, pauses?: Stops): boolean {
  if (!heart?.length || !time?.length) return false;
  const { hr } = ridden(time, heart, pauses), end = hardestEnd(hr);
  if (end == null || end < LTHR_EFFORT_S) return false;
  const mean = (a: number, b: number) => averageHeart(hr.slice(Math.max(0, a), Math.max(0, b)));
  const start = end - LTHR_EFFORT_S, read = mean(end - LTHR_READ_S, end)!, before = mean(start, end - LTHR_READ_S);
  const a = mean(end - LTHR_READ_S, end - LTHR_READ_S / 2), b = mean(end - LTHR_READ_S / 2, end);
  if (!before || !a || !b || before < read * 0.9 || Math.abs(b - a) > a * EVEN) return false;
  // One unbroken effort: once heart rate has come up, no minute of it falls away as it does between two efforts.
  for (let at = start + 300; at + 60 <= end - 60; at += 30) if ((mean(at, at + 60) ?? 0) < read * 0.95) return false;
  // Up to three minutes before it (its end is found to within a minute or two) and from five minutes after it, the riding is easier.
  const lead = mean(start - 480, start - 180), after = mean(end + 300, end + 600);
  if ((lead ?? 0) > read * 0.92 || (after ?? 0) > read * 0.92) return false;
  const rest = averageHeart([...hr.slice(0, Math.max(0, start)), ...hr.slice(end)]);
  return rest != null && rest <= read * MUCH_EASIER;
}

/** Why there is no number, in a sentence for the rider. */
export const LTHR_WHY: Record<LthrMissing, string> = {
  short: 'The thirty minutes were not ridden in full, so there is no threshold heart rate to take from this test.',
  stopped: 'You stopped for more than a minute during the thirty minutes, and your heart rate falls when you stop. There is no threshold heart rate to take from this test.',
  'no-hr': 'No heart rate was recorded during the thirty minutes, so there is no threshold heart rate to take from this test.',
  gaps: 'Heart rate was missing for more than two of the last twenty minutes, so there is no threshold heart rate to take from this test.',
  uneven: 'Your heart rate changed by more than 5% between the first and the last ten of those twenty minutes, so the effort was not even enough to give a threshold heart rate.',
};
