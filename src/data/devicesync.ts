import { mergeProfile } from '../engine/profileMerge';
import { BREATH_LOG, breathSetOf, mergeBreathLogs, sameLog, type BreathLog } from '../engine/breathLog';
import { APP_NAME } from '../appName';
import { mergeRemoved, mergeSent, ridesRemoved, sentAll, RIDE_TABLES, RIDES_REMOVED, SENT, type RideGone, type Sent } from './marks';
import { db, getSetting, noteBreath, setSetting, untracked, type Settings, type Tombstone } from './db';
import { readBackupNote, writeBackupNote, type IntervalsCredentials } from '../sync/intervals';
import type { DayNote, PlannedWorkout, Profile, Workout, ActivityEdit } from '../engine/types';
import type { ActivePlan } from '../ui/planService';
import { HISTORY_KEYS } from '../engine/thresholdCtx';
import { STC_HISTORY } from '../engine/stc';
import { mergeHistories, sameHistory, type ThresholdHistory } from '../engine/thresholdHistory';
import { later, type Later } from './background';
import { decodeSealed, encodeSealed, isSealed, makeLock, newDataKey, open, seal, unlockWithAnswer, unlockWithPassphrase, type LockEnvelope } from './notecrypto';

/**
 * Sync across the rider's devices, with no server: the private note in the
 * rider's own Intervals.icu calendar (31 Dec 2099) holds the app's own data —
 * profile, settings, plans, calendar entries, workouts — and every install
 * merges with it. The newest change per record wins (every write stamps
 * `updatedAt`), deletions carry as tombstones, and whatever this device has
 * that the note lacks is written back. The note is also the backup a new
 * device restores from, so there is nothing to set up beyond connecting
 * Intervals.icu on each device.
 */
export interface SyncDoc {
  app: string;
  schema: 2;
  exportedAt: string;
  device?: string;
  /** The device's name as its rider knows it ("iPad", or one they typed), shown wherever devices are listed. */
  deviceName?: string;
  profile: (Profile & { id: 'me' }) | undefined;
  settings: Settings[];
  workouts: Workout[];
  planned: PlannedWorkout[];
  /** Absent in notes written before day notes existed. */
  dayNotes?: DayNote[];
  /** One record per plan. Absent in notes written before plans had their own table (they travelled as the `plans` setting). */
  plans?: ActivePlan[];
  /** Absent in notes written before activity edits existed. */
  activityEdits?: ActivityEdit[];
  tombstones: Tombstone[];
  /** Activities the rider deleted, so they go from every device and stay gone (3 Dec 2026). Absent before then. */
  ridesRemoved?: RideGone[];
  /** Workouts sent to the bike computer without a day on the calendar (3 Dec 2026). Absent before then. */
  sent?: Sent[];
  /**
   * This device's read of the last few days (5 Dec 2026), for the bike computer's suggestion on a day with nothing
   * planned. Written by each device for itself; never combined into another device.
   */
  dayReads?: unknown[];
  /** Present on schema-1 (backup-only) notes written by older builds. */
  sync?: unknown[];
}

/** Settings that belong to one device, or come from Intervals.icu anyway. */
export const LOCAL_ONLY = new Set(['powerCurve', 'lastAutoBackup', 'lastBackup', 'deviceSync', 'deviceId', 'noteKey', 'noteLock', 'coachChat', 'historyLoadedFrom', 'strayWellnessRemoved', 'scoringRules', 'progressOverlays', 'chartChat', 'retargetLog', 'coachRecheck', 'playerDevices', 'playerSim', 'playerSound', 'playerAutoPause', 'playerGuard', 'playerSmoothing', 'playerSlots', 'wellnessFieldsV2', 'rampStep', 'coachModelFailures', 'hr20Best',
  // 22 Nov 2026: what an activity's chart opened large shows (laps, target, zones; power smoothing) is remembered on each device.
  'activityShow', 'activitySmoothing',
  // Stage 0: whether this device has loaded the whole history.
  'historyWhole',
  // 23 Nov 2026: Garmin as a source belongs to the one installed app that holds the key.
  'garminSource', 'garminProgress',
  // 25 Nov 2026: whether this device is kept in step with the rider's others is this device's own choice.
  'deviceChoice', 'connectOfferDone',
  // 3 Dec 2026: these two travel as lists of their own, combined entry by entry, never as one setting over another.
  RIDES_REMOVED, SENT,
  // 5 Dec 2026: each device's own read of the day, in its own file only.
  'dayReads',
  // 25 Nov 2026: after a backup file is restored here, a saved copy from other devices is asked about at once.
  'devicesAsk',
  // What's new is shown once on each device.
  'whatsNewSeen',
  // 2 Dec 2026: which way this device is kept in step (off, a folder, or the note), how the folder stands, and its hold on the folder.
  'deviceVia', 'folderSync', 'folderHold', 'deviceName', 'folderRides', 'folderWellnessWrote',
  // 11 Dec 2026 (Sources, Apple Health): this device's own bookkeeping, and Apple Health, which Apple allows phone by phone.
  // 22 Dec 2026 (Build 1): whether this device has worked out every past ride's Effective figures, and the sheet that says so.
  'effectiveReady', 'effectiveTotal', 'numbersChangedSeen',
  'readingsSeeded', 'readingSourcesApplied', 'healthRead', 'healthSave', 'healthProgress', 'healthWrote', 'folderHealth',
  // 24 Dec 2026: which removal of Apple Health's readings this device has carried out (the removal itself travels).
  'healthRemovedApplied', 'healthRemovedFolder',
  // 24 Dec 2026: the rider's numbers as Intervals.icu held them at this device's last sync.
  'serviceNumbers',
  // 26 Dec 2026: the copies this device has still to delete from Intervals.icu (sync/leaving).
  'leavingService']);
