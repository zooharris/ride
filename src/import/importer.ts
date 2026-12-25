import { dropReadings, takeReadings } from '../data/sources';
import { noteRideRemoved, removalOf, ridesRemoved, takeBackRemoval } from '../data/marks';
import { db, getSetting, type KeptFile, riderProfile } from '../data/db';
import type { Profile, Ride, Wellness } from '../engine/types';
import { durationFor, sportOf, uploadActivityFile } from '../sync/intervals';
import { NOT_ACTIVITY, readActivityFile, type ParsedActivity } from './readers';
import { zipEntries, zipRead, type ZipEntry } from './zip';
import { fillDays, wellnessFile, wellnessFromJson } from './wellnessExport';
import { applyRec, keepThumb, workOut } from '../sync/ownService';
import { refreshThresholds } from '../data/thresholds';
import { thresholdsOf } from '../engine/thresholdCtx';
import { periodsOf, type Period } from '../engine/thresholdHistory';
import { hasRidePower } from '../engine/metrics';

/**
 * Bringing activities and wellness in from files (Stage 1, 22 Nov 2026): one file, many, a folder, or a whole-account
 * export. Nothing is sent anywhere unless the rider has asked for files to be added to their Intervals.icu too. An
 * activity already here is never added twice (the duplicate rule below); its file is kept with it instead.
 */

/** The setting: also add files brought in to the rider's Intervals.icu (off unless the rider turns it on). */
export const UPLOAD_IMPORTS = 'uploadImports';

/** The duplicate rule: the same kind, starting within 2 minutes, lasting within 10% of each other. */
export { sameActivity, type Same } from './same';
import { sameActivity } from './same';

const PART: Array<[number, string]> = [[5, 'Night'], [12, 'Morning'], [17, 'Afternoon'], [21, 'Evening'], [24, 'Night']];
const NOUN: Record<Ride['sport'], string> = { ride: 'ride', walk: 'walk', run: 'run', strength: 'strength session', mobility: 'mobility session', other: 'activity' };

/** An activity from a file, as the app holds activities. */
export function rideFromParsed(p: ParsedActivity): Ride {
  const avg = p.distanceM && (p.movingS || p.elapsedS) ? p.distanceM / (p.movingS || p.elapsedS) : undefined;
  const type = p.type === 'Ride' && p.streams && !p.streams.lat && !p.distanceM ? 'VirtualRide' : p.type;
  const sport = sportOf(type, avg);
  const hour = Number(p.startLocal.slice(11, 13));
  const part = PART.find(([h]) => hour < h)?.[1] ?? 'Morning';
  return {
    id: `file-${p.startUnix}-${type}`, date: p.startLocal.slice(0, 10), startTime: p.startLocal, startUtc: new Date(p.startUnix * 1000).toISOString(), startFromFile: true,
    name: `${part} ${NOUN[sport]}`, type, sport,
    seconds: durationFor(sport, p.movingS, p.elapsedS), movingSeconds: p.movingS, elapsedSeconds: p.elapsedS, ...(p.movingS && p.movingS < p.elapsedS ? { timerSeconds: p.movingS } : {}),
    distanceM: p.distanceM, elevationM: p.ascentM != null ? Math.round(p.ascentM) : undefined, elevationLossM: p.descentM != null ? Math.round(p.descentM) : undefined,
    calories: p.calories, averageSpeedMs: avg, device: p.device, source: 'file', scoreByDay: true, ...(p.ftp ? { ftpDevice: p.ftp } : {}),
  };
}

export interface ImportItem { name: string; read: () => Promise<Uint8Array> }
export interface ImportResult {
  added: number; already: number; wellnessDays: number; unreadable: Array<{ name: string; why: string }>; notRead: string[];
  /** Device files that are not activities (daily monitoring, settings and the like): counted, not listed. */
  notActivities: number;
  /** This run's record, when it added anything, so it can be undone. */
  batchId?: string;
  /**
   * What the files say the device's FTP was, in periods, and how the new rides were scored (Part E, 22 Nov 2026): only
   * when there is something in it for the rider to know or to decide (24 Dec 2026; see ftpFoundIn).
   */
  ftpFound?: FtpFound;
  /** Stopped by the rider before the end: how many of the files had been read, of how many. */
  stopped?: { read: number; of: number };
}

