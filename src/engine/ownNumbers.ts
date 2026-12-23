import type { Ride } from './types';
import type { Zone } from './zones';
import { zoneAt } from './zones';
import { hrDrift } from './drift';
import { averagePower, effectivePower, insideStop, ridePower, weightedPower } from './ridePower';
import { longestAbove, peakStcUse, type Stc } from './stc';
import { FIXED } from './metrics';

/**
 * Heart-rate drift is positive when heart rate rose for the same power in the second half (the app's meaning
 * everywhere, and Intervals.icu's on all but a few rides, where its method differs).
 *
 * Stage 1 (22 Nov 2026): Antogo works out an activity's numbers from its own recording, for every rider and every
 * activity that has one, however it arrived. The methods are the field's standard ones, said here so they can be
 * checked: normalized power from a 30-second rolling average to the fourth power; intensity as normalized power over
 * the FTP of the day; heart-rate drift as power per heartbeat in the second half against the first; efficiency as
 * normalized power per heartbeat; work as power times time. Pauses (gaps of more than 5 seconds) are not counted;
 * coasting (zero power) is, as a ride's real cost.
 */
/*
 * 2 (22 Nov 2026, after the first check against a real history and two of its files): pauses are the device's own where the
 * file records them; energy burned is the device's figure when it gave one; coasting is moving without driving the
 * bike (no cadence or no power); max heart rate must be held for three seconds; and how much of the ride has power is
 * kept, so a ride whose power meter dropped out is not scored as if the part recorded were the whole.
 */
/**
 * 3 (22 Nov 2026): the FTP of the day is kept from both places that have one (the device's own setting in the file, and
 * the data service's record), and the rider chooses which scores their rides.
 */
/**
 * 4 (22 Nov 2026, later): each activity is scored with the FTP and threshold heart rate of its day from Antogo's own
 * history; and heart-rate drift follows the one rule the rest of the app uses (the warm-up skipped).
 */
/*
 * Build 1, Stage 0 (21 Dec 2026): the power figures come from the one calculation both apps share (engine/ridePower),
 * with its rules for stops, gaps and coasting.
 * 5 (22 Dec 2026, Stage 1): both families, so every kept file is read once more: Effective Power, Effective Intensity and
 * the carbohydrate estimate that follows it, beside the conventional figures.
 * 6 (23 Dec 2026): moving time leaves the stops out for a file that does not record its timer (engine/movingTime), and an
 * activity brought in from such a file before is put right, once, with the load worked out from it (sync/ownService, restate).
 * 7 (23 Dec 2026): stopped time is left out of heart rate as it always was of power (ridingSeconds), so average heart rate
 * and Watts per heartbeat no longer count a stop the device recorded through; and Effective Power's delay starts at the
 * average of the first 30 seconds (engine/ridePower). For a past activity these are put right and nothing else: its time
 * in zones and a load by heart rate stand as they were scored (keepWorked).
 */
export const OWN_VERSION = 7;
/** From this version on, an activity's time in zones and its load by heart rate stand when it is only read once more (keepWorked). */
export const STANDS_FROM = 4;

/** The numbers Antogo works out. Only those the recording can give are present. */
export type OwnNumbers = Partial<Pick<Ride,
  'peakStc' | 'stcEffortJ' | 'effectivePower' | 'effectiveIntensity' | 'effectiveCarbsG' | 'effectiveFrom' |
  'normalizedPower' | 'averagePower' | 'intensityFactor' | 'variabilityIndex' | 'workKj' | 'workAboveFtpKj' | 'averageHr' | 'maxHr' |
  'efficiencyFactor' | 'decoupling' | 'averageCadence' | 'coastingSeconds' | 'maxSpeedMs' | 'powerZoneSeconds' | 'hrZoneSeconds' |
  'sweetSpotSeconds' | 'calories' | 'carbsUsedG' | 'averageTempC' | 'elevationM' | 'elevationLossM' | 'powerCoverage'>> & { carbsEstimated?: boolean };

