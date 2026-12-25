import type { Workout, WorkoutStep } from '../engine/types';
import { family, fixedNumbers } from '../engine/metrics';
import { workoutSeconds, workoutStats } from '../engine/workout';
import { isEasy, middleOf, rideVersion, sameStepsOnRoad } from '../engine/ranges';
import { bandOf, trainsOf } from './trains';

/**
 * The Library's tags (9 Nov 2026, "the Library grows up", Part A). Every Library workout
 * carries them as data: what it is for, how long, how hard, and (rides) whether it rides
 * well outdoors on a bike computer. The Library's filters read them; new workouts are
 * written with them. Nothing here depends on any rider: the rules read only the
 * workout's own steps, so they hold for everyone.
 *
 * The planner does not shop by these tags: it already reads every ride's steps to know
 * exactly how many minutes it gives at each intensity (engine/contribution.ts), which is
 * the same information, finer. The tags are for people.
 */

export type Purpose =
  | 'recovery' | 'endurance' | 'tempo' | 'sweetspot' | 'threshold' | 'vo2' | 'anaerobic' | 'mixed' | 'test'
  | 'strength' | 'mobility';

export type Intensity = 'easy' | 'moderate' | 'hard' | 'very-hard';

/**
 * How a ride fares outdoors on a bike computer, where the rider steers the watts by feel. Every ride has a road version
 * (Build 2, 23 Dec 2026; engine/ranges), so this only says what kind: 'well': the same steps with the road's wider
 * ranges, or a road version written for it; 'adjustable': steps too alike to tell apart on a road are joined; 'indoor':
 * fast on/off work or drills that have no honest road version, though the rider may still send one.
 */
export type OutdoorRating = 'well' | 'adjustable' | 'indoor';

export interface WorkoutTags {
  purpose: Purpose;
  minutes: number;
  intensity: Intensity;
  /** Rides only. */
  outdoor?: OutdoorRating;
  /** A ride's place in a progression family (Part C): the family and its rung, 1 the easiest. */
  series?: { id: string; rung: number };
}

/**
 * The groups of different rides whose levels follow what a coach would call harder to finish, not how much work a ride
 * adds up to (the owner, 24 Dec 2026): longer efforts without a break and more minutes of effort come later, so that forty
 * minutes without a rest is above the same forty in two halves (library/batch2.test holds the rule). The levels of every
 * other group rise with planned load.
 */
export const BY_HARDNESS = new Set(['sweetspot-hr', 'threshold-long', 'threshold-short', 'durability']);

/** The tags a workout carries as data. A ride's hardness is left out unless the ride states it (see tagsOf). */
export type StoredTags = Omit<WorkoutTags, 'intensity'> & { intensity?: Intensity };

export const PURPOSE_LABEL: Record<Purpose, string> = {
  recovery: 'Recovery', endurance: 'Endurance', tempo: 'Tempo', sweetspot: 'Sweet spot', threshold: 'Threshold',
  vo2: 'VO2max', anaerobic: 'Anaerobic and sprints', mixed: 'Race and group rides', test: 'Test',
  strength: 'Strength', mobility: 'Mobility',
};
/**
 * The zone whose color a ride's label takes (24 Dec 2026): one for each purpose, so the same label is the same color on
 * every ride. Until then it took the zone the ride spent longest in, and "Threshold" could be blue on one card and orange on the next.
 */
const PURPOSE_ZONE: Record<Purpose, number> = { recovery: 1, endurance: 2, tempo: 3, sweetspot: 3, threshold: 4, vo2: 5, anaerobic: 6, mixed: 5, test: 4, strength: 1, mobility: 1 };
export const purposeColor = (p: Purpose): string => `var(--z${PURPOSE_ZONE[p]})`;
export const familyColor = (f: Workout['family']): string => purposeColor(RIDE_PURPOSE[f]);
export const INTENSITY_LABEL: Record<Intensity, string> = { easy: 'Easy', moderate: 'Moderate', hard: 'Hard', 'very-hard': 'Very hard' };
export const OUTDOOR_LABEL: Record<OutdoorRating, string> = { well: 'Rides well outdoors', adjustable: 'Some steps joined on the road', indoor: 'Indoors only' };

/**
 * The few rides the rules can't judge from their steps alone. A ride written from now on
 * states its tags itself instead.
 */
