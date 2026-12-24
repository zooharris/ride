import { db, deviceMade, getSetting, setSetting, type OwnRecord, riderProfile } from '../data/db';
import { keepWorked, numbersOn, ownNumbers, OWN_VERSION, perSecond, STANDS_FROM, stcNumbers, withOwn, type OwnNumbers } from '../engine/ownNumbers';
import type { ActivityEdit, Profile, Ride } from '../engine/types';
import { effectivePower, insideStop, ridePower } from '../engine/ridePower';
import { needsEffective } from '../engine/metrics';
import { effectiveReady, markEffectiveReady, TOTAL_KEY } from '../data/metrics';
import { footHrZones, rideHrZones, ridePowerZones } from '../engine/zones';
import { NOT_ACTIVITY, readActivityFile } from '../import/readers';
import type { StreamSet } from '../data/db';
import { getThresholdCtx, stcForRide, thresholdsOf } from '../engine/thresholdCtx';
import { stcSig } from '../engine/stc';
import { isPracticeRide, practiceEdit } from '../engine/practice';
import { applyCorrections, applyTotals, correctionsPending, correctRecording, fixSig, partTotals, validTrim } from '../engine/corrections';
import { durationFor } from './intervals';
import { riddenIn } from '../engine/movingTime';
import { buildThumb, THUMB_VERSION, type Thumb } from '../data/thumbs';

/**
 * Stage 1 (22 Nov 2026): Antogo's own numbers for every activity with a recording. Worked out from the activity's
 * original file kept on this device (Stage 0), stored by activity, and laid over the activity wherever it is written:
 * when it arrives from the data service, when a history is loaded, when a file is brought in, and once for every
 * activity already here (the change-over). The fields Antogo can't work out (weather, the rider's rated effort, the
 * device) are kept as the activity came with them.
 *
 * Later the same day: each activity is scored with the FTP and threshold heart rate Antogo's own history has for its
 * day (or the device's FTP, where the rider chose that), and with the rider's corrections to it laid over.
 */

/** The thresholds an activity is scored with (engine/thresholdCtx), and the zone ladders for its kind. */
export function thresholdsFor(r: Pick<Ride, 'id' | 'date' | 'sport'> & Partial<Pick<Ride, 'ftpAtRide' | 'ftpDevice'>>, p: Profile) {
  const onFoot = r.sport === 'walk' || r.sport === 'run';
  const t = thresholdsOf(r, p);
  return {
    ftp: t.ftp?.value ?? 0,
    lthr: t.lthr?.value ?? 0,
    stc: stcForRide(r),
    powerZones: ridePowerZones(p),
    hrZones: onFoot ? footHrZones(p) : rideHrZones(p),
  };
}

/** The fields Antogo works out, as an activity came with them (the device's own energy figure is read from here). */
export function cameWith(r: Ride): OwnNumbers {
  const keys: Array<keyof OwnNumbers> = ['normalizedPower', 'averagePower', 'intensityFactor', 'variabilityIndex', 'workKj', 'workAboveFtpKj', 'averageHr', 'maxHr', 'efficiencyFactor', 'decoupling', 'averageCadence', 'coastingSeconds', 'maxSpeedMs', 'powerZoneSeconds', 'hrZoneSeconds', 'sweetSpotSeconds', 'calories', 'carbsUsedG', 'averageTempC', 'elevationM', 'elevationLossM'];
  const out: Record<string, unknown> = {};
  const src = { ...r, ...(r.setAside?.power ?? {}), ...(r.setAside?.hr ?? {}), ...(r.setAside?.whole ?? {}) } as Ride;
  for (const k of keys) if (src[k as keyof Ride] !== undefined) out[k] = src[k as keyof Ride];
  return out as OwnNumbers;
}

