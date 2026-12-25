import { rideLoad } from './metrics';
import type { Ride, Workout } from './types';
import { workoutStats } from './workout';

/** As planned, close to it, cut short, harder, longer, easier, or not ridden. Longer and easier joined them on 24 Dec 2026. */
export type Verdict = 'nailed' | 'done' | 'partial' | 'overcooked' | 'longer' | 'easier' | 'missed';

export interface Compliance {
  verdict: Verdict;
  durationRatio: number;   // actual / planned
  loadRatio: number;       // actual load / planned load
  reason: string;
  /** The verdict in words, as every screen says it: "Much longer and much harder than planned". */
  label: string;
  /** The same where there is little room: "Longer, harder". */
  brief: string;
}

/**
 * Score a completed ride against the workout it was meant to be, by its time and its load. Until 24 Dec 2026 there was no
 * word for too much of either: a ride of 173% of the time and 254% of the load was "Close to plan". Close now means close
 * on both sides. What is more or less is said, and how much; whether it was a good idea is not. A session done in part is
 * still done: the word says that it was cut short, and the rider can put it back to do.
 */
const SHORT = 0.75, LONG = 1.25, LESS = 0.7, MORE = 1.3;
export function scoreRide(workout: Workout, ride: Ride): Compliance {
  // Part A9 (4 Nov 2026): a fitness test is done when the rider has ridden it: a ramp is open-ended (it ends when the legs go),
  // so its planned length means nothing, and a stopped test is still a test. Never partial, never short of plan.
  if (workout.test) return { verdict: 'done', durationRatio: 1, loadRatio: 1, label: 'Done', brief: 'Done', reason: workout.test === 'ramp' ? 'Ramp test: ridden until you stopped.' : workout.test === 'stc' ? 'STC test: ridden.' : workout.test === 'lthr' ? 'Threshold heart-rate test: ridden.' : '20-minute test: ridden.' };
  const planned = workoutStats(workout.blocks);
  const durationRatio = planned.seconds ? ride.seconds / planned.seconds : 0;
  const load = rideLoad(ride), loadKnown = !!planned.tss && load != null;
  const loadRatio = loadKnown ? load / planned.tss : durationRatio;
  const r = (n: number) => Math.round(n * 100);
  const both = loadKnown ? `You rode ${r(durationRatio)}% of the planned time, and the load was ${r(loadRatio)}% of the plan’s.` : `You rode ${r(durationRatio)}% of the planned time.`;

  const length = durationRatio < SHORT ? 'shorter' : durationRatio > LONG ? 'longer' : undefined;
  // How hard: the load for the time that was ridden, once the time was not the plan's; the load itself while it was.
  const hard = length ? loadRatio / durationRatio : loadRatio;
  const effort = hard > MORE ? 'harder' : hard < LESS ? 'easier' : undefined;
  if (length || effort) {
    const much = (word: string, very: boolean) => (very ? `much ${word}` : word);
    const said = [length && much(length, durationRatio < 0.5 || durationRatio > 1.5), effort && much(effort, hard >= 1.4 || hard < 0.5)].filter(Boolean).join(' and ');
    return { verdict: length === 'shorter' ? 'partial' : effort === 'harder' ? 'overcooked' : length ?? 'easier', durationRatio, loadRatio, reason: both,
      label: `${said.charAt(0).toUpperCase()}${said.slice(1)} than planned`,
      brief: [length === 'shorter' ? 'Cut short' : length && 'Longer', effort].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) };
  }
  // Both within 10% of plan, either side (22 Dec 2026): a long easy ride can match the planned load without being the ride that was planned.
  const near = (x: number) => x >= 0.9 && x <= 1.1;
  if (near(durationRatio) && near(loadRatio)) return { verdict: 'nailed', durationRatio, loadRatio, label: 'As planned', brief: 'As planned', reason: loadKnown ? 'The time and the load were both within 10% of the plan.' : 'The time was within 10% of the plan.' };
  return { verdict: 'done', durationRatio, loadRatio, label: 'Close to plan', brief: 'Close to plan', reason: both };
}

/** Whether a done ride was so far from its plan that the day's line, the week's count and the review say so. */
export const offPlan = (c: Compliance): boolean => c.verdict !== 'nailed' && c.verdict !== 'done';