/**
 * Secrets never leave the device in the sync note: the Intervals.icu key and the
 * Claude key are pasted once on each device. A file backup may carry them, at
 * the rider's choice, so a restore from file is one step.
 */
export const SECRET_SETTINGS = new Set(['intervals', 'claudeKey', 'coachKey', 'garminPersonalKey']);
const inNote = (s: Settings) => !LOCAL_ONLY.has(s.key) && !SECRET_SETTINGS.has(s.key);
/**
 * What travels through the rider's own folder and backups but never into the note, which is kept in Intervals.icu
 * (Build 1, Stage 3): the STC history, STC tests' results, and the power of the ramp tests they are worked out with.
 */
export const notForService = (key: string): boolean => key === STC_HISTORY || key.startsWith('stcTest:') || key.startsWith('rampPower:');
/** Histories merged day by day: the thresholds', the STC's, and the breathing thresholds'. */
export const MERGED = [...HISTORY_KEYS, STC_HISTORY, BREATH_LOG] as const;
const mergeOne = (key: string, a: unknown, b: unknown): unknown => (key === BREATH_LOG ? mergeBreathLogs(a as BreathLog, b as BreathLog) : mergeHistories(a as ThresholdHistory, b as ThresholdHistory));
const sameOne = (key: string, a: unknown, b: unknown): boolean => (key === BREATH_LOG ? sameLog(a as BreathLog, b as BreathLog) : sameHistory(a as ThresholdHistory, b as ThresholdHistory));
const TOMBSTONE_DAYS = 120;

export interface DeviceSyncState {
  last?: string; pushed?: string; error?: string; device?: string;
  /** The name for its rider of the device that last wrote the note (10 Dec 2026), shown in place of its code. */
  deviceName?: string;
  /** The note in Intervals.icu is encrypted and this device cannot open it; the question is shown so the rider can unlock. */
  locked?: { question: string; at: string };
  /** A saved copy is in Intervals.icu and the rider has not yet said whether this device joins it (25 Nov 2026). */
  waiting?: { savedAt: string; device?: string; deviceName?: string };
  /** How large the saved copy is as Intervals.icu stores it, in characters, when last read or written here. */
  size?: number;
  /** Another of the rider's devices has moved to a folder (2 Dec 2026): this one says so and no longer writes the note. */
  moved?: Moved;
}

/**
 * Whether this device is kept in step with the rider's others through the note (25 Nov 2026). 'sync': it reads and
 * writes the note. 'separate': it never does; its plans and settings are its own. Unset on a device that was in step
 * before the choice existed (it stays in step), and on a new one until the rider chooses.
 */
export type DeviceChoice = 'sync' | 'separate';
export const DEVICE_CHOICE = 'deviceChoice';
/** Set when a backup file has just been restored on a device that has made no choice: a saved copy found next is asked about at once. */
export const DEVICES_ASK = 'devicesAsk';

/** How this device stands, for the screens: in step, separate, waiting for the rider's choice, or nothing to choose yet. */
export async function deviceStanding(): Promise<'sync' | 'separate' | 'waiting' | 'none'> {
  const choice = await getSetting<DeviceChoice | null>(DEVICE_CHOICE, null);
  if (choice) return choice;
  const st = await getSetting<DeviceSyncState | null>('deviceSync', null);
  return st?.last ? 'sync' : st?.waiting ? 'waiting' : 'none';
}

