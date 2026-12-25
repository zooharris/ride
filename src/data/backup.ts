import { mergeReadings, plainDays, takeReadings, UNRECORDED } from './sources';
import { appShareFiles, appSharesFiles, inApp } from '../shell';
import { APP_NAME, BACKUP_FILE_PREFIX } from '../appName';
import { db, noteBreath, setSetting, type KeptFile, type OwnRecord } from './db';
import type { Ride, Wellness } from '../engine/types';
import { today } from '../engine/load';

import { recheckReady } from './metrics';
import { SCORING_RULES } from '../engine/load';
import { LOCAL_ONLY, localDoc, MERGED, mergeRemote, readRemote, SECRET_SETTINGS, syncDevices, type SyncDoc } from './devicesync';
import { duringRestore, untracked } from './db';
import { restoredProfile } from '../engine/profileMerge';
import { BREATH_LOG, breathSetOf, mergeBreathLogs, type BreathLog } from '../engine/breathLog';
import type { IntervalsCredentials } from '../sync/intervals';
import type { Recording } from '../player/types';
import { zipEntries, zipRead, zipStore } from '../import/zip';

/**
 * A backup file: the document the sync across devices keeps, plus what only this device holds that is still the
 * rider's (12 Nov 2026, "back up everything"): the ride player's recordings kept here, and this device's player
 * preferences and coach conversations. Older backups have neither and still restore.
 */
export type Backup = SyncDoc & { recordings?: Recording[]; history?: BackupHistory; /** The keys left out at the rider's wish (24 Dec 2026), by the service each is for; absent when none were, or there were none. */ keysLeftOut?: string[] };
/** What each key is for, in the words said where one was left out. */
const KEY_FOR: Record<string, string> = { intervals: 'Intervals.icu', coachKey: 'your coach', claudeKey: 'your coach', garminPersonalKey: 'Garmin' };
const holdsKey = (s: { key: string; value: unknown }) => SECRET_SETTINGS.has(s.key) && !!(typeof s.value === 'string' ? s.value.trim() : s.value);

/**
 * Stage 0 (22 Nov 2026): the rider's whole history in the backup, so it is not tied to one browser or to the data
 * service still being able to send it: every activity and day of wellness on this device, and each activity's
 * original file (as base64 text). Older backups have none and still restore.
 */
export interface BackupHistory {
  rides: Ride[];
  wellness: Wellness[];
  files: Array<{ id: string; date: string; status: KeptFile['status']; at: string; why?: string; b64?: string }>;
  /**
   * Sources (11 Dec 2026): every reading with the source it came from. An older copy of Antogo reads only `wellness`,
   * which holds the days worked out without Apple Health; a newer one takes these.
   */
  readings?: import('./sources').Reading[];
  /** Activities read from Apple Health, and their files: apart from `rides` and `files`, which an older copy reads. */
  health?: { rides: Ride[]; files: BackupHistory['files'] };
  /**
   * What Antogo worked out for each activity, and the figures the activity came with, the device's own energy figure
   * among them (22 Dec 2026). Without it a restored activity had only Antogo's estimate the next time it was worked out.
   * An older copy of Antogo does not read this and restores as it always has.
   */
  own?: OwnRecord[];
  /** Each time files were brought in, so that it can still be undone after a restore (24 Dec 2026). */
  imports?: import('../import/importer').ImportBatch[];
}

/** Bytes as base64 text, in pieces so a large file never overflows the call stack. */
export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/**
 * The device's own settings that are the rider's, not the device's, so a full backup carries them: the ride
 * player's preferences, the ramp step, the coach's conversations and last re-check, and the Progress overlays.
 * Paired sensors, caches, the note's key and history depth stay with the device.
 */
export const BACKUP_ALSO = new Set(['coachChat', 'chartChat', 'coachRecheck', 'progressOverlays', 'playerSound', 'playerAutoPause', 'playerGuard', 'playerSmoothing', 'rampStep']);

/**
 * Everything the app alone owns, in one JSON file: the same document the sync
 * across devices keeps in Intervals.icu, with the additions above and, since
 * Stage 0 (22 Nov 2026), the whole history: activities, wellness and each
 * activity's original file, which may not come back from the data service. The service's API key is
 * included so a restore is a one-step job; keep the file where you keep
 * passwords. `keys: false` leaves them out (24 Dec 2026). The sync note never carries the keys.
 */