/** What the files brought in say the device's FTP was, and how the new rides among them were scored. */
export interface FtpFound {
  periods: Period[];
  /** New rides scored with the FTP from their own file; with Antogo's history; and not from power at all, as neither says what the FTP was on their date. */
  byDevice: number; byHistory: number; unknown: number;
  /** New rides whose own file says another FTP than the one they were scored with. */
  differ: number;
}

/**
 * One run of bringing files in, as it can be undone (22 Nov 2026): the activities it added, and for each day of
 * wellness the measures it added (and whether the day itself was new).
 */
export interface ImportBatch { id: string; at: string; label: string; rides: string[]; wellness: Array<{ date: string; keys: string[]; newDay: boolean }>;
  /** While it runs, and for good if the app closed before its end (24 Dec 2026): how many files had been read, of how many. `told`: the rider has been told. */
  part?: { read: number; of: number; told?: boolean } }
export interface ImportState { running: boolean; /** Every file is read, and the new activities are being worked out. */ scoring?: boolean; done: number; total: number; result?: ImportResult; error?: string }

let state: ImportState = { running: false, done: 0, total: 0 };
const listeners = new Set<(s: ImportState) => void>();
const emit = (patch: Partial<ImportState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l(state)); };
export function watchImport(fn: (s: ImportState) => void): () => void { listeners.add(fn); fn(state); return () => listeners.delete(fn); }
let cancelled = false;
export function cancelImport() { cancelled = true; }

const ACTIVITY = /\.(fit|fit\.gz|tcx|tcx\.gz|gpx|gpx\.gz)$/i;

/**
 * What a picked set of files holds: activity files, ZIPs (an archive of activities, or a whole-account export whose
 * own archives of activities are opened in turn), and the export's wellness files.
 */
export async function itemsOf(files: File[]): Promise<{ activities: ImportItem[]; wellness: ImportItem[]; skipped: string[] }> {
  const activities: ImportItem[] = [], wellness: ImportItem[] = [], skipped: string[] = [];
  const fromZip = async (blob: Blob, label: string, depth = 0): Promise<void> => {
    let entries: ZipEntry[];
    try { entries = await zipEntries(blob); } catch { skipped.push(label); return; }
    for (const e of entries) {
      if (e.name.endsWith('/')) continue;
      const nm = `${label} › ${e.name}`;
      if (ACTIVITY.test(e.name)) activities.push({ name: nm, read: () => zipRead(blob, e) });
      else if (/\.zip$/i.test(e.name) && depth < 2) { const inner = new Blob([await zipRead(blob, e) as unknown as BlobPart]); await fromZip(inner, nm, depth + 1); }
      else if (wellnessFile(e.name)) wellness.push({ name: nm, read: () => zipRead(blob, e) });
    }
  };
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    if (ACTIVITY.test(f.name)) activities.push({ name: path, read: async () => new Uint8Array(await f.arrayBuffer()) });
    else if (/\.zip$/i.test(f.name)) await fromZip(f, f.name);
    else if (wellnessFile(path)) wellness.push({ name: path, read: async () => new Uint8Array(await f.arrayBuffer()) });
    else skipped.push(path);
  }
  return { activities, wellness, skipped };
}