/**
 * Which way this device is kept in step with the rider's others (2 Dec 2026): not at all, through a folder in cloud
 * storage the rider already has, or through the note in Intervals.icu (the earlier way, kept for now). One at a time:
 * choosing one switches the others off on this device. Unset on a device from before the choice existed: it is on the
 * note unless it was kept separate.
 */
export type DeviceVia = 'off' | 'folder' | 'note';
export const DEVICE_VIA = 'deviceVia';
export async function deviceVia(): Promise<DeviceVia> {
  const v = await getSetting<DeviceVia | null>(DEVICE_VIA, null);
  if (v) return v;
  // From before the choice existed: on the note (which does nothing until Intervals.icu is connected), unless kept separate.
  return (await getSetting<DeviceChoice | null>(DEVICE_CHOICE, null)) === 'separate' ? 'off' : 'note';
}
/**
 * The mark a device leaves in the note when it moves to a folder: a setting that travels like any other, so every
 * device still on the note hears of it at its next round, says so, and stops writing the note. Without it a rider's
 * devices could drift apart with nothing said, some on the folder and some on the note. Cleared when the rider
 * chooses the note again.
 */
export const MOVED = 'movedToFolder';
export interface Moved { at: string; device: string; /** The device's name for its rider, when it has one. */ name?: string }

/** The rider's choice for this device. Choosing to be in step runs a round at once (this device and the note are combined). */
export async function chooseDevices(choice: DeviceChoice, c: IntervalsCredentials | null): Promise<DeviceSyncState> {
  await setSetting(DEVICE_CHOICE, choice);
  // The same choice, said as a way: in step through the note, or off. (A device on a folder is moved by chooseWay.)
  await setSetting(DEVICE_VIA, choice === 'sync' ? 'note' : 'off');
  const prev = (await getSetting<DeviceSyncState | null>('deviceSync', null)) ?? {};
  if (choice === 'separate' || !c) {
    const state: DeviceSyncState = { ...prev, waiting: undefined, error: undefined };
    await setSetting('deviceSync', state);
    listeners.forEach((l) => l());
    return state;
  }
  // A round already under way (the app's own, begun at its start) read the choice before it was made: it is let finish,
  // and a round of the rider's choosing follows, so "in step" combines now rather than at the next round (10 Dec 2026).
  if (running) await running.catch(() => undefined);
  return syncDevices(c);
}

/** Thrown by readRemote when the note is encrypted and this device holds no key that opens it. */
export class NoteLockedError extends Error {
  constructor(public question: string, public lock: LockEnvelope) { super('The note in Intervals.icu is encrypted; unlock it in Settings with your passphrase or by answering your question.'); }
}

export async function deviceId(): Promise<string> {
  let id = await getSetting<string | null>('deviceId', null);
  if (!id) {
    const ua = navigator.userAgent;
    const kind = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'device';
    id = `${kind}-${Math.random().toString(36).slice(2, 6)}`;
    await setSetting('deviceId', id);
  }
  return id;
}

/**
 * The device's name for its rider (2 Dec 2026): the one they typed in Settings, or what it is. An iPad tells a page it
 * is a Mac (so that sites give it their full pages) and so named itself "Mac-…"; it is told apart by its touch screen.
 * In a browser the name says so, since a browser copy and the app on the same computer are two devices.
 */
export const DEVICE_NAME = 'deviceName';
/**
 * `said`: what the installed app's own side says the device is (10 Dec 2026), which is better than any sign the page
 * has. In the iPhone and iPad app, before it has answered, an iPhone's pages say "iPhone" and anything else is an iPad.
 */
export function deviceKind(app: 'mac' | 'ios' | null = null, said: string | null = null): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const touch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 1;
  const what = said ? said : app === 'ios' ? (/iPhone/.test(ua) ? 'iPhone' : 'iPad') : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'iPad' : /Android/.test(ua) ? 'Android device' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : /Linux|CrOS/.test(ua) ? 'computer' : 'device';
  if (app) return what;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'A browser';
  return `${browser} on ${/^[AEIOUaeiou]/.test(what) ? 'an' : 'a'} ${what}`;   // "an iPad" (10 Dec 2026: was "a iPad")
}
let appKindNow: () => 'mac' | 'ios' | null = () => null;
let appDeviceNow: () => string | null = () => null;
/**
 * Told by the app at its start which installed app this is, if any, and what its own side says the device is (the
 * data layer does not reach into the shell).
 */
