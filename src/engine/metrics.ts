import type { DayLoad, Ride, Workout } from './types';
import { workoutStats } from './workout';

/**
 * The one place the app asks which figures lead (Build 1, Stage 1, 22 Dec 2026), and for a ride's figures in them.
 *
 * Every ride holds two families: the conventional one (weighted power, intensity, training load: `normalizedPower`,
 * `intensityFactor`, `tss`) and Antogo's (`effectivePower`, `effectiveIntensity`, `effectiveLoad`). The rider's setting
 * says which leads. Nothing outside the files that work the figures out, keep them or write them to a file reads them
 * from the ride directly: everything else asks here (metrics.test.ts checks the source for it), so changing the
 * setting changes every figure at once and no file is read again.
 *
 * The family is held here, read without waiting, like the threshold histories (engine/thresholdCtx). data/metrics sets
 * it from the setting; until every past ride has its Effective figures it stays conventional, so a half-converted
 * fitness is never shown.
 */
export type MetricFamily = 'effective' | 'conventional';
export const FAMILIES: MetricFamily[] = ['effective', 'conventional'];

let current: MetricFamily = 'conventional';
export const family = (): MetricFamily => current;
export function setFamily(f: MetricFamily): void { current = f; }
/** Work something out in a family whatever the setting. Not for anything that waits. */
export function inFamily<T>(f: MetricFamily, work: () => T): T {
  const was = current;
  current = f;
  try { return work(); } finally { current = was; }
}

/**
 * How a planned ride is scored (Build 1, Stage 2, 22 Dec 2026). 'simulated': ridden second by second through the shared
 * calculation (engine/ridePower), in each family. 'steps': as every plan before was built, the steps' intensities
 * squared and averaged with no smoothing, the same in both families. Only a plan built that way is still checked again
 * with it, so that the change moves none of its sessions; everything the rider sees is simulated.
 */
export type PlannedScoring = 'simulated' | 'steps';
let scoring: PlannedScoring = 'simulated';
export const plannedScoring = (): PlannedScoring => scoring;
/**
 * Which set of Antogo's fixed numbers is in use (23 Dec 2026). 2: each converted at the rate of what it is compared with.
 * 1: the first set, of 22 Dec, whose planning numbers were nearly all converted at the rate of riders' past rides. A plan
 * built on set 1 is still checked again with it, so the correction itself moves none of its sessions. The conventional
 * numbers are the same in both.
 */
export type NumbersSet = 1 | 2;
export const NUMBERS_NOW: NumbersSet = 2;
let numbers: NumbersSet = NUMBERS_NOW;
export const numbersSet = (): NumbersSet => numbers;
/** Work something out with a set of fixed numbers, in the family that leads. Not for anything that waits. */
export function withNumbers<T>(n: NumbersSet, work: () => T): T {
  const was = numbers;
  numbers = n;
  try { return work(); } finally { numbers = was; }
}
/**
 * Whether the rides the Library gained for short days (24 Dec 2026, library/batch3 SHORT_DAYS) are ordinary choices on the
 * days they are for. Yes for every plan built from then on; a plan built before is still checked again without them, so
 * none of its sessions is offered a change because the Library grew.
 */
let shortDays = true;
export const shortDayRides = (): boolean => shortDays;
/**
 * The scale a plan's figures are on: its family, how its rides were scored, its set of fixed numbers (absent: the first),
 * and whether it chooses from the rides added for short days (absent: no).
 */
export interface PlanScale { family: MetricFamily; scoring: PlannedScoring; numbers?: NumbersSet; shortDays?: boolean }
export const scaleNow = (): PlanScale => ({ family: current, scoring, numbers, shortDays });
/** Work something out on a plan's own scale: it is checked again as it was built. Not for anything that waits. */
export function onScale<T>(s: PlanScale, work: () => T): T {
  const was = scoring, wasShort = shortDays;
  scoring = s.scoring; shortDays = !!s.shortDays;
  try { return inFamily(s.family, () => withNumbers(s.numbers ?? 1, work)); } finally { scoring = was; shortDays = wasShort; }
}

