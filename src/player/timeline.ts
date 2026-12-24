/**
 * A workout laid out as the player rides it: every step in order (repeats
 * unrolled), with when it starts and ends, its name and its target. Pure.
 */
import { endOpen, stcBlocks, type OpenEnd, type StcSetup } from './stcTest';
import type { Basis, Profile, Workout, WorkoutStep } from '../engine/types';
import { flattenStepsWithSets, stepTargets, stepZone } from '../engine/workout';
import { LEAST_WATTS, middleOf, rideVersion, type Where } from '../engine/ranges';
import { breathTargetOf, breathTargetWords, hrRangeOf, rideHrZones, ridePowerZones, zoneAt } from '../engine/zones';

export interface TimelineStep {
  index: number;
  /** The step's share of threshold (the middle of its range), for telling steady blocks from easy ones. */
  intensity: number;
  start: number;            // seconds from the start of the workout
  end: number;
  seconds: number;
  name: string;
  /** "Set 2 of 3" when the step is part of a repeated set. */
  setNote?: string;
  /** The repetition this step belongs to in a repeated set (1-based) and how many there are. */
  rep?: number;
  reps?: number;
  zone: number;             // power zone 1..7, for colour
  /** Target as a share of threshold: the range's low and high, and its middle, which the trainer holds. */
  low: number;
  high: number;
  mid: number;
  /** The range in the rider's watts, never narrower than the least width (engine/ranges). Absent with no FTP. */
  watts?: [low: number, high: number];
  noFloor: boolean;
  cadence?: number;
  /** A work step (not warm-up, recovery or cool-down): the ones the summary tables. */
  work: boolean;
  step: WorkoutStep;
  /** The Ramp Test: this step's number on the ramp (1, 2, …). */
  ramp?: number;
  /** The Ramp Test's cool-down while the ramp is still open (before the test ends): it is moved up when it does. */
  rampOpen?: boolean;
  /** One of the STC test's two efforts: ridden until the rider can't, so its length is never shown. */
  open?: boolean;
}

/** A step without a name of its own: inside a set, the set's name for the work and "Recovery" for the easy part; elsewhere, its zone. */
export function stepName(st: WorkoutStep, zone: number, setLabel?: string): string {
  return st.label ?? (setLabel ? (middleOf(st) < 0.6 ? 'Recovery' : setLabel) : `Zone ${zone}`);
}

const EASY = /warm|cool|recover|easy|spin/i;

export interface TimelineOptions {
  /** Which version is ridden (engine/ranges): the trainer's unless said, or unless the ride given is already in one. */
  where?: Where;
  /** The Ramp Test: watts added each minute (default 20). */
  rampStep?: number;
  /** The Ramp Test ended at this point of the workout (seconds): the ramp stops there and the cool-down follows. */
  rampEndAt?: number;
  /** The STC test: what it is set from, and where each effort ended. */
  stc?: StcSetup;
  openEnds?: OpenEnd[];
}

export function buildTimeline(workout: Workout, profile: Profile, opts: TimelineOptions = {}): TimelineStep[] {
  if (workout.test === 'ramp') {
    const ref = rampRef(profile.ftp);
    const tl = plainTimeline({ ...workout, shown: undefined, blocks: rampBlocks(profile.ftp, opts.rampStep ?? 20, RAMP_STEPS_MAX) }, { ...profile, ftp: ref });
    tl.forEach((s, i) => { if (i > 0 && i < tl.length - 1) s.ramp = i; });
    tl[tl.length - 1].rampOpen = true;
    if (opts.rampEndAt != null) { const at = stepAt(tl, opts.rampEndAt); if (at?.ramp) return endRamp(tl, opts.rampEndAt); }
    return tl;
  }
  if (workout.test === 'stc' && opts.stc) {
    let tl = plainTimeline({ ...workout, shown: undefined, blocks: stcBlocks(opts.stc) }, { ...profile, ftp: opts.stc.rampFtp });
    tl.forEach((s) => { if (/effort$/.test(s.name)) s.open = true; });
    for (const e of opts.openEnds ?? []) { const i = tl.findIndex((s) => s.open && s.start <= e.at && e.at <= s.end); if (i >= 0) tl = endOpen(tl, i, e.at, e.to); }
    return tl;
  }
  return plainTimeline(workout, profile, opts.where);
}

