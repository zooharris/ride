import { metricNames, midSentence, rideLoad } from './metrics';
import type { PlannedWorkout, Ride, Workout } from './types';
import { offPlan, scoreRide, type Compliance } from './compliance';
import { addDays, today } from './load';
import { hm } from './assessment';
import { riddenWhere, versionFor } from '../library/sendWhere';

/**
 * What became of the sessions that were planned, in one set of words for every place that says it (24 Dec 2026): the
 * activity's page, the list, Today and the review. A done ride is held to the version it was ridden in, as its own page
 * holds it.
 */
export interface WeekReview {
  from: string;
  to: string;
  planned: number;
  completed: number;
  missed: number;
  lines: string[];        // what happened, in sentences
  /** How many of the done ones were cut short. */
  short?: number;
  /** Training load of activities last week that were not on the calendar (Batch 6, C2: a big one is a cause to show later changes). */
  unplannedTss?: number;
}

/** A done ride against its session; undefined for a session of another kind. */
export const scoreDone = (w: Workout | undefined, r: Ride, p?: Pick<PlannedWorkout, 'sentWhere'>): Compliance | undefined =>
  (w && w.kind === 'ride' ? scoreRide(versionFor(w, riddenWhere(r, p)), r) : undefined);

const weekday = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long' });
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const unmatched = (rides: Ride[], planned: PlannedWorkout[]) => rides.filter((r) => !planned.some((p) => p.activityId === r.id));

/** What a done session came to: "Clarke's Gap on Sunday was much longer and much harder than planned: 4h20 ridden and 2h30 planned, with 254% of the planned load." */
function doneLine(p: PlannedWorkout, w: Workout, r: Ride | undefined): string {
  const c = r && !w.test ? scoreDone(w, r, p) : undefined;
  const what = p.plannedFor && p.plannedFor !== p.date ? `${w.name}, planned for ${weekday(p.plannedFor)} and done on ${weekday(p.date)},` : `${w.name} on ${weekday(p.date)}`;
  if (!r || !c) return `${what} was done.`;
  if (!offPlan(c)) return `${what} was ${c.verdict === 'nailed' ? 'done as planned' : 'close to its plan'}.`;
  const load = rideLoad(r) != null ? `, with ${Math.round(c.loadRatio * 100)}% of the planned load` : '';
  return `${what} was ${c.label.charAt(0).toLowerCase()}${c.label.slice(1)}: ${hm(r.seconds)} ridden and ${hm(Math.round(r.seconds / c.durationRatio))} planned${load}.`;
}

/**
 * A ride that nobody planned and that looks like a session missed within three days of it: the same kind, and close to it
 * in time and load. It is pointed to and never matched unasked, since only the rider knows.
 */
export function lookalike(p: PlannedWorkout, w: Workout, rides: Ride[], planned: PlannedWorkout[]): Ride | undefined {
  if (w.test) return undefined;
  return unmatched(rides, planned)
    .filter((r) => r.sport === w.kind && r.date !== p.date && daysApart(r.date, p.date) <= 3 && !p.notActivityIds?.includes(r.id))
    .filter((r) => { const c = scoreDone(w, r); return c ? !offPlan(c) : r.seconds >= (w.minutes ?? 0) * 45 && r.seconds <= (w.minutes ?? 0) * 75; })
    .sort((a, b) => daysApart(a.date, p.date) - daysApart(b.date, p.date))[0];
}

function missedLine(p: PlannedWorkout, w: Workout, rides: Ride[], planned: PlannedWorkout[]): string {
  const like = lookalike(p, w, rides, planned);
  if (like) return `${w.name} on ${weekday(p.date)} is marked missed, but your ${w.kind === 'ride' ? 'ride' : 'activity'} of ${hm(like.seconds)} on ${weekday(like.date)} is close to it. If that was this session, open the activity and match it under Correct this activity.`;
  return `${w.name} on ${weekday(p.date)} was missed.`;
}

