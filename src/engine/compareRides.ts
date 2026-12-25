import { intensityFamily, leadingWatts, rideWatts } from './metrics';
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
const effort = leadingWatts;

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

// ---------- "Have I improved?" (28 Nov 2026): the things a rider has done more than once, and a ride's comparables ----------

export interface RepeatGroup { key: string; kind: 'workout' | 'alike'; workoutId?: string; indoors: boolean; /** In date order, oldest first. */ rides: Ride[] }

/**
 * The things done more than once. First every library workout the calendar ties two or more rides to. Then, among the
 * rides left, each set of rides alike in place, length and effort (and, outdoors, distance and climbing): taken from
 * the newest ride back, each ride joining the first set whose newest ride it is alike to. The most repeated come first.
 */
export function repeatGroups(rides: Ride[], links: Map<string, string>): RepeatGroup[] {
  const byDate = [...rides].sort((a, b) => a.date.localeCompare(b.date));
  const out: RepeatGroup[] = [];
  const taken = new Set<string>();
  const byWorkout = new Map<string, Ride[]>();
  for (const r of byDate) { const w = links.get(r.id); if (w) byWorkout.set(w, [...(byWorkout.get(w) ?? []), r]); }
  for (const [w, list] of byWorkout) if (list.length >= 2) { out.push({ key: `w:${w}`, kind: 'workout', workoutId: w, indoors: indoors(list[list.length - 1]), rides: list }); list.forEach((r) => taken.add(r.id)); }
  const rest = byDate.filter((r) => !taken.has(r.id)).reverse();
  for (const seed of rest) {
    if (taken.has(seed.id)) continue;
    const members = rest.filter((r) => r.id !== seed.id && !taken.has(r.id) && differences(seed, r).length === 0);
    if (!members.length) continue;
    const list = [seed, ...members].sort((a, b) => a.date.localeCompare(b.date));
    list.forEach((r) => taken.add(r.id));
    out.push({ key: `a:${seed.id}`, kind: 'alike', indoors: indoors(seed), rides: list });
  }
  return out.sort((a, b) => b.rides.length - a.rides.length || b.rides[b.rides.length - 1].date.localeCompare(a.rides[a.rides.length - 1].date));
}

/** The later ride against the earlier: watts more (the leading power where both have it, else average) and beats a minute more. */
export function improvement(earlier: Ride, later: Ride): { watts?: number; beats?: number } {
  const was = rideWatts(earlier), is = rideWatts(later), both = was && is && intensityFamily(earlier) === intensityFamily(later);
  const wa = both ? was : earlier.averagePower, wb = both ? is : later.averagePower;
  return { ...(wa && wb ? { watts: wb - wa } : {}), ...(earlier.averageHr && later.averageHr ? { beats: later.averageHr - earlier.averageHr } : {}) };
}

/** "9 W more at 4 beats lower", from an improvement; empty when there is nothing to say. */
export function improvementWords(d: { watts?: number; beats?: number }): string {
  const w = d.watts != null ? (Math.abs(d.watts) < 1 ? 'the same power' : `${Math.round(Math.abs(d.watts))} W ${d.watts > 0 ? 'more' : 'less'}`) : '';
  const b = d.beats != null ? (Math.abs(d.beats) < 1 ? 'the same heart rate' : `${Math.round(Math.abs(d.beats))} ${Math.round(Math.abs(d.beats)) === 1 ? 'beat' : 'beats'} ${d.beats < 0 ? 'lower' : 'higher'}`) : '';
  return w && b ? `${w} at ${b}` : w || b;
}

export interface Nominee { ride: Ride; kind: PairKind; why: string; /** Not a like-for-like match: offered only because nothing closer exists. */ loose?: boolean }

/**
 * The rides the app puts forward to compare with one ride, best match first, each with its reason: the same workout,
 * then rides alike (saying how close in effort), and, only when there are fewer than `least` of those, the nearest
 * others (those that differ in the fewest ways), marked as loose and saying how they differ.
 */
export function nominees(ride: Ride, rides: Ride[], links: Map<string, string>, least = 3): Nominee[] {
  const sorted = sortedFor(ride, rides, links);
  const near = (r: Ride) => { const a = effort(ride), b = effort(r); return a && b ? `${Math.round(Math.abs(a - b))} W apart` : ride.averageHr && r.averageHr ? `${Math.round(Math.abs(ride.averageHr - r.averageHr))} bpm apart` : ''; };
  const out: Nominee[] = sorted.filter((x) => x.kind !== 'different').map((x) => ({ ride: x.ride, kind: x.kind, why: x.kind === 'same' ? 'the same workout' : `alike in place, length and effort${near(x.ride) ? `, ${near(x.ride)}` : ''}` }));
  if (out.length < least) {
    const others = sorted.filter((x) => x.kind === 'different').map((x) => ({ x, d: differences(ride, x.ride) })).sort((p, q) => p.d.length - q.d.length || q.x.ride.date.localeCompare(p.x.ride.date)).slice(0, least - out.length);
    for (const o of others) out.push({ ride: o.x.ride, kind: 'different', why: o.d.join('; '), loose: true });
  }
  return out;
}
