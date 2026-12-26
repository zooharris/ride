import { keepThresholds, removalMarks, stampChanges } from '../engine/profileMerge';
import { BREATH_LOG, breathSetOf, noteBreathChange, sameLog, type BreathLog, type BreathSet, type BreathSource } from '../engine/breathLog';
import type { ActivePlan } from '../ui/planService';
import type { Recording } from '../player/types';
import type { Thumb } from './thumbs';
import Dexie, { type Transaction, type Table } from 'dexie';
import type { DayNote, PlannedWorkout, Profile, Ride, Wellness, Workout, ActivityEdit, UnsureNumber } from '../engine/types';
import { basisFollows, isUnknown, markMine, onlyKnown, settleUnsure, settledText } from '../engine/known';
import { FOOT_LTHR_HISTORY, FTP_HISTORY, LTHR_HISTORY, type HistoryKey } from '../engine/thresholdCtx';
import { dayWords, entryOn, sorted, withEntry, type EntrySource, type ThresholdHistory } from '../engine/thresholdHistory';

export interface Settings {
  key: string;
  value: unknown;
  updatedAt?: string;
}

/** A record deleted on this device, so the deletion carries to the rider's other devices. */
export interface Tombstone {
  id: string;               // `${table}:${primary key}`
  at: string;               // ISO
}

export interface StreamSet {
  id: string;               // activity id
  v?: number;               // stream-set version; older cached sets are refetched for the fields they lack
  time: number[];           // seconds from start
  watts?: number[];
  heartrate?: number[];
  cadence?: number[];
  distance?: number[];      // metres from start
  altitude?: number[];      // metres
  velocity?: number[];      // metres per second
  temp?: number[];          // °C
  lat?: number[];
  lng?: number[];
  /** Breathing strap (Step 3): ventilation L/min, breaths a minute, breath size L; NaN where a second has none. */
  ve?: number[];
  br?: number[];
  tv?: number[];
  intervals?: Array<{ label?: string; type?: string; start: number; end: number; avgWatts?: number; avgHr?: number }>;
  /** The device's own pauses (timer stopped to timer started), seconds from the start, when the file records them. */
  pauses?: Array<[number, number]>;
}
/**
 * 3 (30 Oct 2026): breathing read for player rides with a strap. 4 (31 Oct): breathing asked for on every
 * ride, so a Garmin ride with Tymewear's data field has it. An older set is still good unless
 * cachedStreamsUsable (player/breathRead) says it may be missing breathing.
 */
export const STREAMS_VERSION = 4;

/** A ride's mean-maximal power at CURVE_SECONDS, computed once from its power stream (a cache; rebuilt if lost). */
export interface PowerCurve {
  id: string;               // activity id
  date: string;
  w: number[];
  /** Step 2b (30 Oct 2026): 2 once heart rate is read alongside power; older records are rebuilt once. */
  v?: number;
  /** Seconds and mean heart rate in each band of FTP (as FTP was when read), after minute 10. */
  hrAtPower?: Array<{ lo: number; hi: number; seconds: number; hr: number }>;
  /** Mean power while heart rate sat in 0.70-0.80 of threshold heart rate (as it was when read), after minute 10. */
  steadyAtHr?: { watts: number; seconds: number };
  ftpAtBuild?: number;
  /** The FTP of the ride's own day that its late efforts, steady stretches and zone times were worked out with (24 Dec 2026). */
  rf?: number;
  /** Seconds of power no rider made that its bests leave out (ridePower, withoutSpikes), and the reading that looked for them. */
  spikes?: number;
  sv?: number;
  lthrAtBuild?: number;
  /** A planned hard session, judged against its steps (never shown). */
  verdict?: import('../engine/sessionVerdict').SessionVerdict;
  /** Read with the planned session it was matched to (judged, or not a hard session). */
  judged?: boolean;
  /** The judging it was read with (powerCurves JUDGE_VERSION); older records are judged again once. */
  jv?: number;
  /** Read with breathing alongside power (powerCurves BREATH_VERSION). */
  bv?: number;
  /** Median ventilation (L/min) in each band of FTP, after minute 10, frozen stretches left out (2A). */
  veAtPower?: import('../engine/breathOffset').VeAtPower[];
  /** The strap's reading against the rider's normal on this ride (2A); never shown. */
  breathOffset?: number;
  /** Step 2c (7 Nov 2026): breathing in finer bands (5% of FTP), with breathing rate, breath size and heart rate. */
  breathAtPower?: import('../engine/breathOffset').BreathAtPower[];
  /** Breathing in 5-beat slices of heart rate (1 Dec 2026): for the rider with no power meter, and a second view for the rider with one. */
  breathAtHr?: import('../engine/breathOffset').BreathAtHr[];
  /** Part A5 (4 Nov 2026): the highest 30-second mean heart rate of the ride, and the reading it was made with (powerCurves HR_VERSION). */
  hr30?: number;
  hv?: number;
  /** Durability (11 Nov 2026): best 5- and 20-minute power before and after work equal to an hour at that day's FTP. */
  late?: import('../engine/progressMore').LateEfforts;
  /** The Lab's fuller charts (28 Nov 2026): what the recording gives second by second (engine/rideDetail), and the reading it was made with. */
  dv?: number;
  bins?: number[];
  cp?: Array<[number, number]>;
  hrc?: number[];
  hrDrop?: { n: number; drop: number };
  ph?: Array<[number, number]>;
  zrun?: number[];
  zt?: number[];
  steady?: Array<[number, number, number, number]>;
  sth?: number[][];
  /** Top speed: the fastest speed held for three seconds, in metres a second, where the recording on this device has speed. */
  vmax?: number;
}

