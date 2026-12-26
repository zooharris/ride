import { applyArrivedChoices, takeReadings } from '../data/sources';
import { removalOf, ridesRemoved, standing } from '../data/marks';
import { applyOwnTo, changeOne, changeOver, improveFromStreams } from './ownService';
import { mergeFileCopies } from '../import/importer';
import { sameRide, spanOf } from '../player/twin';
import { fileRefusal, keepHistory } from './keeper';
import { db, deviceMade, getSetting, keepingStamp, setSetting, riderProfile } from '../data/db';
import { addDays, estimatedRideTss, hrTss, looksLikeADrive, powerTss, rideTss, strayDays, today, SCORING_RULES } from '../engine/load';
import { fillEffective, setOneLoad } from '../engine/metrics';
import type { ActivityEdit, DoneRecord, PlannedWorkout, Profile, Ride, Wellness, Workout } from '../engine/types';
import { buildDoneRecord, mayWriteDescription, recordText, recordTss } from '../engine/record';
import { libraryById } from '../library/workouts';
import { namesOf } from '../library/formerly';
import { workoutStats } from '../engine/workout';
import { footHrZones, footLthr, rideLadders, ridePowerZones } from '../engine/zones';
import type { IntervalsCredentials } from './intervals';
import { noteServiceNumbers } from './serviceNumbers';
import { durationFor, fetchPowerCurve, fetchPowerStream, fetchRides, fetchWellness, deleteEvent, ICU_TYPE_FOR_KIND, sportOf, testConnection, updateActivityDescription, updateActivityType } from './intervals';
import { onDeviceSync } from '../data/devicesync';
import { keepInStep, stepSoon } from '../data/inStep';
import { inBackground, later } from '../data/background';
import { ensureHistories, refreshThresholds } from '../data/thresholds';
import { getThresholdCtx, thresholdsOf } from '../engine/thresholdCtx';
import { weightSystem } from '../engine/units';
import { onlyKnown, rideFtp } from '../engine/known';
import { isPracticeRide, practiceEdit } from '../engine/practice';
import { backToPlannedDay, toDoneDay } from './doneDay';

export async function credentials(): Promise<IntervalsCredentials | null> {
  const c = await getSetting<IntervalsCredentials | null>('intervals', null);
  return c && c.athleteId && c.apiKey ? c : null;
}

export type SyncResult = { rides: number; wellness: number; newIds: string[] };

let inFlight: Promise<SyncResult> | null = null;
const runningListeners = new Set<() => void>();
const emitRunning = () => { for (const l of runningListeners) l(); };
/** Told when a pull from Intervals.icu starts or ends (pressed or automatic), so "Syncing…" and "Last synced" stay true. */
export function onSyncRunning(fn: () => void): () => void {
  runningListeners.add(fn);
  return () => { runningListeners.delete(fn); };
}
/** True while a pull from Intervals.icu is running on this device. */
export const syncRunning = (): boolean => inFlight != null;

/**
 * Pull rides and wellness. One pull at a time: a second call while one runs
 * gets the same answer (the Sync button pressed during an automatic pull, say).
 * A failure is recorded with its time, so Today can say the latest attempt failed.
 */
export function syncAll(): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try { return await pullAll(); }
    catch (e) { await recordSyncError(e); throw e; }
    finally { inFlight = null; emitRunning(); }
  })();
  emitRunning();
  return inFlight;
}

async function recordSyncError(e: unknown): Promise<void> {
  try {
    const prev = await db.sync.get('intervals');
    const c = await credentials();
    // Nothing is connected, so nothing failed: a rider using Antogo by itself has no sync to speak of (24 Dec 2026).
    if (!c) return;
    await db.sync.put({ ...(prev ?? { key: 'intervals', athleteId: c?.athleteId ?? '' }), key: 'intervals', lastError: (e as Error)?.message ?? String(e), lastErrorAt: new Date().toISOString() });
  } catch { /* nothing more to do */ }
}

/** When this device last pulled from Intervals.icu successfully (ISO), or undefined before the first pull. */
export async function lastSyncAt(): Promise<string | undefined> {
  return (await db.sync.get('intervals'))?.lastActivitySync;
}

/** An automatic pull waits this long after the last successful one. */
export const AUTO_SYNC_GAP_MS = 10 * 60 * 1000;

/** Whether opening the app (or bringing it back) should pull now. Pure, for tests. */
export function autoSyncDue(o: { connected: boolean; running: boolean; online: boolean; last?: string; now: number }): boolean {
  if (!o.connected || o.running || !o.online) return false;
  if (!o.last) return true;
  const t = Date.parse(o.last);
  return !Number.isFinite(t) || o.now - t >= AUTO_SYNC_GAP_MS;
}

/**
 * The pull that happens by itself when the app opens or comes back to the front,
 * if the last one is ten minutes old or more. Silent: the rider did not ask, so
 * a failure shows only as "the latest attempt failed" on Today. `afterNew` runs
 * when new activities arrived (the coach's review, which checks its own setting).
 */
export async function autoSync(afterNew?: (newIds: string[]) => Promise<unknown>): Promise<boolean> {
  try {
    const due = autoSyncDue({
      connected: !!(await credentials()),
      running: syncRunning(),
      online: typeof navigator === 'undefined' || navigator.onLine !== false,
      last: await lastSyncAt(),
      now: Date.now(),
    });
    if (!due) return false;
    const r = await syncAll();
    if (r.newIds.length && afterNew) { try { await afterNew(r.newIds); } catch { /* the coach card offers a retry */ } }
    return true;
  } catch { return true; }
}

/**
 * The pull itself. First sync goes back 120 days (enough to seed the
 * fitness model); later syncs go back 14 days to catch late uploads and edits.
 * Rides are re-scored with the engine's TSS every time, so a changed FTP
 * updates history consistently.
 */