function plainTimeline(workout: Workout, profile: Profile, where?: Where): TimelineStep[] {
  const ladder = ridePowerZones(profile);
  let t = 0;
  return flattenStepsWithSets(rideVersion(workout, where ?? workout.shown?.where ?? 'trainer', profile.ftp > 0 ? profile.ftp : 0).blocks).map(({ step, set }, index) => {
    const zone = stepZone(step, ladder);
    const name = stepName(step, zone, set?.label);
    const low = step.intensity;
    const high = step.intensityHigh ?? step.intensity;
    const mid = middleOf(step);
    const s: TimelineStep = {
      index, intensity: mid, start: t, end: t + step.seconds, seconds: step.seconds, name,
      setNote: set && set.times > 1 ? `set ${set.rep} of ${set.times}` : undefined,
      rep: set?.rep, reps: set?.times,
      zone, low, high, mid, ...(step.watts ? { watts: step.watts } : {}), noFloor: !!step.noFloor, cadence: step.cadence,
      work: mid > 0.75 + 1e-6 && !EASY.test(name),
      step,
    };
    t += step.seconds;
    return s;
  });
}

export function totalSeconds(tl: TimelineStep[]): number { return tl.length ? tl[tl.length - 1].end : 0; }

/** The step under a moment of the workout, or undefined after the end. */
export function stepAt(tl: TimelineStep[], at: number): TimelineStep | undefined {
  return tl.find((s) => at >= s.start && at < s.end);
}

/** Whether the next step asks for the same target at another cadence: then the cadence is what a rider needs told (Build 2, 24 Dec 2026). */
export const onlyCadenceChanges = (from: TimelineStep, to: TimelineStep): boolean =>
  !!to.cadence && to.cadence !== from.cadence && to.low === from.low && to.high === from.high && to.noFloor === from.noFloor && !to.step.allOut;
/** What to say of a step that is coming: its target, or its cadence when that is all that changes. */
export const comingWords = (from: TimelineStep | undefined, to: TimelineStep, target: string): string => (from && onlyCadenceChanges(from, to) ? `${to.cadence} rpm` : target);

/**
 * What the trainer holds for a step in ERG, in watts: the middle of its range,
 * the expected effort for a no-minimum recovery step, scaled by the rider's
 * workout intensity.
 */
export function ergWatts(s: TimelineStep, ftp: number, scale = 1): number {
  return Math.round((s.noFloor ? s.low : s.mid) * ftp * scale);
}

/**
 * The range a step is shown and judged in, in watts or bpm (Build 2, 23 Dec 2026: every target is a range, so there is
 * no allowance around a single number any more). `mid` is what the trainer holds: the middle the ride was written at.
 */
export function targetBand(s: TimelineStep, basis: Basis, profile: Profile, scale = 1): { low: number; high: number; mid: number; text: string } {
  // All out: no target, in any mode (12 Nov 2026).
  if (s.step.allOut) return { low: 0, high: 0, mid: 0, text: 'All out' };
  if (basis === 'power') {
    const [lo, hi] = s.watts ?? [s.low * profile.ftp, s.high * profile.ftp];
    const mid = ergWatts(s, profile.ftp, scale);
    let low = Math.round(lo * scale), high = Math.round(hi * scale);
    if (s.noFloor) return { low: 0, high, mid, text: `up to ${high} W` };
    // A workout made easier keeps the least width: 15 watts in the trainer's version, 20 in the road's.
    const short = Math.min(hi - lo, LEAST_WATTS.outdoor) - (high - low);
    if (s.watts && short > 0) { low = Math.max(0, low - Math.floor(short / 2)); high += Math.ceil(short / 2); }
    return { low, high, mid, text: s.step.single ? `${mid} W` : `${low}–${high} W` };
  }
  const { bpm } = stepTargets(s.step, profile); // "130–142" or "up to 135"
  if (s.noFloor) { const high = Number(bpm.match(/\d+/)?.[0] ?? 0); return { low: 0, high, mid: Math.round(high / 2), text: `${bpm} bpm` }; }
  const r = hrRangeOf(s.low, s.high, profile);
  return { ...r, mid: Math.round((r.low + r.high) / 2), text: `${bpm} bpm` };
}

/**
 * Step 5 (11 Nov 2026): a step's breathing band in litres a minute, from its power range, with its words and
 * breathing zone; undefined with no breathing zones.
 */
export function breathBand(s: TimelineStep, profile: Profile, scale = 1): { low: number; high: number; mid: number; text: string; zone: number } | undefined {
  const t = breathTargetOf(s.low * scale, s.high * scale, s.noFloor, profile);
  if (!t) return undefined;
  return { low: t.lo, high: t.hi, mid: (t.lo + t.hi) / 2, text: breathTargetWords(t), zone: t.zone };
}