const OVERRIDES: Record<string, Partial<WorkoutTags>> = {
  // Single-leg pedalling on an open road is unsafe, whatever the steps look like.
  'in-spinups': { outdoor: 'indoor' },
  // Group rides and their simulations: mixed efforts by design, not one purpose.
  'in-race-sim': { purpose: 'mixed' },
  'trail-group-150': { purpose: 'mixed', outdoor: 'well' },
  // Tests are ridden "as hard as you can hold evenly": the target is a guide, and outdoors is where many riders test.
  'lib-20min': { outdoor: 'well' },
  'lib-lthr-30': { outdoor: 'well' },
  'trail-20min-test': { outdoor: 'well' },
};

/**
 * A ride's purpose is what it trains (12 Nov 2026, brief B1: one way of describing a ride, not two): its main work, which
 * is the hardest system that counts in its steps unless that is only pushes inside longer work (library/trains, mainOf),
 * sprints filed with anaerobic. A ride where nothing counts keeps
 * its family's purpose (recovery, or easy riding), and so does an easy-day ride whose only work is a few short
 * sprints: they keep the top end awake but do not make it a hard ride. Tests are tests.
 */
function purposeOf(w: Workout): Purpose {
  if (w.family === 'test') return 'test';
  const t = trainsOf(w);
  const top = t.main;
  const easyFamily = w.family === 'endurance' || w.family === 'recovery';
  if (!top || (easyFamily && top === 'sprint')) return RIDE_PURPOSE[w.family];
  return top === 'sprint' || top === 'anaerobic' ? 'anaerobic' : top;
}

const RIDE_PURPOSE: Record<Workout['family'], Purpose> = {
  recovery: 'recovery', endurance: 'endurance', tempo: 'tempo', sweetspot: 'sweetspot',
  threshold: 'threshold', vo2max: 'vo2', anaerobic: 'anaerobic', test: 'test',
};
/** The least a purpose can be, whatever its average says (a VO2max ride with long rests still asks a lot). */
const PURPOSE_FLOOR: Record<Purpose, Intensity> = {
  recovery: 'easy', endurance: 'easy', tempo: 'moderate', sweetspot: 'hard', threshold: 'hard', vo2: 'very-hard',
  anaerobic: 'very-hard', mixed: 'hard', test: 'very-hard', strength: 'moderate', mobility: 'easy',
};
const LEVELS: Intensity[] = ['easy', 'moderate', 'hard', 'very-hard'];
const atLeast = (a: Intensity, b: Intensity): Intensity => (LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b);

/** Effort above endurance: where a target has to be held. */
const WORK = 0.75;

function flatSteps(w: Workout): WorkoutStep[] {
  const out: WorkoutStep[] = [];
  for (const b of w.blocks) {
    if (b.kind === 'step') out.push(b);
    else for (let i = 0; i < b.times; i++) out.push(...b.steps);
  }
  return out;
}

/** The outdoor rule, from the road version's own steps: indoors only for fast on/off work or changes too quick to follow; otherwise by whether the road joins any steps. */
export function outdoorRating(w: Workout): OutdoorRating {
  if (w.trainerOnly) return 'indoor';
  const s = flatSteps(rideVersion(w, 'outdoor'));
  const work = (x: WorkoutStep) => middleOf(x) > WORK;
  // Fast on/off: four or more on/off pairs in a row, every step under a minute, with work among them (30/30s, 40/20s).
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    run = s[i].seconds < 60 ? run + 1 : 0;
    if (run >= 8 && s.slice(i - 7, i + 1).some(work)) return 'indoor';
  }
  // Too busy to follow on a road: more than eight changes of target inside any ten minutes of hard riding (a criterium simulation).
  let t = 0;
  const starts = s.map((x) => { const at = t; t += x.seconds; return at; });
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && starts[j + 1] < starts[i] + 600) j++;
    if (j - i > 8 && s.slice(i, j + 1).some(work)) return 'indoor';
  }
  return w.road || sameStepsOnRoad(w) ? 'well' : 'adjustable';
}

/** The least easy riding after a sprint for it to be a full rest, seconds (the ride design guide: two minutes or more). */
const FULL_REST_S = 120;
/**
 * The least hardness of a ride filed as sprints (the owner, 24 Dec 2026). A minute or two of sprinting in all, each sprint
 * with a full rest after it, does not make a hard day: such a ride is Moderate, or what the rest of its work or its
 * planned load says. One with other work above threshold, or with sprints that run into each other, is Very hard as before.
 */
