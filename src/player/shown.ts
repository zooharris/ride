import { knownFtp, knownLthr } from '../engine/known';
import { metricNames, plannedLoad } from '../engine/metrics';
import type { Plan } from '../engine/planner';
import { phaseNote } from '../engine/planWords';
import type { Basis, PlannedWorkout, Profile, Workout } from '../engine/types';
import { rideVersion, type Where } from '../engine/ranges';
import { workoutStats } from '../engine/workout';
import { whereFor } from '../library/sendWhere';
import { laidOut, RAMP_STEP, targetBand, type TimelineStep, wattsOnly } from './timeline';

/**
 * A planned workout's figures as a screen shows them (24 Dec 2026): the one place every card, list, page, week's total
 * and printed plan takes them from. It matters for the Ramp Test, whose length, load and intensity depend on the
 * rider's FTP and step size: its page, its cards and the week it is in each used to give their own. With no FTP known
 * a ramp has a length and nothing else.
 *
 * Every other ride comes as this rider sees it on that day (Build 2): the trainer's version or the road's, every target
 * a range, in watts only when the FTP is known.
 *
 * The planner's own sums (engine/contribution) go on counting the test as the Library writes it: the plans already on
 * calendars were built on that figure, and a re-check compares with it. So the choice of the sessions around the test,
 * and the fitness line worked out when a plan is built, still rest on it. The fitness ahead on every screen, the load of
 * each day to come and what the coach is told use the figures here.
 */
export interface Shown {
  w: Workout;
  seconds: number;
  /** Absent for a ramp with no FTP known: the test has to give one first. */
  load?: number;
  intensity?: number;
}

/** The step size the rider last chose for the Ramp Test, on this device (useRampStep). */
let step = RAMP_STEP;
export const rampStepNow = (): number => step;
export const setRampStepNow = (v: number): void => { step = v; };

type Rider = Pick<Profile, 'ftp' | 'unsure'> | null | undefined;
const ftpOf = (p: Rider): number | undefined => (p ? knownFtp(p as Profile) : undefined);

/** Which version: said outright, or the one the calendar entry's day is ridden in. Neither: a ride already in a version stays in it, and any other is the trainer's. */
export type Day = Where | Pick<PlannedWorkout, 'date' | 'planId' | 'where'> | undefined;

/** The workout as this rider would ride it on that day. */
export function drawn(w: Workout, rider: Rider, day?: Day, rampStep = step): Workout {
  const ftp = ftpOf(rider);
  // Laid out afresh for the ramp, whose steps are then the test's set watts (engine/ranges).
  const ride = w.test === 'ramp' ? { ...laidOut(w, ftp, rampStep), shown: undefined } : w;
  return rideVersion(ride, typeof day === 'string' ? day : day ? whereFor(day, w) : w.shown?.where ?? whereFor(undefined, w), ftp ?? 0);
}

export function shown(written: Workout, rider: Rider, day?: Day, rampStep = step): Shown {
  const w = drawn(written, rider, day, rampStep);
  if (w.kind !== 'ride') return { w, seconds: 60 * (w.minutes ?? w.walk?.minutes ?? 0), load: w.estimatedTss };
  const s = workoutStats(w.blocks);
  return wattsOnly(w, ftpOf(rider)) ? { w, seconds: s.seconds } : { w, seconds: s.seconds, load: s.tss, intensity: s.intensityFactor };
}

/**
 * A plan before it is placed, with the figures its page shows (24 Dec 2026): the Ramp Test as this rider would ride it,
 * and each week's total and hours with it. The plan itself is not touched: it is what goes on the calendar.
 * `outdoor`: the weekdays ridden outdoors (from Sunday), whose rides count in the road version, as on the calendar.
 */
export function shownPlan(plan: Plan, rider: Rider, outdoor: boolean[] = []): Plan {
  const road = (s: Plan['weeks'][number]['sessions'][number]) => s.kind === 'ride' && s.workout.test !== 'ramp' && !!outdoor[new Date(`${s.date}T00:00:00`).getDay()];
  if (!plan.weeks.some((w) => w.sessions.some((s) => s.workout.test === 'ramp' || road(s)))) return plan;
  const weeks = plan.weeks.map((w) => {
    let load = 0, seconds = 0;
    const sessions = w.sessions.map((s) => {
      if (road(s)) {
        const workout = drawn(s.workout, rider, 'outdoor'), tss = shownLoad(s.workout, rider, 'outdoor');
        load += tss - s.tss;
        return { ...s, workout, tss };
      }
      if (s.workout.test !== 'ramp') return s;
      const x = shown(s.workout, rider);
      load += (x.load ?? 0) - s.tss; seconds += x.seconds - s.seconds;
      return { ...s, workout: x.w, seconds: x.seconds, tss: x.load ?? 0 };
    });
    return load || seconds ? { ...w, sessions, tss: Math.round(w.tss + load), hours: Math.round((w.hours + seconds / 3600) * 10) / 10 } : w;
  });
  // A week's sentence compares its load with another week's: said again from the totals shown.
  return { ...plan, weeks: weeks.map((w, i) => (plan.weeks[i].note === phaseNote(plan.weeks[i], plan.weeks) ? { ...w, note: phaseNote(w, weeks) } : w)) };
}

/** For a sum: a workout whose load is not known yet adds nothing. */
export const shownLoad = (w: Workout, rider: Rider, day?: Day): number => (w.test === 'ramp' ? shown(w, rider).load ?? 0 : plannedLoad(day ? drawn(w, undefined, day) : w));

/** "Effective Load 62", or '' when it is not known yet. */
export const loadFigure = (s: Shown): string => (s.load == null ? '' : `${metricNames().load} ${s.load}`);
/** "Effective Load 62 · Effective Intensity 0.81", or that neither is known yet. */
export const figuresLine = (s: Shown): string => (s.load == null ? `${metricNames().load} not known yet` : `${loadFigure(s)}${s.intensity == null ? '' : ` · ${metricNames().intensity} ${s.intensity.toFixed(2)}`}`);

/** A step's target in a list of steps: "227–242 W", or its zone when the number it would be worked out from is not known. */
export const targetWords = (s: TimelineStep, basis: Basis, p: Profile, scale = 1): string =>
  (!s.step.allOut && !s.step.letGo && (basis === 'power' ? knownFtp(p) : knownLthr(p)) == null ? `zone ${s.zone}` : targetBand(s, basis, p, scale).text);

/** What a test asks for, by what it is ridden by: "Ride the highest power you can hold evenly for the whole 20 minutes". */
export const bestWords = (basis: Basis): string => (basis === 'power' ? 'highest power' : 'hardest effort');