/** An activity's whole recording from its kept file, any format, and the FTP the device had set, when the file says. */
export async function recordingAndFtp(id: string): Promise<{ streams?: StreamSet; ftp?: number; moving?: { from?: number; to: number } }> {
  const f = await db.files.get(id);
  if (f?.status !== 'kept' || !f.bytes) return {};
  const parsed = await readActivityFile(id, f.bytes);
  return parsed && parsed !== NOT_ACTIVITY ? { streams: parsed.streams ? { ...parsed.streams, id } : undefined, ftp: parsed.ftp, ...(parsed.movingBefore && parsed.movingS ? { moving: { from: parsed.movingBefore.s, to: parsed.movingS } } : {}) } : {};
}
/** The whole recording, as the device made it. */
export async function wholeRecordingOf(id: string): Promise<StreamSet | undefined> { return (await recordingAndFtp(id)).streams; }
/** The recording as the rider's corrections leave it: the part kept, without a measure left out. What every reader of a recording uses. */
export async function recordingOf(id: string): Promise<StreamSet | undefined> {
  const s = await wholeRecordingOf(id);
  return s ? correctRecording(s, await editOf(id)) : undefined;
}
/** A recording from anywhere (the cache, the data service), as the rider's corrections leave it. Never one already corrected. */
export async function corrected<T extends import('../engine/corrections').Rec>(id: string, s: T): Promise<T> { return correctRecording(s, await editOf(id)); }
/** The recording cached on this device (always the whole one), as the rider's corrections leave it. */
export async function cachedRecording(id: string): Promise<StreamSet | undefined> { const s = await db.streams.get(id); return s ? corrected(id, s) : undefined; }
/** The rider's corrections to an activity. */
export async function editOf(id: string): Promise<ActivityEdit | undefined> { return getThresholdCtx()?.edits.get(id) ?? (await db.activityEdits.get(id)); }

/** The data service's FTP for an activity's day, kept as the one record of what Antogo's FTP was before it had a history. */
const serviceFtpOf = (r: Ride, before?: OwnRecord) => r.ftpService ?? before?.serviceFtp ?? (r.source !== 'file' && r.ftpFrom !== 'device' && !r.ftpDevice && !before ? r.ftpAtRide : undefined);

/**
 * The device's own energy figure on an activity whose record is not here (a backup from before 22 Dec 2026): Antogo's own
 * is the work done, to the kilojoule, so any other figure is the device's. Not under a trim, where it is only a share.
 */
function deviceEnergy(r: Ride): OwnNumbers | undefined {
  if (r.calories == null || r.setAside || (r.workKj != null && Math.abs(r.calories - r.workKj) <= 1.5)) return undefined;
  return { calories: r.calories };
}

/**
 * Work out one activity's numbers from its recording, and keep them. Undefined when it has no recording. `stands`: it is
 * read again though nothing about it has changed, so only its figures from power are taken anew (keepWorked).
 */
