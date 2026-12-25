import type { Workout } from '../engine/types';

/**
 * Names a Library ride has had before (24 Dec 2026). Its id never changes, so calendars, favorites and history follow it
 * by themselves; but a copy already sent to a device keeps the name it was sent with, and so does the ride recorded from
 * it. It is matched to its session by either name (sync/syncService, pairRecordings).
 */
const FORMER_NAMES: Record<string, string> = {
  // Rivers whose short names read as people, or as nothing a rider would know.
  'b1-z2-long-210': 'James', 'b2-dur-thr': 'Dan', 'b2-dur-finish': 'Elizabeth', 'b3-tempo-2x18': 'Jackson', 'b2-tempo-3x20': 'Hughes',
  'b2-tempo-2x45': 'Tye', 'b2-z2-climbs-80': 'Hardware', 'b2-z2-standing-80': 'Piney', 'b2-z2-tempo-finish-75': 'Mechums', 'b1-ss-long-4x15': 'Clinch',
  // One letter from Lake Anne, the ride before an event. Whiteoak Canyon is in Shenandoah National Park (nps.gov/places/upper-whiteoak-falls.htm).
  'b2-ss-hr-1x40': 'Lake Anna',
};

/** The name of a ride that is no more, which the ride in its place answers to as well. A new ride may have that name too (Fort Hunt), so length tells the two apart (pairRecordings). */
const RETIRED_NAMES: Record<string, string> = { 'lib-spin-30': 'Fort Hunt' };

/** What a ride known by this name was, or is, called now: for a change the rider turned down under the old name. */
export function nameNow(name: string, find: (id: string) => { name: string } | undefined): string {
  const was = { ...FORMER_NAMES, ...RETIRED_NAMES }, id = Object.keys(was).find((x) => was[x] === name);
  return (id && find(id)?.name) || name;
}

/** The names a recording of this workout may carry: its own, and the one it had before. */
export function namesOf(w: { name: string } & Partial<Pick<Workout, 'id' | 'libraryId'>>): string[] {
  const id = w.libraryId ?? w.id ?? '', was = FORMER_NAMES[id] ?? RETIRED_NAMES[id];
  return was ? [w.name, was] : [w.name];
}

/**
 * Library rides that are no more, and the ride with the same steps that stands in their place (24 Dec 2026). Fort Hunt was
 * thirty minutes of easy riding, as Reston is, and is now a ride of twenty under an id of its own. So an entry with the old
 * id is always the thirty-minute ride, whoever put it there and whichever version of the app they use: it is read as
 * Reston everywhere, and one still to come is pointed at Reston (planService, keepRetiredRides).
 */
export const RETIRED_RIDES: Record<string, string> = { 'b1-rec-30': 'lib-spin-30' };
/** The id a Library ride goes by now. */
export const idNow = (id: string): string => RETIRED_RIDES[id] ?? id;