/** Bring files in. One run at a time; the screens are told when activities change. */
export async function importFiles(files: File[], onChanged: () => void): Promise<ImportResult> {
  if (state.running) throw new Error('An import is already running.');
  cancelled = false;
  const letGo = holdRun();
  const result: ImportResult = { added: 0, already: 0, wellnessDays: 0, unreadable: [], notRead: [], notActivities: 0 };
  const batch: ImportBatch = { id: `imp-${Date.now()}`, at: new Date().toISOString(), label: files.length === 1 ? files[0].name : `${files.length} files`, rides: [], wellness: [] };
  emit({ running: true, scoring: false, done: 0, total: 0, result: undefined, error: undefined });
  try {
    const { activities, wellness, skipped } = await itemsOf(files);
    result.notRead.push(...skipped);
    emit({ total: activities.length + wellness.length });
    const p = await riderProfile();
    const upload = await getSetting<boolean>(UPLOAD_IMPORTS, false);
    const fresh: Ride[] = [];
    // The FTP each file says the device had set, so the summary can say what was found before anything is scored (Part E).
    const deviceFtp: Array<{ date: string; value: number | undefined }> = [];
    await refreshThresholds();
    let n = 0, saved = 0, shown = Date.now();
    const of = activities.length + wellness.length;
    // What has come in is on record as it comes, so a run the app's closing cuts short can be named, and undone.
    const keep = () => { saved = n; return db.imports.put({ ...batch, part: { read: n, of } }); };
    await keep();
    for (const item of activities) {
      if (cancelled) break;
      try {
        const bytes = await item.read();
        const parsed = await readActivityFile(item.name, bytes);
        if (parsed === NOT_ACTIVITY) result.notActivities++;
        else if (!parsed) result.unreadable.push({ name: item.name, why: 'not an activity file this app can read' });
        else {
          if (parsed.ftp) deviceFtp.push({ date: parsed.startLocal.slice(0, 10), value: parsed.ftp });
          const r = await addActivity(parsed, bytes, p ?? undefined, { defer: true });
          if (r === 'already') result.already++;
          else { result.added++; fresh.push(r); batch.rides.push(r.id); if (upload) await sendOn(r, bytes, item.name); }
        }
      } catch (e) { result.unreadable.push({ name: item.name, why: (e as Error).message }); }
      emit({ done: ++n });
      if (n - saved >= 20) { await keep(); await new Promise((res) => setTimeout(res, 0)); }
      // Every page works its figures out again when told, so with years of files that is every few seconds and not every few files.
      if (n === 1 || Date.now() - shown > SHOW_EVERY_MS) { shown = Date.now(); onChanged(); }
    }
    // Wellness: every file's days, then added where the device lacks them.
    const found = new Map<string, Partial<Wellness>>();
    for (const item of wellness) {
      if (cancelled) break;
      try {
        const json = JSON.parse(new TextDecoder().decode(await item.read()));
        const days = wellnessFromJson(json);
        if (!days.size) result.notRead.push(item.name);
        for (const [d, m] of days) found.set(d, { ...(found.get(d) ?? {}), ...m });
      } catch { result.notRead.push(item.name); }
      emit({ done: ++n });
    }
    if (found.size) {
      const have = new Map((await db.wellness.toArray()).map((w) => [w.date, w]));
      const add = fillDays(have, found);
      // Every reading the files gave is theirs (11 Dec 2026, Sources), so undoing the run takes all of them away again.
      for (const [date, m] of found) {
        const keys = Object.keys(m).filter((k) => (m as Record<string, unknown>)[k] != null);
        if (keys.length) batch.wellness.push({ date, newDay: !have.get(date), keys });
      }
      // Kept as the files' readings (11 Dec 2026, Sources).
      await takeReadings('file', [...found].map(([date, m]) => ({ ...m, date })));
      result.wellnessDays = add.length;
    }
    if (cancelled && n < of) result.stopped = { read: n, of };
    // The run is over: an earlier one that was cut short is answered by it, unless this one was stopped as well.
    if (!result.stopped) for (const b of await db.imports.toArray()) if (b.part && b.id !== batch.id) await endPart(b);
    if (batch.rides.length || batch.wellness.length) { await db.imports.put(batch); result.batchId = batch.id; } else await db.imports.delete(batch.id);
    // A second copy that slipped in (an activity whose kind was changed here) becomes one with the one already here.
    try { const merged = await mergeFileCopies(); if (merged) { result.added -= merged; result.already += merged; } } catch { /* the next sync does it */ }
    const still = (await db.rides.bulkGet(fresh.map((r) => r.id))).filter((r): r is Ride => !!r);
    // Scored at once, always (24 Dec 2026). It used to wait for the rider to press "Carry on" in a summary that had closed
    // itself, and every ride stood without a load until the app was opened again. The figure each ride uses follows the
    // rider's setting, the summary says what was used, and a change in the FTP history puts any of it right.
    emit({ scoring: true });
    await finishImport(still.map((r) => r.id), onChanged);
    result.ftpFound = ftpFoundIn(deviceFtp, (await db.rides.bulkGet(still.map((r) => r.id))).filter((r): r is Ride => !!r), (await riderProfile()) ?? undefined);
    emit({ running: false, scoring: false, result });
    return result;
  } catch (e) {
    emit({ running: false, scoring: false, error: (e as Error).message, result });
    throw e;
  } finally { letGo(); }
}