export async function workOut(r: Ride, p: Profile, given?: { streams?: StreamSet; ftp?: number }, stands = false): Promise<OwnRecord | undefined> {
  const got = given?.streams ? given : await recordingAndFtp(r.id);
  const whole = got.streams;
  if (!whole || whole.time.length < 2) return undefined;
  const edit = await editOf(r.id);
  const span = whole.time[whole.time.length - 1];
  const trimmed = validTrim(edit?.trim, span);
  const s = correctRecording(whole, edit);
  const before = await db.own.get(r.id);
  const deviceFtp = got.ftp ?? before?.deviceFtp ?? r.ftpDevice, serviceFtp = serviceFtpOf(r, before);
  const t = thresholdsFor({ ...r, ftpDevice: deviceFtp }, p);
  const came = before?.came ?? (r.ownNumbers ? (before ? undefined : deviceEnergy(r)) : cameWith(r));
  // The device's own energy figure, as the activity came (an earlier working-out may have laid Antogo's over it).
  const wholeKcal = (before?.came ?? came)?.calories ?? (r.ownNumbers ? undefined : r.calories);
  // Under a trim only the part kept counts: its own climbing, and the device's energy figure in proportion to the time kept.
  const share = trimmed ? Math.min(1, (s.time[s.time.length - 1] - s.time[0]) / Math.max(1, span)) : 1;
  const deviceKcal = wholeKcal != null ? (trimmed ? Math.round(wholeKcal * share) : wholeKcal) : undefined;
  const wholeOf = (k: 'elevationM' | 'elevationLossM') => (r.setAside?.whole?.[k] as number | undefined) ?? r[k];
  const again = ownNumbers(s, { sport: r.sport, ftp: t.ftp, lthr: t.lthr, stc: t.stc, powerZones: t.powerZones, hrZones: t.hrZones, has: { calories: r.sport === 'ride' && trimmed && s.watts ? undefined : deviceKcal, carbsUsedG: before?.nums.carbsEstimated || (stands && r.carbsEstimated) || trimmed ? undefined : r.carbsUsedG, elevationM: trimmed ? undefined : wholeOf('elevationM'), elevationLossM: trimmed ? undefined : wholeOf('elevationLossM') } });
  const nums = stands ? keepWorked(before?.nums ?? numbersOn(r), again) : again;
  if (deviceKcal != null && nums.calories == null) nums.calories = deviceKcal;
  let totals: OwnRecord['totals'];
  if (stands && before) totals = before.totals;
  else if (trimmed) {
    const ridden = !s.pauses ? riddenIn(s.time) : perSecond(s.time, s.time.map((t) => (insideStop(t, s.pauses) ? null : 1)), s.pauses).reduce<number>((n, x) => n + (x != null ? 1 : 0), 0);
    const part = partTotals(s, ridden);
    totals = { ...part, seconds: durationFor(r.sport, part.movingSeconds, part.elapsedSeconds) || part.elapsedSeconds, ...(nums.elevationM != null ? { elevationM: nums.elevationM } : {}), ...(nums.elevationLossM != null ? { elevationLossM: nums.elevationLossM } : {}), ...(nums.calories != null ? { calories: nums.calories } : {}) };
  }
  const cameV = before?.came ? before.cameV : undefined;
  const fix = fixSig(edit);
  const rec: OwnRecord = { id: r.id, v: OWN_VERSION, ftp: t.ftp, lthr: t.lthr, ...(t.stc ? { stc: stcSig(t.stc) } : {}), nums, ...(came ? { came } : {}), ...(cameV ? { cameV } : {}),
    ...(deviceFtp ? { deviceFtp } : {}), ...(serviceFtp ? { serviceFtp } : {}), ...(fix ? { fix } : {}), ...(totals ? { totals } : {}), at: new Date().toISOString() };
  await db.own.put(rec);
  return rec;
}

/** An activity with Antogo's numbers, the thresholds of its day and the rider's corrections laid over it, as the record has them. */
export function applyRec(r: Ride, rec: OwnRecord, edit: ActivityEdit | undefined = getThresholdCtx()?.edits.get(r.id)): Ride {
  // No figure stays from an STC that is no longer the one in force.
  r = { ...r };
  delete r.peakStc; delete r.stcEffortJ; delete r.stcSig;
  // The whole recording's totals are set aside (or put back) before the numbers are laid over, so what is set aside is the whole's.
  const next = withOwn(applyTotals({ ...r }, rec.totals), rec.nums);
  if (rec.deviceFtp) next.ftpDevice = rec.deviceFtp;
  if (rec.serviceFtp) next.ftpService = rec.serviceFtp;
  // Kept on the activity once Antogo's own history is what scores it (before that, it keeps the FTP it came with).
  if (rec.ftp && (getThresholdCtx()?.ftp || edit?.ftp)) next.ftpAtRide = rec.ftp;
  if (rec.lthr) next.lthrAtRide = rec.lthr;
  if (rec.stc) next.stcSig = rec.stc;
  applyCorrections(next, edit);
  return next;
}

/** Whether a kept record still holds for the thresholds and corrections the activity would be worked out with now. */
export function current(rec: OwnRecord | undefined, r: Ride, p: Profile): boolean {
  if (!rec || rec.v !== OWN_VERSION) return false;
  const t = thresholdsFor({ ...r, ftpDevice: rec.deviceFtp ?? r.ftpDevice }, p);
  return rec.ftp === t.ftp && rec.lthr === t.lthr && (rec.stc ?? '') === stcSig(t.stc) && (rec.fix ?? '') === fixSig(getThresholdCtx()?.edits.get(r.id));
}

