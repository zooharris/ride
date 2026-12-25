import { hasRidePower } from '../engine/metrics';
import { rideFtp } from '../engine/known';
import { CLARKES_GAP } from '../data/uppervilleMove';
import { db, type PowerCurve } from '../data/db';
import { CURVE_SECONDS, meanMaxPower } from '../engine/progress';
import { hrAtPower, steadyAtHr } from '../engine/hrPower';
import { judgeSession } from '../engine/sessionVerdict';
import { addDays, today } from '../engine/load';
import type { Basis, Profile, Ride, Workout } from '../engine/types';
import { fetchIntervals, fetchPowerStream } from '../sync/intervals';
import type { RideLap } from '../engine/analysis';
import { SPIKE, withoutSpikes, type Stops } from '../engine/ridePower';
import { breathingOf } from '../engine/breathFreeze';
import { breathAtHr, breathAtPower, learnNormal, todayOffset, veAtPower, type BreathNormal } from '../engine/breathOffset';
import { breathFromRecording, hasBreathing, noteBreathingDate } from '../player/breathRead';
import { patchRecording } from '../player/rides';
import { upsertEdit } from '../sync/records';
import { getSetting, setSetting, STREAMS_VERSION } from '../data/db';
import { credentials } from '../sync/syncService';
import { cachedRecording, corrected, recordingOf } from '../sync/ownService';
import { topSpeed } from '../engine/recordBoard';
import { bestMean } from '../engine/rampJudge';
import { lateEfforts, lateKj, LATE_VERSION } from '../engine/progressMore';
import { DETAIL_VERSION, rideDetail } from '../engine/rideDetail';
import { ridePowerZones } from '../engine/zones';
import { riddenWhere, versionFor, type Where } from '../library/sendWhere';

/**
 * Builds the per-ride cache: for every ride with power, its mean-maximal curve and (Step 2b, 30 Oct 2026)
 * heart rate alongside power: time and heart rate in each power band, power at a steady heart rate, and,
 * for a planned hard session, how it went. Read from the full recording if this device has it, else a
 * time, watts and heart-rate download. Rides without a record come first, newest first; records from before
 * heart rate was kept (no `v: 2`) are re-read once after them, the last 16 weeks first. One ride at a time.
 * `onProgress` reports done/total; a second call while one runs joins it.
 */
export const CURVE_VERSION = 2;
/**
 * How planned sessions were judged: 2 finds each step by the recording's laps (31 Oct); records judged before that are judged again once.
 * 3 (24 Dec 2026): coasting counts in each step's average. Such a session is judged once more against the FTP and threshold
 * heart rate it was judged by then, and nothing else in its record is touched (judgedAgain).
 */
export const JUDGE_VERSION = 3;
/** 1 (31 Oct): breathing read alongside power, for the strap's normal (2A). Records of the last 12 weeks without it are read again once. */
/** 2 (7 Nov 2026, Step 2c): breathing in finer bands with breathing rate, breath size and heart rate. */
export const BREATH_VERSION = 4;
/** 1 (4 Nov, Part A5): the ride's highest 30-second heart rate kept, for the max heart rate learned from rides. Records of the last 12 months without it are read again once. */
export const HR_VERSION = 1;
/** 1 (24 Dec 2026): readings no rider made are left out of the bests (ridePower, withoutSpikes). Only a record whose best second is high enough to hold one is read again. */
export const SPIKE_VERSION = 1;
const topsOf = (p: Profile): number[] => ridePowerZones(p).slice(0, -1).map((z) => z.high);
/**
 * Whether what a record holds was worked out with an FTP for the ride's day, or with zones, that have since changed
 * (24 Dec 2026): its efforts late in the ride, its steady stretches and its time in each zone would be another FTP's.
 */