async function pullAll(): Promise<SyncResult> {
  const c = await credentials();
  if (!c) throw new Error('Connect Intervals.icu in Settings first.');
  const state = await db.sync.get('intervals');
  const first = !state?.lastActivitySync;
  const oldest = addDays(today(), first ? -120 : -14);
  const newest = addDays(today(), 1);
  // The rider's numbers as Intervals.icu holds them are noted, never taken: where they differ the rider is asked (24 Dec 2026).
  const profile = await riderProfile();
  await noteServiceNumbers(await testConnection(c), profile);
  // Antogo's histories and the rider's corrections, as they stand now, are what the activities are scored with.
  await refreshThresholds();

  // Stage 1 (22 Nov 2026): Antogo's own numbers laid over what the data service sent, where they are kept.
  // An activity the rider deleted on a device that could not tell the data service is not accepted from it again.
  const removed = standing(await ridesRemoved());
  const rides = (await applyOwnTo(await fetchRides(c, oldest, newest))).filter((r) => !removed.length || !removalOf(r, removed));
  // Activities brought in as files are this device's own: the data service not having them says nothing.
  // Nor does it for an activity whose start the rider moved into these days from outside them: it was not asked for.
  const outside = (d?: string) => !!d && (d < oldest || d > newest);
  const known = new Set((await db.rides.where('date').between(oldest, newest, true, true).toArray()).filter((r) => r.source !== 'file' && !outside(r.setAside?.start?.date)).map((r) => r.id));
  // An activity deleted in Intervals.icu (or on another device) goes from this one too.
  const gone = [...known].filter((id) => !rides.some((r) => r.id === id));
  if (gone.length) { await db.rides.bulkDelete(gone); await db.files.bulkDelete(gone); await db.own.bulkDelete(gone); await db.streams.bulkDelete(gone); await db.powerCurves.bulkDelete(gone); await db.thumbs.bulkDelete(gone); await db.reads.bulkDelete(gone); }
  // New means not on this device at all: an activity whose start the rider moved out of these days is here already.
  const here = new Set((await db.rides.bulkGet(rides.map((r) => r.id))).filter((r): r is Ride => !!r).map((r) => r.id));
  const newIds = first ? [] : rides.filter((r) => !known.has(r.id) && !here.has(r.id)).map((r) => r.id);
  // Rides score from power or heart rate; walks from heart rate; strength from
  // heart rate if there was a strap, else a modest hourly rate. Intervals.icu's
  // own load is the fallback whenever the app has nothing better.
  const handMatched = new Set((await db.planned.where('date').between(oldest, newest, true, true).toArray()).filter((p) => p.matchedByHand && p.activityId).map((p) => p.activityId!));
  rides.forEach((r) => scoreActivity(r, profile, { handMatched: handMatched.has(r.id) }));

  // Pair activities to planned sessions. Two passes. First the certain matches:
  // Intervals.icu's own pairing (the event the Garmin was following), then the
  // same day and name (the watch names its recording after the workout, whatever
  // type it files it under: a treadmill walk as a run, a strength session sent
  // as a ride). Then the same day and kind for whatever is left. A recording
  // paired to a planned walk, strength or mobility session is treated as that
  // kind whatever the device said, scored for it, and relabelled in Intervals.icu
  // so its record there is right too (again on any later sync if it drifts).
  applyKindEdits(rides, await db.activityEdits.toArray(), profile);
  // Second copies are made one before anything is matched (24 Dec 2026). A ride saved here first is held by its session
  // under this device's own id; matched while the service's copy of it was still a separate activity, that copy looked
  // like a ride nobody had claimed, and completed another session as well (a ramp test planned the next day, and its FTP
  // was offered). Made one first, the copy arrives already holding the ride's own session.
  applyLoadEdits(rides, await db.activityEdits.toArray(), await db.planned.where('date').between(oldest, newest, true, true).toArray());
  await db.rides.bulkPut(rides);
  if (await mergeFileCopies()) {
    // What that found out about when each began stays with the activities, which are written again below.
    const now = new Map((await db.rides.bulkGet(rides.map((r) => r.id))).filter((r): r is Ride => !!r).map((r) => [r.id, r]));
    for (const r of rides) { const n = now.get(r.id); if (n?.startFromFile) { r.startUtc = n.startUtc; r.startFromFile = true; } }
  }
  const edits = await db.activityEdits.toArray();
  const planned = await db.planned.where('date').between(oldest, newest, true, true).toArray();
  await applyPairing(rides, planned, await workoutLookup(), c, profile, { markMissed: true, gone: new Set(gone) });
  applyLoadEdits(rides, edits, planned);
  await db.rides.bulkPut(rides);
  await markMissedAll();

  // Power curve over the last 90 days feeds the limiter assessment; a failure here is not a failed sync.
  try {
    const curve = await fetchPowerCurve(c, addDays(today(), -90), newest);
    if (curve.length) await db.settings.put({ key: 'powerCurve', value: { asOf: today(), curve } });
  } catch { /* optional signal */ }

  const wellness = await fetchWellness(c, oldest, newest);
  // Kept as Intervals.icu's readings; the day each touches is worked out by the rider's choice of source (11 Dec 2026).
  await takeReadings('intervals', wellness);
  // Once, after the update that added sleeping heart rate and breathing rate: fetch them for the older
  // mornings already on this device, so readiness over time has them too. Runs in the background.
  if (!first) inBackground(() => backfillWellnessFields(c).then(() => backfillMoreFields(c)));
  if (first) await noteLoadedFrom(oldest);

  await db.sync.put({ key: 'intervals', athleteId: c.athleteId, lastActivitySync: new Date().toISOString(), lastWellnessSync: new Date().toISOString(), lastError: undefined, lastErrorAt: undefined });
  // Plans, calendar and workouts: combined with the rider's other devices, whichever way this device is kept in step.
  await keepInStep(c);
  // Antogo's own FTP and threshold heart-rate histories are filled in once, after the first merge (so a device takes
  // the history the rider's others already have); then whatever is out of step with them is worked out again.
  inBackground(() => ensureHistories().then(() => startChangeOver()));
  // A new device catches up to the history the rider's other devices hold, in the background.
  inBackground(matchHistory);
  // Stage 0 (22 Nov 2026): keep the whole history and each activity's original file on this device, in the
  // background, a little after the sync so the app is quick to use first.
  later(() => keepHistory(c, { loadHistory: (back) => loadHistory(back, () => {}), onKept: (id) => changeOne(id, rescorer(), refreshSoon) }).then(() => startChangeOver()).then(() => testsAgain()).then(() => improveEffective(c)), KEEP_DELAY_MS);
  return { rides: rides.length, wellness: wellness.length, newIds };
}

/** The workout behind a calendar entry: the rider's and generated copies first, then the ride library. */
export async function workoutLookupFor(): Promise<(id: string) => Workout | undefined> { return workoutLookup(); }
async function workoutLookup(): Promise<(id: string) => Workout | undefined> {
  const workouts = await db.workouts.toArray();
  return (id: string) => workouts.find((w) => w.id === id) ?? libraryById(id);
}

/**
 * Apply the matching rules to recordings and calendar entries, and carry out
 * what follows from each match: the recording takes the planned kind (scored
 * for it, relabelled in Intervals.icu when credentials are given), the session
 * is marked done with a record of what was done (copied from the plan), a
 * strength session the rider rated takes its load from that effort, and the
 * record goes into the activity's description in Intervals.icu when that is
 * empty or the app's own. A session marked done from a recording that no
 * longer counts (too short, deleted, or one the rider said was a different
 * workout) goes back to to-do. Sync runs it on fresh recordings; the app also
 * runs it at launch on stored ones, so a rule change applies without a Sync.
 * The caller saves `rides` afterwards.
 */
/**
 * The rides that were a planned threshold heart-rate test, told by their recordings (25 Dec 2026): on the day the test is
 * planned and still to do, one half hour of hard riding far above the rest of the ride (player/lthrTest). A test ridden
 * outdoors carries a name such as "Morning Ride", so its name never says so, and its page had promised that it would be
 * recognized. The rule is the one that already decides whether a matched ride gives a threshold, and it errs toward no.
 * The result is only ever offered. A recording not on this device says nothing.
 */
async function shapedAsTest(planned: PlannedWorkout[], rides: Ride[], workoutOf: (id: string) => Workout | undefined): Promise<Set<string>> {
  const out = new Set<string>();
  for (const p of planned) {
    const w = workoutOf(p.workoutId);
    if (w?.test !== 'lthr' || p.status === 'completed') continue;
    for (const r of rides) {
      if (r.date !== p.date || r.sport !== 'ride' || !r.averageHr || out.has(r.id)) continue;
      try {
        const own = await import('./ownService'), s = (await own.cachedRecording(r.id)) ?? (await own.recordingOf(r.id));
        if (!s?.heartrate?.length) continue;
        const rec = await db.recordings.filter((x) => x.activityId === r.id || x.localId === r.id).first();
        const { readAsTest } = await import('../player/tests');
        if (readAsTest('lthr', { name: r.name, testName: w.name, rec, recIs: rec?.workoutId ? workoutOf(rec.workoutId)?.test : undefined, heartrate: s.heartrate, time: s.time, pauses: s.pauses })) out.add(r.id);
      } catch { /* a recording that cannot be read says nothing */ }
    }
  }
  return out;
}

