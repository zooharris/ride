import type { PlannedWorkout, Ride } from './types';

/**
 * Which two rides can fairly be laid over each other (28 Nov 2026). A ride's name says nothing: a bike computer
 * names every ride from one town alike. Two rides are "the same workout" only when the calendar ties both to the same
 * workout in the library. Failing that they are "alike" when they were ridden in the same place (both indoors or
 * both out), for about as long, at about the same effort, and, outdoors, over about the same distance and climbing.
 * Anything else is two different rides, and the chart says so.
 */
export type PairKind = 'same' | 'alike' | 'different';
/** How close two rides must be to count as alike. General rules, stated on the chart. */
export const ALIKE = { time: 0.15, power: 0.1, distance: 0.15, climb: 0.25, flatM: 150 };

/** The workout each ride followed, from the calendar: ride id to workout id. */
export function workoutLinks(planned: Array<Pick<PlannedWorkout, 'activityId' | 'workoutId'>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of planned) if (p.activityId && p.workoutId) out.set(p.activityId, p.workoutId);
  return out;
}

const indoors = (r: Ride) => /virtual|indoor|trainer/i.test(r.type ?? '');
const within = (a: number, b: number, share: number) => Math.abs(a - b) <= share * Math.max(a, b);
const effort = (r: Ride) => r.normalizedPower || r.averagePower || 0;

/** How two rides differ, in words; empty when they are alike. */
export function differences(a: Ride, b: Ride): string[] {
  const out: string[] = [];
  if (indoors(a) !== indoors(b)) out.push('one was indoors and one outside');
  const ta = a.movingSeconds ?? a.seconds, tb = b.movingSeconds ?? b.seconds;
  if (!within(ta, tb, ALIKE.time)) out.push('they differ in length');
  const ea = effort(a), eb = effort(b);
  if (ea && eb) { if (!within(ea, eb, ALIKE.power)) out.push('they differ in effort'); }
  else if (a.averageHr && b.averageHr) { if (!within(a.averageHr, b.averageHr, 0.06)) out.push('they differ in effort'); }
  else out.push('their effort cannot be compared');
  if (!indoors(a) && !indoors(b)) {
    if (a.distanceM && b.distanceM && !within(a.distanceM, b.distanceM, ALIKE.distance)) out.push('they differ in distance');
    const ca = a.elevationM ?? 0, cb = b.elevationM ?? 0;
    if (Math.max(ca, cb) > ALIKE.flatM && !within(ca, cb, ALIKE.climb)) out.push('they differ in climbing');
  }
  return out;
}

export function pairKind(a: Ride, b: Ride, links: Map<string, string>): PairKind {
  const wa = links.get(a.id), wb = links.get(b.id);
  if (wa && wa === wb) return 'same';
  return differences(a, b).length ? 'different' : 'alike';
}

/**
 * The pair offered first, from rides in date order: the newest ride that repeats a workout, against its first riding;
 * failing that the newest ride with an earlier one alike, against the earliest such; failing that the last two, marked
 * as different.
 */
export function firstPair(rides: Ride[], links: Map<string, string>): { ids: [string, string]; kind: PairKind } | undefined {
  if (rides.length < 2) return undefined;
  for (const want of ['same', 'alike'] as const) {
    for (let j = rides.length - 1; j > 0; j--) {
      for (let i = 0; i < j; i++) if (pairKind(rides[i], rides[j], links) === want) return { ids: [rides[i].id, rides[j].id], kind: want };
    }
  }
  return { ids: [rides[rides.length - 2].id, rides[rides.length - 1].id], kind: 'different' };
}

/** The other rides, sorted for the picker: the same workout first, then those alike, then the rest; newest first within each. */
export function sortedFor(ride: Ride, rides: Ride[], links: Map<string, string>): Array<{ ride: Ride; kind: PairKind }> {
  const order = { same: 0, alike: 1, different: 2 };
  return rides.filter((r) => r.id !== ride.id).map((r) => ({ ride: r, kind: pairKind(ride, r, links) })).sort((x, y) => order[x.kind] - order[y.kind] || y.ride.date.localeCompare(x.ride.date));
}
