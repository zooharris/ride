import { fixedNumbers, loadsOf } from '../engine/metrics';
import type { DayLoad, Fitness, PlannedWorkout, Profile, Ride, Wellness } from '../engine/types';
import { addDays, fitnessSeries, historyStart, isoDate, today } from '../engine/load';
import { BASELINE_DAYS, earlyReadiness, readiness, type Readiness, type ReadinessInput } from '../engine/readiness';
import { miles } from '../engine/units';

/** Fitness series from stored activities, from the start of the history (see historyStart) to today. */
export function fitnessFromRides(rides: Ride[], to = today()): Fitness[] {
  const from = historyStart(rides.map((r) => r.date), to);
  const loads = loadsOf(rides.filter((r) => r.date >= from));
  return fitnessSeries(loads, from, to);
}

export function fitnessOn(series: Fitness[], date: string): Fitness | undefined {
  return series.find((f) => f.date === date) ?? series[series.length - 1];
}

/**
 * Readiness for a day (today by default) from the trusted wellness, the fitness series and the
 * activities: the day's morning against the 28 mornings before it, yesterday's morning for the
 * two-low-days rule, and how the last week's load compares with the last four weeks'. Never
 * stored: any day can be worked out again, always on the current calibration.
 */
export function readinessToday(wellness: Wellness[], fitness: Fitness | undefined, date = today(), loads?: DayLoad[]): Readiness {
  return readinessOn(date, byDate(wellness), fitness?.tsb ?? 0, loads);
}

const baselineFor = (map: Map<string, Wellness>, date: string): Wellness[] => {
  const out: Wellness[] = [];
  for (let i = 1; i <= BASELINE_DAYS; i++) { const w = map.get(addDays(date, -i)); if (w) out.push(w); }
  return out;
};
const byDate = (wellness: Wellness[]) => new Map(wellness.map((w) => [w.date, w]));

/** Average daily load over the 7 days to `date` against the 28 days to it; undefined without enough training to compare. */
export function loadRatio(loads: DayLoad[] | undefined, date: string): number | undefined {
  if (!loads?.length) return undefined;
  const from28 = addDays(date, -27), from7 = addDays(date, -6);
  let s28 = 0, s7 = 0;
  for (const l of loads) {
    if (l.date < from28 || l.date > date) continue;
    s28 += l.tss;
    if (l.date >= from7) s7 += l.tss;
  }
  return s28 >= fixedNumbers().load.leastMonth ? (s7 / 7) / (s28 / 28) : undefined;
}

function readinessOn(date: string, map: Map<string, Wellness>, tsb: number, loads?: DayLoad[]): Readiness {
  const y = addDays(date, -1);
  return readiness(map.get(date), baselineFor(map, date), tsb, { yesterday: map.get(y), yesterdayBaseline: baselineFor(map, y), loadRatio: loadRatio(loads, date), trainingDays: loads ? new Set(loads.filter((l) => l.tss > 0 && l.date <= date).map((l) => l.date)).size : undefined });
}

/**
 * Readiness for every day from `from` to `to` (Progress's chart), on the current calibration.
 * A day is left out until it has a normal to compare with (at least a week of HRV or sleep
 * before it) and a morning of its own. A rider with no overnight readings at all has the readiness their training gives.
 */
