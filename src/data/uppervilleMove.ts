import type { PlannedWorkout } from '../engine/types';
import { idNow } from '../library/formerly';

/** The Library ride Upperville, "Sweet Spot 4 x 15", and Clarke's Gap, "Long 2:30". */
export const UPPERVILLE = 'trail-ss-4x15', CLARKES_GAP = 'trail-long-150';
/** The day Upperville was given its set. No copy of the app had the corrected ride before it. */
export const CORRECTED_ON = '2026-12-23';

/**
 * The reasons a plan gives a day meant for tempo or harder: those a plan built since the correction gives Upperville. The
 * old one had no tempo in it, so the easy days it was put on never say this.
 */
const HARD_REASON = /with tempo late|^(Tempo|Sweet spot|Threshold work|VO2max work|Short, sharp efforts): this week asks for/;

/**
 * Did a plan put the old Upperville here? The plan's own sessions carry its id and its name for
 * the week; one the rider added has neither, one the coach added has no name for the week, and one the rider (or a
 * change of the coach's they accepted) put in place of another says when, or, before 10 Dec 2026, is marked as edited
 * without having been moved. A plan's session that was only moved is still the plan's.
 */
export const gaveOldUpperville = (p: PlannedWorkout): boolean =>
  p.workoutId === UPPERVILLE && !!p.planId && !!p.note && !p.replacedAt && !(p.userEdited && !p.movedFrom) && !HARD_REASON.test(p.reason ?? '');

/**
 * Was this the old Upperville when it was ridden? Either a plan placed the old one, or it was done before the ride was
 * corrected, whoever put it there. An entry the rider or the coach chose, ridden on or after that day, may be either
 * ride: nothing on it says which version of the app was used, so it stays as it is.
 */
const riddenOld = (p: PlannedWorkout): boolean =>
  gaveOldUpperville(p) || (p.workoutId === UPPERVILLE && (p.status === 'completed' || !!p.activityId) && p.date < CORRECTED_ON);

/**
 * The calendar as the screens and the judging read it (24 Dec 2026): an old Upperville is Clarke's Gap, the same ride
 * step for step, so what was ridden is compared with what was asked. A ride since retired is the one with its steps
 * (library/formerly). Only as read: the stored entry is not changed.
 */
export const asPlacedThen = (planned: PlannedWorkout[]): PlannedWorkout[] => {
  const read = (p: PlannedWorkout) => (riddenOld(p) ? CLARKES_GAP : idNow(p.workoutId));
  return planned.some((p) => read(p) !== p.workoutId) ? planned.map((p) => (read(p) !== p.workoutId ? { ...p, workoutId: read(p) } : p)) : planned;
};