/**
 * Lay Antogo's numbers over activities about to be written (from the data service): the kept record where there is
 * one, and what the data service sent is remembered as what the activity came with. Corrections are laid over every
 * activity, with a record or not, since the data service sends each one as it was recorded.
 */
export async function applyOwnTo(rides: Ride[]): Promise<Ride[]> {
  if (!rides.length) return rides;
  const recs = new Map((await db.own.bulkGet(rides.map((r) => r.id))).filter((x): x is OwnRecord => !!x).map((x) => [x.id, x]));
  const edits = getThresholdCtx()?.edits ?? new Map((await db.activityEdits.bulkGet(rides.map((r) => r.id))).filter((x): x is ActivityEdit => !!x).map((x) => [x.id, x]));
  // Effective Power worked out from the data service's second-by-second data is kept with the activity: it is carried
  // over to the fresh copy while the ride is the same one.
  const here = new Map((await db.rides.bulkGet(rides.filter((r) => !recs.has(r.id)).map((r) => r.id))).filter((x): x is Ride => !!x).map((x) => [x.id, x]));
  const out: Ride[] = [];
  for (const r of rides) {
    const rec = recs.get(r.id);
    if (!rec) { keepStreamPower(r, here.get(r.id)); out.push(edits.get(r.id) ? applyCorrections(r, edits.get(r.id)) : r); continue; }
    // What the data service says now is remembered: its figures, and the FTP it has for the day (which it may have changed).
    if (!r.ownNumbers) await db.own.update(r.id, { came: cameWith(r), cameV: 3, ...(r.ftpService ? { serviceFtp: r.ftpService } : {}) });
    out.push(applyRec(r, r.ftpService ? { ...rec, serviceFtp: r.ftpService } : rec, edits.get(r.id)));
  }
  return out;
}

/** What an earlier look at the data service's second-by-second data gave, laid on a fresh copy of the activity. */
function keepStreamPower(r: Ride, was: Ride | undefined): void {
  const had = was && { ...was, ...(was.setAside?.power ?? {}) } as Ride;
  if (!had || had.normalizedPower !== r.normalizedPower) return;
  if (had.effectiveFrom === 'stream') { r.effectivePower = had.effectivePower; r.effectiveFrom = 'stream'; if (was!.streamV) r.streamV = was!.streamV; }
  if (was!.effectiveTried) r.effectiveTried = true;
  if (had.stcSig) { r.stcSig = had.stcSig; if (had.peakStc != null) { r.peakStc = had.peakStc; r.stcEffortJ = had.stcEffortJ; } }
}

/** Effective Power from second-by-second data the data service sent (the recording a chart is drawn from), for a ride with no kept file. */
export function streamPower(r: Ride, s: Pick<StreamSet, 'time' | 'watts' | 'pauses'> | undefined): boolean {
  if (!s?.watts?.some((w) => w > 0) || s.time.length < 60) return false;
  const p = effectivePower(ridePower({ time: s.time, watts: s.watts, stops: s.pauses }).ride);
  if (!p) return false;
  r.effectivePower = Math.round(p);
  r.effectiveFrom = 'stream';
  r.streamV = STREAM_VERSION;
  return true;
}
/** A ride's Peak STC use from second-by-second data on this device, for a ride with no kept file. Marked as looked at either way. */
export function layStc(r: Ride, ftp: number, s: Pick<StreamSet, 'time' | 'watts' | 'pauses'> | undefined): void {
  delete r.peakStc; delete r.stcEffortJ; delete r.stcSig;
  const stc = stcForRide(r);
  if (!stc) return;
  r.stcSig = stcSig(stc);
  if (s?.watts?.some((w) => w > 0)) Object.assign(r, stcNumbers(ridePower({ time: s.time, watts: s.watts, stops: s.pauses }).seconds, ftp, stc));
}
/** The same for one ride already here, once its data has arrived on this device. Whether it gave a figure. */
export async function layStcOn(id: string): Promise<boolean> {
  const [r, p, s] = await Promise.all([db.rides.get(id), riderProfile(), cachedRecording(id)]);
  if (!r || !p || !s) return false;
  layStc(r, thresholdsFor(r, p).ftp, s);
  if (r.peakStc == null) return false;
  await db.rides.put(r);
  return true;
}
/**
 * The version of the calculation in a figure worked out from second-by-second data. 2 (23 Dec 2026): the delay starts at
 * the average of the first 30 seconds, so each such ride is read once more, as a ride with a kept file is (OWN_VERSION).
 */
