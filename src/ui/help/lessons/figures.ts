import { averagePower, effectivePower, powerOfSeconds, PowerRun, weightedPower } from '../../../engine/ridePower';
import { comesBack, fastShare, holdSeconds } from '../../../engine/stc';

/**
 * What the lessons' diagrams draw, worked out with the app's own calculations from a made-up rider and made-up rides
 * (Build 1, Stage 5a). Nothing here is drawn by eye. The one set of measured figures is MISSES, from the company's study.
 */

/** The made-up rider of every lesson: FTP in watts, STC in joules, and the share back after the test's 3 easy minutes. */
export const RIDER = { ftp: 258, stc: 14300, back: 0.6 } as const;
export const holdOf = (watts: number, stc: number = RIDER.stc): number => holdSeconds(watts, RIDER.ftp, stc)!;

// ---------- the two test days ----------

/**
 * The lesson's ramp: five easy minutes, then a step of 6% of the set FTP (15 watts here) every minute. It is written out
 * here, and not read from the Library, so a change to how the Library draws the test cannot change the lesson's figures (24 Dec 2026).
 */
const RAMP = [{ seconds: 300, intensity: 0.46 }, ...Array.from({ length: 15 }, (_, i) => ({ seconds: 60, intensity: Math.round((0.52 + i * 0.06) * 100) / 100 }))];
/** Lesson 3: the rider's ramp test, ridden with their FTP set at 250 W, up to the moment their STC is all used. */
function rampDay() {
  const SET = 250, blocks = RAMP;
  const warm = Math.round(blocks[0].intensity * SET), watts: number[] = [];
  let left = RIDER.stc;
  ramp: for (const b of blocks.slice(1)) for (let i = 0; i < b.seconds; i++) {
    const w = Math.round(b.intensity * SET);
    if (w > RIDER.ftp && (left -= w - RIDER.ftp) < 0) break ramp;
    watts.push(w);
  }
  let best = 0;
  for (let i = 60; i <= watts.length; i++) best = Math.max(best, watts.slice(i - 60, i).reduce((a, b) => a + b) / 60);
  return { warm, warmS: blocks[0].seconds, watts, best, ftp: Math.round(best * 0.75) };
}
const ramp = rampDay();
const effort = Math.round(ramp.ftp * 1.1);
export const TESTS = { ramp, effort, easy: Math.round(ramp.ftp / 2), first: Math.round(holdOf(effort)), second: Math.round(holdOf(effort) * RIDER.back) };

/**
 * Lesson 3: where the FTP from the 20-minute rule falls, as a percentage of each rider's measured steady-state power, in
 * the company's study: the share of riders (percent) in each step of one point from 88. The first holds everything below 89, the
 * last everything from 108.
 */
export const MISSES_FROM = 88;
export const MISSES: number[] = [1.1, 0.6, 1.0, 1.1, 1.8, 3.5, 5.1, 8.8, 12.8, 15.8, 14.5, 12.3, 8.7, 5.1, 2.8, 1.7, 1.3, 0.9, 0.5, 0.2, 0.5];

// ---------- STC ----------

/** Lesson 4: twenty minutes of a ride with three efforts above FTP, one value a second. */
const wobble = (t: number): number => 7 * Math.sin(t / 9) + 5 * Math.sin(t / 4.3 + 1) + 4 * Math.sin(t / 23 + 2);
const EFFORTS: Array<[from: number, to: number, watts: number]> = [[180, 360, 298], [600, 660, 345], [930, 1080, 285]];
export const STC_RIDE: number[] = Array.from({ length: 1200 }, (_, t) => {
  const e = EFFORTS.find(([a, b]) => t >= a && t < b), after = EFFORTS.some(([, b]) => t >= b && t < b + 90);
  return Math.round((e ? e[2] : after ? 120 : 195) + wobble(t));
});
/** The work above FTP in each of its efforts, joules. */
export const STC_RIDE_EFFORTS = EFFORTS.map(([from, to]) => ({ from, to, joules: STC_RIDE.slice(from, to).reduce((a, w) => a + Math.max(0, w - RIDER.ftp), 0) }));

// ---------- recovery ----------

/** The share of a used STC that is back at the test's easy power, and the part of it from each phase, for a rider who had `back` of it after 3 minutes. */
export const recoveryAt = (seconds: number, back: number) => comesBack(seconds, TESTS.easy, RIDER.ftp, fastShare(back, TESTS.easy, RIDER.ftp));
/** Lesson 5: the same for the lessons' rider at another power below FTP. The three are 30%, 60% and 85% of FTP. */
export const recoveryAtPower = (seconds: number, watts: number): number => comesBack(seconds, watts, RIDER.ftp, fastShare(RIDER.back, TESTS.easy, RIDER.ftp)).all;
export const REST_POWERS = [0.3, 0.6, 0.85].map((x) => Math.round(RIDER.ftp * x));

// ---------- Effective Power ----------

export interface Figures { average: number; weighted: number; effective: number }
export function figuresOf(watts: number[]): Figures {
  const s = powerOfSeconds(watts);
  return { average: Math.round(averagePower(s)!), weighted: Math.round(weightedPower(s)!), effective: Math.round(effectivePower(s)!) };
}
/** Lesson 8: twenty minutes with six surges, three of about two minutes and three of about forty seconds. */
const SURGES: Array<[from: number, to: number, watts: number]> = [[90, 200, 335], [320, 360, 405], [470, 595, 330], [720, 762, 395], [880, 1000, 340], [1105, 1140, 425]];
export const SURGING: number[] = Array.from({ length: 1200 }, (_, t) => {
  const s = SURGES.find(([a, b]) => t >= a && t < b), after = SURGES.find(([, b]) => t >= b && t < b + 100);
  return Math.max(0, Math.round((s ? s[2] : after ? 45 + (t - after[1]) * 0.6 : 145) + 1.4 * wobble(t)));
});
/** Lesson 8: an hour of easy riding with twelve sprints of 30 seconds, averaging 200 W. */
export const SPRINT = { count: 12, seconds: 30, watts: 450, easy: 172 };
export const SPRINTS: number[] = (() => {
  const w = new Array<number>(3600).fill(SPRINT.easy);
  for (let k = 0; k < SPRINT.count; k++) for (let i = 0; i < SPRINT.seconds; i++) w[240 + k * 275 + i] = SPRINT.watts;
  return w;
})();
/** Lesson 8: ten minutes with one 30-second sprint and one 4-minute effort, and the same power followed with the delay. */
export const DELAY_RIDE: number[] = Array.from({ length: 600 }, (_, t) => (t >= 90 && t < 120 ? 450 : t >= 270 && t < 510 ? 280 : 150));
export const DELAYED: number[] = (() => { const run = new PowerRun(); return DELAY_RIDE.map((w, t) => Math.sqrt(run.second(t, w)!.sums.e2)); })();