export function fromOldNumbers(r: Partial<Pick<Ride, 'ftpAtRide' | 'scoreByDay'>>, c: PowerCurve, p: Profile): boolean {
  const ftp = rideFtp(r, p), known = !!r.ftpAtRide || !!r.scoreByDay;
  // A ride with no FTP of its own day was read with the rider's at the time, and is not read again each time that moves.
  if (known && (c.rf != null ? c.rf !== ftp : c.late ? c.late.at !== lateKj(ftp) : false)) return true;
  const tops = topsOf(p);
  return !!c.zt && ftp > 0 && (c.zt.length !== tops.length || c.zt.some((t, i) => Math.abs(t - tops[i]) > 0.0011));
}
/** Whether a record's best second could be a reading no rider made, read before those were left out. */
export const mayHoldSpike = (r: Partial<Pick<Ride, 'ftpAtRide' | 'scoreByDay'>>, c: PowerCurve, p: Profile): boolean => c.sv !== SPIKE_VERSION && (c.w[0] ?? 0) > Math.min(SPIKE.atLeast, rideFtp(r, p) * SPIKE.timesFtp || SPIKE.atLeast);
/** The rider's normal breathing at each effort, learned from their rides (2A). */
export const BREATH_NORMAL_KEY = 'breathNormal';

export interface CurveContext {
  profile: Profile;
  /** The planned session a recording was matched to, if any. */
  sessionOf: (rideId: string) => { workout: Workout; basis: Basis; byBreath?: boolean; sentWhere?: Where } | undefined;
  /** The rider's normal breathing as learned so far, for each ride's offset (2A). */
  breathNormal?: BreathNormal;
}

export interface CurveProgress { done: number; total: number; error?: string; rebuilding?: boolean }
let running: Promise<void> | null = null;
let next: { rides: Ride[]; ctx?: CurveContext } | null = null;
const listeners = new Set<(p: CurveProgress) => void>();
let last: CurveProgress | null = null;

export function buildPowerCurves(rides: Ride[], onProgress: (p: CurveProgress) => void, ctx?: CurveContext): () => void {
  listeners.add(onProgress);
  if (!running) running = run(rides, ctx).finally(async () => {
    // Asked for while one ran, with rides or numbers it did not have (24 Dec 2026): those are read after it.
    while (next) { const n = next; next = null; await run(n.rides, n.ctx).catch(() => undefined); }
  }).finally(() => { running = null; });
  else { next = { rides, ctx }; if (last) onProgress(last); }
  return () => listeners.delete(onProgress);
}

/** The build under way, if there is one. */
export const curvesRunning = (): Promise<void> | null => running;

/** Follow a build already under way (Settings > History), without starting one. */
export function watchPowerCurves(onProgress: (p: CurveProgress) => void): () => void {
  listeners.add(onProgress);
  if (running && last) onProgress(last);
  return () => listeners.delete(onProgress);
}