export const STREAM_VERSION = 2;
/** A ride with power, no kept file, and Effective Power not yet from its second-by-second data as it is worked out now. */
export const wantsStream = (r: Ride): boolean => r.sport === 'ride' && !r.notTraining && !!r.normalizedPower && !r.effectiveTried && r.effectiveFrom !== 'recording' && (r.effectiveFrom !== 'stream' || (r.streamV ?? 1) < STREAM_VERSION);

/** `past`: rides that still wait for their Effective figures the first time (Today says how far that has got). */
export interface ChangeOverState { running: boolean; done: number; total: number; past?: { done: number; total: number }; /** The last run that changed anything: how many activities, and when (ISO). */ last?: { changed: number; at: string } }
let state: ChangeOverState = { running: false, done: 0, total: 0 };
const listeners = new Set<(s: ChangeOverState) => void>();
const emit = (patch: Partial<ChangeOverState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l(state)); };
export function watchChangeOver(fn: (s: ChangeOverState) => void): () => void { listeners.add(fn); fn(state); return () => listeners.delete(fn); }

let running: Promise<number> | null = null;
let again = false;

/**
 * Whether an activity is out of step with how it would be worked out now: a recording not yet on Antogo's numbers,
 * numbers worked out with thresholds or corrections that have since changed, or (with no recording here) an FTP,
 * threshold heart rate or correction that is not the one in force.
 */
export function outOfStep(r: Ride, p: Profile, kept: boolean, rec: OwnRecord | undefined): boolean {
  const edit = getThresholdCtx()?.edits.get(r.id);
  if (correctionsPending(r, edit) || practiceEdit(edit) !== isPracticeRide(r)) return true;
  if (kept && r.noRecV !== OWN_VERSION) return !r.ownNumbers || !current(rec, r, p);
  if (needsEffective(r)) return true;
  // One waiting for the rider's first threshold is as it should be until there is one.
  const unscored = r.tss == null && r.tssBasis !== 'waiting';
  if (!getThresholdCtx()?.ftp) return unscored;
  const t = thresholdsOf(r, p);
  const usesFtp = r.sport === 'ride' && !!r.normalizedPower;
  const usesHr = !!r.averageHr;
  if (usesFtp && (r.stcSig ?? '') !== stcSig(stcForRide(r))) return true;
  const own = !!r.ownNumbers || r.source === 'file';
  return unscored || (usesFtp && (!!t.ftp || own) && (r.ftpAtRide ?? 0) !== (t.ftp?.value ?? 0)) || (usesHr && (!!t.lthr || own) && (r.lthrAtRide ?? 0) !== (t.lthr?.value ?? 0));
}

/**
 * The change-over, and every working-out-again since: each activity out of step with the thresholds and corrections in
 * force is worked out again (from its recording where one is kept) and written back, scored by the app's own rules.
 * Only those: an activity nothing has changed for is not touched. In the background, a few at a time; carried on the
 * next time if stopped. A call while one runs makes it run once more when it ends. Returns how many changed.
 */