/** How often the pages are told of what has come in while files are read. */
const SHOW_EVERY_MS = 3000;

/** A run that ended: no longer partly done. One that brought nothing in leaves nothing to undo. */
const endPart = async (b: ImportBatch): Promise<void> => { const { part: _p, ...whole } = b; await (b.rides.length || b.wellness.length ? db.imports.put(whole) : db.imports.delete(b.id)); };

/** While a run goes on it holds a lock of this name, which every tab of the app can see and which goes when its tab does. */
const RUN_LOCK = 'antogo-import';
const locks = () => (typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks);
function holdRun(): () => void {
  let done: () => void = () => undefined;
  const until = new Promise<void>((res) => { done = res; });
  void locks()?.request(RUN_LOCK, { mode: 'shared' }, () => until).catch(() => undefined);
  return done;
}
/** The run that the app's closing cut short before every file was read, newest first; nothing while a run goes on, here or in another tab. */
export async function cutShort(): Promise<ImportBatch | undefined> {
  if (state.running) return undefined;
  try { if ((await locks()?.query())?.held?.some((l) => l.name === RUN_LOCK)) return undefined; } catch { /* a browser without locks: the record is what there is */ }
  let found: ImportBatch | undefined;
  for (const b of (await importBatches()).filter((x) => x.part)) {
    // Every file was read, and only the working-out was left, which the app's opening has done.
    if (b.part!.read >= b.part!.of) await endPart(b); else found ??= b;
  }
  return found;
}
/** What is said of a run cut short. */
export const cutShortWords = (b: ImportBatch, app: string): string =>
  `${app} closed before all your files were in: ${b.part!.read.toLocaleString('en-US')} of ${b.part!.of.toLocaleString('en-US')} had been read. What came in is here and scored. To bring in the rest, choose the same files again; what is already here is passed over.`;
/** The same, once, when the app opens. */
export async function sayCutShort(say: (b: ImportBatch) => void): Promise<void> {
  const b = await cutShort();
  if (!b || b.part!.told) return;
  await db.imports.put({ ...b, part: { ...b.part!, told: true } });
  say(b);
}

/**
 * What the files say the device's FTP was, in periods, and how the new rides were scored. Nothing when there is nothing
 * to know or to decide: every ride was scored with the very figure its own file has, or no file has one.
 */
export function ftpFoundIn(points: Array<{ date: string; value: number | undefined }>, fresh: Ride[], p: Profile | undefined): FtpFound | undefined {
  const out: FtpFound = { periods: periodsOf(points), byDevice: 0, byHistory: 0, unknown: 0, differ: 0 };
  for (const r of fresh) {
    if (r.sport !== 'ride' || !hasRidePower(r)) continue;
    const used = thresholdsOf(r, p).ftp, k = used?.why.kind;
    if (!used) { if (p?.ftp) out.unknown++; } else if (k === 'device' || k === 'device-before') out.byDevice++; else out.byHistory++;
    if (used && r.ftpDevice && r.ftpDevice !== used.value) out.differ++;
  }
  return out.unknown || out.differ || out.periods.length > 1 ? out : undefined;
}

/**
 * The activities brought in are worked out and scored (the second half of bringing files in). Should the app be closed
 * before its end, the rest are worked out the next time it opens, like any activity not yet on Antogo's numbers.
 */
async function finishImport(ids: string[], onChanged: () => void): Promise<void> {
  const { startChangeOver } = await import('../sync/syncService');
  await startChangeOver();
  const fresh = (await db.rides.bulkGet(ids)).filter((r): r is Ride => !!r);
  if (fresh.length) {
    await pairNew(fresh, (await riderProfile()) ?? undefined);
    await db.rides.bulkPut(fresh);
  }
  onChanged();
}