export function setAppKind(fn: () => 'mac' | 'ios' | null, device?: () => string | null): void { appKindNow = fn; if (device) appDeviceNow = device; }
/** What this device is called when the rider has not named it: "iPad", or "Safari on an iPad" in a browser. */
export const deviceDefaultName = (): string => deviceKind(appKindNow(), appDeviceNow());
export async function deviceName(): Promise<string> {
  return (await getSetting<string | null>(DEVICE_NAME, null))?.trim() || deviceDefaultName();
}

/** `note`: for the note in Intervals.icu, which leaves out what stays on the rider's devices. */
export async function localDoc(opts: { withSecrets?: boolean; note?: boolean } = {}): Promise<SyncDoc> {
  const cutoff = new Date(Date.now() - TOMBSTONE_DAYS * 864e5).toISOString();
  const keep = opts.withSecrets ? (s: Settings) => !LOCAL_ONLY.has(s.key) : inNote;
  const device = await deviceId(), name = await deviceName();
  // Read as one step (26 Dec 2026): table by table, a change made meanwhile was half in the document, a session taken
  // off its day and the one in its place not there yet, and the rider's other devices took that as the rider's wish.
  return db.transaction('r', [db.profile, db.settings, db.workouts, db.planned, db.dayNotes, db.plans, db.activityEdits, db.tombstones], async () => ({
    app: APP_NAME,
    schema: 2 as const,
    exportedAt: new Date().toISOString(),
    device,
    deviceName: name,
    profile: await db.profile.get('me'),
    settings: (await db.settings.toArray()).filter((s) => keep(s) && !(opts.note && notForService(s.key))),
    workouts: await db.workouts.toArray(),
    planned: await db.planned.toArray(),
    dayNotes: await db.dayNotes.toArray(),
    plans: await db.plans.toArray(),
    activityEdits: await db.activityEdits.toArray(),
    tombstones: (await db.tombstones.toArray()).filter((t) => t.at >= cutoff),
    ridesRemoved: await ridesRemoved(),
    sent: await sentAll(),
    dayReads: (await getSetting<unknown[] | null>('dayReads', null)) ?? [],
  }));
}

const t = (s?: string) => (s ? Date.parse(s) : 0);

/**
 * Merge a remote document into this device. Returns how many records changed
 * here and whether anything here is newer than, or missing from, the remote.
 */
/**
 * A calendar entry's completion is a fact (a recording was paired, or the rider
 * logged it); "missed", "sent" and "planned" are states a device works out for
 * itself, so a device that marked a session missed before it heard that another
 * device had completed it must not win on its newer stamp. The completion wins
 * unless the other side is an explicit undo by the rider: the recording refused
 * ("This was a different workout", which lists it in notActivityIds) or a
 * hand-logged completion taken back (undoneAt), and that undo is the newer change.
 */
export function completionWins(mine: PlannedWorkout, remote: PlannedWorkout): 'mine' | 'remote' | undefined {
  const done = (p: PlannedWorkout) => p.status === 'completed';
  if (done(mine) === done(remote)) return undefined;
  const [winner, other] = done(mine) ? [mine, remote] : [remote, mine];
  const refused = !!winner.activityId && !!other.notActivityIds?.includes(winner.activityId);
  const undone = !!other.undoneAt && t(other.undoneAt) > t(winner.updatedAt);
  if ((refused || undone) && t(other.updatedAt) > t(winner.updatedAt)) return winner === mine ? 'remote' : 'mine';
  return winner === mine ? 'mine' : 'remote';
}

/**
 * A session the rider moved, against a copy of it from a device that has not yet heard of the move (9 Dec 2026). That
 * device may since have marked its copy missed, the day it was on having passed, and a build before this one stamped
 * that mark as a change made then, later than the move: by "the later change wins" its copy took the move back on
 * every device. "Missed" is worked out by each device for itself, so the move wins over a copy that differs from it
 * only by the move and a missed mark. Any other change on that copy (the rider's own, on that device) is a real
 * change, and the later one wins as before.
 */