export async function applyPairing(rides: Ride[], planned: PlannedWorkout[], workoutOf: (id: string) => Workout | undefined, c: IntervalsCredentials | null, profile: Profile | undefined | null, opts: { markMissed?: boolean; gone?: Set<string> } = {}): Promise<number> {
  const here = new Set(rides.map((r) => r.id));
  // Sessions held, by the player or by the rider's own hand, by a recording that is on this device but not among these
  // (a sync brings only the data service's activities, an import only the new ones): they are not open to another ride.
  const away = planned.filter((p) => p.matchedByHand && p.activityId && !here.has(p.activityId) && !opts.gone?.has(p.activityId));
  const kept = new Map((await db.rides.bulkGet(away.map((p) => p.activityId!))).filter((r): r is Ride => !!r).map((r) => [r.id, r]));
  const held = new Map(away.filter((p) => kept.has(p.activityId!)).map((p) => [p.id, kept.get(p.activityId!)!]));
  const matches = pairRecordings(planned, rides, workoutOf, held, await shapedAsTest(planned, rides, workoutOf));
  let changed = 0;
  // A done session comes undone only when its recording is known to be gone (deleted in
  // Intervals.icu), or is here and no longer fits it. A recording this device simply does not
  // hold (synced on another device, or older than the window) says nothing, and a match the
  // rider made by hand stands until the recording itself is gone.
  const undoable = (p: PlannedWorkout) => !!p.activityId && (opts.gone?.has(p.activityId) || (!p.matchedByHand && here.has(p.activityId)));
  for (const p of planned) {
    const match = matches.get(p.id);
    const w = workoutOf(p.workoutId);
    const kind = w?.kind ?? 'ride';
    if (match && kind !== 'ride' && match.sport !== kind) {
      match.sport = kind;
      match.seconds = durationFor(kind, match.movingSeconds, match.elapsedSeconds) || match.seconds;   // a ride-typed strength session counts its whole time
      match.icuLoad = undefined;             // Intervals.icu scored it as the type the device gave; the app scores it as what it was
      scoreActivity(match, profile);
    }
    if (c && match && kind !== 'ride' && ICU_TYPE_FOR_KIND[kind] && match.type !== ICU_TYPE_FOR_KIND[kind]) {
      try {
        const from = match.type;
        await updateActivityType(c, match.id, ICU_TYPE_FOR_KIND[kind]);
        match.type = ICU_TYPE_FOR_KIND[kind];
        if (p.relabelled?.activityId !== match.id) { p.relabelled = { activityId: match.id, from }; await db.planned.update(p.id, { relabelled: p.relabelled }); }
      } catch { /* next sync tries again */ }
    }
    if (match) {
      // The activity the app itself created for a hand-logged session is not a new recording: the record the rider gave stays.
      const own = p.manualActivityId === match.id;
      const fresh = !own && (p.status !== 'completed' || p.activityId !== match.id);
      const done = !fresh && p.done ? p.done : (w ? buildDoneRecord(w, p.loggedSeconds ? Math.round(p.loggedSeconds / 60) : undefined) : undefined);
      if (fresh) { await db.planned.update(p.id, { status: 'completed', activityId: match.id, done }); p.status = 'completed'; p.activityId = match.id; p.done = done; changed++; }
      // Done on another day (Intervals.icu can pair a recording to an event on a different day): the session moves to the day it was done.
      if (!own && match.date !== p.date) { await moveToDoneDay(p, match.date, c); changed++; }
      else if (own && p.activityId !== match.id) { await db.planned.update(p.id, { activityId: match.id, done }); p.activityId = match.id; p.done = done; }
      // Done before records existed: the record is filled in by this device, not changed by the rider (10 Dec 2026).
      else if (!p.done && done) { await deviceMade('planned', [p.id], () => db.planned.update(p.id, { done })); p.done = done; }
      // Heart rate under-reads lifting: once the rider has rated the effort, that sets the load.
      const fromEffort = w ? recordTss(w, match.seconds, p.rpe) : undefined;
      if (fromEffort != null) setOneLoad(match, fromEffort);
      if (c && w && done) await writeRecord(c, match, w.name, done, p.rpe, weightSystem(profile));
    } else if (p.status === 'completed' && p.activityId && !p.loggedSeconds && undoable(p)) {
      // It was marked done from a recording that is gone or no longer counts. Undo that. Sessions the rider logged by hand stay done.
      if (c) await undoRelabel(c, p);
      const back = backToPlannedDay(p);
      await db.planned.update(p.id, { ...back, relabelled: c ? undefined : p.relabelled });
      Object.assign(p, back);
      changed++;
    } else if (opts.markMissed && p.date < today() && p.status !== 'completed' && p.status !== 'missed') {
      await markMissed(p.id);
      p.status = 'missed';
    }
  }
  return changed;
}

/** Write the record into the activity's description in Intervals.icu, only when that is empty or the app's own earlier text. */
export async function writeRecord(c: IntervalsCredentials, ride: Ride, workoutName: string, rec: DoneRecord, rpe: number | undefined, units: 'imperial' | 'metric' | undefined): Promise<void> {
  const text = recordText(workoutName, rec, rpe, units);
  if (ride.description === text || !mayWriteDescription(ride.description)) return;
  try { await updateActivityDescription(c, ride.id, text); ride.description = text; } catch { /* best effort: the record lives in the app */ }
}

/**
 * Re-apply the matching rules at launch to what this device already has (the
 * last two weeks), so a rule change or a deleted recording takes effect
 * without waiting for a Sync. Returns how many sessions changed.
 */
/**
 * Every stored activity scored again by the current rules, once per rule
 * change (the 21 Oct 2026 build changed how heart rate, missing data and tiny
 * recordings score, and a sync only re-scores the last fortnight). Runs at
 * launch, before matching, and is a no-op after the first time.
 */
export async function rescoreAllOnce(): Promise<boolean> {
  if ((await getSetting<string>('scoringRules', '')) === SCORING_RULES) return false;
  const [rides, planned, edits, profile] = await Promise.all([db.rides.toArray(), db.planned.toArray(), db.activityEdits.toArray(), riderProfile()]);
  if (!profile) return false;
  const handMatched = new Set(planned.filter((p) => p.matchedByHand && p.activityId).map((p) => p.activityId!));
  // Runs recorded before 21 Oct 2026 were filed as "other"; they are runs now. Nothing else changes kind here.
  for (const r of rides) if (r.sport === 'other') r.sport = sportOf(r.type, r.averageSpeedMs);
  for (const r of rides) scoreActivity(r, profile, { handMatched: handMatched.has(r.id) });
  applyLoadEdits(rides, edits, planned);
  await db.rides.bulkPut(rides);
  await setSetting('scoringRules', SCORING_RULES);
  return true;
}

/** Move a done session to the day its recording was made, taking a copy still waiting on the rider's device off Intervals.icu. */
export async function moveToDoneDay(p: PlannedWorkout, recordedOn: string, c: IntervalsCredentials | null, byDevice = false): Promise<boolean> {
  const move = toDoneDay(p, recordedOn);
  if (!Object.keys(move.patch).length) return false;
  if (move.dropEvent && c) { try { await deleteEvent(c, move.dropEvent); } catch { /* harmless: the session is done either way */ } }
  // `byDevice`: the device's own catching up on an old session, not a change by the rider (10 Dec 2026, see deviceMade).
  if (byDevice) await deviceMade('planned', [p.id], () => db.planned.update(p.id, move.patch));
  else await db.planned.update(p.id, move.patch);
  Object.assign(p, move.patch);
  return true;
}

/**
 * Sessions matched to a recording made on another day, before done sessions moved to their day (13 Nov 2026), or by
 * a device still on an older version: each moves to its recording's date, across all history. The recording's date
 * is the same on every device, so every device reaches the same calendar; once moved, nothing changes again. Done by
 * the device, not by the rider (10 Dec 2026, see deviceMade): it never outranks a change the rider made elsewhere.
 */