/** Add one parsed activity, or attach its file to the one already here. With `defer`, it is kept but not yet worked out or scored. */
/**
 * Activities the ride player made (23 Nov 2026): marked so on their correction, or saved or sent from a recording on
 * this device. A recording of the same ride from the rider's own device is not a second copy of one of these to be
 * quietly made one with it: which of the two is kept is the player's own rule (the device's, unless the rider says
 * otherwise), which also moves the session and the effort and offers Undo.
 */
export async function playerMadeIds(): Promise<Set<string>> {
  const [edits, recs] = await Promise.all([db.activityEdits.toArray(), db.recordings.toArray()]);
  return new Set([...edits.filter((e) => e.source === 'veloiq').map((e) => e.id), ...recs.flatMap((r) => [r.activityId, r.localId]).filter((x): x is string => !!x)]);
}

/**
 * `own` (23 Nov 2026): the ride player's own recording, saved by the rider. It is always added as an activity of its
 * own, under an id of its own, whatever else was recorded at that time.
 */
/**
 * `fromFolder` (stage two, 2 Dec 2026): a file arriving through the rider's folder from another of their devices. It
 * may be the very recording of an activity the ride player made, which this device already has from elsewhere; so
 * here the duplicate rule looks at those too. Without that, a ride ridden in the player on one device arrived on the
 * others as a second activity.
 */
export async function addActivity(parsed: ParsedActivity, bytes: Uint8Array, p: Profile | undefined, opts: { defer?: boolean; own?: string; fromFolder?: boolean; /** Made from an Apple Health workout (11 Dec 2026). */ fromHealth?: boolean } = {}): Promise<Ride | 'already'> {
  // The player's own ride is scored as it always was: its day's FTP is Antogo's.
  const ride: Ride = opts.own ? { ...rideFromParsed(parsed), id: opts.own, scoreByDay: undefined } : rideFromParsed(parsed);
  const day = ride.date;
  // An activity the rider deleted is not taken in again from the folder; added again by hand, the deletion is taken back.
  if (opts.fromFolder) { if (removalOf(ride, await ridesRemoved())) return 'already'; }
  else await takeBackRemoval(ride);
  const mine = await playerMadeIds();
  const near = opts.own ? [] : await withStarts((await db.rides.where('date').between(prevDay(day), nextDay(day), true, true).toArray()).filter((x) => opts.fromFolder || !mine.has(x.id)));
  const same = near.find((x) => sameActivity(x, ride));
  const file = (id: string, date: string): KeptFile => ({ id, date, status: 'kept', bytes, size: bytes.byteLength, at: new Date().toISOString() });
  if (same) {
    const kept = await db.files.get(same.id);
    // One ride, one record, the fuller copy kept (11 Dec 2026): an activity read from Apple Health gives way to the
    // device's own file of the same ride, which records more. It keeps its id, so the calendar and edits stay with it.
    // Unless the rider chose Apple Health as the source of rides in Sources: then the Health copy stays.
    const { CHOICES, isHealth, pickNow } = await import('../data/sources');
    const ridesPick = pickNow(await getSetting(CHOICES, null), 'rides');
    if (same.health && !opts.fromHealth && !isHealth(ridesPick)) {
      await db.files.put(file(same.id, same.date));
      await Promise.all([db.own.delete(same.id), db.powerCurves.delete(same.id), db.streams.delete(same.id), db.thumbs.delete(same.id), db.reads.delete(same.id)]);
      let fuller: Ride = { ...ride, id: same.id, name: same.name, health: undefined };
      if (p && !opts.defer) {
        const rec = await workOut(fuller, p, parsed.streams ? { streams: { ...parsed.streams, id: same.id }, ftp: parsed.ftp } : undefined);
        if (rec) fuller = applyRec(fuller, rec);
        const { rescorer } = await import('../sync/syncService');
        await rescorer()(fuller, p);
      }
      await db.rides.put(fuller);
      await keepThumb(same.id, parsed.streams ? { ...parsed.streams, id: same.id } : undefined);
      return 'already';
    }
    if (kept?.status !== 'kept') {
      await db.files.put(file(same.id, same.date));
      // The activity it matches may have come without its detail (no map, no effort): its own file draws it now.
      await keepThumb(same.id, parsed.streams ? { ...parsed.streams, id: same.id } : undefined);
    }
    return 'already';
  }
  await db.files.put(file(ride.id, ride.date));
  // Its FTP is the one Antogo's rule gives for its day (the history, or the device's from this file), worked out with its numbers.
  let out = ride;
  if (p && !opts.defer) {
    const rec = await workOut(ride, p, parsed.streams ? { streams: { ...parsed.streams, id: ride.id }, ftp: parsed.ftp } : undefined);
    if (rec) out = applyRec(ride, rec);
    const { rescorer } = await import('../sync/syncService');
    await rescorer()(out, p);
  }
  await db.rides.put(out);
  // Its small picture for the Activities list and the month, from the file just read (15 Dec 2026): a ride that comes
  // as a file has nothing at Intervals.icu to draw it from.
  await keepThumb(ride.id, parsed.streams ? { ...parsed.streams, id: ride.id } : undefined);
  return out;
}