export interface SyncState {
  key: 'intervals';
  athleteId: string;
  lastActivitySync?: string;   // ISO
  lastWellnessSync?: string;
  lastError?: string;
  /** When the latest failed pull happened (ISO); "Last synced" says it failed when this is newer than the last success. */
  lastErrorAt?: string;
}

/**
 * IndexedDB schema. Version it; never rename a store without a migration.
 * Rides and wellness are a cache of Intervals.icu and can be re-pulled; the rest
 * is the app's own data and is what the backup file carries.
 */
/**
 * An activity's original file as the data service holds it (a FIT file, sometimes compressed): `kept` with its
 * bytes, or `none` when there is no file to keep (entered by hand, or only shared by another service), with why.
 */
export interface KeptFile { id: string; date: string; status: 'kept' | 'none'; bytes?: Uint8Array; size?: number; at: string; why?: string; /** Made by Antogo from an Apple Health workout (11 Dec 2026): the writer's name. Such a file never goes to the folder's rides. */ health?: string }

/** Antogo's numbers for one activity, the thresholds they used, and what the activity came with before them. */
export interface OwnRecord { id: string; v: number; ftp: number; lthr: number; nums: import('../engine/ownNumbers').OwnNumbers; came?: import('../engine/ownNumbers').OwnNumbers; /** The FTP of the activity's day as each source has it (22 Nov 2026), and which one `ftp` is. */ deviceFtp?: number; serviceFtp?: number; ftpFrom?: 'device' | 'service'; /** The STC its Peak STC use was worked out with (engine/stc, stcSig); absent when there was none. */ stc?: string; /** 2 when `came` was taken during the hour on 22 Nov 2026 when Intervals.icu's drift was wrongly turned over. */ cameV?: number; /** The rider's corrections the numbers were worked out with (the part kept, measures left out), as one word; and the part's totals. */ fix?: string; totals?: Partial<import('../engine/types').Ride>; at: string }

class RideDb extends Dexie {
  profile!: Table<Profile & { id: 'me' }, string>;
  settings!: Table<Settings, string>;
  workouts!: Table<Workout, string>;        // source 'mine' (hand-built) and 'generated' (plan or ready-made copies); the library is code
  planned!: Table<PlannedWorkout, string>;
  rides!: Table<Ride, string>;
  wellness!: Table<Wellness, string>;
  sync!: Table<SyncState, string>;
  streams!: Table<StreamSet, string>;
  tombstones!: Table<Tombstone, string>;
  dayNotes!: Table<DayNote, string>;
  powerCurves!: Table<PowerCurve, string>;
  plans!: Table<ActivePlan, string>;
  activityEdits!: Table<ActivityEdit, string>;
  /** Rides recorded by the ride player: this computer only (never in the sync note or a backup), kept until uploaded and 30 days after. */
  recordings!: Table<Recording, string>;
  /** The small pictures of done activities (route shape, effort profile) for the calendar and lists: this device only, rebuilt on demand. */
  thumbs!: Table<Thumb, string>;
  /** What each activity of the last 12 weeks shows (the re-check thinks, 1 Nov 2026): this device only, rebuilt on demand. */
  reads!: Table<import('../engine/reads').ActivityRead, string>;
  /**
   * Each activity's original recording file, kept on this device while the data service can still send it (22 Nov
   * 2026, Stage 0). Never in the sync note; in Back up everything.
   */
  files!: Table<KeptFile, string>;
  /**
   * Stage 1 (22 Nov 2026): the numbers Antogo worked out for each activity from its recording, and what the activity
   * came with (for the one-time check against the data service). This device only; worked out again from the file.
   */
  own!: Table<OwnRecord, string>;
  /** Each run of bringing files in, so it can be undone (22 Nov 2026): this device only. */
  imports!: Table<import('../import/importer').ImportBatch, string>;
  /**
   * Readings by source (11 Dec 2026, Sources): one row per day and source, holding what that source gave for the day.
   * `wellness` is worked out from these by the rider's choice of source (data/sources) and is what every page reads.
   */
  readings!: Table<import('./sources').Reading, string>;