export async function makeBackup(opts: { files?: boolean; keys?: boolean } = {}): Promise<Backup> {
  const inline = opts.files !== false;
  const doc = await localDoc({ withSecrets: true });
  const left = opts.keys === false ? [...new Set(doc.settings.filter(holdsKey).map((s) => KEY_FOR[s.key]))] : [];
  if (opts.keys === false) doc.settings = doc.settings.filter((s) => !SECRET_SETTINGS.has(s.key));
  const extra = (await db.settings.toArray()).filter((x) => BACKUP_ALSO.has(x.key));
  const have = new Set(doc.settings.map((x) => x.key));
  const recordings = (await db.recordings.toArray()).filter((r) => r.status !== 'discarded');
  const allRides = await db.rides.toArray();
  const allFiles = await db.files.toArray();
  const meta = (f: KeptFile) => ({ id: f.id, date: f.date, status: f.status, at: f.at, ...(f.why ? { why: f.why } : {}), ...(f.health ? { health: f.health } : {}), ...(inline && f.bytes ? { b64: toB64(f.bytes) } : {}) });
  const healthIds = new Set(allRides.filter((r) => r.health).map((r) => r.id));
  const history: BackupHistory = {
    rides: allRides.filter((r) => !r.health),
    wellness: await plainDays(),
    files: allFiles.filter((f) => !f.health && !healthIds.has(f.id)).map(meta),
    readings: await db.readings.toArray(),
    health: { rides: allRides.filter((r) => r.health), files: allFiles.filter((f) => f.health || healthIds.has(f.id)).map(meta) },
    own: await db.own.toArray(),
    imports: await db.imports.toArray(),
  };
  return { ...doc, settings: [...doc.settings, ...extra.filter((x) => !have.has(x.key))], recordings, history, ...(left.length ? { keysLeftOut: left } : {}) };
}

/** What a backup holds, in words, for the question before a restore. */
export function backupSummary(text: string): { ok: boolean; words: string; exportedAt?: string } {
  try {
    const d = JSON.parse(text) as Omit<Partial<Backup>, 'schema'> & { schema?: number };
    if ((d.schema !== 1 && d.schema !== 2) || !d.profile) return { ok: false, words: 'This is not a backup file this app can read.' };
    const n = (x: unknown[] | undefined, one: string, many: string) => `${x?.length ?? 0} ${(x?.length ?? 0) === 1 ? one : many}`;
    return { ok: true, exportedAt: d.exportedAt, words: [n(d.planned, 'calendar entry', 'calendar entries'), n(d.workouts, 'workout', 'workouts'), n(d.plans, 'plan', 'plans'), ...(d.recordings?.length ? [n(d.recordings, 'ride recording', 'ride recordings')] : []),
      ...(d.history?.rides.length ? [n(d.history.rides, 'activity', 'activities')] : []),
      ...(d.history?.wellness.length ? [n(d.history.wellness, 'day of wellness', 'days of wellness')] : []),
      ...(d.history?.files.some((f) => f.b64) ? [n(d.history.files.filter((f) => f.b64), 'original activity file', 'original activity files')] : [])].join(', ') };
  } catch { return { ok: false, words: 'This is not a backup file this app can read.' }; }
}