export async function moveDoneToTheirDay(): Promise<number> {
  const done = (await db.planned.where('status').equals('completed').toArray()).filter((p) => p.activityId && p.activityId !== p.manualActivityId);
  if (!done.length) return 0;
  const rides = new Map((await db.rides.bulkGet(done.map((p) => p.activityId!))).filter((r): r is Ride => !!r).map((r) => [r.id, r]));
  const c = await credentials();
  let n = 0;
  for (const p of done) {
    const r = rides.get(p.activityId!);
    if (r && r.date !== p.date && (await moveToDoneDay(p, r.date, c, true))) n++;
  }
  return n;
}

/**
 * Mark a session missed, keeping the time of its last real change. "Missed" is worked out by each device for itself
 * from the day it is on; it is not a change to the session. Stamped as one (before 9 Dec 2026), a device that opened
 * after the rider had moved yesterday's session to today on another device, and before the moved copy reached it,
 * marked its old copy missed later than the move: its copy then won on every device, so the move never arrived and
 * was taken back at the next Sync.
 */
export async function markMissed(id: string): Promise<boolean> {
  return keepingStamp('planned', id, () => db.transaction('rw', db.planned, async () => {
    const p = await db.planned.get(id);
    if (!p || p.status === 'completed' || p.status === 'missed') return false;
    await db.planned.update(id, { status: 'missed' });
    return true;
  }));
}

/** Every session dated before today and still to do is missed, however long ago (a fortnight without a sync must not leave them pending forever). */
export async function markMissedAll(): Promise<number> {
  const t = today();
  const stale = (await db.planned.where('date').below(t).toArray()).filter((p) => p.status === 'planned' || p.status === 'sent');
  for (const p of stale) await markMissed(p.id);
  return stale.length;
}

export async function recheckMatches(): Promise<number> {
  await rescoreAllOnce();
  const moved = await moveDoneToTheirDay();
  await markMissedAll();
  const oldest = addDays(today(), -14), newest = addDays(today(), 1);
  const [rides, planned, profile] = await Promise.all([
    db.rides.where('date').between(oldest, newest, true, true).toArray(),
    db.planned.where('date').between(oldest, newest, true, true).toArray(),
    riderProfile(),
  ]);
  const edits = await db.activityEdits.toArray();
  applyKindEdits(rides, edits, profile);
  const changed = await applyPairing(rides, planned, await workoutLookup(), await credentials(), profile);
  applyLoadEdits(rides, edits, planned);
  await db.rides.bulkPut(rides);
  return changed + moved;
}

/** The rider's correction of what an activity was: it takes that kind, its duration rule and its scoring. */
export function applyKindEdits(rides: Ride[], edits: ActivityEdit[], profile: Profile | undefined | null): void {
  for (const r of rides) {
    const e = edits.find((x) => x.id === r.id);
    if (!e?.kind || e.kind === r.sport) continue;
    r.sport = e.kind;
    r.seconds = durationFor(e.kind, r.movingSeconds, r.elapsedSeconds) || r.seconds;
    r.icuLoad = undefined;
    scoreActivity(r, profile);
  }
}

/**
 * Load the rider decided: an unplanned strength session they rated takes its
 * load from that effort; an activity left out of training load counts 0, with
 * what it would have been kept to show.
 */
export function applyLoadEdits(rides: Ride[], edits: ActivityEdit[], planned: PlannedWorkout[]): void {
  for (const r of rides) {
    const e = edits.find((x) => x.id === r.id);
    const matched = planned.some((p) => p.activityId === r.id && p.status === 'completed');
    if (e?.rpe && !matched && r.sport === 'strength') {
      const t = recordTss({ kind: 'strength' }, r.seconds, e.rpe);
      if (t != null) { setOneLoad(r, t); r.tssBasis = 'effort'; }
    }
    if (e?.excluded) {
      // Already left out and not scored again since (the start-up check of recent activities): what it would have counted is kept.
      if (!r.tss && r.uncountedTss != null) continue;
      r.uncountedTss = r.tss ?? 0; r.tss = 0;
      if (r.effectiveLoad != null) { r.uncountedEffective = r.effectiveLoad; r.effectiveLoad = 0; } else delete r.uncountedEffective;
    } else { r.uncountedTss = undefined; delete r.uncountedEffective; }
  }
}

/** A recording too short to be training (under five minutes), unless the rider matched it to a session by hand. */
export const TRIVIAL_SECONDS = 300;
export function isTrivialRecording(r: Pick<Ride, 'seconds' | 'elapsedSeconds'>): boolean {
  return Math.max(r.seconds ?? 0, r.elapsedSeconds ?? 0) < TRIVIAL_SECONDS;
}

/**
 * The app's own training load for an activity (see the comment in syncAll),
 * with a note of where the number came from. A ride with neither power nor
 * heart rate gets a duration estimate rather than 0, so a forgotten sensor does
 * not read as a rest day. A drive or a tiny recording counts 0 and is hidden.
 */
/** The least share of a ride that must have power for the ride to be scored by power. */
export const POWER_ENOUGH = 0.8;

/** The figures of an activity that rest on an FTP or a threshold heart rate, taken off one that has none: worked out from a stand-in before 24 Dec 2026. A data service's own are left, as they rest on its own settings. */
function dropUnfounded(r: Ride, has: { ftp: boolean; lthr: boolean }): void {
  if (!r.ownNumbers && r.source !== 'file') return;
  if (!has.ftp && r.sport === 'ride') for (const k of ['ftpAtRide', 'intensityFactor', 'effectiveIntensity', 'powerZoneSeconds', 'sweetSpotSeconds', 'workAboveFtpKj', ...(r.carbsEstimated ? ['carbsUsedG', 'effectiveCarbsG'] as const : [])] as const) delete r[k];
  if (!has.lthr) { delete r.lthrAtRide; delete r.hrZoneSeconds; }
}