  constructor() {
    super('ride');
    this.version(1).stores({
      profile: 'id',
      settings: 'key',
      workouts: 'id, family, source',
      planned: 'id, date, workoutId, status',
      rides: 'id, date',
      wellness: 'date',
      sync: 'key',
    });
    this.version(2).stores({ streams: 'id' });
    this.version(3).stores({ tombstones: 'id' });
    this.version(4).stores({ dayNotes: 'date' });
    this.version(5).stores({ powerCurves: 'id, date' });
    // One record per plan, so devices merge plans one by one instead of one list overwriting another.
    this.version(6).stores({ plans: 'id' });
    // The rider's edits to recorded activities (kind, left out of load, what was done, effort).
    this.version(7).stores({ activityEdits: 'id, date' });
    // Intensity factor was stored as Intervals.icu sends it, a percent (84); the engine reads a fraction (0.84).
    this.version(8).stores({}).upgrade((tx) => tx.table('rides').toCollection().modify((r: { intensityFactor?: number }) => {
      if (r.intensityFactor != null && r.intensityFactor > 3) r.intensityFactor = Math.round(r.intensityFactor) / 100;
    }));
    // Intervals.icu's sweet-spot time was stored as an eighth power zone; it is time already inside zones 3 and 4.
    this.version(9).stores({}).upgrade((tx) => tx.table('rides').toCollection().modify((r: { powerZoneSeconds?: number[]; sweetSpotSeconds?: number }) => {
      if (r.powerZoneSeconds && r.powerZoneSeconds.length > 7) {
        const ss = r.powerZoneSeconds[7];
        if (ss > 0) r.sweetSpotSeconds = ss;
        r.powerZoneSeconds = r.powerZoneSeconds.slice(0, 7);
      }
    }));
    this.version(10).stores({ recordings: 'id, status, startMs' });
    this.version(11).stores({ thumbs: 'id' });
    this.version(12).stores({ reads: 'id, date' });
    this.version(13).stores({ files: 'id, date, status' });
    this.version(14).stores({ own: 'id' });
    this.version(15).stores({ imports: 'id' });
    this.version(16).stores({ readings: 'id, date, source' });
  }
}

export const db = new RideDb();

/**
 * Change tracking for the sync across devices: every write to the app's own
 * tables stamps `updatedAt`, every delete leaves a tombstone. Records arriving
 * from another device are applied inside `untracked()` so their own stamps
 * survive and no tombstones are made for the clean-up they do.
 */
const TRACKED = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits'] as const;
const unstamped = new WeakMap<object, number>();
/** Only writes made through the transaction of an `untracked()` job go unstamped, that one or one inside it. */
const tracked = (trans: Transaction): boolean => {
  for (let t: Transaction | undefined = trans; t; t = (t as { parent?: Transaction }).parent) if (unstamped.get(t)) return false;
  return true;
};
/**
 * The job is known by its transaction (26 Dec 2026). It was one switch for the whole app, put back afterwards as it was
 * found: of two jobs that overlapped, the second put back "off", and from then until the app was next opened nothing the
 * rider changed had a time on it, so the older copy in the saved note won and undid it. And a change the rider made while
 * a job was running went without its time as well. Nothing in a job may wait for anything but the database.
 */
