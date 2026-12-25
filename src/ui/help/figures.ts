import { ALL_OUT_MAX_S, EASY_TOP, LEAST_WATTS, REAL_CADENCE, REAL_STEP, stepShown, widthOf, type EffortKind, type Where } from '../../engine/ranges';
import { B_EASE_DAYS, B_EASY_AFTER, EASY_AFTER_MINUTES } from '../../engine/eventPriority';
import { wordOf } from '../../engine/priorityWords';
import { PLAN_STC_MOST } from '../../engine/stcRule';
import { EASY } from '../../library/write';

/**
 * The numbers Help states about targets and about which rides a plan offers (24 Dec 2026), read from the code that uses
 * them, so that a page cannot go on saying what the app no longer does.
 */
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The most of a measured STC that a ride may use and still be offered. */
export const STC_MOST = pct(PLAN_STC_MOST);
/** How many days ease before a B event, in words. */
export const EASE_DAYS = wordOf(B_EASE_DAYS);
/** How many easy days follow a B event, in words, and the longest ride on one of them. */
export const EASY_AFTER = wordOf(B_EASY_AFTER);
export const EASY_AFTER_WORDS = EASY_AFTER_MINUTES === 60 ? 'an hour' : `${EASY_AFTER_MINUTES} minutes`;
export const EASY_TOP_PCT = pct(EASY_TOP);
/** What the trainer holds for an easy step. */
export const EASY_RIDDEN_PCT = pct(EASY);
export const SPRINT_SECONDS = ALL_OUT_MAX_S;
export const LEAST_TRAINER = LEAST_WATTS.trainer;
export const LEAST_ROAD = LEAST_WATTS.outdoor;
export const REAL_STEP_POINTS = Math.round(REAL_STEP * 100);
export const REAL_RPM = REAL_CADENCE;

/** The rows of the table of widths, easiest first. */
export const RANGE_KINDS: Array<{ name: string; kind: EffortKind; seconds: number }> = [
  { name: 'Endurance', kind: 'endurance', seconds: 1200 },
  { name: 'Tempo, which is brisk and steady', kind: 'tempo', seconds: 1200 },
  { name: 'Sweet spot, which is just below FTP', kind: 'sweetspot', seconds: 1200 },
  { name: 'Threshold, which is at about FTP', kind: 'threshold', seconds: 1200 },
  { name: 'VO2max, which is hard for a few minutes', kind: 'vo2max', seconds: 180 },
  { name: 'Harder than VO2max', kind: 'above', seconds: 60 },
  { name: 'Hard efforts of less than a minute', kind: 'above', seconds: 30 },
];
/** A range's width in points of FTP. */
export const points = (kind: EffortKind, seconds: number, where: Where): number => Math.round(widthOf(kind, seconds, where) * 100);

/** The example rider's FTP, in watts. */
export const EXAMPLE_FTP = 250;
/** A step as the app shows it to that rider, by the middle of its range. */
export function wattsAt(middle: number, where: Where): string {
  const s = stepShown({ kind: 'step', seconds: 600, intensity: middle }, EXAMPLE_FTP, where), [lo, hi] = s.watts!;
  return s.noFloor ? `up to ${hi} W` : `${lo} to ${hi} W`;
}
/** The middles of the two examples: a sweet spot effort, and easy riding. */
export const SWEET_MIDDLE = 0.91;
export const EASY_MIDDLE = EASY;
