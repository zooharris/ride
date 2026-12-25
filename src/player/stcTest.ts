/**
 * The STC test in the ride player (Build 1, Stage 3): its steps, how an effort ends, and the arithmetic from its
 * recording. Pure, so it is tested. The rider is given one wattage and rides until they can't; no length is ever
 * planned for an effort, so the two efforts are laid out open and cut where they end.
 */
import type { WorkoutStep } from '../engine/types';
import { fastShare, REST_S, REST_SHARE, solveWithRange, USUAL_FAST, type Stretch } from '../engine/stc';
import type { Recording, Sample } from './types';
import type { TimelineStep } from './timeline';
import { bestAverage, RAMP_GIVE_OUT, rampGaveOut, type TestResult } from './tests';

/** A ramp test counts for this many days. */
export const RAMP_FRESH_DAYS = 21;
/** Both efforts are ridden at this share of the FTP the last ramp test gave. */
export const EFFORT_SHARE = 1.1;
/** The easy riding between them, and the warm-up and cool-down. */
export const EASY_SHARE = REST_SHARE;
export const WARM_S = 900;
export const WARM: [number, number] = [0.5, 0.65];
export const COOL_S = 600;
export const COOL: [number, number] = [0.47, 0.53];
/** Still riding after this long in the first effort: the power was too low to measure from. */
export const EFFORT_MOST_S = 20 * 60;
/** Over before this: too high. */
export const EFFORT_LEAST_S = 4 * 60;
/** A second effort shorter than this says nothing about recovery. */
export const SECOND_LEAST_S = 30;
/**
 * The next test's wattage after one that could not be measured from: this share of the ramp-test FTP higher or lower
 * (110% becomes 115% or 105%), and the shares it stays between.
 */
export const RETEST_STEP = 0.05;
export const SHARE_LEAST = 1.05;
export const SHARE_MOST = 1.3;
/** More of an effort than this without a power reading, and nothing is worked out from it. */
export const MISSING_MOST = 0.05;
/** The easy riding may be this much longer or shorter than 3 minutes on the clock (a pause) before recovery is left out. */
export const REST_SLACK_S = 8;
/** A ramp is kept for the STC test in stretches of this many seconds. */
const STRETCH_S = 30;

/** What the STC test is set from: the ramp test's FTP, and its power to the moment it ended. */
export interface StcSetup {
  /** The day of the ramp test, and its activity. */
  rampDate: string; rampId?: string;
  rampFtp: number;
  ramp: Stretch[];
  /** The efforts' share of that FTP. */
  share: number;
  /** A practice run on the simulated trainer, from a ramp test Antogo made up. */
  practice?: boolean;
}
export const effortWatts = (s: Pick<StcSetup, 'rampFtp' | 'share'>): number => Math.round(s.rampFtp * s.share);
export const easyWatts = (s: Pick<StcSetup, 'rampFtp'>): number => Math.round(s.rampFtp * EASY_SHARE);

/** Where an effort ended in the workout, seconds, and what followed. */
export interface OpenEnd { at: number; to: 'next' | 'cool' }

export const FIRST = 1, EASY = 2, SECOND = 3;
/** The test's five steps, as shares of the ramp-test FTP. The efforts' lengths are only as long as they are let run. */
export function stcBlocks(s: Pick<StcSetup, 'rampFtp' | 'share'>): WorkoutStep[] {
  const set = effortWatts(s) / s.rampFtp, easy = easyWatts(s) / s.rampFtp;
  return [
    { kind: 'step', seconds: WARM_S, intensity: WARM[0], intensityHigh: WARM[1], label: 'Warm up' },
    { kind: 'step', seconds: EFFORT_MOST_S, intensity: set, label: 'First effort' },
    { kind: 'step', seconds: REST_S, intensity: easy, label: 'Easy riding' },
    { kind: 'step', seconds: EFFORT_MOST_S, intensity: set, label: 'Second effort' },
    { kind: 'step', seconds: COOL_S, intensity: COOL[0], intensityHigh: COOL[1], label: 'Cool down' },
  ];
}