export async function untracked<T>(fn: () => Promise<T>): Promise<T> {
  const within = Dexie.currentTransaction as Transaction | null;
  if (!within) return db.transaction('rw', db.tables, async () => untracked(fn));
  unstamped.set(within, (unstamped.get(within) ?? 0) + 1);
  try { return await fn(); } finally { unstamped.set(within, unstamped.get(within)! - 1); }
}
/**
 * Records being written with a change that is not the rider's (9 Dec 2026: a session marked missed, which each device
 * works out for itself): the write keeps the record's stamp, so it never outranks a real change made elsewhere.
 * Keyed by table and record, so nothing else written meanwhile goes unstamped.
 */
const keepStamp = new Set<string>();
export async function keepingStamp<T>(table: string, key: string, fn: () => Promise<T>): Promise<T> {
  const k = `${table}:${key}`;
  keepStamp.add(k);
  try { return await fn(); } finally { keepStamp.delete(k); }
}
/**
 * Records being written by the device on its own account, in one of its one-time jobs at the start (10 Dec 2026: naming
 * a plan's sessions, filling their reasons, converting walks and runs, and the like; see deviceMade's callers). Such a
 * write is not the rider's change, and must never outrank one made elsewhere, as the missed mark did before 9 Dec. It
 * is stamped a millisecond after the record's own last change, not with the time it was made: it still reaches a
 * device holding the record as it was (and settles there, so two copies with one stamp never differ for good), and it
 * loses to any change the rider made since, on any device. A record new to this device made by such a job is stamped
 * as no change at all, so a device that already has one keeps its own. A record such a job removes leaves no marker
 * behind: only this device lets it go, and a device whose copy still uses it keeps it. Keyed by table and record, so
 * nothing else written meanwhile is affected.
 */
const byDevice = new Set<string>();
export async function deviceMade<T>(table: string, keys: string[], fn: () => Promise<T>): Promise<T> {
  const ks = keys.map((k) => `${table}:${k}`).filter((k) => !byDevice.has(k));
  ks.forEach((k) => byDevice.add(k));
  try { return await fn(); } finally { ks.forEach((k) => byDevice.delete(k)); }
}
/** The stamp a device's own write takes: just after the record's last change. */
export const justAfter = (stamp?: string): string => { const at = stamp ? Date.parse(stamp) : 0; return new Date((Number.isFinite(at) ? at : 0) + 1).toISOString(); };
for (const name of TRACKED) {
  const table = db.table(name);
  table.hook('creating', function (pk, obj: { updatedAt?: string }, trans) { if (tracked(trans)) obj.updatedAt = byDevice.has(`${name}:${String(pk)}`) ? justAfter() : new Date().toISOString(); });
  // Dexie lists a key the new object lacks as `updatedAt: undefined`, so the test is for a real stamp,
  // not for the key: a put() of a record built without one must still be stamped, or the other
  // device's older copy wins the next merge.
  table.hook('updating', function (mods: { updatedAt?: string }, pk, obj: { updatedAt?: string }, trans) {
    if (!tracked(trans) || typeof mods.updatedAt === 'string' || keepStamp.has(`${name}:${String(pk)}`)) return undefined;
    return { updatedAt: byDevice.has(`${name}:${String(pk)}`) ? justAfter(obj?.updatedAt) : new Date().toISOString() };
  });
  table.hook('deleting', function (pk, _obj, trans) {
    if (!tracked(trans) || byDevice.has(`${name}:${String(pk)}`)) return;
    const at = new Date().toISOString();
    // In a change made in one step the marker is part of it (26 Dec 2026, data/oneStep): written on its own, it outlived a
    // change that was not finished, and took from every device a session that was still on this one's calendar.
    if (trans.mode === 'readwrite' && trans.storeNames.includes('tombstones')) { void trans.table('tombstones').put({ id: `${name}:${String(pk)}`, at }); return; }
    Dexie.ignoreTransaction(() => db.tombstones.put({ id: `${name}:${String(pk)}`, at }).catch(() => {}));
  });
}

// A session logged by hand is tied to the activity made from its log only while a screen reads it (ui/handLog): the tie is never stored.
db.planned.hook('creating', (_pk, p) => { if (p.activityId?.startsWith('hand-')) delete p.activityId; });
db.planned.hook('updating', (mods) => (String((mods as Partial<PlannedWorkout>).activityId ?? '').startsWith('hand-') ? { activityId: undefined } : undefined));

// Workouts saved before `setting` existed get the neutral value on read.
db.workouts.hook('reading', (w) => (w ? { ...w, setting: w.setting ?? 'any', kind: w.kind ?? 'ride' } : w));
db.rides.hook('reading', (r) => (r && !r.sport ? { ...r, sport: 'ride' } : r));