/** The backup's suggested name carries the time of day as well as the date (2 Dec 2026), so two made on one day sit side by side: antogo-backup-2026-12-02-2105.zip. */
export function backupFileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${BACKUP_FILE_PREFIX}-backup-${today()}-${two(now.getHours())}${two(now.getMinutes())}.zip`;
}

/** The backup's own document inside the archive, and the folder its original activity files sit in. */
export const BACKUP_DOC = 'backup.json';
const FILES_DIR = 'activity-files/';
/** An activity's original file as it is named in the archive: its day and id, so the folder reads in order. */
const fileEntry = (f: Pick<KeptFile, 'id' | 'date'>, bytes: Uint8Array) => `${FILES_DIR}${f.date}_${encodeURIComponent(f.id)}.${bytes[0] === 0x1f && bytes[1] === 0x8b ? 'fit.gz' : bytes[8] === 0x2e && bytes[9] === 0x46 ? 'fit' : 'bin'}`;
const HEALTH_FILES_DIR = 'health-files/';
const healthEntryId = (name: string) => { const m = /^health-files\/\d{4}-\d{2}-\d{2}_(.+?)\.(?:fit\.gz|fit|bin)$/.exec(name); return m ? decodeURIComponent(m[1]) : undefined; };
const entryId = (name: string) => { const m = /^activity-files\/\d{4}-\d{2}-\d{2}_(.+?)\.(?:fit\.gz|fit|bin)$/.exec(name); return m ? decodeURIComponent(m[1]) : undefined; };

/**
 * The backup as one archive (22 Nov 2026): the document, and each activity's original file beside it as the file it
 * is, not as text inside the document. So a history of any size the device can hold backs up (one document with years
 * of files in it passes what a browser can hold as text), and the rider can open the archive and find their files.
 */
export async function makeBackupArchive(opts: { keys?: boolean } = {}): Promise<Blob> {
  const doc = await makeBackup({ files: false, ...opts });
  const entries: Array<{ name: string; data: Uint8Array }> = [{ name: BACKUP_DOC, data: new TextEncoder().encode(JSON.stringify(doc)) }];
  const healthIds = new Set((doc.history?.health?.files ?? []).map((f) => f.id));
  // Files made from Apple Health workouts sit in a folder of their own, which an older copy of Antogo does not read.
  await db.files.each((f) => { if (f.status === 'kept' && f.bytes) entries.push({ name: healthIds.has(f.id) ? fileEntry(f, f.bytes).replace(FILES_DIR, HEALTH_FILES_DIR) : fileEntry(f, f.bytes), data: f.bytes }); });
  return zipStore(entries);
}

const isZip = async (b: Blob) => { const h = new Uint8Array(await b.slice(0, 2).arrayBuffer()); return h[0] === 0x50 && h[1] === 0x4b; };

/** What a backup file holds, in words: an archive (since 22 Nov 2026) or the single document earlier backups were. */
export async function backupSummaryOf(file: Blob): Promise<{ ok: boolean; words: string; exportedAt?: string }> {
  if (!(await isZip(file))) return backupSummary(await file.text());
  try {
    const entries = await zipEntries(file);
    const doc = entries.find((e) => e.name === BACKUP_DOC);
    if (!doc) return { ok: false, words: 'This is not a backup file this app can read.' };
    const sum = backupSummary(new TextDecoder().decode(await zipRead(file, doc)));
    const n = entries.filter((e) => entryId(e.name)).length;
    return sum.ok && n ? { ...sum, words: `${sum.words}, ${n} original activity ${n === 1 ? 'file' : 'files'}` } : sum;
  } catch { return { ok: false, words: 'This is not a backup file this app can read.' }; }
}

/** Restore from a backup file of either kind. The archive's activity files are added one at a time where this device lacks them. */
export async function restoreBackupFile(file: Blob, mode: RestoreMode = 'device'): Promise<Restored> {
  if (!(await isZip(file))) return restoreBackup(await file.text(), mode);
  const entries = await zipEntries(file);
  const doc = entries.find((e) => e.name === BACKUP_DOC);
  if (!doc) throw new Error('This is not a backup file this app can read.');
  const text = new TextDecoder().decode(await zipRead(file, doc));
  const out = await restoreBackup(text, mode);
  const hist = (JSON.parse(text) as Backup).history;
  const meta = new Map([...(hist?.files ?? []), ...(hist?.health?.files ?? [])].map((f) => [f.id, f as BackupHistory['files'][number] & { health?: string }]));
  const have = new Set((await db.files.where('status').equals('kept').primaryKeys()) as string[]);
  for (const e of entries) {
    const id = entryId(e.name) ?? healthEntryId(e.name);
    if (!id || have.has(id)) continue;
    const bytes = await zipRead(file, e);
    const m = meta.get(id);
    await db.files.put({ id, date: m?.date ?? e.name.replace(/^[^/]+\//, '').slice(0, 10), status: 'kept', at: m?.at ?? new Date().toISOString(), bytes, size: bytes.byteLength, ...(m?.health ? { health: m.health } : {}) });
  }
  return out;
}

/** The file's name once it has been handed over; nothing when the rider closed the share sheet without saving it. */
export async function downloadBackup(opts: { keys?: boolean } = {}): Promise<string | undefined> {
  const blob = await makeBackupArchive(opts);
  const file = new File([blob], backupFileName(), { type: 'application/zip' });
  // On iOS the share sheet is the way into iCloud Drive; elsewhere a download.
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  // The iPhone and iPad app: the system's share and save sheet, through the app's own side (Files, iCloud Drive, AirDrop).
  if (appSharesFiles()) {
    if (!await appShareFiles([{ name: file.name, mime: file.type, data: new Uint8Array(await blob.arrayBuffer()) }])) return;
    await db.settings.put({ key: 'lastBackup', value: new Date().toISOString() });
    return file.name;
  }
  // The installed app on a Mac saves a file as a computer does.
  if (!inApp() && nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${APP_NAME} backup` });
      await db.settings.put({ key: 'lastBackup', value: new Date().toISOString() });
      return file.name;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
  await db.settings.put({ key: 'lastBackup', value: new Date().toISOString() });
  return file.name;
}