export interface OwnInput {
  time: number[];
  watts?: Array<number | null>; heartrate?: Array<number | null>; cadence?: Array<number | null>; velocity?: Array<number | null>;
  altitude?: Array<number | null>; temp?: Array<number | null>;
  /** The device's own pauses, seconds from the start, when the file records them. */
  pauses?: Array<[number, number]>;
}
export interface OwnContext {
  sport: Ride['sport'];
  /** FTP of the day of the activity (0 when not known). */
  ftp: number;
  /** Threshold heart rate for this kind of activity (0 when not known). */
  lthr: number;
  /** The rider's STC on the day of the activity, when an STC test had measured it. */
  stc?: Stc;
  powerZones: Zone[];
  hrZones: Zone[];
  /** What the activity already says, so a figure only it can give is not replaced by a weaker estimate. */
  has: Pick<Ride, 'calories' | 'carbsUsedG' | 'elevationM' | 'elevationLossM'>;
}

const ok = (x: number | null | undefined): x is number => x != null && isFinite(x);
/** Longest gap that still counts as riding, seconds; longer is a pause. */
export const PAUSE_S = 5;

/** Longest gap filled when the device says it was not paused (it records only on change), seconds. */
export const SMART_GAP_S = 60;

/**
 * The recording on a one-second grid. A gap is a pause when the device says its timer was stopped then; without the
 * device's word (TCX, GPX, files with no timer events), a gap of more than 5 seconds is taken as one.
 */
export function perSecond(time: number[], v: Array<number | null> | undefined, pauses?: Array<[number, number]>): Array<number | undefined> {
  if (!v?.length || time.length < 2) return [];
  const t0 = time[0];
  const span = Math.round(time[time.length - 1] - t0);
  const out: Array<number | undefined> = new Array(span + 1).fill(undefined);
  for (let i = 0; i < time.length; i++) {
    const x = v[i];
    if (!ok(x)) continue;
    const at = Math.round(time[i] - t0);
    out[at] = x;
    // Fill forward over short gaps (smart recording), never over a pause.
    const next = i + 1 < time.length ? Math.round(time[i + 1] - t0) : at + 1;
    const gap = next - at;
    const t = time[i] - t0, tn = i + 1 < time.length ? time[i + 1] - t0 : t;
    const fill = gap > 1 && (gap <= PAUSE_S || (pauses != null && gap <= SMART_GAP_S && !pauses.some(([a, b]) => a < tn && b > t)));
    if (fill) for (let k = at + 1; k < next; k++) out[k] = x;
  }
  return out;
}

/**
 * A measure second by second with the time stopped left out: the one rule for every figure worked out over an activity
 * (23 Dec 2026). Stopped is what the file itself says: the seconds its timer was stopped, even where the device went on
 * recording through them, and, in a file that does not record its timer, a gap of more than five seconds (perSecond). It
 * is the same whatever was recorded, so a ride, a run or a walk with heart rate alone follows it too. A file that shows
 * neither has no stops: none is ever guessed from a low heart rate, a slow stretch or power at zero.
 */
export function ridingSeconds(time: number[], v: Array<number | null> | undefined, pauses?: Array<[number, number]>): Array<number | undefined> {
  const t0 = time[0] ?? 0, all = perSecond(time, v, pauses);
  return pauses?.length ? all.map((x, i) => (insideStop(i + t0, pauses) ? undefined : x)) : all;
}
/** Average heart rate over the seconds given, unrounded. */
export const averageHeart = (h: Array<number | undefined>): number | undefined => mean(h.map((x) => (x != null && x > 0 ? x : undefined)));
/** Watts per heartbeat: a ride's power (of whichever family) over its average heart rate, both as they are shown. */
export const wattsPerBeat = (power: number | undefined, hr: number | undefined): number | undefined =>
  (power && hr && Math.round(hr) ? Math.round((Math.round(power) / Math.round(hr)) * 100) / 100 : undefined);