export const DEFAULT_PROFILE: Profile = {
  name: '',
  ftp: 200,
  lthr: 155,
  maxHr: 175,
  // Not asked in setup, so not known until the rider types it or their service supplies it (24 Dec 2026).
  restingHr: 0,
  weightKg: 75,
  basis: 'power',
  // A new rider's masters recovery and units are set in the first-run setup, from their birth year and region.
  masters: false,
  units: 'metric',
  // Not chosen: a plan asks which days, and Settings shows none until the rider picks them (24 Dec 2026).
  rideDays: [],
  hoursPerWeek: 7,
};

export async function loadProfile(): Promise<Profile | null> {
  const p = await db.profile.get('me');
  if (!p) return null;
  // `setAt` is for combining devices' copies only (profileMerge): no page needs it, and a save takes it from the stored copy.
  const { id: _id, setAt: _s, ...rest } = p;
  return onlyKnown(rest);
}
/** The stored profile for a calculation: as stored, but a number the rider does not know is 0 (engine/known). Only what copies profiles between devices reads the record itself. */
export async function riderProfile(): Promise<(Profile & { id: 'me' }) | undefined> {
  const p = await db.profile.get('me');
  return p && onlyKnown(p);
}

/** How a changed threshold came about, for the entry it adds to Antogo's history (22 Nov 2026). */
export interface ChangeWhy { from?: EntrySource; note?: string; /** A verified FTP: the day of the STC test. */ tested?: string; /** The day it applies from, when not today (a test's day). */ on?: string;
  /** How new breathing thresholds or zones came about, for their own history. */ breath?: BreathSource;
  /** Thresholds and zone tables the rider removes by this save (cleared the box, "Back to standard shares"). Any other that is missing is put back. */ removes?: readonly string[] }

/**
 * While a restore is replacing what this device holds, nothing built from what it held before may be saved over it.
 * A save of the profile that arrives during a restore is let go: it was made from the numbers being replaced.
 */
let restoring = 0;
export async function duringRestore<T>(work: () => Promise<T>): Promise<T> {
  restoring++;
  try { return await work(); } finally { restoring--; }
}

/**
 * Save the rider's numbers. `madeFrom` is the copy the caller started from, given whenever time may have passed since
 * it was read (a call to the rider's service, a calculation): then only the numbers the caller changed are written,
 * onto the copy stored now. Without it, a restore or another device's newer numbers arriving in between were put
 * back to what the caller had read, each marked as changed just now, and so won everywhere (2 Dec 2026).
 *
 * A threshold or zone table the given profile lacks is put back from the stored one, whoever calls and whatever they
 * left out (22 Dec 2026): it goes only when `why.removes` names it, which is the rider removing it.
 */