/**
 * How a backup is brought onto this device (25 Nov 2026). An older backup once came in marked as changed at the
 * moment of the restore, so a device that then joined the rider's others replaced their newer data with it.
 *
 * - 'device': this device's own data is replaced with the backup's, each item at the age the backup records. It is
 *   this device's state as it was; if the device later joins others, the newer version of each item wins, and what
 *   the others have deleted since stays deleted. For a device that is not in step with others.
 * - 'add': the backup is combined with what is here as another device's copy would be: the newer version of each item
 *   wins, nothing newer is replaced, deletions stand. For a device already in step.
 * - 'everywhere': "put everything back as it was". The backup's versions are marked as restored now, so they win on
 *   every device at the next merge, and what was deleted since the backup comes back. The one deliberate way to undo.
 */
export type RestoreMode = 'device' | 'add' | 'everywhere';

/** What a restore did. `kept`: the rider's thresholds and histories this device had and the backup lacks, which stay, in words. */
export interface Restored { workouts: number; planned: number; kept: string[]; /** Keys the backup was made without and this device does not have either: the rider enters them again. */ enterAgain?: string[] }
/** Said after a restore that leaves keys to be entered again. */
export const enterAgainWords = (r: Pick<Restored, 'enterAgain'>): string | undefined => (r.enterAgain?.length
  ? `Enter your ${r.enterAgain.length > 1 ? 'keys' : 'key'} again\n\nThis backup was made without your keys. Everything else in it is restored. Enter the ${r.enterAgain.length > 1 ? 'keys' : 'key'} for ${r.enterAgain.length > 1 ? `${r.enterAgain.slice(0, -1).join(', ')} and ${r.enterAgain[r.enterAgain.length - 1]}` : r.enterAgain[0]} in Settings, Connections.` : undefined);
/** "Kept from this device, because the backup does not have them: ...", or nothing to say. */
export const keptWords = (kept: string[]): string | undefined => (kept.length
  ? `Some of your numbers were kept\n\nThis backup does not have ${kept.length > 1 ? `your ${kept.slice(0, -1).join(', ')} or ${kept[kept.length - 1]}` : `your ${kept[0]}`}, so ${kept.length > 1 ? 'they stay' : 'it stays'} as ${kept.length > 1 ? 'they were' : 'it was'} on this device. Everything the backup does have is restored.` : undefined);
/** A measured result: kept like a threshold when the backup lacks it. */
const RESULTS = /^(testResult|stcTest|rampPower):/;
const HISTORY_WORDS: Record<string, string> = { ftpHistory: 'FTP history', lthrHistory: 'threshold heart-rate history on the bike', footLthrHistory: 'threshold heart-rate history on foot', stcHistory: 'STC and recovery', [BREATH_LOG]: '' };

/**
 * Bring a backup (a file, or the note in Intervals.icu) onto this device, in one of the ways above. Keys this
 * device already holds are kept when the backup brings none (the note never carries them), so a restore from the
 * note does not disconnect the device.
 *
 * A restore replaces what the backup has. A threshold, zone table, threshold history or test result it lacks is kept
 * from this device (22 Dec 2026): an older backup knows nothing of it, and never takes it away.
 */
