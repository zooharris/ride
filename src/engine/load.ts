import type { DayLoad, Fitness, Ride } from './types';
import { FAMILIES, FIXED, holdsBoth, inFamily, intensityFamily, intensityLine, knownRatio, loadsOf, rideLoad, ridePowerIntensity, type MetricFamily } from './metrics';
import { hrToPowerFraction, type Ladders } from './zones';
import { loadOf } from './ridePower';

/** The rules activities are scored by, as one word: when it changes, each device scores its activities again once. b: runs became their own kind (were "other"). */
export const SCORING_RULES = '2026-10-21b';

/**
 * Training Stress Score from power: (seconds × NP × IF) / (FTP × 3600) × 100,
 * which simplifies to seconds × IF² / 36.
 */
export function powerTss(seconds: number, normalizedPower: number, ftp: number): number {
  return Math.round(loadOf(seconds, normalizedPower, ftp) ?? 0);
}

/**
 * Heart-rate TSS for activities without power: the power formula with the
 * intensity taken from average heart rate, mapped zone by zone onto the power
 * scale (88% of threshold heart rate is a zone 2 ride, so it costs what 72% of
 * FTP costs, not what 88% would). Heart rate lags the legs, so this under-reads
 * very short hard efforts, which is why those are power-only.
 */
export function hrTss(seconds: number, averageHr: number, lthr: number, ladders?: Ladders): number {
  if (!lthr || !averageHr || !seconds) return 0;
  const IF = hrIntensity(averageHr, lthr, ladders);
  return Math.round((seconds * IF * IF) / 36);
}

/** The power-equivalent intensity of an average heart rate (a fraction of FTP). */
export function hrIntensity(averageHr: number, lthr: number, ladders?: Ladders): number {
  return hrToPowerFraction(averageHr / lthr, ladders?.hr, ladders?.power);
}

/**
 * The intensity of a ride as a fraction of FTP: from power when there is some (in the family that leads), else the
 * heart-rate equivalent, else unknown.
 */
export function rideIntensity(r: Partial<Ride>, lthr: number, ladders?: Ladders): number | undefined {
  const power = ridePowerIntensity(r);
  if (power != null) return power;
  if (r.averageHr && lthr) return hrIntensity(r.averageHr, lthr, ladders);
  return undefined;
}

/**
 * Whether a ride's intensity reaches one of the fixed lines ('hard', 'ftpCurrent'). Intensity from heart rate is on the
 * conventional scale in both families, as its load is, so it is held against the conventional line. `ratio`: the
 * rider's own rate between the families (ridingRatio), which sets their line in Effective Intensity.
 */
export function reachesIntensity(r: Partial<Ride>, line: 'hard' | 'ftpCurrent', lthr = 0, ladders?: Ladders, ratio?: number): boolean {
  const power = ridePowerIntensity(r);
  if (power != null) return power >= intensityLine(intensityFamily(r), line, ratio);
  return !!r.averageHr && !!lthr && hrIntensity(r.averageHr, lthr, ladders) >= FIXED.conventional.intensity[line];
}

/**
 * The rider's own rate between Effective and conventional load, over their rides with power: the fitness each gives, one
 * over the other. Activities with one load for both say nothing about how evenly the rider rides, so they are left out.
 * Undefined with too little to go on (the rule in engine/metrics knownRatio).
 */
export function ridingRatio(rides: Ride[], on: string): number | undefined {
  const own = rides.filter((r) => r.sport === 'ride' && !r.notTraining && r.date <= on && holdsBoth(r));
  const from = historyStart(own.map((r) => r.date), on), recent = addDays(on, -41);
  const [effective, conventional] = FAMILIES.map((f) => inFamily(f, () => fitnessSeries(loadsOf(own), from, on).pop()?.ctl ?? 0));
  return knownRatio({ effective, conventional, days: new Set(own.filter((r) => r.date >= recent && (rideLoad(r) ?? 0) > 0).map((r) => r.date)).size });
}

/**
 * A ride with neither power nor heart rate still cost something. About the
 * load of an easy endurance hour (45 an hour; 31 in Effective Load), marked as an estimate by the
 * caller. Only the duration speaks, so nothing finer is pretended.
 */
export function estimatedRideTss(seconds: number, f: MetricFamily = 'conventional'): number {
  return Math.round((seconds / 3600) * FIXED[f].load.rideNoSensor);
}

/**
 * A "ride" averaging over 16 m/s (about 36 mph) with no power is a car, a
 * train, or a watch left recording; it must not count as training.
 */
export function looksLikeADrive(r: Pick<Ride, 'type' | 'averageSpeedMs' | 'normalizedPower' | 'sport'>): boolean {
  return r.sport === 'ride' && !/Virtual/.test(r.type ?? '') && !r.normalizedPower && (r.averageSpeedMs ?? 0) > 16;
}

/** Load for a strength session from duration and RPE (1..10). */
export function strengthTss(seconds: number, rpe: number): number {
  // An hour at RPE 7 ≈ 50 TSS-equivalent; scales with RPE².
  return Math.round((seconds / 3600) * (rpe * rpe) * (50 / 49));
}

/** Pick the right TSS for a ride given the profile numbers in force that day. */
export function rideTss(ride: Pick<Ride, 'seconds' | 'normalizedPower' | 'averageHr' | 'ftpAtRide'>, ftp: number, lthr: number, ladders?: Ladders): number {
  if (ride.normalizedPower) return powerTss(ride.seconds, ride.normalizedPower, ride.ftpAtRide || ftp);
  if (ride.averageHr) return hrTss(ride.seconds, ride.averageHr, lthr, ladders);
  return 0;
}