/**
 * Activities with their start as a moment in time filled in where it is missing and their original file is kept: the
 * file says exactly when it began, which is what tells a second copy of the same recording from another activity.
 */
export async function withStarts(rides: Ride[]): Promise<Ride[]> {
  for (const r of rides) {
    if (r.startFromFile) continue;
    let exact: string | undefined;
    try {
      const f = await db.files.get(r.id);
      if (f?.status === 'kept' && f.bytes) {
        const parsed = await readActivityFile(r.id, f.bytes);
        if (parsed && parsed !== NOT_ACTIVITY) exact = new Date(parsed.startUnix * 1000).toISOString();
      }
    } catch { /* an unreadable file: the clock time still serves */ }
    if (exact) { r.startUtc = exact; r.startFromFile = true; await db.rides.update(r.id, { startUtc: exact, startFromFile: true }); }
    // A start that did not come from the activity's own file is not kept: it is not known to be exact.
    else if (r.startUtc) { r.startUtc = undefined; await db.rides.update(r.id, { startUtc: undefined }); }
  }
  return rides;
}

const prevDay = (d: string) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
const nextDay = (d: string) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);

/** Match activities brought in to planned sessions, by the rules the app already uses. */
async function pairNew(rides: Ride[], p: Profile | undefined): Promise<void> {
  try {
    const { applyPairing, workoutLookupFor } = await import('../sync/syncService');
    const from = rides.reduce((m, r) => (r.date < m ? r.date : m), rides[0].date), to = rides.reduce((m, r) => (r.date > m ? r.date : m), rides[0].date);
    const planned = await db.planned.where('date').between(prevDay(from), nextDay(to), true, true).toArray();
    await applyPairing(rides, planned, await workoutLookupFor(), null, p ?? null, {});
  } catch { /* pairing is a convenience: the activities are in either way */ }
}

/** Activities just added, by id, matched to planned sessions (for a source other than the rider's own files, 23 Nov 2026). */
export async function pairAdded(ids: string[]): Promise<void> {
  const fresh = (await db.rides.bulkGet(ids)).filter((r): r is Ride => !!r);
  if (!fresh.length) return;
  await pairNew(fresh, (await riderProfile()) ?? undefined);
  await db.rides.bulkPut(fresh);
}

/** Also add a file brought in to the rider's Intervals.icu, when they have asked for that. */
async function sendOn(r: Ride, bytes: Uint8Array, name: string): Promise<void> {
  try {
    const { credentials } = await import('../sync/syncService');
    const c = await credentials();
    if (!c) return;
    await uploadActivityFile(c, bytes, { name: r.name, externalId: r.id, fileName: name.split(/[\\/›]/).pop()!.trim() || `${r.id}.fit` });
  } catch { /* the activity is here either way; the next sync brings Intervals.icu's copy, which merges with it */ }
}

