import type { ActivityEdit, Ride } from './types';
import type { TestResult } from '../player/tests';

/**
 * Practice rides (24 Dec 2026): the one place that says what one is and what it is called.
 *
 * With "Practice with a simulated trainer" on, the ride player can be tried without a bike: the power, the heart rate or
 * both come from a made-up rider. The recording is marked `simulated` (ui/rideController), its activity carries
 * `practice` with the rider's other marks on it (ActivityEdit, so every device knows), and scoring makes it
 * `notTraining: 'practice'`. That one mark is what keeps it out of load, fitness, fatigue, form, week totals, records and
 * Insights, and out of the matching of rides to planned sessions; and no threshold is ever learned from it.
 */
export const PRACTICE_RIDE = 'Practice ride';
export const PRACTICE_SAYS = 'A practice ride on a simulated trainer: its numbers are a made-up rider’s, so it counts toward nothing.';
/** Said before a number from a practice test is put in place of the rider's own. */
export const practiceAsk = (what: string): string =>
  `Use the numbers from a practice ride?\n\nThey belong to a made-up rider on a simulated trainer, not to you. ${what}`;

export const practiceEdit = (e?: Pick<ActivityEdit, 'practice'> | null): boolean => !!e?.practice;
export const isPracticeRide = (r: Pick<Ride, 'notTraining'>): boolean => r.notTraining === 'practice';
/** A test ridden by the made-up rider, by its own result. */
export const practiceTest = (t?: Pick<TestResult, 'simulated' | 'stc'> | null): boolean => !!(t?.simulated || t?.stc?.practice);

const TEST_NAME: Record<TestResult['kind'], [own: string, practice: string]> = {
  ramp: ['Ramp Test', 'Practice ramp test'], '20min': ['20-minute test', 'Practice 20-minute test'], stc: ['STC test', 'Practice STC test'],
  lthr: ['Threshold heart-rate test', 'Practice threshold heart-rate test'],
};
/** The test's name in the history; one beginning "Practice" is shown as "from a practice ride" (engine/thresholdHistory). */
export const testNameOf = (r: Pick<TestResult, 'kind' | 'simulated' | 'stc'>): string => TEST_NAME[r.kind][practiceTest(r) ? 1 : 0];