/** The least share of the time ridden that must have power for heart-rate drift to be read: the halves would not be like for like. */
const DRIFT_COVERAGE = 0.8;
/** Heart-rate drift from the seconds ridden, by the one rule the whole app uses (engine/drift): the warm-up skipped, steady riding only. Seconds from the ride's start. */
export const driftOver = (w: Array<number | undefined>, h: Array<number | undefined>, coverage: number): number | undefined => (coverage >= DRIFT_COVERAGE ? hrDrift(w.map((_, i) => i), w, h) : undefined);

const mean = (xs: Array<number | undefined>) => { let s = 0, n = 0; for (const x of xs) if (x != null) { s += x; n++; } return n ? s / n : undefined; };

export function ownNumbers(s: OwnInput, ctx: OwnContext): OwnNumbers {
  const out: OwnNumbers = {};
  const whileRiding = (v: Array<number | null> | undefined) => ridingSeconds(s.time, v, s.pauses);
  const W = whileRiding(s.watts), H = whileRiding(s.heartrate), C = whileRiding(s.cadence), V = perSecond(s.time, s.velocity, s.pauses);
  // Average and weighted power by the one shared calculation, with its own rule for gaps. Work done and time in zones
  // keep the second-by-second grid they have always had, which also fills longer gaps a device says were ridden.
  const power = ridePower({ time: s.time, watts: s.watts ?? [], stops: s.pauses });
  const hasW = W.some((x) => x != null && x > 0), hasH = H.some((x) => x != null && x > 0);
  const ride = ctx.sport === 'ride';
  if (hasW && ride) {
    const np = weightedPower(power.ride);
    const avg = averagePower(power.ride);
    if (np) out.normalizedPower = Math.round(np);
    if (avg != null) out.averagePower = Math.round(avg);
    if (np && ctx.ftp) out.intensityFactor = Math.round((np / ctx.ftp) * 100) / 100;
    if (np && avg) out.variabilityIndex = Math.round((np / avg) * 100) / 100;
    const ep = effectivePower(power.ride);
    if (np && ep) {
      out.effectivePower = Math.round(ep);
      out.effectiveFrom = 'recording';
      if (ctx.ftp) out.effectiveIntensity = Math.round((ep / ctx.ftp) * 100) / 100;
    }
    Object.assign(out, stcNumbers(power.seconds, ctx.ftp, ctx.stc));
    let work = 0, above = 0;
    for (const x of W) if (x != null) { work += x; if (ctx.ftp && x > ctx.ftp) above += x - ctx.ftp; }
    out.workKj = Math.round(work / 100) / 10;
    if (ctx.ftp) out.workAboveFtpKj = Math.round(above / 100) / 10;
    if (ctx.ftp) {
      out.powerZoneSeconds = zoneSeconds(W, ctx.ftp, ctx.powerZones);
      let ss = 0; for (const x of W) if (x != null && x >= 0.84 * ctx.ftp && x < 0.97 * ctx.ftp) ss++;
      out.sweetSpotSeconds = ss;
    }
    // How much of the time ridden has power: a power meter that drops out leaves seconds with none, which are neither zero nor ridden at the average.
    const ridden = ridePower({ time: s.time, watts: s.time.map(() => 1), stops: s.pauses }).ride.n;
    const withPower = power.ride.n;
    if (ridden) out.powerCoverage = Math.round(Math.min(1, withPower / ridden) * 100) / 100;
    // Energy burned: the device's own figure when it gave one (it knows the rider); otherwise from work, since pedalling
    // is about a quarter efficient and kilojoules of work come out at about the same number of kilocalories.
    if (ctx.has.calories == null) out.calories = Math.round(work / 1000);
    if (!ctx.has.carbsUsedG && ctx.ftp && np) {
      // Carbohydrate's share of the energy rises with intensity: a fifth at an easy pace, nearly all of it at threshold.
      const grams = (intensity: number, centre: number) => Math.round(((work / 1000) * Math.max(0.2, Math.min(0.95, 0.2 + 1.5 * (intensity - centre)))) / 4);
      out.carbsUsedG = grams(np / ctx.ftp, FIXED.conventional.intensity.carbCentre);
      if (ep) out.effectiveCarbsG = grams(ep / ctx.ftp, FIXED.effective.intensity.carbCentre);
      out.carbsEstimated = true;
    }
  }
  if (hasH) {
    const avg = averageHeart(H);
    if (avg != null) out.averageHr = Math.round(avg);
    // The highest heart rate held for three seconds, so one stray reading from the strap is not a max; the plain highest when the recording is too sparse for that.
    // Read over the whole recording: the heart is often at its highest in the seconds after the rider stops at the top.
    const all = perSecond(s.time, s.heartrate, s.pauses);
    let mx = 0, raw = 0;
    for (let i = 0; i < all.length; i++) {
      const x = all[i]; if (x == null) continue;
      if (x > raw) raw = x;
      const a = all[i - 1], b = all[i - 2];
      if (a != null && b != null) { const held = Math.min(x, a, b); if (held > mx) mx = held; }
    }
    if (mx || raw) out.maxHr = Math.round(mx || raw);
    if (ctx.lthr) out.hrZoneSeconds = zoneSeconds(H, ctx.lthr, ctx.hrZones);
    if (hasW && ride) {
      const perBeat = wattsPerBeat(out.normalizedPower, avg), drift = driftOver(W, H, out.powerCoverage ?? 1);
      if (perBeat != null) out.efficiencyFactor = perBeat;
      if (drift != null) out.decoupling = drift;
    }
  }
  const hasC = C.some((x) => x != null && x > 0);
  if (hasC) {
    const pedal = C.filter((x): x is number => x != null && x > 0);
    out.averageCadence = Math.round(pedal.reduce((a, b) => a + b, 0) / pedal.length);
  }
  if (ride && (hasC || hasW)) {
    // Coasting: moving without driving the bike, by either sign of it (the cranks still, or no power at the pedals).
    const hasV = V.some((x) => x != null);
    let coast = 0;
    const n = Math.max(C.length, W.length);
    for (let i = 0; i < n; i++) {
      const idle = C[i] === 0 || W[i] === 0;
      if (idle && (hasV ? V[i] != null && V[i]! > 1 : true)) coast++;
    }
    out.coastingSeconds = coast;
  }
  if (V.some((x) => x != null && x > 0)) {
    // Top speed over 3 seconds, so a single bad GPS fix is not a record.
    let best = 0;
    for (let i = 2; i < V.length; i++) { if (V[i] == null || V[i - 1] == null || V[i - 2] == null) continue; const m = (V[i]! + V[i - 1]! + V[i - 2]!) / 3; if (m > best) best = m; }
    if (best) out.maxSpeedMs = Math.round(best * 100) / 100;
  }
  const T = (s.temp ?? []).filter(ok);
  if (T.length) out.averageTempC = Math.round((T.reduce((a, b) => a + b, 0) / T.length) * 10) / 10;
  // Height gained and lost, only when the activity doesn't already have the device's own figure.
  if (s.altitude?.some(ok) && (ctx.has.elevationM == null || ctx.has.elevationLossM == null)) {
    const alt = s.altitude.filter(ok);
    if (ctx.has.elevationM == null) out.elevationM = Math.round(climbOf(alt));
    if (ctx.has.elevationLossM == null) out.elevationLossM = Math.round(climbOf(alt.map((x) => -x)));
  }
  return out;
}