/** A ride's Effective Load as a share of its conventional one, for a rider with too little history to know their own. */
export const USUAL_RATIO = 0.72;
/** Effective Power from a ride's two totals, when there is no recording: average × (weighted ÷ average)^this. From the study of 1.3 million rides. */
export const SUMMARY_POWER = 0.338;
export const summaryEffective = (average: number, weighted: number): number => average * (weighted / average) ** SUMMARY_POWER;

type R = Partial<Ride>;
const eff = (): boolean => current === 'effective';
/** A ride with weighted power but nothing to work Effective Power out from keeps its conventional figures in both families. */
const has = (r: R): boolean => r.effectivePower != null;

/** A ride's load in the family that leads. An activity with one load (by heart rate, a walk, strength) has the same in both. */
export const rideLoad = (r: R): number | undefined => (eff() ? r.effectiveLoad ?? r.tss : r.tss);
/** What an activity left out of training load would have counted, in the family that leads. */
export const rideUncounted = (r: R): number | undefined => (eff() ? r.uncountedEffective ?? r.uncountedTss : r.uncountedTss);
/** Weighted power, or Effective Power. */
export const rideWatts = (r: R): number | undefined => (eff() && has(r) ? r.effectivePower : r.normalizedPower);
/** Intensity from power, as a share of the FTP of the day. */
export const ridePowerIntensity = (r: R): number | undefined => (eff() && has(r) ? r.effectiveIntensity : r.intensityFactor);
/** That intensity's own scale: Effective only where the ride has Effective Power. */
export const intensityFamily = (r: R): MetricFamily => (eff() && has(r) ? 'effective' : 'conventional');
const round2 = (x: number) => Math.round(x * 100) / 100;
/**
 * What Steadiness says of a ride, true of the family in use (24 Dec 2026). Effective Power follows power with a delay of a
 * minute, so surges and coasting of some seconds even out in it: a race with sprints to 700 W reads 1.00, as an even ride does.
 */
export const steadinessSays = (): string => (eff()
  ? 'A figure of 1.00 means that the power was even from one minute to the next. Surges and coasting that last only seconds even out within a minute and hardly raise it, so a race or a group ride can read close to 1.00 too. Climbs, intervals and other changes that last for minutes raise it'
  : `A figure of 1.00 means perfectly even power, ${FIXED.conventional.intensity.even.toFixed(2)} or less is a steady ride, and a hilly or surging ride is higher`);
/** The leading power over average power: how uneven the ride was. */
export const rideSteadiness = (r: R): number | undefined => (!eff() ? r.variabilityIndex : has(r) && r.averagePower ? round2(r.effectivePower! / r.averagePower) : undefined);
/** The leading power per heartbeat. Never a conventional one among Effective ones: a trend must not mix the two. */
export const rideWattsPerBeat = (r: R): number | undefined => (!eff() ? r.efficiencyFactor : has(r) && r.averageHr ? round2(r.effectivePower! / r.averageHr) : undefined);
/**
 * Carbohydrate used: one figure whichever metrics lead (24 Dec 2026). A ride used one amount, and the setting, which
 * changes the power family, its intensity and its load, never changes a physical fact. Antogo's estimate is the one
 * from Effective Intensity where the ride has it; the data service's own figure stands as it is.
 */
export const rideCarbs = (r: R): number | undefined => r.effectiveCarbsG ?? r.carbsUsedG;
/** The leading power for comparing rides with each other, or the average where a ride has none; 0 with no power at all. */
export const leadingWatts = (r: R): number => (eff() ? r.effectivePower : r.normalizedPower) || r.averagePower || 0;
/** Whether a ride holds figures of its own in both families, not one load for both. */
export const holdsBoth = (r: R): boolean => has(r);
/** Whether a ride was ridden with power, whichever figures lead. */
export const hasRidePower = (r: R): boolean => !!(r.normalizedPower || r.averagePower);
export const hasWeighted = (r: R): boolean => !!r.normalizedPower;

/** Each activity's day and load, in the family that leads. */
export const loadsOf = (rides: Ride[]): DayLoad[] => rides.map((r) => ({ date: r.date, tss: rideLoad(r) ?? 0 }));

/**
 * A planned session's load in the family that leads: a ride's by simulation (workoutStats, which gives every screen a
 * ride's planned load and intensity), anything else's from its estimate, the same in both families.
 */