/** An effort ends at `at`: its step is cut there and the rest follow at once, or only the cool-down does. */
export function endOpen(tl: TimelineStep[], index: number, at: number, to: OpenEnd['to']): TimelineStep[] {
  const cur = tl[index];
  if (!cur?.open) return tl;
  const kept = tl.slice(0, index + 1).map((s) => ({ ...s }));
  kept[index].end = at; kept[index].seconds = Math.max(0, at - cur.start);
  const rest = to === 'cool' ? tl.slice(-1) : tl.slice(index + 1);
  let t = at;
  for (const s of rest) { kept.push({ ...s, index: kept.length, start: t, end: t + s.seconds }); t += s.seconds; }
  return kept;
}

/** What a chart shows during the test: the steps ridden, and an effort only as far as now. */
export function stcView(tl: TimelineStep[], at: number): TimelineStep[] {
  const cur = tl.find((s) => at >= s.start && at < s.end);
  if (!cur || !tl.some((s) => s.index >= cur.index && s.open)) return tl;
  return tl.filter((s) => s.index <= cur.index).map((s) => (s.index === cur.index && s.open ? { ...s, end: Math.max(s.start + 1, at), seconds: Math.max(1, at - s.start) } : s));
}

/**
 * The part of an effort that was held: from the first reading at the set power to the last before the power fell away
 * (the seconds it takes to notice, or to press the button, are not part of it). Seconds are counted from the effort's
 * start, as the rider saw them.
 */
export function heldPart(ss: Array<Pick<Sample, 'w'>>, target: number): { from: number; to: number } | undefined {
  let to = ss.length;
  while (to > 0 && (ss[to - 1].w ?? 0) < RAMP_GIVE_OUT * target) to--;
  let from = 0;
  while (from < to && (ss[from].w ?? 0) < 0.95 * target) from++;
  return to > from ? { from, to } : undefined;
}

/** How long a trainer may take to bring the power up to an effort before the effort counts as not held. */
export const RISE_MOST_S = 30;
/**
 * Whether an effort should end by itself now, from its own readings so far (`ws`, one a second). An effort begins from
 * easy riding, and a trainer takes some seconds to climb to it: those are not legs that have gone. So it is judged by
 * the ramp test's rule only from the moment the power first came up to it, or after half a minute if it never did.
 */
export function effortGaveOut(ws: Array<number | undefined>, target: number): boolean {
  const up = ws.findIndex((w) => (w ?? 0) >= RAMP_GIVE_OUT * target);
  if (up < 0 && ws.length < RISE_MOST_S) return false;
  const since = up < 0 ? ws : ws.slice(up);
  return rampGaveOut(since.slice(-10), target, since.length, 2);
}

/** A ramp's power from its recording, to the moment it ended, in short stretches. */
export function rampStretches(watts: Array<number | undefined>): Stretch[] {
  // The last seconds, where the legs had gone, are left out: the ramp ended when the power fell away.
  let end = watts.length;
  const top = bestAverage(watts, 10) ?? 0;
  for (let k = 0; k < 15 && end > 0 && (watts[end - 1] ?? 0) < RAMP_GIVE_OUT * top; k++) end--;
  const out: Stretch[] = [];
  for (let i = 0; i < end; i += STRETCH_S) {
    const w = watts.slice(i, Math.min(end, i + STRETCH_S)), had = w.filter((x): x is number => x != null);
    if (had.length) out.push([Math.round((had.reduce((a, b) => a + b, 0) / had.length) * 10) / 10, w.length]);
  }
  return out;
}

export type StcOutcome = 'ok' | 'long' | 'short' | 'close' | 'gaps' | 'unridden';
export type NoRecovery = 'longer' | 'brief' | 'rest' | 'none' | 'gaps';
/** What an STC test found (TestResult.stc). Work is in joules. */
export interface StcFound {
  outcome: StcOutcome;
  watts: number; easy: number; share: number;
  rampFtp: number; rampDate: string; rampId?: string;
  /** Seconds each effort was held. */
  first?: number; second?: number;
  ftp?: number; ftpLo?: number; ftpHi?: number;
  stc?: number; stcLo?: number; stcHi?: number;
  back?: number; fast?: number; noBack?: NoRecovery;
  practice?: boolean;
}

