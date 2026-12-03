/**
 * Antogo Ride as one more copy in the rider's Antogo folder (2 Dec 2026): the folder Antogo Cycling keeps its devices
 * in step through. Ride reads what the Cycling copies share (the rider's numbers, the calendar, their own workouts)
 * by Cycling's own rules, and for now writes nothing but the folder check's small file. Ride works with no folder.
 *
 * The folder's shape is Cycling's (src/data/folderSync.ts there): antogo-folder.json, devices/<device>.json, checks/.
 */
import { FolderFault, type FolderStore } from './cycling/data/folder/store';
import { mergeProfile } from './cycling/engine/profileMerge';
import type { PlannedWorkout, Profile, Workout } from './cycling/engine/types';
import { zoneTable } from './cycling/engine/zones';
import { LIBRARY } from './cycling/library/workouts';
import { native } from './sources/native';

/** The folder layout this build understands. A folder with a higher number is left unread: "update Antogo Ride". */
export const LAYOUT = 1;

interface DeviceDoc { device?: string; deviceName?: string; exportedAt?: string; profile?: Profile; workouts?: Workout[]; planned?: PlannedWorkout[]; tombstones?: Array<{ id: string; at: string }> }
export interface ComingRide { id: string; date: string; workout: Workout; basis: 'power' | 'hr'; status: PlannedWorkout['status'] }
export interface Shared {
  at: number; label: string;
  profile?: Profile;
  /** Planned bike rides from today on, soonest first, each with its workout found. */
  coming: ComingRide[];
  /** The Cycling copies whose files were read, by the name each gives itself. */
  devices: string[];
  /** Files listed in the folder that have not arrived on this phone yet. */
  arriving: string[];
}

/** The folder as the iPhone app's own side holds it. */
export function phoneFolder(): FolderStore | undefined {
  const n = native;
  if (!n) return undefined;
  const guard = async <T>(work: () => Promise<T>, file?: string): Promise<T> => {
    try { return await work(); } catch (e) { const err = e as { code?: string; message?: string }; throw new FolderFault((err.code as FolderFault['kind']) ?? 'unreachable', err.message ?? 'The folder could not be reached.', file); }
  };
  return {
    label: () => guard(async () => (await n.folderHeld()).label ?? 'the folder'),
    list: (dir) => guard(async () => (await n.folderList({ dir })).entries),
    read: (path) => guard(async () => { const r = await n.folderRead({ path }); return r.found ? r.text ?? '' : null; }, path),
    write: (path, text) => guard(() => n.folderWrite({ path, text }), path),
  };
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Read everything the Cycling copies share. Throws a FolderFault, in plain words, when the folder cannot be used. */
export async function readShared(store: FolderStore, day = today()): Promise<Shared> {
  const mark = await store.read('antogo-folder.json');
  if (mark == null) throw new FolderFault('unreadable', 'This is not the folder Antogo Cycling uses. Choose the same folder you chose in Antogo Cycling.');
  let layout = 0;
  try { layout = Number((JSON.parse(mark) as { layout?: number }).layout ?? 0); } catch { throw new FolderFault('unreadable', 'The folder\'s label cannot be read.'); }
  if (layout > LAYOUT) throw new FolderFault('unreadable', 'This folder was written by a newer Antogo Cycling. Update Antogo Ride to read it.');
  const docs: DeviceDoc[] = [], arriving: string[] = [];
  for (const e of await store.list('devices')) {
    // Ride's own file, when it comes to write one, holds nothing Ride needs to read back.
    if (e.dir || !/\.json$/.test(e.name) || /^Ride-/.test(e.name)) continue;
    try { const text = await store.read(`devices/${e.name}`); if (text) docs.push(JSON.parse(text) as DeviceDoc); }
    catch (err) { if (err instanceof FolderFault && err.kind === 'arriving') arriving.push(e.name); /* a file cut short is passed over this time */ }
  }
  // The rider's numbers: each from whichever device changed it last (never the newest file whole).
  let profile: Profile | undefined;
  for (const d of docs) if (d.profile) profile = profile ? mergeProfile(profile, d.profile).merged : d.profile;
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
  const coming: ComingRide[] = [];
  for (const p of planned.values()) {
    if (p.date < day) continue;
    // Found among the rider's own first, then in the Library, as Cycling does. Bike rides only.
    const workout = mine.get(p.workoutId) ?? LIBRARY.find((w) => w.id === p.workoutId);
    if (!workout || workout.kind !== 'ride' || !workout.blocks.length) continue;
    coming.push({ id: p.id, date: p.date, workout, basis: p.basis, status: p.status });
  }
  coming.sort((a, b) => a.date.localeCompare(b.date));
  return { at: Date.now(), label: await store.label(), profile, coming, devices: docs.map((d) => d.deviceName ?? d.device ?? 'A device'), arriving };
}

/** The rider's numbers as Ride uses them, taken from Cycling's profile. A number the rider left unknown at setup is not taken. */
export function numbersFrom(p: Profile): { ftp?: number; maxHr?: number; lthr?: number; weightKg?: number; units?: 'imperial' | 'metric'; powerTops?: number[]; hrTops?: number[] } {
  const known = (k: 'ftp' | 'lthr' | 'maxHr' | 'weightKg') => !(p.unsure && k in p.unsure) && p[k] > 0;
  const tops = (basis: 'power' | 'hr') => zoneTable(p, basis).slice(0, -1).map((r) => r.high ?? Infinity);
  return {
    ftp: known('ftp') ? p.ftp : undefined, maxHr: known('maxHr') ? p.maxHr : undefined, lthr: known('lthr') ? p.lthr : undefined, weightKg: known('weightKg') ? p.weightKg : undefined,
    units: p.distUnits ? (p.distUnits === 'mi' ? 'imperial' : 'metric') : p.units,
    powerTops: known('ftp') ? tops('power') : undefined, hrTops: known('lthr') ? tops('hr') : undefined,
  };
}

/** The folder check's own small file, as each Cycling copy writes one: so the rider's other devices can see Ride has been here. */
export async function leaveCheck(store: FolderStore, deviceId: string): Promise<boolean> {
  const file = `checks/${deviceId}.txt`, text = `Antogo folder check, ${deviceId}, ${new Date().toISOString()}`;
  try { await store.write(file, text); return (await store.read(file)) === text; } catch { return false; }
}