export const plannedLoad = (w: Pick<Workout, 'kind' | 'blocks' | 'estimatedTss'>): number => (w.kind === 'ride' ? workoutStats(w.blocks).tss : w.estimatedTss ?? 0);

/** Whether an activity still waits for its Effective figures. */
export function needsEffective(r: Ride): boolean {
  if (r.sport !== 'ride' || r.notTraining) return false;
  return r.normalizedPower ? r.effectiveFrom == null : r.tssBasis === 'estimate' && r.effectiveLoad == null;
}

/**
 * A ride's Effective figures that do not need its recording, laid on it (in place) whenever it is scored: worked out
 * from its two totals where the recording gave none, and its intensity against the FTP it is scored with.
 */
export function fillEffective(r: Ride, ftp: number): void {
  if (r.sport !== 'ride' || !r.normalizedPower) {
    delete r.effectivePower; delete r.effectiveIntensity; delete r.effectiveCarbsG; delete r.effectiveFrom;
    return;
  }
  if (r.effectivePower == null || r.effectiveFrom == null || r.effectiveFrom === 'summary' || r.effectiveFrom === 'load') {
    if (r.averagePower) { r.effectivePower = Math.round(summaryEffective(r.averagePower, r.normalizedPower)); r.effectiveFrom = 'summary'; }
    else { delete r.effectivePower; delete r.effectiveIntensity; r.effectiveFrom = 'load'; }
  }
  if (r.effectivePower != null) { if (ftp > 0) r.effectiveIntensity = round2(r.effectivePower / ftp); else delete r.effectiveIntensity; }
}

/** Give an activity one load, the same in both families (by heart rate, from the rider's effort, a walk). */
export function setOneLoad(r: Ride, load: number): void { r.tss = load; delete r.effectiveLoad; }

/**
 * The rider's own ratio: fitness in Effective figures over fitness in conventional ones, today. The usual one when there
 * is too little history to say (fitness under 10, or under 14 days of training in the last 42).
 */
export const ownRatio = (o: { conventional: number; effective: number; days: number }): number => knownRatio(o) ?? USUAL_RATIO;
/** The same, or undefined with too little history to say. */
export function knownRatio(o: { conventional: number; effective: number; days: number }): number | undefined {
  if (o.conventional < 10 || o.days < 14 || !(o.effective > 0)) return undefined;
  return Math.max(0.5, Math.min(1.1, Math.round((o.effective / o.conventional) * 1000) / 1000));
}

// ---------------------------------------------------------------------------
// The fixed numbers, for each family (approved 21 Dec 2026). Every number the app holds a ride, a week, form or fitness
// against is here and nowhere else. Three were worked out from the Library itself in Stage 2 (its difficulty labels, what
// hard work is assumed to cost a plan) and from riders' own rides (the guide value for steadiness).
//
// There is no single rate between Effective Load and conventional load, so a number is converted at the rate of the thing
// it is COMPARED WITH (corrected 23 Dec 2026; planRates.test.ts holds each to it):
//   - a rider's past rides outdoors: about 73% (form, the least fitness for a goal, a month's load);
//   - the rides a plan is made of: 95% over an ordinary week, 98% for the easy ones, measured from the Library's rides as
//     the planner places them. A plan's budgets, its climb and what more riding in it adds are all met by those;
//   - one rider's own rides: that rider's own rate (intensityLine).

export interface Fixed {
  /** Form: the named bands (one set everywhere) and the lines drawn from them. */
  form: { bottom: number; much: number; down: number; building: number; fresh: number; event: number; top: number;
    /** Points of readiness for each point of form above and below the ordinary band, so the score moves as it always has. */ up: number; fall: number };
  fitness: {
    low: number; leastEvent: number; leastVo2: number; leastEndurance: number; leastFtp: number;
    climbMasters: number; climb: number; climbNoTarget: number; /** Added when recovery looks good, and the most added on the rider's own record. */ climbGood: number; climbOwn: number;
    /** The least a plan climbs in a week. */ climbLeast: number;
    unwise: number; riseFtp: number; riseVo2: number; perEnduranceHour: number; perHour: number; perWeek: number; offLine: number; change: number;
  };
  load: { shades: number[]; leastMonth: number; unplanned: number; same: number; rideNoSensor: number; budgetHour: number; mostHour: number; easyIntensity: number;
    /** What hard work is assumed to cost before the rides are chosen: load a minute of it, and for each hard day's warm-up and cool-down. */ hardMinute: number; hardDay: number };
  intensity: { hard: number; ftpCurrent: number; steady: number; carbCentre: number;
    /** The Library's difficulty labels: planned intensity from which a ride is moderate, hard and very hard. */ labels: [number, number, number];
    /** Steadiness (the leading power over average power) up to which a ride is called steady. */ even: number;
    event: Record<'multi-day' | 'century' | 'other' | 'gran-fondo' | 'group-ride' | 'climbing' | 'time-trial', number>; /** A long ride held comfortably (an endurance goal). */ endurance: number };
}