async function run(rides: Ride[], ctx0?: CurveContext): Promise<void> {
  let ctx = ctx0;
  const emit = (p: CurveProgress) => { last = p; listeners.forEach((l) => l(p)); };
  const have = new Map((await db.powerCurves.toArray()).map((c) => [c.id, c]));
  const recent = addDays(today(), -16 * 7);
  const withPower = rides.filter((r) => r.sport === 'ride' && hasRidePower(r));
  const missing = withPower.filter((r) => !have.has(r.id)).sort((a, b) => b.date.localeCompare(a.date));
  // Re-read once: records from before heart rate was kept, records whose ride has since been matched to a planned session,
  // and sessions judged before the steps were found by laps.
  // And (2A) rides of the last 12 weeks read before breathing was kept.
  const breathFrom = addDays(today(), -84);
  const hrFrom = addDays(today(), -365);
  // Read before the rider had an FTP or a threshold heart rate, so without what is measured against them: read again now there is one.
  const readWithout = (c: PowerCurve) => (c.ftpAtBuild === 0 && ctx0!.profile.ftp > 0) || (c.lthrAtBuild === 0 && ctx0!.profile.lthr > 0);
  // An old Upperville held to the sweet spot it never had: it is Clarke's Gap now (data/uppervilleMove), which has no hard work to be judged by.
  const outOfDate = (r: Ride, c: PowerCurve) => (c.v !== CURVE_VERSION || readWithout(c) || (!c.judged && !!ctx0!.sessionOf(r.id)) || (!!c.verdict && ctx0!.sessionOf(r.id)?.workout.id === CLARKES_GAP) || (!!c.judged && (c.jv ?? 1) < 2) || (c.bv !== BREATH_VERSION && (r.date >= breathFrom || !!c.veAtPower?.length)) || (r.date >= hrFrom && c.hv !== HR_VERSION) || c.dv !== DETAIL_VERSION || (r.date >= hrFrom && c.late?.v !== LATE_VERSION));
  // Read again with the numbers now in force for the ride's day; what it was judged by stays.
  const refreshOnly = (r: Ride, c: PowerCurve) => !outOfDate(r, c) && (mayHoldSpike(r, c, ctx0!.profile) || fromOldNumbers(r, c, ctx0!.profile));
  const judgeOnly = (r: Ride, c: PowerCurve) => !outOfDate(r, c) && !refreshOnly(r, c) && !!c.judged && c.jv !== JUDGE_VERSION;
  const stale = ctx0 ? withPower.filter((r) => { const c = have.get(r.id); return !!c && (outOfDate(r, c) || refreshOnly(r, c) || judgeOnly(r, c)); })
    .sort((a, b) => Number(b.date >= recent) - Number(a.date >= recent) || b.date.localeCompare(a.date)) : [];
  // Rides with no power meter (30 Nov 2026): their top speed and the heart rate they held, for Records, read only from
  // a recording already on this device (its cached copy, or its own file). Nothing is asked of the data service, and a
  // ride whose recording is not here yet is simply tried again next time. It comes after the rides with power, so it
  // never holds up the power curves that Today and the plan's findings read.
  const noPower = async (): Promise<void> => {
  let wrote = false;
  for (const r of rides.filter((x) => x.sport === 'ride' && !x.notTraining && !x.log && !hasRidePower(x) && (have.get(x.id)?.dv !== DETAIL_VERSION || have.get(x.id)?.bv !== BREATH_VERSION))) {
    try {
      const s = (await cachedRecording(r.id)) ?? (await recordingOf(r.id));
      if (!s?.time?.length) continue;
      const hrc = s.heartrate?.some((v) => v > 0) ? meanMaxPower(s.time, s.heartrate.map((v) => (v > 0 ? v : 0)), CURVE_SECONDS).map((v) => Math.round(v)) : undefined;
      const vmax = s.velocity?.length ? topSpeed(s.time, s.velocity) : undefined;
      // A rider with no power meter who wears the strap: breathing against heart rate (1 Dec 2026).
      const bb = s.ve ? breathingOf(s) : undefined;
      const byHr = bb ? breathAtHr(s.time, s.heartrate, bb.ve, bb.br, bb.tv) : [];
      const rec: PowerCurve = { id: r.id, date: r.date, w: [], dv: DETAIL_VERSION, bv: BREATH_VERSION, ...(hrc ? { hrc } : {}), ...(vmax ? { vmax } : {}), ...(byHr.length ? { breathAtHr: byHr } : {}) };
      await db.powerCurves.put(rec);
      have.set(r.id, rec);
      wrote = true;
    } catch { /* an unreadable recording: left for another time */ }
  }
  // Pages that show records read again once these are in.
  if (wrote) emit({ done: last?.done ?? 0, total: last?.total ?? 0 });
  };
  // Rides read before 22 Dec 2026 whose power at a steady heart rate came out as no number, for one second without a power
  // reading: that figure alone is read again, with the threshold it was read with, from a recording already here.
  const mendSteady = async (): Promise<void> => {
    for (const c of await db.powerCurves.toArray()) {
      if (!c.steadyAtHr || Number.isFinite(c.steadyAtHr.watts)) continue;
      const s = (await cachedRecording(c.id).catch(() => undefined)) ?? (await recordingOf(c.id).catch(() => undefined));
      const steady = s && steadyAtHr(s.time, s.watts, s.heartrate, c.lthrAtBuild ?? 0);
      await db.powerCurves.update(c.id, { steadyAtHr: steady });
      await new Promise((res) => setTimeout(res, 0));
    }
  };
  const todo = [...missing, ...stale];
  const rebuilding = stale.length > 0;
  if (!todo.length) { emit({ done: 0, total: 0 }); await noPower(); await mendSteady(); return; }
  let c = await credentials();
  let done = 0, problem: string | undefined;
  emit({ done, total: todo.length, rebuilding });
  if (ctx) ctx = { ...ctx, breathNormal: await getSetting<BreathNormal | undefined>(BREATH_NORMAL_KEY, undefined) };
  const recordings = await db.recordings.toArray();
  let breathSeen = false;
  for (const r of todo) {
    try {
      // Each recording is read as the rider's corrections leave it: the part kept, without a measure left out.
      const full = await cachedRecording(r.id);
      // The cached recording is used when it is current or already has breathing; otherwise power, heart rate and breathing are read.
      const fresh = !!full?.watts && (full.v === STREAMS_VERSION || hasBreathing(full));
      // Stage 1: the activity's own file kept on this device comes before asking the data service.
      const kept = fresh ? undefined : await recordingOf(r.id);
      // Speed (for top speed, 29 Nov 2026) is taken only from a recording already on this device: nothing more is asked of the data service for it.
      let s: StreamsIn | null = fresh ? { time: full!.time, watts: full!.watts, heartrate: full!.heartrate, cadence: full!.cadence, ve: full!.ve, br: full!.br, tv: full!.tv, velocity: full!.velocity, pauses: full!.pauses }
        : kept?.watts ? { time: kept.time, watts: kept.watts, heartrate: kept.heartrate, cadence: kept.cadence, ve: kept.ve, br: kept.br, tv: kept.tv, velocity: kept.velocity, pauses: kept.pauses }
        : c && r.source !== 'file' ? await corrected(r.id, await fetchPowerStream(c, r.id)) : full?.watts ? { time: full.time, watts: full.watts, heartrate: full.heartrate, cadence: full.cadence, pauses: full.pauses } : null;
      // A ride already read, wanted again only for a newer reading, is passed over when its recording cannot be reached now.
      if (!s && have.has(r.id)) { done++; emit({ done, total: todo.length, rebuilding }); continue; }
      // One ride with no recording to be had never keeps the rest from being read (24 Dec 2026): a rider whose older rides
      // came from Intervals.icu and whose newer ones are files had none of their best efforts after the first such ride.
      if (!s) { problem ??= 'Connect Intervals.icu to read your rides.'; done++; emit({ done, total: todo.length, rebuilding }); continue; }
      // A player ride's breathing comes from its recording on this computer when Intervals.icu has none of it.
      const local = recordings.find((x) => x.activityId === r.id);
      if (local?.breathing && !hasBreathing(s)) { const b = breathFromRecording(local, s.time); if (b) s = { ...s, ...b }; }
      // A planned session is judged by its laps: from the full recording when this device has it, else one small read.
      const laps: RideLap[] | undefined = ctx?.sessionOf(r.id) ? (full?.intervals ?? (c ? await fetchIntervals(c, r.id) : undefined)) : undefined;
      const was = have.get(r.id);
      if (ctx && was && judgeOnly(r, was)) { await db.powerCurves.put(judgedAgain(was, r, s, ctx, laps)); done++; emit({ done, total: todo.length, rebuilding }); continue; }
      const rec = curveRecord(r, s, ctx && was && refreshOnly(r, was) ? { ...ctx, profile: { ...ctx.profile, ftp: was.ftpAtBuild ?? ctx.profile.ftp, lthr: was.lthrAtBuild ?? ctx.profile.lthr } } : ctx, laps);
      await db.powerCurves.put(rec);
      if (rec.veAtPower) {
        breathSeen = true;
        await noteBreathingDate(r.date);
        // Today's offset is kept with the ride: on the player's recording here, or on a Garmin ride's edit (synced).
        if (rec.breathOffset != null) {
          if (local) { if (local.breathOffset !== rec.breathOffset) await patchRecording(local.id, { breathOffset: rec.breathOffset }); }
          else {
            const e = await db.activityEdits.get(r.id);
            if (e?.source !== 'veloiq' && e?.breathOffset !== rec.breathOffset) await upsertEdit(r.id, r.date, { breathOffset: rec.breathOffset });
          }
        }
      }
    } catch (e) {
      // The data service cannot be reached, or one recording cannot be read: the rides whose recordings are here still are.
      problem ??= (e as Error).message; c = null;
    }
    done++;
    emit({ done, total: todo.length, rebuilding });
  }
  if (problem) emit({ done, total: todo.length, rebuilding, error: problem });
  if (breathSeen && ctx) await relearnBreathNormal(ctx.profile.ftp);
  await noPower();
  await mendSteady();
}