export function scoreActivity(r: Ride, profile: Pick<Profile, 'ftp' | 'lthr'> & Partial<Profile> | undefined | null, opts: { handMatched?: boolean } = {}): void {
  // The thresholds of the activity's day (22 Nov 2026): Antogo's history, the device's FTP where the rider chose that,
  // or their own figure for this activity. They are kept on the activity so its page can say what was used.
  const ctx = getThresholdCtx();
  if (profile) profile = onlyKnown(profile as Profile);
  const used = ctx ? thresholdsOf(r, profile, ctx) : undefined;
  if (used?.ftp && r.sport === 'ride' && (ctx?.ftp || used.ftp.why.kind === 'you') && r.ftpAtRide !== used.ftp.value) {
    // The FTP the data service kept with the activity stays on record beside the one that scores it.
    if (r.ftpService == null && r.ftpAtRide && r.source !== 'file' && !r.ftpDevice && r.ftpFrom !== 'device') r.ftpService = r.ftpAtRide;
    r.ftpAtRide = used.ftp.value;
    // With no recording to work the rest out from, intensity at least follows the FTP.
    if (r.normalizedPower && !r.ownNumbers) r.intensityFactor = Math.round((r.normalizedPower / used.ftp.value) * 100) / 100;
  }
  if (used?.lthr) r.lthrAtRide = used.lthr.value;
  if (ctx) dropUnfounded(r, { ftp: !!used?.ftp || !ctx.ftp, lthr: !!used?.lthr });
  r.notTraining = practiceEdit(ctx?.edits.get(r.id)) ? 'practice' : looksLikeADrive(r) ? 'drive' : !opts.handMatched && isTrivialRecording(r) ? 'trivial' : undefined;
  // Both families (Build 1, Stage 1): Effective Power from the ride's two totals where its recording gave none, and its
  // intensity against the same FTP.
  // The FTP of its day, or none: a ride whose day's FTP is not known is never scored with today's (24 Dec 2026).
  const ftp = ctx ? rideFtp(r, profile) : r.ftpAtRide || profile?.ftp || 0;
  fillEffective(r, ftp);
  if (r.notTraining) { setOneLoad(r, 0); r.tssBasis = undefined; return; }
  // Rides are judged on the bike ladder; anything on foot on the foot threshold and its ladder.
  const onFoot = r.sport === 'walk' || r.sport === 'run';
  const lthr = used?.lthr?.value ?? (profile ? (onFoot ? footLthr(profile) : profile.lthr) : 0);
  const ladder = profile ? (onFoot ? { hr: footHrZones(profile), power: ridePowerZones(profile) } : rideLadders(profile)) : undefined;
  // Over the time its timer ran, where that is known: a walk's or a lifting session's length counts its stops, its average heart rate does not.
  const hrOnly = r.averageHr ? hrTss(Math.min(r.seconds, r.timerSeconds ?? r.seconds), r.averageHr, lthr, ladder) : 0;
  // One load for both families, unless a second is given.
  const set = (tss: number, basis: Ride['tssBasis'], effective?: number) => { setOneLoad(r, tss); r.tssBasis = basis; if (effective != null) r.effectiveLoad = effective; };
  // What was recorded can be scored, but not yet: its load comes with the first FTP or threshold heart rate the rider has
  // (24 Dec 2026). Until then it was scored against a stand-in, and every number after it was wrong.
  const wait = () => { delete r.tss; delete r.effectiveLoad; r.tssBasis = 'waiting'; };
  if (r.sport === 'ride') {
    // A power meter that dropped out for a good part of the ride (22 Nov 2026): the power recorded is not the whole
    // ride's, so heart rate, which was there throughout, scores it.
    const partial = r.powerCoverage != null && r.powerCoverage < POWER_ENOUGH;
    if (r.normalizedPower && ftp && !(partial && hrOnly)) set(rideTss(r, ftp, lthr, ladder), 'power', r.effectivePower != null ? powerTss(r.seconds, r.effectivePower, ftp) : undefined);
    else if (hrOnly) set(hrOnly, 'heart-rate');
    else if (r.icuLoad) set(r.icuLoad, 'intervals');
    else if (r.normalizedPower || r.averageHr) wait();
    else set(estimatedRideTss(r.seconds), 'estimate', estimatedRideTss(r.seconds, 'effective'));
  } else if (r.sport === 'walk') {
    if (hrOnly) set(hrOnly, 'heart-rate');
    else if (r.icuLoad) set(r.icuLoad, 'intervals');
    else if (r.averageHr) wait();
    else set(Math.round(r.seconds / 3600 * 38), 'estimate');
  } else if (r.sport === 'run') {
    // Heart rate first, through the same zone mapping as rides; then Intervals' own load; then 55 an hour.
    if (hrOnly) set(hrOnly, 'heart-rate');
    else if (r.icuLoad) set(r.icuLoad, 'intervals');
    else if (r.averageHr) wait();
    else set(Math.round(r.seconds / 3600 * 55), 'estimate');
  } else if (r.sport === 'strength') {
    // A strap on the wrist says more than Intervals' guess; and when the session was sent to the
    // Garmin typed as a ride, Intervals' load is a ride load until the relabel, so it comes second.
    if (hrOnly) set(Math.round(hrOnly * 0.7), 'heart-rate');
    else if (r.icuLoad && r.type === 'WeightTraining') set(r.icuLoad, 'intervals');
    else set(Math.round(r.seconds / 3600 * 32), 'estimate');
  } else {
    if (r.icuLoad) set(r.icuLoad, 'intervals');
    else if (hrOnly) set(hrOnly, 'heart-rate');
    else set(Math.round(r.seconds / 3600 * 8), 'estimate');
  }
}

/**
 * Sleeping heart rate and breathing rate for the mornings this device already
 * holds (they were not pulled before 29 Oct 2026), once. Only those two fields
 * and the sleep score are written into existing days, so nothing the day
 * already carries is overwritten. In 60-day pieces; if it stops, the next sync
 * starts it again.
 */
let backfilling = false;
async function backfillWellnessFields(c: IntervalsCredentials): Promise<void> {
  if (backfilling || (await getSetting<boolean>('wellnessFieldsV2', false))) return;
  backfilling = true;
  try {
    const firstW = await db.wellness.orderBy('date').first();
    const end = addDays(today(), -14);
    let from = firstW?.date ?? addDays(today(), -120);
    while (from <= end) {
      const to = addDays(from, 59) < end ? addDays(from, 59) : end;
      const got = await fetchWellness(c, from, to);
      const have = new Set((await db.wellness.bulkGet(got.map((w) => w.date))).filter((w) => !!w).map((w) => w!.date));
      const rows: Array<Partial<Wellness> & { date: string }> = [];
      for (const w of got) {
        if (!have.has(w.date)) continue;
        const patch: Partial<Wellness> & { date: string } = { date: w.date };
        if (w.avgSleepingHr) patch.avgSleepingHr = w.avgSleepingHr;
        if (w.respiration) patch.respiration = w.respiration;
        if (w.sleepScore) patch.sleepScore = w.sleepScore;
        if (Object.keys(patch).length > 1) rows.push(patch);
      }
      await takeReadings('intervals', rows);
      from = addDays(to, 1);
    }
    await setSetting('wellnessFieldsV2', true);
  } catch { /* tried again on the next sync */ } finally { backfilling = false; }
}

/**
 * More data (11 Nov 2026): history synced before the app read the extra activity and daily numbers gets them once,
 * in the background, 60 days at a time. Only the new numbers are written; nothing the rider edited is touched.
 */
const RIDE_EXTRA: Array<keyof Ride> = ['calories', 'workKj', 'workAboveFtpKj', 'variabilityIndex', 'maxSpeedMs', 'coastingSeconds', 'elevationLossM', 'rpe', 'carbsUsedG', 'weatherTempC', 'feelsLikeC', 'windMs', 'headwindPct', 'device'];
const WELL_EXTRA: Array<keyof Wellness> = ['spO2', 'steps', 'vo2max', 'deviceReadiness', 'hrvSdnn', 'bodyFatPct'];
async function backfillMoreFields(c: IntervalsCredentials): Promise<void> {
  if (backfilling || (await getSetting<boolean>('moreFieldsV1', false))) return;
  backfilling = true;
  try {
    const firstR = await db.rides.orderBy('date').first();
    const firstW = await db.wellness.orderBy('date').first();
    const end = today();
    let from = [firstR?.date, firstW?.date].filter((d): d is string => !!d).sort()[0] ?? addDays(end, -120);
    while (from <= end) {
      const to = addDays(from, 59) < end ? addDays(from, 59) : end;
      const [rides, well] = await Promise.all([fetchRides(c, from, to), fetchWellness(c, from, to)]);
      await db.transaction('rw', db.rides, async () => {
        for (const r of rides) {
          const patch: Record<string, unknown> = {};
          for (const k of RIDE_EXTRA) if (r[k] !== undefined) patch[k] = r[k];
          if (Object.keys(patch).length) await db.rides.update(r.id, patch as Partial<Ride>);
        }
      });
      const have = new Set((await db.wellness.bulkGet(well.map((w) => w.date))).filter((w) => !!w).map((w) => w!.date));
      const rows: Array<Partial<Wellness> & { date: string }> = [];
      for (const w of well) {
        if (!have.has(w.date)) continue;
        const patch: Record<string, unknown> = { date: w.date };
        for (const k of WELL_EXTRA) if (w[k] !== undefined) patch[k] = w[k];
        if (Object.keys(patch).length > 1) rows.push(patch as Partial<Wellness> & { date: string });
      }
      await takeReadings('intervals', rows);
      from = addDays(to, 1);
    }
    await setSetting('moreFieldsV1', true);
  } catch { /* tried again on the next sync */ } finally { backfilling = false; }
}

