/**
 * Two small lists that travel between a rider's devices beside the plan and settings (3 Dec 2026).
 *
 * Activities removed on purpose. Activities have no id that is the same on every device (one device knows an activity
 * by its data service's id, another by its file), so a removal is kept as what identifies the activity itself: its
 * kind, when it began and how long it lasted, with the names of its file in the folder where known. A device hearing
 * of a removal takes the activity from itself, takes no such file in from the folder, and does not accept the
 * activity again from a data service. Adding the file again by hand takes the removal back, on every device.
 * The list is never trimmed: a device that joins a year later must not bring a deleted activity back.
 *
 * Workouts sent to the bike computer. A workout the rider wants on the bike computer without putting it on a day:
 * the workout's id and when it was sent, with a mark when taken off the list again in either app.
 */
import { db, getSetting, setSetting } from './db';
import type { Ride } from '../engine/types';
import type { Same as Like } from '../import/same';

/**
 * Whether an activity is the one a removal names. Stricter than the importer's duplicate rule, on purpose: that rule
 * may guess across time zones, and a wrong guess there only joins two copies; a wrong guess here would delete a
 * different activity. So: the same kind, begun within two minutes by the same sort of clock, lasting within a tenth.
 */
function same(g: Like, r: Like): boolean {
  if (g.sport !== r.sport) return false;
  const pairs: Array<[number | undefined, number | undefined]> = [[g.elapsedSeconds, r.elapsedSeconds], [g.movingSeconds, r.movingSeconds], [g.seconds, r.seconds]];
  if (!pairs.some(([x, y]) => !!x && !!y && Math.abs(x - y) <= Math.max(x, y) * 0.1)) return false;
  const [a, b] = g.startUtc && r.startUtc ? [Date.parse(g.startUtc), Date.parse(r.startUtc)] : [Date.parse(g.startTime), Date.parse(r.startTime)];
  return isFinite(a) && isFinite(b) && Math.abs(a - b) <= 120_000;
}
import type { Tally } from './devicesync';

export const RIDES_REMOVED = 'ridesRemoved';
export const SENT = 'sentToComputer';

export interface RideGone {
  /** Stays the same for the life of the entry, so devices can tell which entry is which. */
  k: string;
  /** When it was removed, or when the removal was taken back. The later of two copies of an entry stands. */
  at: string;
  /** The rider added the activity again by hand after removing it. */
  back?: boolean;
  name?: string;
  date: string;
  sport: Ride['sport'];
  startTime: string;
  startUtc?: string;
  startFromFile?: boolean;
  seconds: number;
  elapsedSeconds?: number;
  movingSeconds?: number;
  distanceM?: number;
  /** The names of its file in the folder, where known. */
  files?: string[];
}
export interface Sent { id: string; at: string; gone?: boolean }

export const ridesRemoved = async (): Promise<RideGone[]> => (await getSetting<RideGone[] | null>(RIDES_REMOVED, null)) ?? [];
/** The removals that stand: not taken back. */
export const standing = (list: RideGone[]): RideGone[] => list.filter((g) => !g.back);
export function removalOf(r: Like, list: RideGone[], file?: string): RideGone | undefined {
  return standing(list).find((g) => (!!file && !!g.files?.includes(file)) || same(g as Like, r));
}

const entryOf = (r: Ride, at: string, files: string[]): RideGone => ({
  k: `${r.startUtc ?? r.startTime}|${r.sport}|${Math.round(r.elapsedSeconds || r.seconds || 0)}`, at, name: r.name, date: r.date, sport: r.sport, startTime: r.startTime,
  ...(r.startUtc ? { startUtc: r.startUtc } : {}), ...(r.startFromFile ? { startFromFile: true } : {}), seconds: r.seconds,
  ...(r.elapsedSeconds ? { elapsedSeconds: r.elapsedSeconds } : {}), ...(r.movingSeconds ? { movingSeconds: r.movingSeconds } : {}), ...(r.distanceM ? { distanceM: r.distanceM } : {}),
  ...(files.length ? { files } : {}),
});

/** The rider deleted this activity: remembered, so it goes from their other devices too and does not come back. Call before it is deleted. */
export async function noteRideRemoved(r: Ride, file?: string): Promise<void> {
  const list = await ridesRemoved();
  const e = entryOf(r, new Date().toISOString(), file ? [file] : []);
  await setSetting(RIDES_REMOVED, [...list.filter((g) => g.k !== e.k), e]);
}
/** The rider added this activity by hand: a removal of it no longer stands. Returns whether there was one. */
export async function takeBackRemoval(r: Like): Promise<boolean> {
  const list = await ridesRemoved();
  const hit = removalOf(r, list);
  if (!hit) return false;
  await setSetting(RIDES_REMOVED, list.map((g) => (g === hit ? { ...g, back: true, at: new Date().toISOString() } : g)));
  return true;
}