export function readinessSeries(wellness: Wellness[], series: Fitness[], loads: DayLoad[], from: string, to: string): Array<{ date: string; score: number; band: Readiness['band'] }> {
  const map = byDate(wellness);
  const tsbOn = new Map(series.map((f) => [f.date, f.tsb]));
  const out: Array<{ date: string; score: number; band: Readiness['band'] }> = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!map.has(d)) continue;
    const r = readinessOn(d, map, tsbOn.get(d) ?? 0, loads);
    if (r.drivers.some((x) => x.normal != null) && !r.formOnly) out.push({ date: d, score: r.score, band: r.band });
  }
  // A rider who has no overnight readings at all has a readiness from their training alone, which Today shows and which
  // is worked out alike every day (24 Dec 2026). With readings on some days, a day without them is left out as before:
  // beside the others it would be a different sum.
  return out.length || wellness.some((w) => w.hrv || w.sleepSeconds || w.restingHr || w.avgSleepingHr || w.sleepScore) ? out : fromTraining(series, loads, from, to);
}
function fromTraining(series: Fitness[], loads: DayLoad[], from: string, to: string): Array<{ date: string; score: number; band: Readiness['band'] }> {
  const out: Array<{ date: string; score: number; band: Readiness['band'] }> = [], days = [...loads].sort((a, b) => a.date.localeCompare(b.date)), trained = new Set<string>();
  // The month of loads each day looks back on moves along with it, so years of days are gone through once.
  let next = 0, old = 0;
  for (const f of series) {
    if (f.date > to) break;
    for (; next < days.length && days[next].date <= f.date; next++) if (days[next].tss > 0) trained.add(days[next].date);
    while (old < next && days[old].date < addDays(f.date, -27)) old++;
    if (f.date < from) continue;
    const r = readiness(undefined, [], f.tsb, { loadRatio: loadRatio(days.slice(old, next), f.date), trainingDays: trained.size });
    if (r.known) out.push({ date: f.date, score: r.score, band: r.band });
  }
  return out;
}

/** The rider's first day of the week (0 Sunday, 1 Monday), set from the profile when it loads. */
let FIRST_DAY: 0 | 1 = 1;
export function setFirstDay(d: 0 | 1): void { FIRST_DAY = d; }
export function firstDay(): 0 | 1 { return FIRST_DAY; }
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Weekday numbers (JS style, 0 = Sunday) in the rider's display order. */
export function dayOrder(): number[] { return [0, 1, 2, 3, 4, 5, 6].map((i) => (i + FIRST_DAY) % 7); }

export function weekStart(date: string, first: number = FIRST_DAY): string {
  const d = new Date(date + 'T00:00:00');
  const diff = (d.getDay() - first + 7) % 7;
  return addDays(date, -diff);
}

export function plannedOn(planned: PlannedWorkout[], date: string, kindOf?: (workoutId: string) => string): PlannedWorkout[] {
  const order: Record<string, number> = { ride: 0, walk: 1, strength: 2, mobility: 3, other: 4 };
  const list = planned.filter((p) => p.date === date);
  return kindOf ? list.sort((a, b) => (order[kindOf(a.workoutId)] ?? 0) - (order[kindOf(b.workoutId)] ?? 0)) : list;
}

export function missedThisWeek(planned: PlannedWorkout[], date = today()): number {
  const ws = weekStart(date);
  return planned.filter((p) => p.date >= ws && p.date < date && p.status === 'missed').length;
}

/** "Jul ’26": with its mark, so that it is never read as the 26th of July. */
export const monthYear = (d: string): string => `${fmtDate(d, { month: 'short' })} ’${d.slice(2, 4)}`;

export function fmtDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }): string {
  return new Date(date + 'T00:00:00').toLocaleDateString(undefined, opts);
}

/** A day in short, the device's way ("Thu, Nov 12" / "Thu 12 Nov"): for the small "planned for" lines. */
export function shortDay(date: string): string {
  return fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function distance(m: number | undefined, profile: Profile): string {
  if (!m) return '';
  return miles(profile) ? `${(m / 1609.344).toFixed(1)} mi` : `${(m / 1000).toFixed(1)} km`;
}

export function elevation(m: number | undefined, profile: Profile): string {
  if (!m) return '';
  return miles(profile) ? `${Math.round(m * 3.281)} ft` : `${Math.round(m)} m`;
}


/**
 * The days offered as one-tap moves for a session on `current`: today, tomorrow
 * and the days after, `n` in all, leaving out the day it is already on.
 */
export function quickMoveDays(current: string, n = 6, from = today()): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < n && i < n + 1; i++) { const d = addDays(from, i); if (d !== current) out.push(d); }
  return out;
}