/** Peak STC use, and the most work above FTP in one unbroken effort, for a rider with an STC. */
export function stcNumbers(seconds: Array<number | undefined>, ftp: number, stc: Stc | undefined): Pick<OwnNumbers, 'peakStc' | 'stcEffortJ'> {
  const peak = stc && peakStcUse(seconds, ftp, stc);
  return peak == null ? {} : { peakStc: Math.round(peak * 1000) / 1000, stcEffortJ: Math.round(longestAbove(seconds, ftp)) };
}

/** Seconds in each zone, by the zone table (engine/zones, zoneAt). */
function zoneSeconds(v: Array<number | undefined>, threshold: number, zones: Zone[]): number[] {
  const out = zones.map(() => 0);
  for (const x of v) { if (x == null) continue; out[Math.min(out.length, Math.max(1, zoneAt(x, threshold, zones))) - 1]++; }
  return out;
}

/** Height gained, counting a rise once it passes a metre, so the altitude's noise is not climbing. */
export function climbOf(alt: number[]): number {
  let total = 0, base: number | undefined, top: number | undefined;
  for (const x of alt) {
    if (base == null) { base = x; top = x; continue; }
    if (x > top!) top = x;
    if (top! - x >= 1 || x < base) { if (top! - base >= 1) total += top! - base; base = x; top = x; }
  }
  if (base != null && top != null && top - base >= 1) total += top - base;
  return total;
}