/** What was done of what was planned from `from` up to the day before `date`: the seven days to it, unless another first day is given. */
export function reviewLastWeek(planned: PlannedWorkout[], workouts: Map<string, Workout>, rides: Ride[], date = today(), from = addDays(date, -7)): WeekReview {
  const past = planned.filter((p) => p.date >= from && p.date < date);
  const completed = past.filter((p) => p.status === 'completed');
  const missed = past.filter((p) => p.status !== 'completed');
  const lines: string[] = [];
  let short = 0;
  for (const p of completed) {
    const w = workouts.get(p.workoutId), r = p.activityId ? rides.find((x) => x.id === p.activityId) : undefined;
    const c = r && scoreDone(w, r, p);
    if (!c || !offPlan(c)) continue;
    if (c.verdict === 'partial') short++;
    lines.push(doneLine(p, w!, r));
  }
  for (const p of missed) { const w = workouts.get(p.workoutId); if (w) lines.push(missedLine(p, w, rides, planned)); }
  const unplanned = unmatched(rides.filter((r) => r.date >= from && r.date < date), planned);
  const unplannedTss = unplanned.reduce((s, r) => s + (rideLoad(r) ?? 0), 0);
  if (unplanned.length) lines.push(`${unplanned.length} unplanned ${unplanned.length === 1 ? 'activity' : 'activities'} added ${unplannedTss} to your ${midSentence(metricNames().load)}.`);
  if (!lines.length && past.length) lines.push('Everything planned was done, close to plan.');
  return { from, to: addDays(date, -1), planned: past.length, completed: completed.length, missed: missed.length, lines, unplannedTss, ...(short ? { short } : {}) };
}

export interface DayLine { text: string; /** The day it is about. */ date: string; /** It was not as planned, or not done: said on Today without being asked for. */ notable: boolean; plannedId?: string; rideId?: string }

/** What became of one day, session by session, for the next morning. */
export function reviewDay(planned: PlannedWorkout[], workouts: Map<string, Workout>, rides: Ride[], date: string): DayLine[] {
  const out: DayLine[] = [];
  for (const p of planned.filter((x) => x.date === date)) {
    const w = workouts.get(p.workoutId);
    if (!w) continue;
    if (p.status !== 'completed') { const like = lookalike(p, w, rides, planned); out.push({ date, text: missedLine(p, w, rides, planned), notable: true, plannedId: p.id, ...(like ? { rideId: like.id } : {}) }); continue; }
    const r = p.activityId ? rides.find((x) => x.id === p.activityId) : undefined, c = r && scoreDone(w, r, p);
    out.push({ date, text: doneLine(p, w, r), notable: !!c && offPlan(c), plannedId: p.id, ...(r ? { rideId: r.id } : {}) });
  }
  for (const r of unmatched(rides.filter((x) => x.date === date), planned)) out.push({ date, text: `${r.name} on ${weekday(date)} was not planned: ${hm(r.seconds)}${rideLoad(r) ? `, ${midSentence(metricNames().load)} ${Math.round(rideLoad(r)!)}` : ''}.`, notable: false, rideId: r.id });
  return out;
}

/** The days a missed test is still spoken of. */
export const TEST_DAYS = 14;
/** A test that was missed in the last two weeks and not ridden since, where no other is on the calendar. */
export function missedTest(planned: PlannedWorkout[], workouts: Map<string, Workout>, date: string): { planned: PlannedWorkout; workout: Workout } | undefined {
  const tests = planned.map((p) => ({ planned: p, workout: workouts.get(p.workoutId)! })).filter((x) => x.workout?.test || x.workout?.family === 'test');
  const last = tests.filter((x) => x.planned.date < date && x.planned.date >= addDays(date, -TEST_DAYS)).sort((a, b) => b.planned.date.localeCompare(a.planned.date))[0];
  if (!last || last.planned.status === 'completed' || tests.some((x) => x.planned.date >= date)) return undefined;
  return last;
}
export const missedTestWords = (t: { planned: PlannedWorkout; workout: Workout }): string =>
  `${t.workout.name}, planned for ${new Date(t.planned.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}, was not ridden, and the number it finds is still to be confirmed. To ride it, open it and move it to another day.`;