const MOVE_FIELDS = new Set(['date', 'status', 'icuEventId', 'userEdited', 'movedFrom', 'movedAt', 'updatedAt', 'reason']);
export function moveWins(mine: PlannedWorkout, remote: PlannedWorkout): 'mine' | 'remote' | undefined {
  if (mine.date === remote.date || t(mine.movedAt) === t(remote.movedAt)) return undefined;
  const [moved, other] = t(mine.movedAt) > t(remote.movedAt) ? [mine, remote] : [remote, mine];
  if (other.status !== 'missed' || t(other.updatedAt) <= t(moved.updatedAt)) return undefined;
  if (rest(moved, MOVE_FIELDS) !== rest(other, MOVE_FIELDS)) return undefined;
  return moved === mine ? 'mine' : 'remote';
}
/** Everything about a session but the given fields, to tell whether two copies differ in anything else. */
const rest = (p: PlannedWorkout, leave: Set<string>) => JSON.stringify(Object.keys(p).filter((k) => !leave.has(k) && (p as unknown as Record<string, unknown>)[k] !== undefined).sort().map((k) => [k, (p as unknown as Record<string, unknown>)[k]]));

/**
 * A session whose workout the rider replaced, against a copy of it from a device that has not yet heard of the
 * replacement (10 Dec 2026). The same as a move (moveWins): that device may since have marked its copy missed, and a
 * build from before 9 Dec stamped that mark as a change made then, later than the replacement, so its copy, with the
 * old workout, won on every device. The replacement wins over a copy that differs from it only by the replacement (and
 * by a move the other copy has not heard of either) and a missed mark. Any other change on that copy is a real change,
 * and the later one wins as before.
 */
const REPLACE_FIELDS = new Set(['workoutId', 'basis', 'status', 'icuEventId', 'activityId', 'userEdited', 'replacedAt', 'updatedAt']);
export function replaceWins(mine: PlannedWorkout, remote: PlannedWorkout): 'mine' | 'remote' | undefined {
  if (t(mine.replacedAt) === t(remote.replacedAt)) return undefined;
  const [changed, other] = t(mine.replacedAt) > t(remote.replacedAt) ? [mine, remote] : [remote, mine];
  if (other.status !== 'missed' || t(other.updatedAt) <= t(changed.updatedAt)) return undefined;
  // A move the other copy has heard of and this one has not is a change of its own: the later stamp decides.
  if (t(other.movedAt) > t(changed.movedAt)) return undefined;
  const fields = t(changed.movedAt) > t(other.movedAt) ? new Set([...REPLACE_FIELDS, ...MOVE_FIELDS]) : REPLACE_FIELDS;
  if (rest(changed, fields) !== rest(other, fields)) return undefined;
  return changed === mine ? 'mine' : 'remote';
}

/** What a merge did to this device, by kind of thing: for the preview before a first combine, and the guard on removals. */
export interface Tally { added: Record<string, number>; changed: Record<string, number>; removed: Record<string, number> }
export const newTally = (): Tally => ({ added: {}, changed: {}, removed: {} });
const count = (m: Record<string, number> | undefined, name: string) => { if (m) m[name] = (m[name] ?? 0) + 1; };