export function changeOver(score: (r: Ride, p: Profile) => void | Promise<void>, onChanged: () => void): Promise<number> {
  if (running) { again = true; return running; }
  running = (async () => {
    let total = 0;
    do {
      again = false;
      const p = await riderProfile();
      if (!p) return 0;
      const kept = new Set((await db.files.where('status').equals('kept').primaryKeys()) as string[]);
      const recs = new Map((await db.own.toArray()).map((x) => [x.id, x]));
      const todo = (await db.rides.toArray()).filter((r) => outOfStep(r, p, kept.has(r.id), recs.get(r.id)));
      // The first time (Build 1, Stage 1), rides go before everything else: once each has its Effective figures the
      // app can follow the rider's setting, and until then nothing shows a mixture.
      const first = !(await effectiveReady());
      const isRide = (r: Ride) => first && r.sport === 'ride' && !r.notTraining;
      todo.sort((a, b) => Number(isRide(b)) - Number(isRide(a)) || b.date.localeCompare(a.date));
      const past = todo.filter(isRide).length;
      let pastTotal = 0;
      if (first && past) { pastTotal = Math.max(past, await getSetting<number>(TOTAL_KEY, 0)); await setSetting(TOTAL_KEY, pastTotal); }
      emit({ running: true, done: 0, total: todo.length, past: past ? { done: pastTotal - past, total: pastTotal } : undefined });
      let changed = 0;
      const allRidesDone = async () => { await markEffectiveReady(); emit({ past: undefined }); onChanged(); };
      if (first && !past) await allRidesDone();
      for (let i = 0; i < todo.length; i++) {
        try {
          // Read again at the moment of writing: a sync or the rider may have changed the activity since the list was made.
          const r = (await db.rides.get(todo[i].id)) ?? todo[i];
          if (await workOutOne(r, p, kept.has(r.id), recs.get(r.id), score)) changed++;
        } catch {
          // An unreadable file: the activity is left as it came, with what its own totals can give.
          try { const r = await db.rides.get(todo[i].id); if (r && needsEffective(r)) { await score(r, p); await db.rides.put(r); } } catch { /* left as it came */ }
        }
        emit({ done: i + 1, ...(past && i < past ? { past: { done: pastTotal - past + i + 1, total: pastTotal } } : {}) });
        if (past && i === past - 1) await allRidesDone();
        if (i % 25 === 24) { onChanged(); await new Promise((res) => setTimeout(res, 0)); }
      }
      total += changed;
      if (changed) onChanged();
    } while (again);
    emit({ running: false, ...(total ? { last: { changed: total, at: new Date().toISOString() } } : {}) });
    return total;
  })().finally(() => { running = null; });
  return running;
}

/**
 * Whether an activity is worked out again only because the working-out has moved on, or an STC was measured: its FTP,
 * its threshold heart rate and the rider's corrections are all what it was worked out with. An activity restored from a
 * backup has no kept record and is judged by what it carries itself.
 */
function standsAsIs(r: Ride, p: Profile, edit: ActivityEdit | undefined, known: OwnRecord | undefined): boolean {
  if (r.tss == null || correctionsPending(r, edit) || !!edit?.excluded !== (r.uncountedTss != null)) return false;
  if (known && r.ownNumbers) {
    const t = thresholdsFor({ ...r, ftpDevice: known.deviceFtp ?? r.ftpDevice }, p);
    return known.v >= STANDS_FROM && known.ftp === t.ftp && known.lthr === t.lthr && (known.fix ?? '') === fixSig(edit);
  }
  if (!r.ownNumbers && !((r.noRecV ?? 0) >= STANDS_FROM)) return false;
  // Which part a trim kept is only in the record: without it, a corrected activity is worked out in full.
  if (fixSig(edit)) return false;
  const t = thresholdsOf(r, p);
  return !(r.sport === 'ride' && r.normalizedPower && t.ftp && r.ftpAtRide !== t.ftp.value) && !(r.averageHr && t.lthr && r.lthrAtRide !== t.lthr.value);
}
/**
 * An activity brought in from a file that does not record its timer, before stops were left out of its moving time (23 Dec
 * 2026): its moving time, the duration that follows it and its average speed are put right, here or, under a trim, on
 * the whole recording's totals set aside. Only where they are still what that file was read as then: a figure from
 * anywhere else (a data service, a device's own) is never touched. The start-to-finish time and the recording stay.
 */