/** The earliest day this device has activities or wellness for, or undefined before the first sync. */
export async function historyCoverage(): Promise<{ from?: string; wellnessFrom?: string; activities: number; strayWellness?: number; removed?: StrayRemoval }> {
  const first = await db.rides.orderBy('date').first();
  // Activities and wellness are reported apart: wellness often reaches further back (a ring or watch
  // worn before rides were recorded), and must not make the activity history look complete.
  // Wellness is said from where the record begins (see recordBegins); scattered days before it are counted apart.
  const days = (await db.wellness.orderBy('date').primaryKeys()) as string[];
  const rideDays = (await db.rides.orderBy('date').keys()) as string[];
  const stray = new Set(strayDays(rideDays, days, today()));
  const wellnessFrom = days.find((d) => !stray.has(d));
  return { from: first?.date, wellnessFrom, activities: rideDays.length, strayWellness: stray.size, removed: (await getSetting<StrayRemoval | null>('strayWellnessRemoved', null)) ?? undefined };
}

/**
 * What the build of 1 Dec 2026 (morning) removed from a device, kept so Settings can still say so. That build removed
 * scattered mornings once on each device; the rule was taken out the same day: the app passes such days over and
 * never deletes a rider's data on its own account (Todd's rule).
 */
export interface StrayRemoval { days: string[]; at: string }


/**
 * Pull activities and wellness from `back` to today, in 60-day pieces so a
 * long history arrives steadily and a failure part-way keeps what came. The
 * whole span is asked for every time, not only days before the earliest here:
 * Intervals.icu may have gained older records since (a Garmin history import
 * finishes in the background), filling gaps inside the span. An activity or
 * wellness day already here is never overwritten (it may carry corrections).
 * The fitness history and the long Progress ranges use it at once; the power
 * curve reads the new rides the next time Progress opens.
 */
/** The screens told that activities changed, at most every few seconds while files are being kept one by one. */
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
function refreshSoon(): void {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => { refreshTimer = null; void import('../ui/store').then((m) => m.notify()); }, 3000);
}

/**
 * One activity scored as the app scores it everywhere: by the app's own rules, then the load the rider decided (a
 * strength session they rated, an activity left out of training load). What the working-out-again uses, so an
 * activity worked out again keeps what the rider said about it.
 */
export function rescorer(): (r: Ride, p: Profile) => Promise<void> {
  let at = 0, edits: ActivityEdit[] = [], planned: PlannedWorkout[] = [], workoutOf: (id: string) => Workout | undefined = () => undefined;
  return async (r, p) => {
    if (Date.now() - at > 2000) { [edits, planned, workoutOf] = await Promise.all([db.activityEdits.toArray(), db.planned.toArray(), workoutLookup()]); at = Date.now(); }
    const pl = planned.find((x) => x.activityId === r.id && x.status === 'completed');
    scoreActivity(r, p, { handMatched: !!pl?.matchedByHand });
    const w = pl ? workoutOf(pl.workoutId) : undefined;
    const fromEffort = w && pl ? recordTss(w, r.seconds, pl.rpe) : undefined;
    if (fromEffort != null) setOneLoad(r, fromEffort);
    applyLoadEdits([r], edits, planned);
  };
}

/**
 * Work out again, in the background, every activity out of step with how it would be worked out now: one not yet on
 * Antogo's own numbers (Stage 1), and any whose FTP, threshold heart rate or corrections have changed since. The
 * screens refresh as it goes, and Settings says what the last run did.
 */
export async function startChangeOver(): Promise<number> {
  // Second copies of one recording (brought in from a file, and here already) are made one, here as after every sync.
  inBackground(() => mergeFileCopies().then((n) => { if (n) void import('../ui/store').then((m) => m.notify()); }));
  await refreshThresholds();
  // A page open on the thresholds reads the histories when they appear.
  if (await ensureHistories()) void import('../ui/store').then((m) => m.notify());
  return changeOver(rescorer(), () => { void import('../ui/store').then((m) => m.notify()); });
}
/**
 * A threshold heart-rate test still to do is looked for again once the recordings of the last days are on this device
 * (26 Dec 2026): it is told by its recording, which arrives after the sync that brought the ride, so a test ridden
 * outdoors was not recognized before the app was next opened.
 */
export async function testsAgain(): Promise<number> {
  const workoutOf = await workoutLookup(), lately = await db.planned.where('date').between(addDays(today(), -14), today(), true, true).toArray();
  if (!lately.some((p) => p.status !== 'completed' && workoutOf(p.workoutId)?.test === 'lthr')) return 0;
  const n = await recheckMatches();
  if (n) void import('../ui/store').then((m) => m.notify());
  return n;
}
/** Rides with no file: Effective Power from the data service's second-by-second data, in the background (see ownService). */
async function improveEffective(c: IntervalsCredentials): Promise<number> {
  return improveFromStreams(async (id) => {
    // Already here from its chart (as recorded; the rider's corrections are laid on by the caller).
    const have = await db.streams.get(id);
    if (have?.watts?.length) return have;
    try { return { ...(await fetchPowerStream(c, id)), id }; }
    catch (e) { if (fileRefusal(e).kind === 'none') return undefined; throw e; }
  }, rescorer(), () => { void import('../ui/store').then((m) => m.notify()); });
}
// A merge with the rider's other devices may bring a changed history, setting or correction: what it touches is worked out again.
onDeviceSync(() => inBackground(startChangeOver));
// A choice of source made on another device (11 Dec 2026, Sources) is applied here: the days are worked out again.
onDeviceSync(() => { later(() => applyArrivedChoices().then((n) => { if (n) void import('../ui/store').then((m) => m.notify()); }), 0); });

/** How long after a sync the keeping starts. */
export const KEEP_DELAY_MS = 10_000;

export async function loadHistory(back: string, onProgress: (done: number, total: number) => void): Promise<{ activities: number; wellness: number }> {
  const c = await credentials();
  if (!c) throw new Error('Connect Intervals.icu in Settings first.');
  const profile = await riderProfile();
  const until = today();
  if (back > until) return { activities: 0, wellness: 0 };
  const pieces: Array<[string, string]> = [];
  for (let from = back; from <= until; from = addDays(from, 60)) {
    const to = addDays(from, 59) < until ? addDays(from, 59) : until;
    pieces.push([from, to]);
  }
  let acts = 0, well = 0;
  onProgress(0, pieces.length);
  for (let i = 0; i < pieces.length; i++) {
    const [from, to] = pieces[i];
    const rides = await fetchRides(c, from, to);
    const existing = new Set((await db.rides.where('date').between(from, to, true, true).primaryKeys()) as string[]);
    const fresh = await applyOwnTo(rides.filter((r) => !existing.has(r.id)));
    fresh.forEach((r) => scoreActivity(r, profile));
    const edits = await db.activityEdits.toArray();
    applyKindEdits(fresh, edits, profile);
    applyLoadEdits(fresh, edits, await db.planned.toArray());
    await db.rides.bulkPut(fresh);
    const wellness = await fetchWellness(c, from, to);
    const haveW = new Set((await db.wellness.where('date').between(from, to, true, true).primaryKeys()) as string[]);
    const newW = wellness.filter((w) => !haveW.has(w.date));
    await takeReadings('intervals', wellness);
    acts += fresh.length; well += newW.length;
    onProgress(i + 1, pieces.length);
  }
  // Only a load that reached today counts: one stopped part-way is carried on by the next.
  await noteLoadedFrom(back);
  await shareHistoryFrom(back);
  return { activities: acts, wellness: well };
}