/** The next test's share after one that was too long or too short. */
export const nextShare = (share: number, o: StcOutcome): number => {
  const s = o === 'long' ? share + RETEST_STEP : o === 'short' || o === 'close' ? share - RETEST_STEP : share;
  return Math.round(Math.max(SHARE_LEAST, Math.min(SHARE_MOST, s)) * 100) / 100;
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The STC test's result, from its recording. */
export function stcResult(rec: Pick<Recording, 'samples' | 'stc'>, timeline: TimelineStep[]): TestResult {
  const s = rec.stc!;
  const watts = effortWatts(s), base = { watts, easy: easyWatts(s), share: s.share, rampFtp: s.rampFtp, rampDate: s.rampDate, ...(s.rampId ? { rampId: s.rampId } : {}), ...(s.practice ? { practice: true } : {}) };
  const done = (x: Partial<StcFound> & { outcome: StcOutcome }): TestResult => ({ kind: 'stc', stc: { ...base, ...x }, ...(x.ftp ? { ftpEstimate: x.ftp } : {}) });
  const ridden = (name: string) => { const st = timeline.find((x) => x.open && x.name === name); return st ? rec.samples.filter((x) => x.s === st.index) : []; };
  const one = ridden('First effort'), two = ridden('Second effort');
  const missing = (ss: Sample[]) => ss.filter((x) => x.w == null).length > MISSING_MOST * ss.length;
  const h1 = heldPart(one, watts);
  if (!h1) return done({ outcome: 'unridden' });
  const first = h1.to;
  if (missing(one)) return done({ outcome: 'gaps', first });
  if (one.length >= EFFORT_MOST_S) return done({ outcome: 'long', first: one.length });
  if (first < EFFORT_LEAST_S) return done({ outcome: 'short', first });
  const held = (ss: Sample[], h: { from: number; to: number }) => ({ watts: mean(ss.slice(h.from, h.to).filter((x) => x.w != null).map((x) => x.w!)), seconds: h.to - h.from });
  const found = solveWithRange(s.ramp, held(one, h1));
  if (!found) return done({ outcome: 'close', first });
  const ftp = Math.round(found.ftp);
  const nums = { ftp, ftpLo: Math.round(found.ftpLo), ftpHi: Math.round(found.ftpHi), stc: Math.round(found.stc), stcLo: Math.round(found.stcLo), stcHi: Math.round(found.stcHi) };
  const h2 = heldPart(two, watts), second = h2?.to;
  const without = (noBack: NoRecovery) => done({ outcome: 'ok', first, ...(second ? { second } : {}), ...nums, noBack });
  if (!h2 || !second) return without('none');
  if (missing(two)) return without('gaps');
  if (second < SECOND_LEAST_S) return without('brief');
  if (second > first) return without('longer');
  if (Math.abs(two[0].t - one[one.length - 1].t - 1 - REST_S) > REST_SLACK_S) return without('rest');
  const e2 = held(two, h2);
  const back = Math.max(0, Math.min(1, ((e2.watts - found.ftp) * e2.seconds) / found.stc));
  return done({ outcome: 'ok', first, second, ...nums, back: Math.round(back * 1000) / 1000, fast: Math.round(fastShare(back, base.easy, found.ftp) * 1000) / 1000 });
}


// ---------- practice, on the simulated trainer ----------

/** The made-up rider's STC in a practice run, joules: a middling one. */
export const PRACTICE_STC = 15_000;
/** Their threshold against the FTP a ramp test gave. */
const PRACTICE_BELOW = 0.985;
/** A made-up rider's ramp test, 20 W a minute until their STC is spent: what a practice run is set from. */
export function practiceRamp(ftp: number): { ftp: number; ramp: Stretch[] } {
  const watts: number[] = [];
  for (let used = 0, i = 0; used < PRACTICE_STC; i++) { const w = Math.round(ftp * 0.46) + 20 * (Math.floor(i / 60) + 1); used += Math.max(0, w - ftp); watts.push(w); }
  return { ftp: Math.round((bestAverage(watts, 60) ?? ftp) * 0.75), ramp: rampStretches(watts) };
}
/** What the simulated rider can do in an STC test: the threshold and STC that agree with the ramp it is set from. */
export function practiceLimit(s: StcSetup): { ftp: number; joules: number; fast: number } {
  const ftp = Math.round(s.rampFtp * PRACTICE_BELOW);
  return { ftp, joules: s.ramp.reduce((a, [w, sec]) => a + Math.max(0, w - ftp) * sec, 0), fast: USUAL_FAST };
}