/** The rider's normal breathing, learned again from every ride's record (2A). */
export async function relearnBreathNormal(ftp: number): Promise<BreathNormal | undefined> {
  const normal = learnNormal(await db.powerCurves.toArray(), ftp, today());
  if (normal) await setSetting(BREATH_NORMAL_KEY, normal);
  return normal;
}

type StreamsIn = { time: number[]; watts?: number[]; heartrate?: number[]; cadence?: number[]; ve?: number[]; br?: number[]; tv?: number[]; velocity?: number[]; pauses?: Stops };

/** A planned session's verdict, against the version it was ridden in. */
function verdictOf(r: Pick<Ride, 'id' | 'date'> & Partial<Ride>, s: StreamsIn, ctx: CurveContext, p: Profile, laps?: RideLap[]) {
  const session = ctx.sessionOf(r.id);
  // A ride by breathing (Step 5, 11 Nov 2026), or sent by breathing (Step 6), is not judged by its watts against the plan's power targets: they were set by the breathing, so they say nothing about FTP.
  return session && !session.byBreath ? judgeSession(versionFor(session.workout, riddenWhere(r, session, !!laps?.some((l) => l.step != null)), p.ftp), p, session.basis, s.time, s.watts, s.heartrate, laps, s.pauses) : undefined;
}
/** A record whose session is judged once more, by the FTP and threshold heart rate it was judged by; all else in it stands. */
export function judgedAgain(was: PowerCurve, r: Pick<Ride, 'id' | 'date'> & Partial<Ride>, s: StreamsIn, ctx: CurveContext, laps?: RideLap[]): PowerCurve {
  const { verdict: _was, ...rest } = was;
  const p = { ...ctx.profile, ftp: was.ftpAtBuild ?? ctx.profile.ftp, lthr: was.lthrAtBuild ?? ctx.profile.lthr }, verdict = verdictOf(r, s, ctx, p, laps);
  return { ...rest, ...(verdict ? { verdict } : {}), jv: JUDGE_VERSION };
}