function sprintFloor(w: Workout): Intensity | undefined {
  const { counted, main } = trainsOf(w), s = flatSteps(w);
  if (main !== 'sprint' || counted.some((x) => x === 'anaerobic' || x === 'vo2')) return undefined;
  if (s.some((x, i) => bandOf(x) === 'sprint' && !(s[i + 1] && isEasy(s[i + 1]) && s[i + 1].seconds >= FULL_REST_S))) return undefined;
  return counted.slice(1).reduce<Intensity>((a, x) => (x === 'sprint' ? a : atLeast(a, PURPOSE_FLOOR[x])), 'moderate');
}

function rideIntensity(w: Workout, purpose: Purpose): Intensity {
  const planned = workoutStats(w.blocks).intensityFactor, [moderate, hard, veryHard] = fixedNumbers().intensity.labels;
  const byPlan: Intensity = planned >= veryHard ? 'very-hard' : planned >= hard ? 'hard' : planned >= moderate ? 'moderate' : 'easy';
  return atLeast(byPlan, (purpose === 'anaerobic' && sprintFloor(w)) || PURPOSE_FLOOR[purpose]);
}

function compute(w: Workout, given: Partial<WorkoutTags> = {}): StoredTags {
  if (w.kind === 'ride') {
    const o = { ...(OVERRIDES[w.id] ?? {}), ...given };
    const purpose = o.purpose ?? purposeOf(w);
    return {
      purpose,
      minutes: Math.round(workoutSeconds(w.blocks) / 60),
      ...(o.intensity ? { intensity: o.intensity } : {}),
      outdoor: o.outdoor ?? outdoorRating(w),
      ...(o.series ? { series: o.series } : {}),
    };
  }
  const minutes = Math.round(w.walk?.minutes ?? w.minutes ?? 0);
  if (w.kind === 'strength') {
    const e = w.effort ?? 6;
    return { purpose: 'strength', minutes, intensity: e >= 8 ? 'very-hard' : e >= 7 ? 'hard' : e >= 5 ? 'moderate' : 'easy' };
  }
  if (w.kind === 'walk') {
    const recovery = (w.walk?.zoneHigh ?? 3) <= 2 || /recovery|stroll/i.test(w.name);
    const loaded = (w.walk?.packKg ?? 0) >= 9 || /hill|incline|ruck/i.test(w.name);
    return { purpose: recovery ? 'recovery' : 'endurance', minutes, intensity: loaded ? 'moderate' : 'easy' };
  }
  if (w.kind === 'run') {
    const bands = (w.run?.steps ?? []).flatMap((s) => [s.band, s.recoverBand]);
    if (bands.includes('hard')) return { purpose: 'vo2', minutes, intensity: 'very-hard' };
    if (bands.includes('tempo')) return { purpose: 'tempo', minutes, intensity: 'hard' };
    const walky = (w.run?.steps ?? []).every((s) => s.band === 'walk' || s.band === 'easy' || !s.band);
    return { purpose: 'endurance', minutes, intensity: minutes >= 60 || !walky ? 'moderate' : 'easy' };
  }
  return { purpose: 'mobility', minutes, intensity: 'easy' };
}

/**
 * How hard a ride is depends on the family of metrics that leads (Build 1, Stage 2), so it is not kept with a ride's
 * other tags: it is worked out when asked for, and kept for each family. A ride that states its own keeps that.
 */
const withHardness = (w: Workout, t: StoredTags): WorkoutTags => ({ ...t, intensity: t.intensity ?? rideIntensity(w, t.purpose) });
const cache = new Map<string, WorkoutTags>();
/** A workout's tags: its own when it carries them, otherwise worked out from its content (and kept for Library workouts). */
export function tagsOf(w: Workout): WorkoutTags {
  // A copy (on the calendar, or edited into the rider's own) may have changed since it was tagged: work it out again.
  if (w.source !== 'library' || w.libraryId) return withHardness(w, compute(w));
  const key = `${family()}|${w.kind}|${w.id}`;
  let t = cache.get(key);
  if (!t) cache.set(key, t = withHardness(w, w.tags ?? compute(w)));
  return t;
}

/**
 * The workout with its tags set as data (the Library's own workouts are assembled through this). `given`
 * is what a new workout states about itself (its purpose when the steps can't say, its family and rung);
 * the rest is worked out from its content.
 */
export function withTags(w: Workout, given?: Partial<WorkoutTags>): Workout {
  return w.tags && !given ? w : { ...w, tags: compute(w, given) };
}
