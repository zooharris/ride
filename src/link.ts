/**
 * Antogo Cockpit as one more copy in the rider's Antogo folder (2 Dec 2026): the folder the Antogo platform keeps its devices
 * in step through. Cockpit reads what the platform's copies share (the rider's numbers, the calendar, their own workouts,
 * the workouts sent to it) by the platform's own rules. It writes the folder check's small file and its own device file,
 * which carries its name and the "sent" entries it made, and nothing of the rider's numbers or calendar. Cockpit works
 * with no folder.
 *
 * The folder's shape is Cycling's (src/data/folderSync.ts there): antogo-folder.json, devices/<device>.json, checks/.
 */
import { FolderFault, type FolderStore } from './cycling/data/folder/store';
import { mergeProfile, restoredProfile, setTime } from './cycling/engine/profileMerge';
import type { PlannedWorkout, Profile, Workout } from './cycling/engine/types';
import { rideHrZones, ridePowerZones, tableOf } from './cycling/engine/zones';
import { knownFtp, knownLthr, knownMaxHr, knownWeight } from './cycling/engine/known';
import { libraryById } from './cycling/library/workouts';
import { idNow, RETIRED_RIDES } from './cycling/library/formerly';
import { native } from './sources/native';
import { workoutSeconds } from './cycling/engine/workout';

const totalMinutes = (w: Workout) => workoutSeconds(w.blocks) / 60;
import { combineRemovals, standing, type RideRemoval } from './folderRides';

/** The folder layout this build understands. A folder with a higher number is left unread: "update Antogo Cockpit". */
export const LAYOUT = 1;
/**
 * What a device file's `app` field must say, exactly. The platform accepts a device file only with this value; it is an
 * internal mark, never shown to a rider, and stays as it is through any renaming (3 Dec 2026 brief).
 */