/** The heart-rate zone a step's band sits in (its middle), for colour and the zone pill on a ride by heart rate. */
export function hrZoneOf(s: TimelineStep, profile: Profile): number {
  const b = targetBand(s, 'hr', profile);
  const mid = s.noFloor ? b.high * 0.97 : b.mid;
  return zoneAt(mid, profile.lthr, rideHrZones(profile));
}

/** The Ramp Test's first ramp step in watts: 46% of FTP plus one step, or a fixed 100 W with no FTP. */
export function rampFirstStep(ftp: number, step: number): number {
  return ftp > 0 ? Math.round(ftp * 0.46) + step : 100;
}

// ── The Ramp Test ──────────────────────────────────────────────────────────

/** Ramp steps laid out ahead: far more than anyone rides, so in practice the ramp never runs out. */
export const RAMP_STEPS_MAX = 60;
/** With no FTP the ramp is built in watts against this reference, so the trainer still gets its watts. */
export const RAMP_REF = 200;
export const rampRef = (ftp: number): number => (ftp > 0 ? ftp : RAMP_REF);

/**
 * The Ramp Test as blocks: five minutes' warm-up (46% of FTP, or 60 W with no
 * FTP), then `count` one-minute steps from the first step up by `step` watts,
 * then ten minutes' cool-down at 40%. Intensities are shares of FTP (or of the
 * 200 W reference with no FTP), so the trainer holds exact watts.
 */
export function rampBlocks(ftp: number, step: number, count: number): WorkoutStep[] {
  const ref = rampRef(ftp);
  const first = rampFirstStep(ftp, step);
  const warm = ftp > 0 ? 0.46 : 60 / ref;
  const out: WorkoutStep[] = [{ kind: 'step', seconds: 300, intensity: warm, label: 'Warm up' }];
  for (let n = 1; n <= count; n++) out.push({ kind: 'step', seconds: 60, intensity: (first + (n - 1) * step) / ref, label: `Step ${n}` });
  out.push({ kind: 'step', seconds: 600, intensity: 0.4, label: 'Cool down' });
  return out;
}

/** How many ramp steps a typical rider reaches: up to about 135% of FTP (the best minute of a ramp is usually 125–140%). For the picture before the ride. */
export function rampExpectedSteps(ftp: number, step: number): number {
  const ref = rampRef(ftp);
  const first = rampFirstStep(ftp, step);
  return Math.max(5, Math.ceil((ref * 1.35 - first) / step) + 1);
}

/**
 * The test is over at `at` (seconds into the workout): the step being ridden
 * ends there, the steps not reached are dropped, and the cool-down starts at
 * once. Indices stay continuous, so the recording's steps and laps still match.
 */
export function endRamp(tl: TimelineStep[], at: number): TimelineStep[] {
  const cur = stepAt(tl, at);
  if (!cur?.ramp) return tl;
  const kept = tl.slice(0, cur.index + 1).map((s) => ({ ...s }));
  const last = kept[kept.length - 1];
  if (at <= last.start) kept.pop(); else { last.end = at; last.seconds = at - last.start; }
  const coolSrc = tl[tl.length - 1];
  const cool: TimelineStep = { ...coolSrc, index: kept.length, start: at, end: at + coolSrc.seconds, rampOpen: undefined };
  return [...kept, cool];
}

/** What a chart shows of a ramp while it is open: the warm-up, the steps ridden and the next three, not the sixty laid out ahead. */
export function rampView(tl: TimelineStep[], at: number): TimelineStep[] {
  const cool = tl[tl.length - 1];
  if (!cool?.rampOpen) return tl;
  const cur = stepAt(tl, at);
  const upTo = Math.max(cur?.index ?? 0, 1) + 3;
  return tl.filter((s) => !s.rampOpen && s.index <= upTo);
}

/**
 * The ride's own line for this moment of a step (9 Nov 2026): the latest of the step's cues that has
 * come up, kept until the next one or the step's end. Undefined when the step has none yet.
 */
export function cueAt(step: TimelineStep, secondsIntoStep: number): string | undefined {
  const cues = step.step.cues;
  if (!cues?.length) return undefined;
  let best: { t: number; text: string } | undefined;
  for (const c of cues) {
    if (c.rep === 'last' ? step.rep !== step.reps : c.rep != null && c.rep !== step.rep) continue;
    const t = c.at >= 0 ? c.at : step.seconds + c.at;
    if (t <= secondsIntoStep && (!best || t >= best.t)) best = { t, text: c.text };
  }
  return best?.text;
}