export const FIXED: Record<MetricFamily, Fixed> = {
  conventional: {
    form: { bottom: -60, much: -30, down: -20, building: -10, fresh: 5, event: 20, top: 25, up: 3, fall: 2 },
    fitness: { low: 30, leastEvent: 35, leastVo2: 40, leastEndurance: 40, leastFtp: 45, climbMasters: 4, climb: 6, climbNoTarget: 2.5, climbGood: 1, climbOwn: 2, climbLeast: 1,
      unwise: 5, riseFtp: 5, riseVo2: 6, perEnduranceHour: 11, perHour: 4, perWeek: 2.5, offLine: 3, change: 1 },
    load: { shades: [1, 40, 80, 130, 200], leastMonth: 100, unplanned: 120, same: 8, rideNoSensor: 45, budgetHour: 55, mostHour: 62, easyIntensity: 0.65, hardMinute: 1.4, hardDay: 22 },
    intensity: { hard: 0.85, ftpCurrent: 0.9, steady: 0.78, carbCentre: 0.5, labels: [0.73, 0.84, 0.92], even: 1.05, endurance: 0.68,
      event: { 'multi-day': 0.68, century: 0.7, other: 0.75, 'gran-fondo': 0.78, 'group-ride': 0.8, climbing: 0.82, 'time-trial': 0.95 } },
  },
  effective: {
    form: { bottom: -42, much: -21, down: -14, building: -7, fresh: 3, event: 14, top: 18, up: 3 / 0.71, fall: 2 / 0.71 },
    fitness: { low: 22, leastEvent: 25, leastVo2: 29, leastEndurance: 29, leastFtp: 32, 
      // How fast a plan climbs, and the rise it aims for: made by the load of the plan's own ordinary weeks. Conventional × 0.95.
      climbMasters: 3.8, climb: 5.7, climbNoTarget: 2.4, climbGood: 0.95, climbOwn: 1.9, climbLeast: 0.95, riseFtp: 4.8, riseVo2: 5.7,
      // What one more hour or week of the plan would add, and how far from the plan's own line counts as off it. Conventional × 0.95.
      perHour: 3.8, perWeek: 2.4, offLine: 2.9,
      // Not converted yet at the rate of a long ride as really ridden: known to be wrong, to be measured from real rides first.
      perEnduranceHour: 8,
      unwise: 3.6, change: 0.7 },
    load: { shades: [1, 30, 60, 95, 140], leastMonth: 75, unplanned: 90, same: 6, rideNoSensor: 31,
      // Load an hour of the plan's own weeks: conventional × 0.95, the rate of the rides that fill an ordinary week.
      budgetHour: 52, mostHour: 59,
      // The intensity easy riding is planned at: the Library's endurance rides keep 98% of their load, so conventional × √0.98.
      easyIntensity: 0.645,
      // What the Library's hard rides cost (planned.test.ts).
      hardMinute: 1.22, hardDay: 19.5 },
    intensity: {
      // Lines a past ride is held against. These two are for a rider with too little history to know their own rate; otherwise intensityLine.
      hard: 0.75, ftpCurrent: 0.8,
      steady: 0.67, carbCentre: 0.4, labels: [0.7, 0.79, 0.87], even: 1.01, endurance: 0.57,
      // The events' figures (and endurance above): not converted yet at the rate of each event as really ridden. Known to be wrong, to be measured first.
      // Each event's own rate, measured on real rides (23 Dec 2026): Effective Load as a share of Training load is 76% for long
      // continuous rides, 70% for group rides and races, 99% for time-trial efforts; a climbing event is put at 90%, between a
      // steady climb (98%) and a surging ride. Effective Intensity is the conventional figure times the square root of that share.
      event: { 'multi-day': 0.59, century: 0.61, other: 0.64, 'gran-fondo': 0.67, 'group-ride': 0.67, climbing: 0.78, 'time-trial': 0.95 } },
  },
};
/** The first set of Antogo's numbers (22 Dec 2026), kept only to check again the plans that were built on it. Never edit. */
const FIRST: Fixed = {
  ...FIXED.effective,
  fitness: { ...FIXED.effective.fitness, climbMasters: 2.9, climb: 4.3, climbNoTarget: 1.8, climbGood: 0.7, climbOwn: 1.4, climbLeast: 0.7, riseFtp: 3.6, riseVo2: 4.3, perHour: 2.9, perWeek: 1.8, offLine: 2.2 },
  load: { ...FIXED.effective.load, budgetHour: 40, mostHour: 46, easyIntensity: 0.54 },
};
/** A plan scored the way plans were before Stage 2 keeps the cost of hard work it was built with, in either family. */
const inSteps = (f: Fixed): Fixed => ({ ...f, load: { ...f.load, hardMinute: 1.25, hardDay: 20 } });
const SETS: Record<NumbersSet, Record<PlannedScoring, Record<MetricFamily, Fixed>>> = {
  1: { simulated: { ...FIXED, effective: FIRST }, steps: { conventional: inSteps(FIXED.conventional), effective: inSteps(FIRST) } },
  2: { simulated: FIXED, steps: { conventional: inSteps(FIXED.conventional), effective: inSteps(FIXED.effective) } },
};
/** The fixed numbers of the family that leads. */
export const fixedNumbers = (): Fixed => SETS[numbers][scoring][current];