export async function saveProfile(p: Profile, why: ChangeWhy = {}, madeFrom?: Profile): Promise<void> {
  if (restoring) return;
  // The stored copy is read and the new one written as one step, so nothing (a restore, another save) can change
  // the stored copy between the two: the times kept with each number always belong to the copy they are saved over.
  const done = await db.transaction('rw', db.profile, db.settings, async () => {
    // A changed FTP carries the day it changed (Settings, a sync from Intervals.icu, or a test result), for "set 12 September".
    const before = await db.profile.get('me');
    if (madeFrom && before) {
      const from = madeFrom as unknown as Record<string, unknown>, to = p as unknown as Record<string, unknown>;
      const onto: Record<string, unknown> = { ...(before as unknown as Record<string, unknown>) };
      for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
        if (k === 'id' || k === 'updatedAt' || k === 'changed' || k === 'removed' || k === 'setAt' || JSON.stringify(from[k] ?? null) === JSON.stringify(to[k] ?? null)) continue;
        if (to[k] === undefined) delete onto[k]; else onto[k] = to[k];
        // A number that was not known and now has a value is the rider's own, whatever stand-in was kept for it, the
        // very same figure included (settleUnsure can only tell by the stored figure having changed).
        const mark = k as UnsureNumber, still = (onto.unsure as Profile['unsure'])?.[mark];
        if (still && !still.estimate && isUnknown(before, mark) && Number(to[k]) > 0) onto.unsure = markMine({ ...(onto as unknown as Profile) }, [mark]).unsure;
      }
      p = onto as unknown as Profile;
    }
    p = keepThresholds(before, p, why.removes);
    // A number the setup left unknown or estimated becomes the rider's own once it changes (13 Nov 2026).
    const settled = settleUnsure(before, p);
    const q = before && basisFollows(before, settled.settled, settled.profile) ? { ...settled.profile, basis: 'power' as const } : settled.profile;
    const stamp = {
      ...(before && before.ftp !== q.ftp && q.ftpSetOn === before.ftpSetOn ? { ftpSetOn: localDay() } : {}),
      ...(before && before.lthr !== q.lthr && q.lthrSetOn === before.lthrSetOn ? { lthrSetOn: localDay() } : {}),
    };
    // Each number that changed is stamped with the time, so another device's copy can be merged number by number
    // and a copy that sat unused can never put the rest back (1 Dec 2026, see profileMerge).
    const next = { ...q, ...stamp, id: 'me' as const };
    const now = new Date().toISOString(), removed = removalMarks(before, next, why.removes ?? [], now);
    const { removed: _old, setAt: _s, ...numbers } = next as Profile & { id: 'me' };
    await db.profile.put({ ...numbers, ...(removed ? { removed } : {}), ...(before?.setAt ? { setAt: before.setAt } : {}), changed: stampChanges(before, next, now) });
    await noteBreath(breathSetOf(before), breathSetOf(next), why.breath ?? (why.from === 'test' ? 'test' : 'settings'), now);
    return { before, q, settled: settled.settled };
  });
  const before = done.before;
  p = done.q;
  if (done.settled.length && typeof window !== 'undefined') {
    const text = settledText(p, done.settled);
    if (text) setTimeout(() => window.dispatchEvent(new CustomEvent('antogo:numbers-settled', { detail: text })), 0);
  }
  // Antogo's own history (22 Nov 2026): a threshold that changed adds an entry from that day, saying how it changed.
  // Only a number that is the rider's own: an unknown one, or the app's estimate, is not history.
  if (before) {
    const mine = (k: 'ftp' | 'lthr') => !p.unsure?.[k];
    // An STC test verifies the figure even where it is the one the rider had.
    if ((before.ftp !== p.ftp || why.from === 'stc') && mine('ftp')) await noteThreshold(FTP_HISTORY, p.ftp, why);
    if (before.lthr !== p.lthr && mine('lthr')) await noteThreshold(LTHR_HISTORY, p.lthr, why);
    if (before.footLthr !== p.footLthr && p.footLthr) await noteThreshold(FOOT_LTHR_HISTORY, p.footLthr, why);
  }
}

/**
 * Keep the breathing thresholds and zones that go out of use, and those that come in, in their own history (engine/
 * breathLog). Called wherever the profile is written: a save, another device's copy, a restore.
 */
export async function noteBreath(before: BreathSet | undefined, after: BreathSet | undefined, source: BreathSource, now = new Date().toISOString()): Promise<void> {
  const cur = (await db.settings.get(BREATH_LOG))?.value as BreathLog | undefined;
  const next = noteBreathChange(cur, before, after, { day: localDay(), source, now });
  if (!sameLog(cur, next)) await db.settings.put({ key: BREATH_LOG, value: next });
}

/**
 * Add an entry to one of Antogo's threshold histories, once the history exists on this device (it is filled in once,
 * see data/thresholds). A test's result applies from the day of the test, unless the history has changed since then:
 * then from today, saying which test.
 */
async function noteThreshold(key: HistoryKey, value: number, why: ChangeWhy): Promise<void> {
  const cur = (await db.settings.get(key))?.value as ThresholdHistory | undefined;
  if (!cur || !Array.isArray(cur.entries) || !value) return;
  const today = localDay();
  const last = sorted(cur).pop();
  const on = why.on && why.on <= today && (!last || last.from <= why.on) ? why.on : today;
  // Already what the history says for that day (it was edited there first): nothing to add.
  const there = entryOn(cur, on);
  if (there?.value === Math.round(value) && !(why.from === 'stc' && there.source !== 'stc')) return;
  const note = why.note ? (why.on && why.on !== on ? `${why.note} of ${dayWords(why.on, today)}` : why.note) : undefined;
  await db.settings.put({ key, value: withEntry(cur, { from: on, value, source: why.from ?? 'settings', ...(note ? { note } : {}), ...(why.tested ? { tested: why.tested } : {}) }) });
}

function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return s ? (s.value as T) : fallback;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}