/**
 * The first days of a record (24 Dec 2026). Fitness is an average of six weeks and starts from nothing on the first day on
 * record, so for these days it rises however steady the riding was, and form stands far below it: the figures are still
 * filling in, and nothing is said of the training from them.
 */
export const FILLING_DAYS = 42;
/** Whether a day is among them. */
export const fillingIn = (day: string, begins: string): boolean => (Date.parse(day) - Date.parse(begins)) / 864e5 < FILLING_DAYS;

/**
 * The performance-management model. Fitness (CTL) is a 42-day exponentially
 * weighted average of daily load; fatigue (ATL) a 7-day one; form (TSB) is
 * fitness minus fatigue, of the same day, so the three numbers shown together
 * always add up (the classic convention takes yesterday's, which reads as a
 * sum that is one day off). Days with no training count as 0.
 */
export function fitnessSeries(loads: DayLoad[], from: string, to: string, start = { ctl: 0, atl: 0 }): Fitness[] {
  const byDate = new Map<string, number>();
  for (const l of loads) byDate.set(l.date, (byDate.get(l.date) ?? 0) + l.tss);
  const out: Fitness[] = [];
  let ctl = start.ctl;
  let atl = start.atl;
  for (const date of eachDay(from, to)) {
    const tss = byDate.get(date) ?? 0;
    ctl = ctl + (tss - ctl) / 42;
    atl = atl + (tss - atl) / 7;
    out.push({ date, ctl: round1(ctl), atl: round1(atl), tsb: round1(ctl - atl) });
  }
  return out;
}

/**
 * Fitness, fatigue and form carried forward from today over sessions still to do: the one projection, used by the plan
 * before it is placed, the calendar's dashed lines and Insights (24 Dec 2026; they each had their own, and disagreed).
 * `now` already holds whatever was done today, so today's sessions still to do are added to it and the days are stepped
 * from tomorrow. The first point is today with those sessions done.
 */
export function carryForward(now: Pick<Fitness, 'date' | 'ctl' | 'atl'>, toDo: DayLoad[], to: string): Fitness[] {
  const today = toDo.filter((l) => l.date === now.date).reduce((t, l) => t + l.tss, 0);
  const start = { ctl: now.ctl + today / 42, atl: now.atl + today / 7 };
  const first = { date: now.date, ctl: round1(start.ctl), atl: round1(start.atl), tsb: round1(start.ctl - start.atl) };
  return to <= now.date ? [first] : [first, ...fitnessSeries(toDo.filter((l) => l.date > now.date), addDays(now.date, 1), to, start)];
}

export function* eachDay(from: string, to: string): Generator<string> {
  const d = new Date(from + 'T00:00:00');
  const end = new Date(to + 'T00:00:00');
  while (d <= end) {
    yield isoDate(d);
    d.setDate(d.getDate() + 1);
  }
}

export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/**
 * Where a fitness series should start: the rider's earliest activity, however long ago, and never less than 120
 * days back (fitness needs about that long to settle from zero). Every screen starts from the same day, so the
 * fitness number agrees everywhere. Until 30 Nov 2026 this stopped two years back, which cut the fitness line
 * short on a longer history for no reason the rider could see.
 */
export function historyStart(dates: string[], to: string): string {
  let earliest = addDays(to, -120);
  for (const d of dates) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < earliest) earliest = d;
  return earliest;
}

/** A run of recorded days counts as the record once it holds this many days; a break longer than RECORD_GAP ends a run. */
export const RECORD_DAYS = 30;
export const RECORD_GAP = 60;

/**
 * Where a rider's record begins, for "All". It is not simply the earliest day anything was recorded: a few stray
 * days long before (step counts from an old watch, one weighing) would stretch every chart over years of nothing
 * and squash the real history into its last sliver (30 Nov 2026: six step counts from January 2015 and three from
 * January 2024 did exactly that to a record that begins in April 2024).
 *
 * The recorded days are read as runs, a run ending at any break longer than RECORD_GAP days. Leading runs of fewer
 * than RECORD_DAYS days are strays and are passed over; the record begins at the first day of the first run that
 * holds RECORD_DAYS days or more. A long break later on does not cut the record, because the run before it was
 * already long enough. A rider with no run that long simply begins at their first day.
 */
export function recordStart(dates: string[], today: string): string {
  const days = [...new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today))].sort();
  if (!days.length) return today;
  const gap = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    if (i === days.length || gap(days[i - 1], days[i]) > RECORD_GAP) {
      if (i - start >= RECORD_DAYS) return days[start];
      start = i;
    }
  }
  return days[0];
}

/**
 * The one start of a rider's history, used by every chart, period and count (30 Nov 2026: the Lab's pages and the
 * large view each worked it out their own way, and disagreed). Every activity is history, however long ago and
 * however alone; mornings (wellness) count from where the record begins, so scattered days long before the first
 * activity are passed over.
 */
export function recordBegins(rideDates: string[], wellnessDates: string[], today: string): string {
  let start = recordStart([...rideDates, ...wellnessDates], today);
  for (const d of rideDates) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < start) start = d;
  return start;
}

/** Mornings dated before the record begins: scattered days no chart shows. */
export function strayDays(rideDates: string[], wellnessDates: string[], today: string): string[] {
  if (!wellnessDates.length) return [];
  const start = recordBegins(rideDates, wellnessDates, today);
  return wellnessDates.filter((d) => d < start);
}

export function today(): string {
  return isoDate(new Date());
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