export function restate(r: Ride, moving: { from?: number; to: number } | undefined): boolean {
  if (!moving || r.source !== 'file') return false;
  const on = r.setAside?.whole ?? r;
  if (on.movingSeconds !== moving.from || on.seconds !== durationFor(r.sport, moving.from, on.elapsedSeconds)) return false;
  const next = { movingSeconds: moving.to, seconds: durationFor(r.sport, moving.to, on.elapsedSeconds), ...(on.distanceM && on.averageSpeedMs != null ? { averageSpeedMs: on.distanceM / moving.to } : {}) };
  if (r.setAside?.whole) r.setAside = { ...r.setAside, whole: { ...r.setAside.whole, ...next } }; else Object.assign(r, next);
  return true;
}
/**
 * Its load stays too, unless power gives it: a load by heart rate would otherwise move to the zones of today. Where the
 * duration was put right (restate) it follows that alone: every such load is so much an hour, at the zones it was scored with.
 */
function keepLoad(next: Ride, was: Ride, restated: boolean): void {
  if (!was.tssBasis || was.tssBasis === 'power') return;
  const estimated = was.tssBasis === 'estimate' && next.tssBasis === 'estimate';
  const share = restated && was.seconds > 0 ? next.seconds / was.seconds : 1, by = (x: number | undefined) => (x == null || share === 1 ? x : Math.round(x * share));
  next.tss = by(was.tss); next.tssBasis = was.tssBasis; next.uncountedTss = by(was.uncountedTss);
  if (!estimated) { delete next.effectiveLoad; delete next.uncountedEffective; }
}

/** One activity worked out again and written back. */
async function workOutOne(r: Ride, p: Profile, kept: boolean, known: OwnRecord | undefined, score: (r: Ride, p: Profile) => void | Promise<void>): Promise<boolean> {
  const edit = getThresholdCtx()?.edits.get(r.id) ?? (await db.activityEdits.get(r.id));
  let next: Ride;
  // The activity as its corrections leave it comes first: a start that was moved (or moved back) decides which day's
  // thresholds it is worked out with.
  const was = (await db.rides.get(r.id)) ?? r;
  const base = applyCorrections({ ...was }, edit);
  const read = kept && r.noRecV !== OWN_VERSION, upToDate = base.ownNumbers && current(known, base, p);
  const stands = read && !upToDate && standsAsIs(was, p, edit, known);
  const got = read && !upToDate ? await recordingAndFtp(r.id) : undefined, restated = restate(base, got?.moving);
  const rec = read ? (upToDate ? known : await workOut(base, p, got, stands)) : undefined;
  if (rec) next = applyRec(base, rec, edit);
  else {
    // No recording to work from (none kept, or a file that holds only totals): the activity's own figures, corrected and scored.
    next = base;
    if (kept) next.noRecV = OWN_VERSION;
    // Second-by-second data already on this device, from a chart opened before, comes before the ride's two totals.
    if (wantsStream(next)) streamPower(next, await cachedRecording(r.id));
    if (next.normalizedPower) layStc(next, thresholdsFor(next, p).ftp, stcForRide(next) ? await cachedRecording(r.id) : undefined);
  }
  const moved = next.date !== r.date;
  await score(next, p);
  if (stands) keepLoad(next, was, restated);
  await db.rides.put(next);
  // What is kept by the activity's day follows it to its new day; what was read from the recording is read again.
  // The correction's day follows the activity: this device's own bookkeeping, never a change that outranks the rider's
  // own edit to the activity made elsewhere (10 Dec 2026, see deviceMade).
  if (moved) { await db.files.update(r.id, { date: next.date }); await deviceMade('activityEdits', [r.id], () => db.activityEdits.update(r.id, { date: next.date })); }
  if (moved || (known?.fix ?? '') !== fixSig(edit) || correctionsPending(r, edit)) await forgetReadings(r.id);
  else if (restated) await db.reads.delete(r.id);
  // Counted as changed only when something about the activity is different afterwards.
  return JSON.stringify(next) !== JSON.stringify(r);
}

/**
 * Rides with no file to keep, whose Effective Power is so far worked out from their two totals: the data service is
 * asked, one at a time and gently, for the second-by-second data it draws their charts from. In the background, after
 * everything else: the app is already using the figures from the totals, and each is replaced as its data arrives.
 * One the service has none for is not asked for again. Returns how many were improved.
 */
