import { plannedLoad, rideLoad } from '../engine/metrics';
import type { Fitness, PlannedWorkout, Profile, Ride, SessionKind, Workout } from '../engine/types';
import { addDays, carryForward } from '../engine/load';
import { shown, shownLoad } from '../player/shown';
import { rideOn } from '../library/sendWhere';
import { findWorkout } from './store';
import { scoreDone } from '../engine/review';

/** The planned load of a session: a ride's from its steps, in the version its day is ridden in when the calendar entry is given; anything else's from its estimate. */
export const plannedTss = (w: Workout, entry?: PlannedWorkout): number => plannedLoad(entry ? rideOn(entry, w) : w);


/** Planned length of a workout in minutes, as the rider would ride it. */
export const plannedMinutes = (w: Workout, rider?: Profile | null): number => Math.round(shown(w, rider).seconds / 60);

export interface DaySession {
  kind: SessionKind;
  minutes: number;
  tss: number;
  status: 'planned' | 'sent' | 'completed' | 'missed' | 'unscheduled';
  name: string;
}

export interface WeekSummary {
  start: string;
  days: Array<{ date: string; sessions: DaySession[] }>;
  plannedTss: number;            // everything on the calendar for the week, any status
  doneTss: number;               // what was recorded (all activities in the week)
  plannedMinutes: number;
  doneMinutes: number;
  /** The part of what was done that was planned: a ride nobody planned adds to the week, and not to what is left of its plan (24 Dec 2026). */
  ofPlanTss: number;
  ofPlanMinutes: number;
  sessionsPlanned: number;
  sessionsDone: number;
  /** Of those done, how many were cut short (24 Dec 2026). */
  sessionsShort?: number;
  /** Done and planned TSS by kind, for the stacked bar. */
  byKind: Record<SessionKind, { done: number; planned: number }>;
}

const KINDS: SessionKind[] = ['ride', 'strength', 'walk', 'run', 'mobility', 'other'];

/**
 * Whether a calendar entry was made by a ride the rider did, not by a plan or by their own planning (24 Dec 2026): the
 * player gives such a ride an entry so that it shows with its workout. It adds to what was done, never to what was planned.
 * Entries from before the mark are told by what the player wrote on them, in a week that a plan has sessions in.
 */
export const isExtra = (p: PlannedWorkout, planWeek: boolean): boolean => !!p.extra || (planWeek && !p.planId && !!p.matchedByHand && !!p.activityId && !p.note && !p.movedFrom && !p.plannedFor);

/**
 * One week of the calendar read as numbers: what was planned (every session on
 * the calendar, whatever happened to it, but not the entry an extra ride made for itself) against what was done (every recorded
 * activity, planned or not). A session logged by hand with no recording counts
 * as done at its planned load.
 */
export function weekSummary(ws: string, planned: PlannedWorkout[], rides: Ride[], mine: Workout[], rider?: Profile | null): WeekSummary {
  const end = addDays(ws, 6);
  const byKind = Object.fromEntries(KINDS.map((k) => [k, { done: 0, planned: 0 }])) as WeekSummary['byKind'];
  const days: WeekSummary['days'] = [];
  let pT = 0, dT = 0, pM = 0, dM = 0, sP = 0, sD = 0, oT = 0, oM = 0, sS = 0;
  const weekRides = rides.filter((r) => r.date >= ws && r.date <= end);
  const planWeek = planned.some((p) => p.planId && p.date >= ws && p.date <= end);
  for (let i = 0; i < 7; i++) {
    const date = addDays(ws, i);
    const sessions: DaySession[] = [];
    for (const p of planned.filter((x) => x.date === date)) {
      const w = findWorkout(mine, p.workoutId);
      if (!w) continue;
      const extra = isExtra(p, planWeek);
      const tss = shownLoad(w, rider, p), minutes = plannedMinutes(w, rider);
      const rec = p.activityId ? weekRides.find((r) => r.id === p.activityId) : undefined;
      sessions.push({ kind: w.kind, minutes: rec ? Math.round(rec.seconds / 60) : (p.loggedSeconds ? Math.round(p.loggedSeconds / 60) : minutes), tss: rec ? rideLoad(rec) ?? 0 : tss, status: p.status, name: w.name });
      if (!extra) { pT += tss; pM += minutes; sP++; byKind[w.kind].planned += tss; }
      if (p.status === 'completed') {
        if (!extra) { sD++; if (rec && scoreDone(w, rec, p)?.verdict === 'partial') sS++; oT += rec ? rideLoad(rec) ?? 0 : tss; oM += rec ? rec.seconds / 60 : p.loggedSeconds ? p.loggedSeconds / 60 : minutes; }
        if (!rec) { dT += tss; dM += p.loggedSeconds ? p.loggedSeconds / 60 : minutes; byKind[w.kind].done += tss; }
      }
    }
    for (const r of weekRides.filter((x) => x.date === date)) {
      const kind = r.sport ?? 'ride';
      const load = rideLoad(r) ?? 0;
      dT += load; dM += r.seconds / 60; byKind[kind].done += load;
      if (!planned.some((p) => p.activityId === r.id)) { sessions.push({ kind, minutes: Math.round(r.seconds / 60), tss: load, status: 'unscheduled', name: r.name }); }
    }
    days.push({ date, sessions });
  }
  return { start: ws, days, plannedTss: Math.round(pT), doneTss: Math.round(dT), plannedMinutes: Math.round(pM), doneMinutes: Math.round(dM), ofPlanTss: Math.round(oT), ofPlanMinutes: Math.round(oM), sessionsPlanned: sP, sessionsDone: sD, ...(sS ? { sessionsShort: sS } : {}), byKind };
}

export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m}m`;
}

/**
 * Fitness and fatigue carried forward over what is on the calendar: every session not yet done, today's included, at its
 * planned load, for each day from tomorrow to `to`. The one projection of a plan under way (24 Dec 2026): the plan's page,
 * Today, the Lab and Insights all read it, in the family of metrics that leads. The Ramp Test counts
 * the load its card shows for this rider (player/shown), and none while that is not known.
 */
export function projectFitness(last: Fitness, planned: PlannedWorkout[], mine: Workout[], to: string, rider: Profile | null | undefined): Fitness[] {
  if (to <= last.date) return [];
  const loads = planned
    .filter((p) => p.date >= last.date && p.date <= to && (p.status === 'planned' || p.status === 'sent'))
    .map((p) => { const w = findWorkout(mine, p.workoutId); return { date: p.date, tss: w ? shownLoad(w, rider, p) : 0 }; });
  return carryForward(last, loads, to).slice(1);
}

/** The last date anything is planned (not yet done), or undefined. */
export function lastPlannedDate(planned: PlannedWorkout[], after: string): string | undefined {
  let last: string | undefined;
  for (const p of planned) if (p.date > after && (p.status === 'planned' || p.status === 'sent') && (!last || p.date > last)) last = p.date;
  return last;
}

/** Whether a day ahead has a session still to do whose load is not known yet: the Ramp Test, while there is no FTP. The charts count nothing for it, and say so. */
export const loadUnknownOn = (date: string, planned: PlannedWorkout[], mine: Workout[], rider: Profile | null | undefined): boolean =>
  planned.some((p) => p.date === date && (p.status === 'planned' || p.status === 'sent') && (() => { const w = findWorkout(mine, p.workoutId); return w?.test === 'ramp' && shown(w, rider).load == null; })());