/**
 * Every device holds the same history, so fitness, readiness and the plan's
 * re-check give the same answers everywhere (20 Oct 2026: a laptop with two
 * years and a phone with 120 days showed readiness 61 and 60, and 6 and 12
 * suggested changes). `historyFrom` travels in the sync note: the earliest date
 * any of the rider's devices has loaded from. `historyLoadedFrom` stays on each
 * device: how far back this one has loaded. A device that has loaded further
 * back than the note says moves the note back; one that has less loads the
 * difference by itself.
 */
async function noteLoadedFrom(from: string): Promise<void> {
  const have = await getSetting<string | null>('historyLoadedFrom', null);
  if (!have || from < have) await setSetting('historyLoadedFrom', from);
}

async function shareHistoryFrom(from: string): Promise<void> {
  const shared = await getSetting<string | null>('historyFrom', null);
  if (shared && shared <= from) return;
  await setSetting('historyFrom', from);
  stepSoon(credentials);
}

/** How far back this device has loaded. Devices from before this was kept are judged by what they hold. */
export async function loadedFrom(): Promise<string | undefined> {
  const kept = await getSetting<string | null>('historyLoadedFrom', null);
  if (kept) return kept;
  const cov = await historyCoverage();
  // By its activities, not its wellness (29 Nov 2026): wellness often reaches further back, and a device judged by it
  // believed it held history it had never loaded, so it never caught up with the rider's other devices.
  const held = cov.from ?? cov.wellnessFrom;
  if (held) await setSetting('historyLoadedFrom', held);
  return held;
}

let matching: Promise<{ activities: number; wellness: number; from: string } | null> | null = null;

/**
 * Bring this device level with the rider's others. Run after every merge with
 * the note. Returns what was loaded, or null when nothing was needed (or the
 * device has not synced yet, or a load failed; the next run carries on).
 */
export function matchHistory(): Promise<{ activities: number; wellness: number; from: string } | null> {
  if (matching) return matching;
  matching = (async () => {
    try {
      if (!(await credentials())) return null;
      const mine = await loadedFrom();
      if (!mine) return null;                       // never synced: the first Sync comes first
      const shared = await getSetting<string | null>('historyFrom', null);
      // Once on every device (29 Nov 2026): the whole span is asked for again, whatever this device believes it holds.
      // Todd's Mac showed 138 training days in the year and his iPad and iPhone 105, with nothing before March: a
      // device can believe it is level when it is not, and asking again fills whatever is missing (nothing already
      // here is overwritten).
      const levelled = await getSetting<boolean>('historyLevelV1', false);
      if (!levelled) {
        const from = shared && shared < mine ? shared : mine;
        const r0 = await loadHistory(from, () => {});
        await setSetting('historyLevelV1', true);
        if (r0.activities || r0.wellness) for (const l of historyListeners) l(r0);
        return { ...r0, from };
      }
      if (!shared || mine < shared) { await shareHistoryFrom(mine); return null; }
      if (shared >= mine) return null;
      const r = await loadHistory(shared, () => {});
      for (const l of historyListeners) l(r);
      return { ...r, from: shared };
    } catch { return null; }
    finally { matching = null; }
  })();
  return matching;
}

/** Screens told when history arrived to match the rider's other devices. */
const historyListeners = new Set<(r: { activities: number; wellness: number }) => void>();
export function onHistoryMatched(fn: (r: { activities: number; wellness: number }) => void): () => void {
  historyListeners.add(fn);
  return () => { historyListeners.delete(fn); };
}

/** True while this device is loading history to match the others. */
export const matchingHistory = (): boolean => matching != null;

/**
 * Which recording belongs to which planned session. Certain matches first:
 * Intervals.icu's own pairing, then the same day and name (the watch names its
 * recording after the workout, whatever type it files it under). Then the same
 * day and kind for whatever is left, except that a fitness test is never
 * matched by day and kind alone. Each recording pairs once.
 */
/** If the app relabelled a recording's type when it matched it, put the original type back. */
async function undoRelabel(c: IntervalsCredentials, p: PlannedWorkout): Promise<void> {
  const r = p.relabelled;
  if (!r || r.activityId !== p.activityId) return;
  try {
    await updateActivityType(c, r.activityId, r.from);
    const local = await db.rides.get(r.activityId);
    if (local) await db.rides.update(r.activityId, { type: r.from, sport: sportOf(r.from, local.averageSpeedMs) });
  } catch { /* the recording keeps the planned kind's label in Intervals.icu; harmless */ }
}

/**
 * The rider says a matched recording was not this session (an extra workout the
 * same day, with the planned one still to come). The session goes back to to-do
 * (missed if its day has passed), the recording stays as an extra activity with
 * its load, its original type is restored if the app had relabelled it, and it
 * is never matched to this session again.
 */
export async function unmatchRecording(plannedId: string): Promise<void> {
  const p = await db.planned.get(plannedId);
  if (!p?.activityId) return;
  const c = await credentials();
  if (c) await undoRelabel(c, p);
  await db.planned.update(p.id, {
    ...backToPlannedDay(p),
    relabelled: undefined,
    notActivityIds: [...(p.notActivityIds ?? []), p.activityId],
  });
  // The recording keeps its own load again, not the one the rider's effort for this session gave it.
  const r = await db.rides.get(p.activityId);
  if (r) { const prof = await riderProfile(); scoreActivity(r, prof); await db.rides.put(r); }
}

/** The planned length of a session in seconds, when the workout says. */
export function plannedSeconds(w: Partial<Pick<Workout, 'minutes' | 'walk' | 'blocks'>> | undefined): number | undefined {
  if (!w) return undefined;
  const min = w.walk?.minutes ?? w.minutes;
  if (min) return min * 60;
  const s = w.blocks?.length ? workoutStats(w.blocks).seconds : 0;
  return s || undefined;
}

/**
 * Whether a recording is believable as a planned session: at least five minutes,
 * and at least a fifth of the planned time. A watch button pressed by accident
 * (a 25-second "Cardio" on the same day as a 40-minute strength session) is not
 * the session; a ride cut short at half an hour of two hours still is, as a
 * partial one.
 */
export function plausibleFor(r: Ride, planned: number | undefined): boolean {
  const secs = Math.max(r.seconds ?? 0, r.elapsedSeconds ?? 0);
  return secs >= 300 && (!planned || secs >= planned * 0.2);
}

/** A recording name at least this long may be one the watch cut short (a watch keeps 32 characters). */
export const CUT_NAME_MIN = 20;

/**
 * The name to show for a recording: the session's full name when the recording
 * is matched to it and its own name is that name cut short by the watch;
 * otherwise the recording's own name (a rider's rename is never overridden).
 */
export function shownName(recordingName: string, w?: { name: string; subtitle?: string }): string {
  if (!w) return recordingName;
  const a = recordingName.trim().toLowerCase();
  const full = w.name.trim().toLowerCase();
  return a.length >= CUT_NAME_MIN && full.length > a.length && full.startsWith(a) ? w.name : recordingName;
}