/**
 * A file brought in that has since arrived from the data service too becomes one activity: the data service's (it
 * carries the id the rider's other devices and the calendar know), with the kept file, the planned session it was
 * matched to and the rider's edits moved over to it.
 */
export async function mergeFileCopies(opts: { countOnly?: boolean } = {}): Promise<number> {
  const fileRides = (await db.rides.toArray()).filter((r) => r.source === 'file');
  let merged = 0;
  // A ride the player saved here is made one only with its own copy at the data service (the activity its sending
  // made), never with another recording of that ride; and no other file is made one with a ride the player made.
  const recs = await db.recordings.toArray();
  const mine = await playerMadeIds();
  for (const f of fileRides) {
    try {
    const sent = recs.find((r) => r.localId === f.id)?.activityId;
    let twin: Ride | undefined;
    if (mine.has(f.id)) twin = sent ? await db.rides.get(sent) : undefined;
    else {
      const near = await withStarts((await db.rides.where('date').between(prevDay(f.date), nextDay(f.date), true, true).toArray()).filter((x) => x.source !== 'file' && !mine.has(x.id)));
      twin = near.find((x) => sameActivity(x, f));
    }
    if (!twin || twin.id === f.id) continue;
    if (opts.countOnly) { merged++; continue; }
    const kept = await db.files.get(f.id);
    const twinFile = await db.files.get(twin.id);
    if (kept?.status === 'kept' && twinFile?.status !== 'kept') await db.files.put({ ...kept, id: twin.id, date: twin.date });
    for (const pl of (await db.planned.toArray()).filter((x) => x.activityId === f.id)) await db.planned.update(pl.id, { activityId: twin.id });
    const edit = await db.activityEdits.get(f.id);
    if (edit && !(await db.activityEdits.get(twin.id))) await db.activityEdits.put({ ...edit, id: twin.id });
    await db.activityEdits.delete(f.id);
    await Promise.all([db.rides.delete(f.id), db.files.delete(f.id), db.own.delete(f.id), db.powerCurves.delete(f.id), db.streams.delete(f.id), db.thumbs.delete(f.id), db.reads.delete(f.id)]);
    merged++;
    } catch { /* one that can't be made one now is left for the next time; the rest carry on */ }
  }
  return merged;
}

/** The runs of bringing files in that can still be undone, newest first. */
export async function importBatches(): Promise<ImportBatch[]> {
  return (await db.imports.toArray()).sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Undo one run: the activities it added are removed from this device with everything kept for them (a planned session
 * one had completed goes back to to-do), and the wellness it added is taken out again, measure by measure. What was
 * here before the run is untouched. An activity that has since arrived from the data service as well is the data
 * service's now, and stays.
 */
export async function undoImport(id: string): Promise<{ rides: number; days: number }> {
  const b = await db.imports.get(id);
  if (!b) return { rides: 0, days: 0 };
  let rides = 0, days = 0;
  const planned = await db.planned.toArray();
  for (const rid of b.rides) {
    const r = await db.rides.get(rid);
    if (!r || r.source !== 'file') continue;
    { const kept = await db.files.get(rid); const { nameOf } = await import('../data/folderRides'); await noteRideRemoved(r, kept?.status === 'kept' && kept.bytes ? nameOf(kept.bytes) : undefined); }
    for (const pl of planned.filter((x) => x.activityId === rid)) {
      await db.planned.update(pl.id, { status: pl.date < new Date().toISOString().slice(0, 10) ? 'missed' : pl.icuEventId ? 'sent' : 'planned', activityId: undefined, relabelled: undefined, done: undefined, rpe: undefined });
    }
    await Promise.all([db.rides.delete(rid), db.files.delete(rid), db.own.delete(rid), db.activityEdits.delete(rid), db.powerCurves.delete(rid), db.streams.delete(rid), db.thumbs.delete(rid), db.reads.delete(rid)]);
    rides++;
  }
  // The files' readings go again; each day is worked out from what its other sources hold (11 Dec 2026, Sources).
  await dropReadings('file', b.wellness);
  days += b.wellness.length;
  await db.imports.delete(id);
  return { rides, days };
}