export const FOLDER_APP = 'Antogo Cycling';
/** This copy's name in the folder, made once: "Cockpit-" and four characters. A copy made before the renaming keeps its "Ride-" name. */
export const newDeviceId = () => `Cockpit-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
/** The name this phone gives itself in the platform's list of devices, until the rider gives it another. */
export const DEFAULT_DEVICE_NAME = 'Antogo Cockpit on iPhone';

/** A workout on the bike computer's list ("sent"): `gone` when taken off. Of two copies of an entry the later `at` stands. */
export interface SentEntry { id: string; at: string; gone?: boolean }
export interface SentWorkout { id: string; at: string; workout: Workout; basis: 'power' | 'hr' }

interface DeviceDoc { device?: string; deviceName?: string; exportedAt?: string; profile?: Profile; workouts?: Workout[]; planned?: PlannedWorkout[]; tombstones?: Array<{ id: string; at: string }>; sent?: SentEntry[]; ridesRemoved?: RideRemoval[]; dayReads?: DayRead[] }
export interface ComingRide { id: string; date: string; workout: Workout; basis: 'power' | 'hr'; status: PlannedWorkout['status'] }
/**
 * The platform's read of a day, if it writes one (asked of the platform on 4 Dec 2026; not yet built there). Read
 * safely: every part may be missing. The kinds of session are the platform's own (endurance, sweetspot, recovery…).
 */
export interface DayRead {
  date: string; at: string;
  stance?: string; band?: string; reasons?: string[]; phase?: string;
  session?: { type: string; minutes: number; progression?: number; reason?: string } | null;
}
/** A planned bike ride near today, with what kind of work it is: what the suggestion reads on a day with nothing planned. */
export interface NearRide { date: string; family: string; minutes: number; status: PlannedWorkout['status'] }

export interface Shared {
  at: number; label: string;
  profile?: Profile;
  /** Planned bike rides from today on, soonest first, each with its workout found. */
  coming: ComingRide[];
  /** Workouts sent to the bike computer with no date, newest first. */
  sent: SentWorkout[];
  /** Rides deleted on purpose in any app, the removals that stand (not taken back). */
  removed: RideRemoval[];
  /** The other copies whose files were read, by the name each gives itself. */
  devices: string[];
  /** Files listed in the folder that have not arrived on this phone yet. */
  arriving: string[];
  /** Planned bike rides from seven days back to three days ahead. */
  near?: NearRide[];
  /** The platform's latest read of each day it has written one for. */
  dayReads?: DayRead[];
}

// Bytes cross to the iPhone's side as base64, as the platform's own app sends them.
const b64 = (bytes: Uint8Array): string => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The folder as the iPhone app's own side holds it. */
export function phoneFolder(): FolderStore | undefined {
  const n = native;
  // In a browser only, for checking the screens and the folder's rules: a pretend folder a check has put there.
  if (!n) return (globalThis as { antogoPretendFolder?: FolderStore }).antogoPretendFolder;
  const guard = async <T>(work: () => Promise<T>, file?: string): Promise<T> => {
    try { return await work(); } catch (e) { const err = e as { code?: string; message?: string }; throw new FolderFault((err.code as FolderFault['kind']) ?? 'unreachable', err.message ?? 'Your Antogo folder could not be reached.', file); }
  };
  return {
    label: () => guard(async () => (await n.folderHeld()).label ?? 'Your Antogo folder'),
    list: (dir) => guard(async () => (await n.folderList({ dir })).entries),
    read: (path) => guard(async () => { const r = await n.folderRead({ path }); return r.found ? r.text ?? '' : null; }, path),
    write: (path, text) => guard(() => n.folderWrite({ path, text }), path),
    readBytes: (path) => guard(async () => { const r = await n.folderReadBytes({ path }); return r.found ? unb64(r.text ?? '') : null; }, path),
    writeBytes: (path, bytes) => guard(() => n.folderWriteBytes({ path, text: b64(bytes) }), path),
  };
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Combine "sent" entries from every file: by workout id, the later `at` standing. */
export function combineSent(lists: Array<SentEntry[] | undefined>): Map<string, SentEntry> {
  const out = new Map<string, SentEntry>();
  for (const list of lists) for (const x of list ?? []) { if (!x || typeof x.id !== 'string' || typeof x.at !== 'string') continue; const was = out.get(x.id); if (!was || was.at < x.at) out.set(x.id, x); }
  return out;
}

type Dated = Profile & { updatedAt?: string; changed?: Record<string, string>; removed?: Record<string, string> };
/**
 * The rider's numbers from every copy in the folder, by the platform's own rule (cycling/engine/profileMerge, 22 Dec 2026):
 * each from whichever device changed it last, and no threshold or zone table lost because a copy lacks it.
 *
 * The platform's rule keeps, with each number, when it was really set (setTime), so the copies can be combined one after
 * another in any order. The time a record as a whole was written stays the copies' own: Cockpit sends nothing back.
 *
 * `held` is what this phone had from the same folder before. It is never set against the files: only a threshold or zone
 * table that none of them has now (a device's file has not arrived, or was cut short) is kept from it, unless the
 * rider has removed it.
 */
export function combineProfiles(copies: Profile[], held?: Profile): Profile | undefined {
  let all: Dated | undefined;
  for (const next of copies as Dated[]) all = all ? { ...mergeProfile(all, next).merged, updatedAt: [all.updatedAt ?? '', next.updatedAt ?? ''].sort()[1] || undefined } : next;
  if (!held || !all) return all ?? held;
  const removed = all.removed ?? {}, had = { ...held } as Dated;
  for (const [k, at] of Object.entries(removed)) { const set = setTime(had, k); if (!(set.known && set.at > at)) delete (had as unknown as Record<string, unknown>)[k]; }
  const { profile } = restoredProfile(had, all);
  return { ...profile, ...(Object.keys(removed).length ? { removed } : {}) } as Profile;
}

/**
 * Read everything the other copies share. `me` is this phone's own name in the folder, whose file is not read back, and
 * `mySent` the "sent" entries this phone made, which count alongside everyone else's. Throws a FolderFault, in plain
 * words, when the folder cannot be used. `held` is the rider's profile as this phone last had it from the same folder.
 */
export async function readShared(store: FolderStore, day = today(), me?: string, mySent: SentEntry[] = [], myRemoved: RideRemoval[] = [], basisFor: (w: Workout) => 'power' | 'hr' = (w) => (w.bases.includes('power') ? 'power' : 'hr'), held?: Profile): Promise<Shared> {
  const mark = await store.read('antogo-folder.json');
  if (mark == null) throw new FolderFault('unreadable', 'The folder you chose is not your Antogo folder. Choose the same folder that you chose in the Antogo app.');
  let layout = 0;
  try { layout = Number((JSON.parse(mark) as { layout?: number }).layout ?? 0); } catch { throw new FolderFault('unreadable', 'Cockpit could not read the small file that identifies your Antogo folder. Tap “Read again” to try once more.'); }
  if (layout > LAYOUT) throw new FolderFault('unreadable', 'Your Antogo folder was written by a newer version of Antogo. Update Antogo Cockpit so that it can read it.');
  const docs: DeviceDoc[] = [], arriving: string[] = [];
  for (const e of await store.list('devices')) {
    // This phone's own file holds nothing it needs to read back. Another bike computer's file is read like any other:
    // it holds no numbers or calendar, only its name and its entries, which combine as "nothing to add".
    if (e.dir || !/\.json$/.test(e.name) || (me && e.name === `${me}.json`)) continue;
    try { const text = await store.read(`devices/${e.name}`); if (text) docs.push(JSON.parse(text) as DeviceDoc); }
    catch (err) { if (err instanceof FolderFault && err.kind === 'arriving') arriving.push(e.name); /* a file cut short is passed over this time */ }
  }
  // The rider's numbers: each from whichever device changed it last (never the newest file whole), no threshold lost.
  const profile = combineProfiles(docs.flatMap((d) => (d.profile ? [d.profile] : [])), held);
  // The calendar and the rider's own workouts: the later change to each wins, and a deletion marker removes.
  const gone = new Map<string, string>();
  for (const d of docs) for (const t of d.tombstones ?? []) if ((gone.get(t.id) ?? '') < t.at) gone.set(t.id, t.at);
  const latest = <T extends { id: string; updatedAt?: string }>(table: string, lists: Array<T[] | undefined>): Map<string, T> => {
    const out = new Map<string, T>();
    for (const list of lists) for (const x of list ?? []) { const was = out.get(x.id); if (!was || (was.updatedAt ?? '') < (x.updatedAt ?? '')) out.set(x.id, x); }
    for (const [id, x] of out) { const at = gone.get(`${table}:${id}`); if (at && at >= (x.updatedAt ?? '')) out.delete(id); }
    return out;
  };
  const mine = latest('workouts', docs.map((d) => d.workouts));
  const planned = latest('planned', docs.map((d) => d.planned));
  const coming: ComingRide[] = [], near: NearRide[] = [];
  const shift = (d: string, n: number) => { const t = new Date(`${d}T12:00:00`); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const from = shift(day, -7), to = shift(day, 3);
  for (const p of planned.values()) {
    if (p.date < from || p.date > to) continue;
    const w = mine.get(p.workoutId) ?? libraryById(p.workoutId);
    if (w && w.kind === 'ride') near.push({ date: p.date, family: w.family, minutes: Math.round(totalMinutes(w)), status: p.status });
  }
  for (const p of planned.values()) {
    if (p.date < day) continue;
    // Found among the rider's own first, then in the Library, as the platform does. Bike rides only.
    const workout = mine.get(p.workoutId) ?? libraryById(p.workoutId);
    // A trainer-only workout goes on until the rider cannot: the platform keeps those off bike computers, and so does Cockpit.
    if (!workout || workout.kind !== 'ride' || workout.trainerOnly || !workout.blocks.length) continue;
    coming.push({ id: p.id, date: p.date, workout, basis: p.basis, status: p.status });
  }
  coming.sort((a, b) => a.date.localeCompare(b.date));
  // The bike computer's list: entries from every file and this phone's own, the later standing; those taken off are not shown.
  const sent: SentWorkout[] = [];
  for (const x of combineSent([...docs.map((d) => d.sent), mySent]).values()) {
    if (x.gone) continue;
    const workout = mine.get(x.id) ?? libraryById(x.id);
    if (!workout || workout.kind !== 'ride' || workout.trainerOnly || !workout.blocks.length) continue;
    sent.push({ id: x.id, at: x.at, workout, basis: basisFor(workout) });
  }
  sent.sort((a, b) => b.at.localeCompare(a.at));
  // A ride sent under an id since retired and again under the one in its place (formerly.ts) is one ride: the later stands.
  const once = sent.filter((x, i) => sent.findIndex((y) => y.workout.id === x.workout.id) === i);
  const removed = standing(combineRemovals([...docs.map((d) => d.ridesRemoved), myRemoved]));
  // The platform's read of each day: of several copies' reads of one day, the latest written stands.
  const reads = new Map<string, DayRead>();
  for (const d of docs) for (const r of Array.isArray(d.dayReads) ? d.dayReads : []) {
    if (!r || typeof r.date !== 'string' || typeof r.at !== 'string') continue;
    const was = reads.get(r.date); if (!was || was.at < r.at) reads.set(r.date, r);
  }
  return { at: Date.now(), label: await store.label(), profile, coming, sent: once, removed, near, dayReads: [...reads.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14), devices: docs.map((d) => d.deviceName ?? d.device ?? 'A device'), arriving };
}

/** The other ids the same Library ride has stood under: the retired ones, and the one it goes by now. */
export const retiredIds = (id: string): string[] => [idNow(id), ...Object.keys(RETIRED_RIDES).filter((x) => idNow(x) === idNow(id))].filter((x) => x !== id);

/**
 * What this phone kept of the folder, with each Library ride as the Library has it now (25 Dec 2026): the kept copy holds
 * whole rides, so after an update it showed a ride's former name until the folder was read again.
 */
export function withLibraryNow(kept: Shared): Shared {
  const now = <T extends { workout: Workout }>(x: T): T => { const w = x.workout.source === 'mine' ? undefined : libraryById(x.workout.id); return w ? { ...x, workout: w } : x; };
  return { ...kept, coming: (kept.coming ?? []).map(now), sent: (kept.sent ?? []).map(now) };
}

/** The rider's numbers as Cockpit uses them, taken from the platform's profile. A number the rider does not know is not taken; Antogo's own estimate is, as Antogo uses it (cycling/engine/known). */
export function numbersFrom(p: Profile): { ftp?: number; maxHr?: number; lthr?: number; weightKg?: number; units?: 'imperial' | 'metric'; powerTops?: number[]; hrTops?: number[]; age?: number } {
  // The whole ladder, not the table as it is shown: that ends at the maximum heart rate, and which zone a beat is in does not depend on it.
  const tops = (basis: 'power' | 'hr') => (basis === 'power' ? tableOf(ridePowerZones(p), p.ftp) : tableOf(rideHrZones(p), p.lthr)).slice(0, -1).map((r) => r.high ?? Infinity);
  return {
    ftp: knownFtp(p), maxHr: knownMaxHr(p), lthr: knownLthr(p), weightKg: knownWeight(p),
    units: p.distUnits ? (p.distUnits === 'mi' ? 'imperial' : 'metric') : p.units,
    powerTops: knownFtp(p) ? tops('power') : undefined, hrTops: knownLthr(p) ? tops('hr') : undefined,
    age: p.birthYear && p.birthYear > 1900 ? new Date().getFullYear() - p.birthYear : undefined,
  };
}

/** The folder check's own small file, as each platform copy writes one: so the rider's other devices can see Cockpit has been here. */
export async function leaveCheck(store: FolderStore, deviceId: string): Promise<boolean> {
  const file = `checks/${deviceId}.txt`, text = `Antogo folder check, ${deviceId}, ${new Date().toISOString()}`;
  try { await store.write(file, text); return (await store.read(file)) === text; } catch { return false; }
}

/**
 * This phone's own device file, `devices/<id>.json`: the whole of what it says to the other copies. It has the shape
 * every copy's file has, so that any version of the platform reads it, with every list of the rider's data empty (empty
 * combines as "nothing to add", never as "remove"), its name, and the "sent" and "ridesRemoved" entries this phone
 * made, kept for good.
 * Written only when what it says has changed; returns the file's text, or undefined when nothing needed writing.
 */
export interface OwnEntries { sent: SentEntry[]; ridesRemoved: RideRemoval[] }
export function deviceDoc(deviceId: string, deviceName: string, own: OwnEntries, exportedAt = new Date().toISOString()): string {
  return JSON.stringify({ app: FOLDER_APP, schema: 2, exportedAt, device: deviceId, deviceName, settings: [], workouts: [], planned: [], tombstones: [], sent: own.sent, ridesRemoved: own.ridesRemoved });
}
/** What a device file says, without the moment it was written: two files with the same body say the same thing. */
export const bodyOf = (text: string) => { const { exportedAt: _at, ...rest } = JSON.parse(text) as Record<string, unknown>; return JSON.stringify(rest); };
export async function writeOwn(store: FolderStore, deviceId: string, deviceName: string, own: OwnEntries, lastBody?: string): Promise<string | undefined> {
  const text = deviceDoc(deviceId, deviceName, own), body = bodyOf(text);
  if (body === lastBody) return undefined;
  await store.write(`devices/${deviceId}.json`, text);
  return body;
}
/** Take a workout off the list: this phone's own entry for it, rewritten with `gone` and a later moment. */
export function takeOff(mine: SentEntry[], id: string, at = new Date().toISOString()): SentEntry[] {
  return [...mine.filter((x) => x.id !== id), { id, at, gone: true }];
}