/** `note`: the document is the note in Intervals.icu, which is not owed what it never holds. */
export async function mergeRemote(remote: SyncDoc, tally?: Tally, note = false): Promise<{ applied: number; localNewer: boolean }> {
  let applied = 0;
  let localNewer = false;
  const remoteTomb = new Map((remote.tombstones ?? []).map((x) => [x.id, x.at]));
  const localTomb = new Map((await db.tombstones.toArray()).map((x) => [x.id, x.at]));

  await db.transaction('rw', [db.profile, db.settings, db.workouts, db.planned, db.dayNotes, db.plans, db.activityEdits, db.tombstones, ...RIDE_TABLES()], async () => untracked(async () => {
    // Tombstones: union; a remote tombstone newer than a local record deletes it.
    for (const [id, at] of remoteTomb) {
      const have = localTomb.get(id);
      if (!have || have < at) { await db.tombstones.put({ id, at }); localTomb.set(id, at); }
    }
    for (const [id, at] of localTomb) if (!remoteTomb.has(id) || remoteTomb.get(id)! < at) localNewer = true;

    // Plans, calendar entries and workouts have ids that are never reused: once deleted, an id stays
    // deleted, whatever a device that had not heard of the deletion later wrote to its copy (an old
    // build re-checking a plan it still had brought a deleted plan back, 20 Oct 2026). Settings,
    // day notes and the like are keyed by names and dates that can be written again, so there the
    // newest change still wins.
    const FOREVER = new Set(['plans', 'planned', 'workouts']);
    const mergeTable = async <R extends { updatedAt?: string }>(name: string, table: { get: (k: string) => Promise<R | undefined>; put: (r: R) => Promise<unknown>; delete: (k: string) => Promise<void>; toArray: () => Promise<R[]> }, remoteRows: R[], keyOf: (r: R) => string, local: (r: R) => boolean = () => true) => {
      const remoteKeys = new Set<string>();
      for (const r of remoteRows) {
        const key = keyOf(r);
        remoteKeys.add(key);
        const tomb = localTomb.get(`${name}:${key}`);
        // A record restored from a backup after it was deleted comes back; nothing else does.
        const restoredAfter = (row: R, at: string) => t((row as { restoredAt?: string }).restoredAt) > t(at);
        if (tomb && FOREVER.has(name) && restoredAfter(r, tomb)) { await db.tombstones.delete(`${name}:${key}`); localTomb.delete(`${name}:${key}`); }
        else if (tomb && (FOREVER.has(name) || t(tomb) >= t(r.updatedAt))) { if (FOREVER.has(name)) localNewer = true; continue; }   // deleted here
        const mine = await table.get(key);
        if (!mine) { await table.put(r); applied++; count(tally?.added, name); continue; }
        const done = name === 'planned' ? completionWins(mine as unknown as PlannedWorkout, r as unknown as PlannedWorkout) : undefined;
        const move = name === 'planned' && !done ? moveWins(mine as unknown as PlannedWorkout, r as unknown as PlannedWorkout) ?? replaceWins(mine as unknown as PlannedWorkout, r as unknown as PlannedWorkout) : undefined;
        const verdict = done ?? move;
        if (verdict === 'remote' || (verdict == null && t(r.updatedAt) > t(mine.updatedAt))) { await table.put(r); applied++; count(tally?.changed, name); }
        // The rider's move, or replacement, made here stands against another device's later missed mark. It is stamped
        // again, later than that mark, so a device on an older build, which goes only by the later stamp, takes it too.
        else if (move === 'mine') { await table.put({ ...mine, updatedAt: new Date(Math.max(Date.now(), t(r.updatedAt) + 1)).toISOString() }); localNewer = true; }
        else if (verdict === 'mine' || t(mine.updatedAt) > t(r.updatedAt)) localNewer = true;
        else if (JSON.stringify(mine) !== JSON.stringify(r)) localNewer = true;   // both unstamped (older builds) and different: this device's copy goes up
      }
      for (const mine of (await table.toArray()).filter(local)) {
        const key = keyOf(mine);
        if (remoteKeys.has(key)) continue;
        const tomb = remoteTomb.get(`${name}:${key}`);
        const restored = t((mine as { restoredAt?: string }).restoredAt) > t(tomb);
        if (tomb && !restored && (FOREVER.has(name) || t(tomb) >= t(mine.updatedAt))) { await table.delete(key); applied++; count(tally?.removed, name); }
        else localNewer = true;                                      // made here, not yet in the note
      }
    };

    if (remote.profile) {
      const mine = await db.profile.get('me');
      if (!mine) { await db.profile.put(remote.profile); applied++; count(tally?.added, 'profile'); }
      else {
        // Number by number, the later change to each winning: never one device's whole profile over another's
        // (1 Dec 2026: a copy that had sat unused put breathing thresholds set elsewhere back to nothing).
        const m = mergeProfile(mine, remote.profile);
        if (m.changedHere) { await db.profile.put(m.merged); await noteBreath(breathSetOf(mine), breathSetOf(m.merged), 'start'); applied++; count(tally?.changed, 'profile'); }
        if (m.localNewer) localNewer = true;
      }
    } else if (await db.profile.get('me')) localNewer = true;
    // Antogo's threshold histories (22 Nov 2026) are merged day by day, never one device's whole list over another's:
    // an entry added on the phone and one corrected on the laptop both stand.
    const isHistory = (s: Settings) => (MERGED as readonly string[]).includes(s.key);
    const kept = (s: Settings) => inNote(s) && !isHistory(s) && !(note && notForService(s.key));
    for (const key of MERGED) {
      if (note && notForService(key)) continue;
      const theirs = (remote.settings ?? []).find((s) => s.key === key);
      const mine = await db.settings.get(key);
      if (!theirs && !mine) continue;
      if (!mine) { await db.settings.put(theirs!); applied++; continue; }
      if (!theirs) { localNewer = true; continue; }
      const merged = mergeOne(key, mine.value, theirs.value);
      if (!sameOne(key, merged, mine.value)) { await db.settings.put({ key, value: merged, updatedAt: t(theirs.updatedAt) > t(mine.updatedAt) ? theirs.updatedAt : mine.updatedAt }); applied++; }
      if (!sameOne(key, merged, theirs.value)) localNewer = true;
    }
    await mergeTable<Settings>('settings', db.settings, (remote.settings ?? []).filter(kept), (s) => s.key, kept);
    await mergeTable<Workout>('workouts', db.workouts, remote.workouts ?? [], (w) => w.id);
    await mergeTable<PlannedWorkout>('planned', db.planned, remote.planned ?? [], (p) => p.id);
    await mergeTable<DayNote>('dayNotes', db.dayNotes, remote.dayNotes ?? [], (n) => n.date);
    await mergeTable<ActivePlan>('plans', db.plans, remote.plans ?? [], (p) => p.id);
    await mergeTable<ActivityEdit>('activityEdits', db.activityEdits, remote.activityEdits ?? [], (e) => e.id);
    // Activities deleted on purpose, and workouts sent to the bike computer: entry by entry, the later standing.
    // A document from before these existed says nothing about them, and is not owed them back.
    const gone = await mergeRemoved(remote.ridesRemoved, tally);
    applied += gone.applied;
    if (gone.localNewer && remote.ridesRemoved) localNewer = true;
    const sent = await mergeSent(remote.sent);
    applied += sent.applied;
    if (sent.localNewer && remote.sent) localNewer = true;
  }));
  return { applied, localNewer };
}