/** What a reading made only because the working-out has moved on (or an STC was measured) gives anew: the figures from power. */
const POWER_AGAIN: Array<keyof OwnNumbers> = ['effectivePower', 'effectiveIntensity', 'effectiveFrom', 'peakStc', 'stcEffortJ', 'normalizedPower', 'averagePower', 'intensityFactor', 'variabilityIndex', 'workKj', 'workAboveFtpKj',
  'powerCoverage', 'coastingSeconds', 'efficiencyFactor', 'decoupling'];
/** Every figure Antogo works out that an activity itself carries, for an activity whose kept record is not here (a restored backup). */
const ALL_NUMBERS: Array<keyof OwnNumbers> = [...POWER_AGAIN, 'averageHr', 'maxHr', 'averageCadence', 'maxSpeedMs', 'powerZoneSeconds', 'hrZoneSeconds', 'sweetSpotSeconds', 'calories', 'carbsUsedG', 'effectiveCarbsG', 'averageTempC', 'elevationM', 'elevationLossM', 'carbsEstimated'];
export function numbersOn(r: Ride): OwnNumbers {
  const from = r as unknown as Record<string, unknown>;
  return Object.fromEntries(ALL_NUMBERS.filter((k) => from[k] !== undefined).map((k) => [k, from[k]])) as OwnNumbers;
}
/**
 * An activity's record is not changed by a new version of the working-out (22 Dec 2026). Zones are not kept day by day,
 * so reading a file again puts its time in zones, and a load by heart rate, on the zones of today: a past activity would
 * change though nothing about it had. So where its FTP, threshold heart rate and corrections are the ones it was worked
 * out with, only the figures from power, and average heart rate with the Watts per heartbeat and drift that follow it
 * (23 Dec 2026), are taken from the new reading, and everything else stays as it stands.
 */
export function keepWorked(stands: OwnNumbers, again: OwnNumbers): OwnNumbers {
  const out = { ...stands } as Record<string, unknown>, from = again as unknown as Record<string, unknown>;
  const take: Array<keyof OwnNumbers> = again.carbsEstimated ? [...POWER_AGAIN, 'carbsUsedG', 'effectiveCarbsG', 'carbsEstimated'] : POWER_AGAIN;
  for (const k of take) if (from[k] !== undefined) out[k] = from[k]; else delete out[k];
  // No zone or threshold comes into it, so it can be put right without scoring the activity anew.
  if (again.averageHr != null) out.averageHr = again.averageHr;
  return out as OwnNumbers;
}

/** An activity with Antogo's numbers laid over what it came with. Fields Antogo can't work out are kept as they came. */
export function withOwn(r: Ride, own: OwnNumbers | undefined): Ride {
  if (!own) return r;
  const { carbsEstimated: _c, ...nums } = own;
  return { ...r, ...nums, ...(own.carbsEstimated ? { carbsEstimated: true } : {}), ownNumbers: true } as Ride;
}
