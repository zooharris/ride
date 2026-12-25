import { rideLoad } from './metrics';
import type { Ride, Workout } from './types';
import { workoutStats } from './workout';

export type Verdict = 'nailed' | 'done' | 'partial' | 'overcooked' | 'missed';

export interface Compliance {
  verdict: Verdict;
  durationRatio: number;   // actual / planned
  loadRatio: number;       // actual load / planned load
  reason: string;
}

/**
 * Score a completed ride against the workout it was meant to be. Phase 1 scores
 * duration and load; step-by-step zone compliance arrives with ride streams.
 */
export function scoreRide(workout: Workout, ride: Ride): Compliance {
  // Part A9 (4 Nov 2026): a fitness test is done when the rider has ridden it: a ramp is open-ended (it ends when the legs go),
  // so its planned length means nothing, and a stopped test is still a test. Never partial, never short of plan.
  if (workout.test) return { verdict: 'done', durationRatio: 1, loadRatio: 1, reason: workout.test === 'ramp' ? 'Ramp test: ridden until you stopped.' : workout.test === 'stc' ? 'STC test: ridden.' : workout.test === 'lthr' ? 'Threshold heart-rate test: ridden.' : '20-minute test: ridden.' };
  const planned = workoutStats(workout.blocks);
  const durationRatio = planned.seconds ? ride.seconds / planned.seconds : 0;
  const load = rideLoad(ride);
  const loadRatio = planned.tss && load != null ? load / planned.tss : durationRatio;
  const r = (n: number) => Math.round(n * 100);

  if (durationRatio < 0.5) {
    return { verdict: 'partial', durationRatio, loadRatio, reason: `Rode ${r(durationRatio)}% of the planned time.` };
  }
  if (loadRatio > 1.3 && durationRatio < 1.3) {
    return { verdict: 'overcooked', durationRatio, loadRatio, reason: `Load was ${r(loadRatio)}% of plan at a similar duration: harder than intended.` };
  }
  // Both within 10% of plan, either side (22 Dec 2026): a long easy ride can match the planned load without being the ride that was planned.
  const near = (x: number) => x >= 0.9 && x <= 1.1;
  if (near(durationRatio) && near(loadRatio)) {
    return { verdict: 'nailed', durationRatio, loadRatio, reason: `Duration and load both within 10% of plan.` };
  }
  if (durationRatio >= 0.75 && loadRatio >= 0.7) {
    return { verdict: 'done', durationRatio, loadRatio, reason: `Close to plan: ${r(durationRatio)}% of the time, ${r(loadRatio)}% of the load.` };
  }
  return { verdict: 'partial', durationRatio, loadRatio, reason: `Short of plan: ${r(durationRatio)}% of the time, ${r(loadRatio)}% of the load.` };
}