// ---- transport: the note, gzip + base64 ----
async function gzipBase64(text: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') return 'raw:' + btoa(unescape(encodeURIComponent(text)));
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  let bin = '';
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return 'gz:' + btoa(bin);
}
async function gunzipBase64(payload: string): Promise<string> {
  if (payload.startsWith('raw:')) return decodeURIComponent(escape(atob(payload.slice(4))));
  const bin = atob(payload.replace(/^gz:/, ''));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

/** How large the saved copy was, in characters as Intervals.icu stores it, the last time it was read or written here. */
let noteSize: number | undefined;

export async function readRemote(c: IntervalsCredentials): Promise<SyncDoc | null> {
  const note = await readBackupNote(c);
  if (!note) return null;
  let payload = note.payload;
  noteSize = payload.length;
  if (isSealed(payload)) {
    const sealed = decodeSealed(payload);
    const key = await getSetting<string | null>('noteKey', null);
    const opened = key ? await open(sealed, key) : null;
    if (opened == null) throw new NoteLockedError(sealed.lock.question, sealed.lock);
    // The lock that travels with the note is the current one (another device may have changed the passphrase); keep it.
    await setSetting('noteLock', sealed.lock);
    payload = opened;
  }
  const text = await gunzipBase64(payload);
  const doc = JSON.parse(text) as SyncDoc;
  if (!doc.tombstones) doc.tombstones = [];
  return doc;
}

export async function writeRemote(c: IntervalsCredentials): Promise<SyncDoc> {
  const doc = await localDoc({ note: true });
  let payload = await gzipBase64(JSON.stringify(doc));
  const key = await getSetting<string | null>('noteKey', null);
  const lock = await getSetting<LockEnvelope | null>('noteLock', null);
  if (key && lock) payload = encodeSealed(await seal(payload, key, lock));
  await writeBackupNote(c, payload);
  noteSize = payload.length;
  return doc;
}

// ---- the lock on the note ----

/** Whether this device holds a key for an encrypted note, and the question that goes with it. */
export async function lockStatus(): Promise<{ on: boolean; question?: string }> {
  const key = await getSetting<string | null>('noteKey', null);
  const lock = await getSetting<LockEnvelope | null>('noteLock', null);
  return { on: !!(key && lock), question: lock?.question };
}

/** Turn encryption on from this device (a fresh data key), or change the passphrase or question with the key this device holds. */
export async function setLock(passphrase: string, question: string, answer: string): Promise<void> {
  const key = (await getSetting<string | null>('noteKey', null)) ?? newDataKey();
  const lock = await makeLock(key, passphrase, question, answer);
  await setSetting('noteKey', key);
  await setSetting('noteLock', lock);
}

/** Turn encryption off from this device; the next push writes the note in the clear. */
export async function clearLock(): Promise<void> {
  await setSetting('noteKey', null);
  await setSetting('noteLock', null);
}

/**
 * Open a locked note on this device with the passphrase, or with the answer to
 * the question. On success the data key is kept here and the note is merged.
 */
export async function unlockNote(c: IntervalsCredentials, secret: string, by: 'passphrase' | 'answer'): Promise<boolean> {
  const note = await readBackupNote(c);
  if (!note || !isSealed(note.payload)) return true;
  const sealed = decodeSealed(note.payload);
  const key = by === 'passphrase' ? await unlockWithPassphrase(sealed.lock, secret) : await unlockWithAnswer(sealed.lock, secret);
  if (!key) return false;
  await setSetting('noteKey', key);
  await setSetting('noteLock', sealed.lock);
  // Giving the passphrase on this device is the rider asking for their saved copy here: the device is in step from now on.
  if (!(await getSetting<DeviceChoice | null>(DEVICE_CHOICE, null))) await setSetting(DEVICE_CHOICE, 'sync');
  const prev = (await getSetting<DeviceSyncState | null>('deviceSync', null)) ?? {};
  await setSetting('deviceSync', { ...prev, locked: undefined });
  return true;
}

let running: Promise<DeviceSyncState> | null = null;
let listeners: Array<() => void> = [];
/** Told after a round through the folder changed something here, as after one through the note. */
export function tellDeviceSync(): void { listeners.forEach((l) => l()); }
/** Screens re-read after a merge changed something here. */
export function onDeviceSync(fn: () => void): () => void { listeners.push(fn); return () => { listeners = listeners.filter((l) => l !== fn); }; }

/**
 * One round: read the note, merge it in, write back if this device has
 * anything newer. Concurrent calls share one round. Never throws; the state is
 * kept under the `deviceSync` setting for Settings to show.
 */
export function syncDevices(c: IntervalsCredentials): Promise<DeviceSyncState> {
  if (running) return running;
  running = (async () => {
    const prev = (await getSetting<DeviceSyncState | null>('deviceSync', null)) ?? {};
    try {
      const choice = await getSetting<DeviceChoice | null>(DEVICE_CHOICE, null);
      // A device kept separate neither reads nor writes the note; nor does one kept in step through a folder, or switched off.
      if (choice === 'separate') return prev;
      const via = await getSetting<DeviceVia | null>(DEVICE_VIA, null);
      if (via === 'folder' || via === 'off') return prev;
      const remote = await readRemote(c);
      // A device that has never been in step, finding a saved copy: nothing is combined until the rider says so. One that this
      // device wrote itself is no other device's (26 Dec 2026): the app was closed before it had noted that the round was done.
      if (!choice && !prev.last && remote && remote.device !== (await deviceId())) {
        const state: DeviceSyncState = { ...prev, error: undefined, waiting: { savedAt: remote.exportedAt, device: remote.device, ...(remote.deviceName ? { deviceName: remote.deviceName } : {}) }, ...(noteSize != null ? { size: noteSize } : {}) };
        await setSetting('deviceSync', state);
        if (!prev.waiting) listeners.forEach((l) => l());
        return state;
      }
      let applied = 0, push = true, from: string | undefined, fromName: string | undefined;
      if (remote) {
        const r = await mergeRemote(remote, undefined, true);
        applied = r.applied; push = r.localNewer; from = remote.device; fromName = remote.deviceName;
      }
      const now = new Date().toISOString();
      const state: DeviceSyncState = { last: now, pushed: prev.pushed, device: from, ...(fromName ? { deviceName: fromName } : {}) };
      // Another device has moved to a folder: this one has taken in what the note held, says so, and writes no more.
      const moved = await getSetting<Moved | null>(MOVED, null);
      if (moved && moved.device !== (await deviceId())) { state.moved = moved; push = false; }
      if (push) { await writeRemote(c); state.pushed = now; }
      if (noteSize != null) state.size = noteSize;
      await setSetting('deviceSync', state);
      // The first round makes this device one that is in step, which Settings' restore goes by (26 Dec 2026).
      if (applied || !prev.last || !!state.moved !== !!prev.moved) listeners.forEach((l) => l());
      return state;
    } catch (e) {
      if (e instanceof NoteLockedError) {
        // Nothing is pushed: writing this device's data in the clear over an encrypted note would undo the lock.
        const state: DeviceSyncState = { ...prev, error: undefined, locked: { question: e.question, at: new Date().toISOString() } };
        await setSetting('deviceSync', state).catch(() => {});
        return state;
      }
      const state: DeviceSyncState = { ...prev, error: `${new Date().toISOString()} ${(e as Error).message}` };
      await setSetting('deviceSync', state).catch(() => {});
      return state;
    } finally { running = null; }
  })();
  return running;
}

/** A push a few seconds after the last local change, so edits reach the note without a Sync tap. */
let timer: Later | undefined;
export function schedulePush(getCredentials: () => Promise<IntervalsCredentials | null>, delayMs = 4000): void {
  timer?.cancel();
  timer = later(async () => { const c = await getCredentials(); if (c) await syncDevices(c); }, delayMs);
}
