import { estimatedRideTss } from '../engine/load';
import { inFamily } from '../engine/metrics';
import { loggedTss } from '../engine/sessions';
import type { PlannedWorkout, Profile, Ride, Workout } from '../engine/types';
import { shown, shownLoad } from '../player/shown';

/**
 * A session the rider logged by hand, counted like any other (25 Dec 2026). Until then it became an activity only through
 * Intervals.icu: a rider with nothing connected trained for weeks, saw the week's bar fill, and was told that no training
 * was on record and that their fitness was behind the plan.
 *
 * Nothing new is stored. When the screens read the data, each logged session that has no recording stands among the
 * activities as an entry made from the log: its length as typed, its load, and nothing it does not know (no power, no
 * heart rate, no speed). It is worked out afresh each time, so sessions logged before count too, and one whose recording
 * arrives later simply gives way to it. Records and thresholds leave these entries out (engine/types, `log`).
 *
 * The load. Strength goes by the rider's effort rating and the time, walks, runs and mobility by the time, as Antogo has
 * always said and always sent to Intervals.icu (engine/sessions, loggedTss). A ride is the planned ride done: its planned
 * load, in proportion to the time logged. A ride whose planned load is not known (the Ramp Test, before the first FTP)
 * goes by its length alone, the rule for every ride with neither power nor heart rate.
 */
const PRE = 'hand-';
export const isLogId = (id: string | undefined): boolean => !!id && id.startsWith(PRE);
/** The calendar entry an activity made from a log stands for. */
export const plannedOfLog = (id: string): string => id.slice(PRE.length);

/** What a logged session counts, in both families of metrics; `effective` only when it differs in kind (a ride). */
export function logLoad(w: Workout, p: Pick<PlannedWorkout, 'date' | 'planId' | 'where'>, seconds: number, rpe: number | undefined, rider: Profile | null | undefined): { tss: number; effective?: number; byLength?: boolean } {
  if (w.kind === 'strength' && !rpe) {
    const planned = 60 * (w.minutes ?? 0);
    return { tss: planned && w.estimatedTss != null ? Math.round(w.estimatedTss * seconds / planned) : loggedTss(w, seconds) };
  }
  if (w.kind !== 'ride') return { tss: loggedTss(w, seconds, rpe) };
  const of = (f: 'conventional' | 'effective') => inFamily(f, () => { const s = shown(w, rider, p); return s.load == null || !s.seconds ? undefined : Math.round(shownLoad(w, rider, p) * seconds / s.seconds); });
  const tss = of('conventional'), effective = of('effective');
  return tss == null || effective == null ? { tss: estimatedRideTss(seconds), effective: estimatedRideTss(seconds, 'effective'), byLength: true } : { tss, effective };
}

const TYPE: Record<string, string> = { ride: 'Ride', walk: 'Walk', run: 'Run', strength: 'WeightTraining', mobility: 'Yoga' };

/**
 * The calendar and the activities with every logged session standing among the activities, each tied to the other as a
 * recording is tied to its session. Only for reading: data/db never stores such a tie.
 */
export function withLogs(planned: PlannedWorkout[], rides: Ride[], find: (id: string) => Workout | undefined, rider: Profile | null | undefined): { planned: PlannedWorkout[]; rides: Ride[] } {
  const here = new Map(rides.map((r) => [r.id, r]));
  const made: Ride[] = [], relaid = new Map<string, Ride>();
  const next = planned.map((p) => {
    if (p.status !== 'completed' || !p.loggedSeconds || (p.activityId && p.activityId !== p.manualActivityId)) return p;
    const w = find(p.workoutId);
    if (!w) return p;
    const load = logLoad(w, p, p.loggedSeconds, p.rpe, rider);
    const own = p.manualActivityId ? here.get(p.manualActivityId) : undefined;
    if (own) {
      // The activity Antogo made at Intervals.icu for this log is here. A ride's carries the one load that was sent; while it still does, both families' stand in for it.
      if (w.kind === 'ride' && own.tssBasis === 'intervals' && own.tss === load.tss && !own.averageHr && !own.averagePower) relaid.set(own.id, { ...own, effectiveLoad: load.effective, tssBasis: 'log' });
      return p;
    }
    const id = PRE + p.id;
    made.push({
      id, date: p.date, startTime: `${p.date}T12:00:00`, name: w.name, type: TYPE[w.kind] ?? 'Workout', sport: w.kind, seconds: p.loggedSeconds,
      tss: load.tss, ...(load.effective != null ? { effectiveLoad: load.effective } : {}), tssBasis: load.byLength ? 'estimate' : 'log', log: true,
      ...(p.loggedDistanceM ? { distanceM: p.loggedDistanceM } : {}),
    });
    return { ...p, activityId: id };
  });
  if (!made.length && !relaid.size) return { planned, rides };
  return { planned: next, rides: [...rides.map((r) => relaid.get(r.id) ?? r), ...made].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) };
}

/** Only what a device recorded, or a service holds: for a screen that opens recordings. */
export const recordedOnly = (rides: Ride[]): Ride[] => rides.filter((r) => !r.log);
/** The recording a session was completed with, if it has one: never the entry made from a log. */
export const recordingOfSession = (p: { status?: string; activityId?: string }, rides: Ride[]): Ride | undefined =>
  (p.activityId && !isLogId(p.activityId) ? rides.find((r) => r.id === p.activityId) : undefined);