export function pairRecordings(planned: PlannedWorkout[], rides: Ride[], workoutOf: (id: string) => (Pick<Workout, 'name' | 'subtitle' | 'kind'> & Partial<Pick<Workout, 'id' | 'libraryId' | 'minutes' | 'walk' | 'blocks' | 'family' | 'test'>>) | undefined, held?: Map<string, Ride>, /** Rides whose recordings show that they were a threshold heart-rate test (shapedAsTest). */ tested?: ReadonlySet<string>): Map<string, Ride> {
  const taken = new Set<string>();
  const free = (r: Ride) => !taken.has(r.id);
  const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  type Named = Parameters<typeof namesOf>[0] & { subtitle?: string };
  /** The names a recording may carry: the session's, alone or with its description, and one the ride had before (library/formerly). */
  const fullNames = (w: Named) => namesOf(w).flatMap((n) => (w.subtitle ? [n, `${n} · ${w.subtitle}`] : [n]));
  const named = (r: Ride, w: Named) => fullNames(w).some((n) => sameName(r.name, n));
  const matches = new Map<string, Ride>();
  /** Whether another session of that day answers to the recording's name and is nearer to its length (a name a retired ride left to a new one: library/formerly). */
  const closerTo = (p: PlannedWorkout, r: Ride): boolean => {
    const off = (x: PlannedWorkout) => { const s = plannedSeconds(workoutOf(x.workoutId)); return s ? Math.abs(s - r.seconds) : Infinity; };
    return planned.some((q) => { const w = q !== p && q.date === p.date && !matches.has(q.id) ? workoutOf(q.workoutId) : undefined; return !!w && named(r, w) && fits(q, r) && off(q) < off(p); });
  };
  // Every pass, Intervals.icu's own pairing included, needs a believable recording.
  // A session held by a recording that is not among these (`held`) takes only another recording of that same ride.
  const heldFrom = (p: PlannedWorkout, r: Ride) => { const h = held?.get(p.id); return !!h && !sameRide(spanOf(h), spanOf(r)); };
  // A practice ride completes nothing (engine/practice).
  const fits = (p: PlannedWorkout, r: Ride) => free(r) && !isPracticeRide(r) && !heldFrom(p, r) && !p.notActivityIds?.includes(r.id) && plausibleFor(r, plannedSeconds(workoutOf(p.workoutId)));
  // Matches the rider made by hand stand first, whatever the day, name or length.
  for (const p of planned) {
    if (!p.matchedByHand || !p.activityId) continue;
    const m = rides.find((r) => r.id === p.activityId && free(r));
    if (m) { taken.add(m.id); matches.set(p.id, m); }
  }
  // A session moved to the day it was done keeps its recording while that still fits: its copy may have come off
  // Intervals.icu with the move, so Intervals.icu's own pairing can no longer name it (13 Nov 2026).
  for (const p of planned) {
    if (matches.has(p.id) || !p.plannedFor || p.status !== 'completed' || !p.activityId) continue;
    const m = rides.find((r) => r.id === p.activityId && fits(p, r));
    if (m) { taken.add(m.id); matches.set(p.id, m); }
  }
  for (const p of planned) {
    if (matches.has(p.id)) continue;
    const w = workoutOf(p.workoutId);
    const m = rides.find((r) => p.icuEventId && r.pairedEventId === p.icuEventId && fits(p, r))
      ?? (w ? rides.find((r) => r.date === p.date && fits(p, r) && named(r, w) && !closerTo(p, r)) : undefined);
    if (m) { taken.add(m.id); matches.set(p.id, m); }
  }
  // A name the watch cut short (it keeps 32 characters): the recording's whole name is the
  // beginning of the session's. Only long names, which are the ones a watch cuts, and only
  // after the exact names have had their turn. Two sessions starting the same way: the
  // nearer in length wins.
  const cutFrom = (r: Ride, w: Named) => {
    const a = r.name.trim().toLowerCase();
    if (a.length < CUT_NAME_MIN) return false;
    const full = fullNames(w).map((n) => n.trim().toLowerCase());
    return full.some((b) => b.length > a.length && b.startsWith(a));
  };
  for (const r of rides) {
    if (!free(r)) continue;
    const options = planned.filter((p) => {
      if (matches.has(p.id) || p.date !== r.date || !fits(p, r)) return false;
      const w = workoutOf(p.workoutId);
      return !!w && cutFrom(r, w);
    });
    const length = (p: PlannedWorkout) => { const want = plannedSeconds(workoutOf(p.workoutId)); return want ? Math.abs(Math.max(r.seconds, r.elapsedSeconds ?? 0) - want) : 0; };
    const best = options.sort((a, b) => length(a) - length(b))[0];
    if (best) { taken.add(r.id); matches.set(best.id, r); }
  }
  // Same day and kind, the closest in length first: with two rides planned and two recorded, the
  // long one completes the long ride. A ride-typed recording that carries the name of a strength or
  // mobility session planned that day (sent to the Garmin as a ride, its name cut short on the
  // watch) is that session, never the day's ride.
  const nameOfOther = (r: Ride) => planned.some((q) => { const w = workoutOf(q.workoutId); return w && w.kind !== 'ride' && q.date === r.date && looksNamedAfter(r.name, w.name); });
  // A recording that carries Antogo's own record of another session ("Heavy legs — what was done") is that session's, on
  // whatever day this device still has it: a session logged by hand on one device, and moved there the same day, reached
  // another before the move did, and completed the other strength session planned that day as well (17 Dec 2026). Not once
  // the rider has said the recording was a different workout: its text is then only left over.
  const recordOf = (r: Ride) => (r.description && mayWriteDescription(r.description) ? /^(.+) — what was done$/.exec(r.description.trim().split('\n')[0])?.[1] : undefined);
  const recordOfOther = (p: PlannedWorkout, r: Ride) => {
    const name = recordOf(r);
    if (!name || sameName(name, workoutOf(p.workoutId)?.name ?? '')) return false;
    return !planned.some((q) => q.notActivityIds?.includes(r.id) && sameName(workoutOf(q.workoutId)?.name ?? '', name));
  };
  // A fitness test is never given a ride only because both were on the same day (24 Dec 2026): its result is offered as
  // the rider's FTP. It takes a ride that is the test by Intervals.icu's pairing, by its name (all above), by a name that
  // says it was a test, or by the rider's own hand. One completed before this rule keeps its recording: the rider may
  // have acted on it, and "This was a different workout" is there if it was wrong.
  const notTheTest = (p: PlannedWorkout, r: Ride) => {
    const w = workoutOf(p.workoutId);
    if (!w || !(w.test || w.family === 'test')) return false;
    return !/\b(ramp|test)\b/i.test(r.name) && !(p.status === 'completed' && p.activityId === r.id);
  };
  // A ride that its recording shows was the threshold heart-rate test planned that day is the test, before any other session
  // of the day may take it; and it stays with the test it completed.
  for (const p of planned) {
    if (matches.has(p.id) || workoutOf(p.workoutId)?.test !== 'lthr') continue;
    const m = rides.find((r) => r.date === p.date && r.sport === 'ride' && fits(p, r) && (p.status === 'completed' ? p.activityId === r.id : tested?.has(r.id)));
    if (m) { taken.add(m.id); matches.set(p.id, m); }
  }
  const closeness = (p: PlannedWorkout, r: Ride) => { const want = plannedSeconds(workoutOf(p.workoutId)); return want ? Math.abs(Math.max(r.seconds, r.elapsedSeconds ?? 0) - want) / want : 0; };
  const byLength = [...planned].sort((a, b) => (plannedSeconds(workoutOf(b.workoutId)) ?? 0) - (plannedSeconds(workoutOf(a.workoutId)) ?? 0));
  for (const p of byLength) {
    if (matches.has(p.id)) continue;
    const kind = workoutOf(p.workoutId)?.kind ?? 'ride';
    const candidates = rides.filter((r) => r.date === p.date && r.sport === kind && fits(p, r) && !(kind === 'ride' && nameOfOther(r)) && !recordOfOther(p, r) && !notTheTest(p, r));
    const m = candidates.sort((a, b) => closeness(p, a) - closeness(p, b))[0];
    if (m) { taken.add(m.id); matches.set(p.id, m); }
  }
  return matches;
}

/** Does a recording's name look like a session's, allowing for a watch that cuts names short? */
export function looksNamedAfter(recording: string, session: string): boolean {
  const a = recording.trim().toLowerCase(), b = session.trim().toLowerCase();
  if (!a || !b) return false;
  const head = b.slice(0, Math.min(12, b.length));
  return a === b || (a.length >= 8 && (b.startsWith(a) || a.startsWith(head)));
}