/** Everything this device keeps about one activity, taken from this device alone: no data service is told. */
export async function dropRideHere(id: string): Promise<void> {
  await Promise.all([db.rides.delete(id), db.files.delete(id), db.own.delete(id), db.streams.delete(id), db.powerCurves.delete(id), db.thumbs.delete(id), db.reads.delete(id)]);
}
/** The tables a removal touches, for the one step a round through the folder is made in. */
export const RIDE_TABLES = () => [db.rides, db.files, db.own, db.streams, db.powerCurves, db.thumbs, db.reads];

const later = (a?: string, b?: string) => (a ?? '') > (b ?? '');

/**
 * Another device's removals combined with this one's: entry by entry, the later copy standing. A removal new to this
 * device takes the activity from it; one taken back lets its file be taken in from the folder again.
 */
export async function mergeRemoved(remote: RideGone[] | undefined, tally?: Tally): Promise<{ applied: number; localNewer: boolean }> {
  const mine = await ridesRemoved();
  const byK = new Map(mine.map((g) => [g.k, g]));
  let applied = 0, changed = false;
  const fresh: RideGone[] = [], back: RideGone[] = [];
  for (const g of remote ?? []) {
    if (!g || typeof g.k !== 'string' || typeof g.at !== 'string') continue;
    const have = byK.get(g.k);
    if (have && !later(g.at, have.at)) continue;
    byK.set(g.k, g); changed = true;
    (g.back ? back : fresh).push(g);
  }
  if (fresh.length) {
    const all = await db.rides.toArray();
    for (const g of fresh) {
      const days = new Set([g.date, new Date(Date.parse(g.date) - 864e5).toISOString().slice(0, 10), new Date(Date.parse(g.date) + 864e5).toISOString().slice(0, 10)]);
      for (const r of all.filter((x) => days.has(x.date) && same(g as Like, x))) {
        await dropRideHere(r.id); applied++;
        if (tally) tally.removed.activities = (tally.removed.activities ?? 0) + 1;
      }
    }
  }
  if (back.length) {
    // Its file may be taken in from the folder again: forgotten from the names this device has dealt with.
    const names = new Set(back.flatMap((g) => g.files ?? []));
    const kept = await getSetting<{ names: Record<string, string>; seen: string[] } | null>('folderRides', null);
    if (kept && names.size) await setSetting('folderRides', { ...kept, seen: kept.seen.filter((n) => !names.has(n)) });
  }
  if (changed) await setSetting(RIDES_REMOVED, [...byK.values()]);
  const theirs = new Map((remote ?? []).map((g) => [g.k, g.at]));
  const localNewer = [...byK.values()].some((g) => !theirs.has(g.k) || later(g.at, theirs.get(g.k)));
  return { applied, localNewer };
}

// ---- workouts sent to the bike computer ----

export const sentAll = async (): Promise<Sent[]> => (await getSetting<Sent[] | null>(SENT, null)) ?? [];
/** The workouts on the bike computer's list now, the latest sent first. */
export const sentNow = async (): Promise<Sent[]> => (await sentAll()).filter((s) => !s.gone).sort((a, b) => b.at.localeCompare(a.at));
export async function sendToComputer(workoutId: string): Promise<void> {
  await setSetting(SENT, [...(await sentAll()).filter((s) => s.id !== workoutId), { id: workoutId, at: new Date().toISOString() }]);
}
export async function unsend(workoutId: string): Promise<void> {
  await setSetting(SENT, [...(await sentAll()).filter((s) => s.id !== workoutId), { id: workoutId, at: new Date().toISOString(), gone: true }]);
}
export async function mergeSent(remote: Sent[] | undefined): Promise<{ applied: number; localNewer: boolean }> {
  const byId = new Map((await sentAll()).map((s) => [s.id, s]));
  let applied = 0;
  for (const s of remote ?? []) {
    if (!s || typeof s.id !== 'string' || typeof s.at !== 'string') continue;
    const have = byId.get(s.id);
    if (have && !later(s.at, have.at)) continue;
    byId.set(s.id, s); applied++;
  }
  if (applied) await setSetting(SENT, [...byId.values()]);
  const theirs = new Map((remote ?? []).map((s) => [s.id, s.at]));
  const localNewer = [...byId.values()].some((s) => !theirs.has(s.id) || later(s.at, theirs.get(s.id)));
  return { applied, localNewer };
}