let improving: Promise<number> | null = null;
export function improveFromStreams(get: (id: string) => Promise<StreamSet | undefined>, score: (r: Ride, p: Profile) => void | Promise<void>, onChanged: () => void, gapMs = 1500): Promise<number> {
  if (improving) return improving;
  improving = (async () => {
    const p = await riderProfile();
    if (!p) return 0;
    const noFile = new Set((await db.files.where('status').equals('none').primaryKeys()) as string[]);
    const todo = (await db.rides.orderBy('date').reverse().toArray()).filter((r) => r.source !== 'file' && noFile.has(r.id) && wantsStream(r));
    let n = 0;
    for (const x of todo) {
      const s = await get(x.id);                    // not reached: thrown, and carried on another time
      const use = s?.time?.length ? await corrected(x.id, s) : undefined;
      // Read again at the moment of writing: a sync may have changed the activity meanwhile.
      const r = await db.rides.get(x.id);
      if (!r || !wantsStream(r)) continue;
      if (streamPower(r, use)) n++; else r.effectiveTried = true;
      layStc(r, thresholdsFor(r, p).ftp, use);
      await score(r, p);
      await db.rides.put(r);
      if (n && n % 25 === 0) onChanged();
      await new Promise((res) => setTimeout(res, gapMs));
    }
    if (n) onChanged();
    return n;
  })().finally(() => { improving = null; });
  return improving;
}

/** Told of each small picture kept by keepThumb, so a list or month already on screen shows it at once. */
const thumbListeners = new Set<(t: Thumb) => void>();
export function onThumbKept(fn: (t: Thumb) => void): () => void { thumbListeners.add(fn); return () => { thumbListeners.delete(fn); }; }
/** A small picture with something in it: a route or an effort shape. */
export const thumbHasPicture = (t: Thumb | undefined | null): boolean => !!(t?.route || t?.profile);

/**
 * An activity's small picture (its route, else its effort), built from its own recording and kept on this device (15 Dec
 * 2026). Called as each file comes in by any route (Add files, the folder, Garmin by key, Apple Health, the player,
 * Cockpit's rides through the folder), with the recording just read; and by the Activities list and the month for an
 * activity already in, from its kept file. A picture already kept with something in it is left as it is; an empty one
 * (an activity Intervals.icu passed on without its detail) is built again from the file. Undefined when the activity has
 * no recording to draw from.
 */
export async function keepThumb(id: string, whole?: StreamSet): Promise<Thumb | undefined> {
  const have = await db.thumbs.get(id);
  if (have && have.v === THUMB_VERSION && thumbHasPicture(have)) return have;
  const s = whole ?? (await wholeRecordingOf(id).catch(() => undefined));
  if (!s || s.time.length < 2) return undefined;
  const t = buildThumb(id, await corrected(id, s));
  if (!thumbHasPicture(t) && have && have.v === THUMB_VERSION) return have;
  await db.thumbs.put(t);
  thumbListeners.forEach((fn) => fn(t));
  return t;
}

/** What was read from an activity's recording and kept (its power curve, small picture, the coach's reading): dropped, to be read again. */
export async function forgetReadings(id: string): Promise<void> {
  await Promise.all([db.powerCurves.delete(id), db.thumbs.delete(id), db.reads.delete(id)]);
  const hr20 = (await db.settings.get('hr20Best'))?.value as Record<string, number> | undefined;
  if (hr20 && id in hr20) { const { [id]: _gone, ...rest } = hr20; await db.settings.put({ key: 'hr20Best', value: rest }); }
}

/** One activity changed over, as soon as its file is kept (Stage 1), or as soon as the rider corrects it. */
export async function changeOne(id: string, score: (r: Ride, p: Profile) => void | Promise<void>, onChanged: () => void): Promise<boolean> {
  const [r, p] = await Promise.all([db.rides.get(id), riderProfile()]);
  if (!r || !p) return false;
  const kept = (await db.files.get(id))?.status === 'kept';
  const done = await workOutOne(r, p, kept, await db.own.get(id), score);
  if (done) onChanged();
  return done;
}