/** One ride's record. Pure apart from the context's lookups. */
export function curveRecord(r: Pick<Ride, 'id' | 'date'> & Partial<Pick<Ride, 'ftpAtRide' | 'scoreByDay' | 'type' | 'distanceM'>>, s: StreamsIn, ctx?: CurveContext, laps?: RideLap[]): PowerCurve {
  // The bests leave out readings no rider made; everything else reads the recording as it is.
  const rf = rideFtp(r, ctx?.profile), clean = s.watts?.length ? withoutSpikes(s.time, s.watts, rf) : undefined;
  const w = clean ? meanMaxPower(s.time, clean.watts, CURVE_SECONDS) : CURVE_SECONDS.map(() => 0);
  const h = s.heartrate?.length ? bestMean(s.time, s.heartrate, -Infinity, Infinity, 30) : undefined;
  const hr: Pick<PowerCurve, 'hr30' | 'hv' | 'dv' | 'bins' | 'cp' | 'hrc' | 'hrDrop' | 'ph' | 'zrun' | 'zt' | 'steady' | 'sth' | 'vmax' | 'sv' | 'rf' | 'spikes'> = { ...(h != null ? { hr30: Math.round(h) } : {}), hv: HR_VERSION,
    ...rideDetail(s.time, s.watts, s.heartrate, s.cadence, rf, ctx?.profile ? topsOf(ctx.profile) : undefined), dv: DETAIL_VERSION, sv: SPIKE_VERSION, ...(rf ? { rf } : {}), ...(clean?.left ? { spikes: clean.left } : {}), ...(s.velocity?.length ? (() => { const v = topSpeed(s.time, s.velocity!); return v ? { vmax: v } : {}; })() : {}) };
  if (!ctx) return { id: r.id, date: r.date, w, ...hr };
  const p = ctx.profile;
  // Durability: late begins after work equal to an hour at the FTP of that day (the ride's own, else today's).
  const late = clean ? lateEfforts(s.time, clean.watts, rf) : undefined;
  const bands = hrAtPower(s.time, s.watts, s.heartrate, p.ftp);
  const steady = steadyAtHr(s.time, s.watts, s.heartrate, p.lthr);
  const session = ctx.sessionOf(r.id);
  const verdict = verdictOf(r, s, ctx, p, laps);
  // Breathing alongside power (2A), with any frozen stretch cut off first.
  const b = s.ve ? breathingOf(s) : undefined;
  const ve = b ? veAtPower(s.time, s.watts, b.ve, p.ftp) : [];
  const fine = b ? breathAtPower(s.time, s.watts, b.ve, b.br, b.tv, s.heartrate, p.ftp) : [];
  const byHr = b ? breathAtHr(s.time, s.heartrate, b.ve, b.br, b.tv, s.watts) : [];
  const offset = ve.length ? todayOffset(s.time, s.watts, b!.ve, ctx.breathNormal, p.ftp) : undefined;
  return {
    id: r.id, date: r.date, w, v: CURVE_VERSION, ftpAtBuild: p.ftp, lthrAtBuild: p.lthr,
    ...(bands.length ? { hrAtPower: bands } : {}), ...(steady ? { steadyAtHr: steady } : {}),
    ...(verdict ? { verdict } : {}), ...(session ? { judged: true, jv: JUDGE_VERSION } : {}),
    bv: BREATH_VERSION, ...(ve.length ? { veAtPower: ve } : {}), ...(fine.length ? { breathAtPower: fine } : {}), ...(byHr.length ? { breathAtHr: byHr } : {}), ...(offset != null ? { breathOffset: offset } : {}), ...hr,
    ...(late ? { late } : {}),
  };
}

/** What the cache needs from the app's data: the profile, and each recording's planned session. */
export function curveContext(profile: Profile | null | undefined, planned: Array<{ activityId?: string; workoutId: string; basis: Basis; rodeByBreath?: boolean; sentBreath?: boolean; sentWhere?: Where }>, find: (id: string) => Workout | undefined): CurveContext | undefined {
  if (!profile) return undefined;
  const byActivity = new Map(planned.filter((p) => p.activityId).map((p) => [p.activityId!, p]));
  return { profile, sessionOf: (id) => { const p = byActivity.get(id); const w = p ? find(p.workoutId) : undefined; return p && w && w.kind === 'ride' ? { workout: w, basis: p.basis, byBreath: p.rodeByBreath || p.sentBreath, sentWhere: p.sentWhere } : undefined; } };
}