/** A short label for a one-tap move: Today, Tomorrow, then "Thu 22". */
export function quickMoveLabel(date: string, from = today()): string {
  if (date === from) return 'Today';
  if (date === addDays(from, 1)) return 'Tomorrow';
  return `${DAY_SHORT[new Date(date + 'T00:00:00').getDay()]} ${Number(date.slice(8))}`;
}

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * When this device last pulled from Intervals.icu, in words for Today's header:
 * "10:47" today, "yesterday 18:02", "Thu 21 Oct" when older. Undefined when never.
 */
export function whenText(iso: string | undefined, now: Date): string | undefined {
  if (!iso) return undefined;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return undefined;
  const day = isoDate(t), todayIso = isoDate(now);
  if (day === todayIso) return clock(t);
  if (day === addDays(todayIso, -1)) return `yesterday ${clock(t)}`;
  return `${WEEKDAY[t.getDay()]} ${t.getDate()} ${MONTH[t.getMonth()]}`;
}

/** The line under Today's Sync button, and whether to show it in the error colour. */
export function syncLine(s: { last?: string; errorAt?: string; running: boolean }, now: Date): { text: string; failed: boolean } {
  if (s.running) return { text: 'Syncing…', failed: false };
  const when = whenText(s.last, now);
  const failed = !!s.errorAt && (!s.last || s.errorAt > s.last);
  if (!when) return { text: failed ? 'Not synced yet · the latest attempt failed' : 'Not synced yet', failed };
  return { text: `Last synced ${when}${failed ? ' · the latest attempt failed' : ''}`, failed };
}

const MISSING_WORD: Record<ReadinessInput, string> = { HRV: 'HRV', Sleep: 'sleep', 'Resting HR': 'resting heart rate', 'Sleeping HR': 'sleeping heart rate', 'Breathing rate': 'breathing rate' };
const listWords = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * The sentence the readiness panel shows when the score does not rest on every input:
 * set aside by the rider's note, waiting for the morning's numbers, or missing some of them.
 * Undefined when nothing is missing.
 */
export function missingText(r: Pick<Readiness, 'missing' | 'formOnly' | 'known' | 'trainingDays'>, setAside: boolean): string | undefined {
  if (!r.known) return `Too early to say. ${earlyReadiness(r)} Until then, go by how you feel.`;
  if (setAside) return "Today's numbers are set aside (your note). This score is from form alone.";
  if (!r.missing.length) return undefined;
  const words = r.missing.map((m) => MISSING_WORD[m]);
  const verb = words.length === 1 ? "hasn't" : "haven't";
  if (r.formOnly) return `This morning's ${listWords(words)} ${verb} arrived yet. This score is from form alone.`;
  return `${capital(listWords(words))} ${verb} arrived yet; the score uses the rest.`;
}

/**
 * How Today lays out the day: the first undone ride as the big card (the first ride when every
 * ride is done), and everything else, other rides first, under Also today. `rideCount` lets the
 * page say "Ride 1 of 2" when there is more than one.
 */
export function splitToday<T extends { p: { status: string }; w?: { kind: string } }>(withW: T[]): { hero?: T; rest: T[]; rideCount: number } {
  const rides = withW.filter((x) => x.w?.kind === 'ride');
  const hero = rides.find((x) => x.p.status !== 'completed') ?? rides[0];
  const rest = withW.filter((x) => x !== hero);
  const ordered = [...rest.filter((x) => x.w?.kind === 'ride'), ...rest.filter((x) => x.w?.kind !== 'ride')];
  return { hero, rest: ordered, rideCount: rides.length };
}

/** "today's", "tomorrow's", or "Thu 29 Oct's": for "… is already on today's calendar." */
export function dayPossessive(date: string, from = today()): string {
  if (date === from) return "today's";
  if (date === addDays(from, 1)) return "tomorrow's";
  const d = new Date(date + 'T00:00:00');
  return `${WEEKDAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]}'s`;
}