export async function restoreBackup(text: string, mode: RestoreMode = 'device'): Promise<Restored> {
  const data = JSON.parse(text) as Omit<Backup, 'schema'> & { schema: number };
  if ((data.schema !== 1 && data.schema !== 2) || !data.profile) throw new Error('This is not a backup file this app can read.');
  let kept: string[] = [];
  if (mode === 'add') {
    await mergeRemote({ ...(data as unknown as SyncDoc), tombstones: data.tombstones ?? [] });
  } else {
    const strip = <R extends { updatedAt?: string }>(r: R): R => { const { updatedAt: _u, ...rest } = r; return rest as R; };
    const incomingKeys = new Set((data.settings as Array<{ key: string }>).map((s) => s.key));
    // This device's keys, and what belongs to the device itself (its paired sensors, its id, the note's key), are kept when the backup brings none.
    const keptSecrets = (await db.settings.toArray()).filter((s) => (SECRET_SETTINGS.has(s.key) || LOCAL_ONLY.has(s.key)) && !incomingKeys.has(s.key));
    const settingsHere = await db.settings.toArray(), here = await db.profile.get('me');
    const keptHistories = settingsHere.filter((s) => ((MERGED as readonly string[]).includes(s.key) || RESULTS.test(s.key)) && !incomingKeys.has(s.key));
    const restored = restoredProfile(here, data.profile);
    const logHere = settingsHere.find((s) => s.key === BREATH_LOG)?.value as BreathLog | undefined;
    kept = [...restored.kept, ...keptHistories.filter((s) => (s.value as { entries?: unknown[] } | null)?.entries?.length).map((s) => HISTORY_WORDS[s.key]).filter(Boolean)];
    // The breathing history only grows: this device's entries and the backup's, and what the restore takes out of use.
    const keepLog = async () => {
      const cur = (await db.settings.get(BREATH_LOG))?.value as BreathLog | undefined;
      if (logHere || cur) await db.settings.put({ key: BREATH_LOG, value: mergeBreathLogs(cur, logHere) });
      await noteBreath(breathSetOf(here), breathSetOf(restored.profile), 'start');
    };
    const ids = (rows: unknown[] | undefined, table: string) => (rows ?? []).map((r) => `${table}:${(r as { id: string }).id}`);
    await duringRestore(() => db.transaction('rw', [db.profile, db.settings, db.workouts, db.planned, db.dayNotes, db.plans, db.activityEdits, db.sync, db.tombstones], async () => {
      await untracked(async () => {
        await db.profile.clear();
        await db.settings.clear();
        await db.workouts.clear();
        await db.planned.clear();
        await db.dayNotes.clear();
        await db.plans.clear();
        await db.activityEdits.clear();
        await db.sync.clear();
      });
      if (mode === 'device') {
        // Every item keeps the stamp the backup holds for it, and the backup's own record of deletions replaces this device's.
        await untracked(async () => {
          await db.tombstones.clear();
          if (data.tombstones?.length) await db.tombstones.bulkPut(data.tombstones);
          await db.profile.put(restored.profile as never);
          await db.settings.bulkPut(data.settings as never[]);
          if (keptSecrets.length) await db.settings.bulkPut(keptSecrets);
          if (keptHistories.length) await db.settings.bulkPut(keptHistories);
          await keepLog();
          await db.workouts.bulkPut(data.workouts as never[]);
          await db.planned.bulkPut(data.planned as never[]);
          if (data.dayNotes) await db.dayNotes.bulkPut(data.dayNotes as never[]);
          if (data.plans) await db.plans.bulkPut(data.plans as never[]);
          if (data.activityEdits) await db.activityEdits.bulkPut(data.activityEdits as never[]);
          if (data.sync) await db.sync.bulkPut(data.sync as never[]);
        });
        return;
      }
      // The profile is put back as a deliberate change of every number, now: merged number by number with the
      // rider's other devices (see profileMerge), the backup's numbers are then the latest of each, and win.
      // Each is named: a time for the record as a whole says only when it was written (23 Dec 2026).
      const { setAt: _s, ...numbers } = strip(restored.profile), now = new Date().toISOString();
      await db.profile.put({ ...numbers, changed: Object.fromEntries(['*', ...Object.keys(numbers).filter((k) => k !== 'id' && k !== 'changed')].map((k) => [k, now])) } as never);
      await db.settings.bulkPut((data.settings as never[]).map(strip));
      if (keptSecrets.length) await untracked(() => db.settings.bulkPut(keptSecrets));
      if (keptHistories.length) await untracked(() => db.settings.bulkPut(keptHistories));
      await keepLog();
      // Plans, sessions and workouts are marked as restored: that is the one thing that brings back a
      // record deleted after the backup was made (deletions are otherwise final across devices).
      const restoredAt = new Date().toISOString();
      const restore = <R extends { updatedAt?: string }>(r: R): R => ({ ...strip(r), restoredAt });
      await db.tombstones.bulkDelete([...ids(data.workouts, 'workouts'), ...ids(data.planned, 'planned'), ...ids(data.plans, 'plans')]);
      await db.workouts.bulkPut((data.workouts as never[]).map(restore));
      await db.planned.bulkPut((data.planned as never[]).map(restore));
      if (data.dayNotes) await db.dayNotes.bulkPut((data.dayNotes as never[]).map(strip));
      if (data.plans) await db.plans.bulkPut((data.plans as never[]).map(restore));
      if (data.activityEdits) await db.activityEdits.bulkPut((data.activityEdits as never[]).map(strip));
      if (data.sync) await db.sync.bulkPut(data.sync as never[]);
    }));
  }
  // Ride recordings belong to this device and are never cleared by a restore: the backup's are added where this device lacks them.
  if (data.recordings?.length) {
    const here = new Set((await db.recordings.toArray()).map((r) => r.id));
    await db.recordings.bulkPut(data.recordings.filter((r) => !here.has(r.id)));
  }
  // The history (Stage 0): activities, wellness and original files are added where this device lacks them; what is here stays.
  if (data.history) {
    const h = data.history;
    const haveR = new Set((await db.rides.toCollection().primaryKeys()) as string[]);
    // The rule change of 21 Oct 2026 is older than any backup with a history: its activities are not scored again at the
    // next launch, which would move every load by heart rate to the zones of today (22 Dec 2026).
    if (!haveR.size && h.rides.length) await setSetting('scoringRules', SCORING_RULES);
    await db.rides.bulkPut(h.rides.filter((r) => !haveR.has(r.id)));
    // The record goes with its activity: only for one that came from this backup.
    if (Array.isArray(h.own)) await db.own.bulkPut(h.own.filter((o) => !haveR.has(o.id)));
    // A run of bringing files in is put back only where all its activities came from this backup: undone here, it takes out nothing that was here before.
    if (Array.isArray(h.imports)) { const known = new Set((await db.imports.toCollection().primaryKeys()) as string[]); await db.imports.bulkPut(h.imports.filter((b) => b?.id && !known.has(b.id) && Array.isArray(b.rides) && Array.isArray(b.wellness) && !b.rides.some((id) => haveR.has(id)))); }
    // Readings by source where the backup has them (11 Dec 2026); an older backup's days, as readings whose source was not recorded.
    if (Array.isArray(h.readings)) await mergeReadings(h.readings);
    else await takeReadings(UNRECORDED, (h.wellness ?? []).filter((w) => w && typeof w.date === 'string'), { fill: true, echo: true });
    if (h.health?.rides?.length) await db.rides.bulkPut(h.health.rides.filter((r) => !haveR.has(r.id)));
    const haveF = new Set((await db.files.where('status').equals('kept').primaryKeys()) as string[]);
    // A file listed as kept whose bytes are not in this document sits beside it in the archive and is added from there.
    await db.files.bulkPut([...h.files, ...(h.health?.files ?? [])].filter((f) => !haveF.has(f.id) && (f.b64 || f.status !== 'kept')).map((f) => {
      const bytes = f.b64 ? fromB64(f.b64) : undefined;
      const hf = (f as { health?: string }).health;
      return { id: f.id, date: f.date, status: f.status, at: f.at, ...(f.why ? { why: f.why } : {}), ...(hf ? { health: hf } : {}), ...(bytes ? { bytes, size: bytes.byteLength } : {}) };
    }));
  }
  // Activities from a backup made before Antogo's own metrics have no Effective figures yet: the conventional ones lead
  // again until they are worked out (Build 1, Stage 1).
  await recheckReady();
  const here = new Set((await db.settings.toArray()).filter(holdsKey).map((s) => KEY_FOR[s.key]));
  const enterAgain = (data.keysLeftOut ?? []).filter((k) => typeof k === 'string' && !here.has(k));
  return { workouts: data.workouts.length, planned: data.planned.length, kept, ...(enterAgain.length ? { enterAgain } : {}) };
}

/** The note in Intervals.icu is kept in step by the sync across devices; this runs one round of it. */
export async function autoBackup(c: IntervalsCredentials, _force = false): Promise<{ ok: boolean; when?: string; error?: string }> {
  const s = await syncDevices(c);
  return s.error && (!s.last || s.error > s.last) ? { ok: false, error: s.error.replace(/^\S+ /, ''), when: s.last } : { ok: true, when: s.last };
}

export async function fetchAutoBackup(c: IntervalsCredentials): Promise<{ text: string; exportedAt: string } | null> {
  const doc = await readRemote(c);
  return doc ? { text: JSON.stringify(doc), exportedAt: doc.exportedAt } : null;
}