/**
 * The intensity from which a past ride was hard, or shows that FTP is current, on a ride's own scale. In Effective
 * Intensity it is the conventional line at the rider's own rate between the two (load follows intensity squared), so a
 * steady rider's line stays near the conventional one and an uneven rider's comes down as far as their rides do.
 * `ratio`: that rate over their rides with power (engine/load ridingRatio); without it, the usual rider's line.
 */
export function intensityLine(scale: MetricFamily, line: 'hard' | 'ftpCurrent', ratio?: number): number {
  if (scale === 'conventional' || ratio == null || numbers === 1) return FIXED[scale].intensity[line];
  return round2(FIXED.conventional.intensity[line] * Math.sqrt(ratio));
}

// ---------------------------------------------------------------------------
// The words on screen (Build 1, Stage 2). Full names on an activity's page and in Help; in tight places the family that
// leads is simply "load" and "Intensity", and on an iPhone its power is "Eff. Power".

export interface MetricNames {
  power: string; intensity: string; load: string;
  /** Where the full names do not fit. */ powerShort: string; intensityShort: string;
  /** After a number of watts: "176 W effective". */ watts: string;
}
export const NAMES: Record<MetricFamily, MetricNames> = {
  effective: { power: 'Effective Power', intensity: 'Effective Intensity', load: 'Effective Load', powerShort: 'Eff. Power', intensityShort: 'Eff. Intensity', watts: 'effective' },
  conventional: { power: 'Weighted power', intensity: 'Intensity', load: 'Training load', powerShort: 'Weighted', intensityShort: 'Intensity', watts: 'weighted' },
};
/** The names of the family that leads. */
export const metricNames = (): MetricNames => NAMES[current];
/** A name in the middle of a sentence: Antogo's own keep their capitals, the conventional ones do not. */
export const midSentence = (name: string): string => (/^(Effective|Eff\.|FTP|STC)/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));
/** A planned ride's load and intensity in full: "Effective Load 62 · Effective Intensity 0.81". For anywhere with room. */
export const fullFigures = (s: { tss: number; intensityFactor: number }): string => `${metricNames().load} ${s.tss} · ${metricNames().intensity} ${s.intensityFactor.toFixed(2)}`;
/** The word after a ride's watts, for the figure rideWatts gives. */
export const rideWattsWord = (r: R): string => NAMES[intensityFamily(r)].watts;
