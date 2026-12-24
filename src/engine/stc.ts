import { entryOn, mergeHistories, sorted, type ThresholdEntry, type ThresholdHistory } from './thresholdHistory';
import type { WorkoutBlock } from './types';
import { flattenStepsWithSets, stepIntensity } from './workout';

/**
 * Supra-Threshold Capacity (STC), verified FTP and recovery (Build 1, Stage 3, 22 Dec 2026): the arithmetic of the STC
 * test, and what a ride asks of a rider's STC. Pure, and all of it on the device.
 *
 * The model is the field's own (critical power, called FTP here once it is measured): power above FTP draws on a fixed
 * amount of work, the STC, in joules; below FTP it comes back, in two parts, and faster the further below.
 */

// ---------- recovery, in two phases ----------

/**
 * How an STC is spent and comes back: the dynamic two-phase model of Chorley, Marwood and Lamb (2023), "A dynamic model of
 * the bi-exponential reconstitution and expenditure of W′ in trained cyclists", European Journal of Sport Science
 * 23(12):2368–2378 (their equations 6b, 6c and 8). Their W′ is the STC here, and their critical power is FTP.
 *
 * The STC has a fast part and a slow part, which add up to the whole. Below FTP each comes back toward its own size, with
 * a time constant that depends on how far below FTP the riding is, as a percentage of FTP; both take longer the nearer
 * the riding is to FTP, the slow one much more, so that close to FTP recovery all but stops. Above FTP the work is taken
 * from the two in proportion to what each still holds. How the two parts divide is the rider's own, from the STC test.
 *
 * Known limits, from the paper: ten trained cyclists; built from efforts that spent the whole STC, so a part-spent one is
 * assumed to come back alike; three recovery intensities (50 W, and 60% and 85% of critical power); not checked on other
 * riders' data; and recovery slowed further after repeated efforts, which the authors saw and the model leaves out.
 */
const FAST = { a: 45, ka: 0.014, b: 9999, kb: 0.811 };
const SLOW = { a: 9999, ka: 0.098, floor: 429 };
/** The fast part's share of the STC until a test has measured the rider's own: the mean of the paper's riders. */
export const USUAL_FAST = 0.36;
/** The easy riding between the STC test's two efforts, seconds, and its power as a share of the FTP the test is set from. */
export const REST_S = 180;
export const REST_SHARE = 0.5;

/** How far a power is below FTP, as a percentage of FTP: 100 when stopped. */
export const belowFtp = (watts: number, ftp: number): number => ((ftp - Math.max(0, watts)) / ftp) * 100;
/** The two time constants, seconds, at so many percent below FTP. */
export const fastSeconds = (below: number): number => FAST.a * Math.exp(-FAST.ka * below) + FAST.b * Math.exp(-FAST.kb * below);
export const slowSeconds = (below: number): number => SLOW.a * Math.exp(-SLOW.ka * below) + SLOW.floor;

/** The share of a wholly spent STC that is back after some seconds at a power below FTP, and the part of it in each phase. */
export function comesBack(seconds: number, watts: number, ftp: number, fast: number): { all: number; fast: number; slow: number } {
  const d = belowFtp(watts, ftp);
  if (d <= 0) return { all: 0, fast: 0, slow: 0 };
  const f = fast * (1 - Math.exp(-seconds / fastSeconds(d))), s = (1 - fast) * (1 - Math.exp(-seconds / slowSeconds(d)));
  return { all: f + s, fast: f, slow: s };
}
/**
 * The rider's fast share: the one with which the model gives back, after the test's 3 minutes at its easy power, exactly
 * the share the test measured. `ftp` is the FTP the same test verified. A share below what the slow phase alone gives
 * (about 30%) is taken as no fast part, and one above what the fast phase alone gives (all but all of it) as nothing
 * else: there the model cannot meet the measurement, and stays at the nearest it can.
 */
export function fastShare(back: number, easy: number, ftp: number): number {
  const slow = comesBack(REST_S, easy, ftp, 0).all, quick = comesBack(REST_S, easy, ftp, 1).all;
  return quick > slow ? Math.max(0, Math.min(1, (back - slow) / (quick - slow))) : USUAL_FAST;
}

/** An STC a ride is read against: its size in joules, and the rider's fast share. */
export interface Stc { joules: number; fast: number }

/** What an STC still holds, followed one second at a time. */
export class StcRun {
  private fastHas: number;
  private slowHas: number;
  private readonly fastFull: number;
  private readonly slowFull: number;
  /** What a second at the power last ridden leaves of each part's shortfall: a step's seconds are all at one power. */
  private at = NaN; private fastLeft = 1; private slowLeft = 1;
  /** The deepest it has been drawn down, joules. */
  peak = 0;
  constructor(private ftp: number, stc: Stc) {
    this.fastFull = this.fastHas = stc.joules * stc.fast;
    this.slowFull = this.slowHas = stc.joules - this.fastFull;
  }
  get used(): number { return this.fastFull + this.slowFull - this.fastHas - this.slowHas; }
  /** One second at a power. A second stopped, or with no power reading, is a second at rest. */
  second(watts: number | undefined): void {
    const w = Math.max(0, watts ?? 0);
    if (w > this.ftp) { this.spend(w - this.ftp); if (this.used > this.peak) this.peak = this.used; }
    else if (w < this.ftp) {
      if (w !== this.at) { const d = belowFtp(w, this.ftp); this.at = w; this.fastLeft = Math.exp(-1 / fastSeconds(d)); this.slowLeft = Math.exp(-1 / slowSeconds(d)); }
      this.fastHas = this.fastFull - (this.fastFull - this.fastHas) * this.fastLeft;
      this.slowHas = this.slowFull - (this.slowFull - this.slowHas) * this.slowLeft;
    }
  }
  /**
   * Work above FTP, from each part in proportion to what it holds. The paper's riders never go past empty; a ride can,
   * when the rider's STC has grown or is set too low (Peak STC use above 100%): that work is owed by the two in
   * proportion to their sizes, and is made good first.
   */
  private spend(joules: number): void {
    const f = Math.max(0, this.fastHas), s = Math.max(0, this.slowHas), held = f + s, take = Math.min(joules, held), owed = joules - take;
    if (held > 0) { this.fastHas -= (take * f) / held; this.slowHas -= (take * s) / held; }
    if (owed > 0) { const full = this.fastFull + this.slowFull; this.fastHas -= (owed * this.fastFull) / full; this.slowHas -= (owed * this.slowFull) / full; }
  }
}

/** Peak STC use: the deepest a ride drew the STC down, as a share of it. 0 for a ride that never went above FTP. */
export function peakStcUse(seconds: Array<number | undefined>, ftp: number, stc: Stc): number | undefined {
  if (!(ftp > 0) || !(stc.joules > 0) || !seconds.some((w) => w != null)) return undefined;
  const run = new StcRun(ftp, stc);
  for (const w of seconds) run.second(w);
  return run.peak / stc.joules;
}

/**
 * The most work above FTP in one unbroken effort, joules: the largest sum of power less FTP over any stretch of the
 * ride. Time below FTP counts against it, so a stretch with an easy part in it is not one effort. A rider's STC is at
 * least this.
 */
export function longestAbove(seconds: Array<number | undefined>, ftp: number): number {
  if (!(ftp > 0)) return 0;
  let best = 0, now = 0;
  for (const w of seconds) { now = w == null ? 0 : Math.max(0, now + w - ftp); if (now > best) best = now; }
  return best;
}

// ---------- how long a power can be held ----------

/** Seconds a power above FTP can be held, starting fresh: P = FTP + STC ÷ t. */
export const holdSeconds = (watts: number, ftp: number, joules: number): number | undefined => (watts > ftp ? joules / (watts - ftp) : undefined);
/** A length of time to the nearest 5 seconds, as the pages show it: 10:50. */
export function holdWords(seconds: number): string {
  const s = Math.max(5, Math.round(seconds / 5) * 5);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
/** The shares of FTP the "How long can I hold…?" table is worked out at, each shown to the nearest 10 watts. */
const HOLD_AT = [1.05, 1.09, 1.16, 1.28];
/** Times longer than this say more about endurance than about STC, and are not shown, seconds. */
export const HOLD_MOST = 30 * 60;
export function holdTable(ftp: number, joules: number): Array<{ watts: number; seconds: number }> {
  const out = new Map<number, number>();
  for (const x of HOLD_AT) {
    let w = Math.round((ftp * x) / 10) * 10;
    while ((holdSeconds(w, ftp, joules) ?? Infinity) > HOLD_MOST) w += 10;
    while (out.has(w)) w += 10;
    out.set(w, holdSeconds(w, ftp, joules)!);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([watts, seconds]) => ({ watts, seconds }));
}

// ---------- the test's arithmetic ----------

/** A stretch of riding: its average power, and how many seconds. */
export type Stretch = [watts: number, seconds: number];
/** One effort of the STC test: the power really ridden while it was held, and for how long. */
export interface Held { watts: number; seconds: number }

/** Each stopping moment is moved by this much either way to find the ranges, seconds. */
export const RANGE_S = 10;
/**
 * And the power reading is taken to differ by this much, either way, between the ramp test's day and this one (the same
 * trainer and power meter, calibrated, still do): the effort's power is moved by it, as a share.
 */
export const RANGE_POWER = 0.01;
/** The FTP range is never narrower than this either side. */
export const RANGE_LEAST = 0.015;

const workAbove = (ramp: Stretch[], at: number): number => ramp.reduce((a, [w, s]) => a + Math.max(0, w - at) * s, 0);

/**
 * The one threshold at which the work done above it in the ramp equals the work done above it in the effort. Looked for
 * from the effort's own power down, so that it is the threshold the longer effort was held above. Undefined when no
 * threshold fits: the effort was too close in length to the ramp's own time above threshold to tell the two apart.
 */
export function solve(ramp: Stretch[], effort: Held): { ftp: number; stc: number } | undefined {
  const { watts, seconds } = effort;
  if (!(watts > 0) || !(seconds > 0) || !ramp.length) return undefined;
  const more = (t: number) => workAbove(ramp, t) - (watts - t) * seconds;
  let high = watts;
  if (more(high) <= 0) return undefined;
  let low: number | undefined;
  for (let t = watts - 0.25; t > watts * 0.5; t -= 0.25) { if (more(t) <= 0) { low = t; break; } high = t; }
  if (low == null) return undefined;
  let at: number = low;
  for (let i = 0; i < 40; i++) { const m: number = (at + high) / 2; if (more(m) <= 0) at = m; else high = m; }
  return { ftp: at, stc: (watts - at) * seconds };
}

/** The ramp stopped some seconds later (at its last power) or earlier. */
function rampMoved(ramp: Stretch[], by: number): Stretch[] {
  const out = ramp.map((x): Stretch => [...x]);
  if (by >= 0) { if (out.length) out[out.length - 1][1] += by; return out; }
  let take = -by;
  while (take > 0 && out.length) { const last = out[out.length - 1], cut = Math.min(take, last[1]); last[1] -= cut; take -= cut; if (last[1] <= 0) out.pop(); }
  return out;
}

export interface Solved { ftp: number; ftpLo: number; ftpHi: number; stc: number; stcLo: number; stcHi: number }
/**
 * Verified FTP and STC with their ranges: worked out again with each stopping moment earlier and later, the effort's
 * power read a little higher and lower, and all of these together; the widest result is the range. Undefined when ten
 * seconds, or the power reading alone, could leave no answer: a result so easily undone is not one to give a rider. Where
 * only the two together leave none, that one is passed over.
 */
export function solveWithRange(ramp: Stretch[], effort: Held): Solved | undefined {
  const at = solve(ramp, effort);
  if (!at) return undefined;
  const all = [at];
  for (const p of [0, -RANGE_POWER, RANGE_POWER]) for (const a of [-RANGE_S, 0, RANGE_S]) for (const b of [-RANGE_S, 0, RANGE_S]) {
    if (!p && !a && !b) continue;
    const s = solve(rampMoved(ramp, a), { watts: effort.watts * (1 + p), seconds: effort.seconds + b });
    if (s) all.push(s);
    else if (!p || (!a && !b)) return undefined;
  }
  const f = all.map((x) => x.ftp), j = all.map((x) => x.stc);
  return {
    ftp: at.ftp, ftpLo: Math.min(at.ftp * (1 - RANGE_LEAST), ...f), ftpHi: Math.max(at.ftp * (1 + RANGE_LEAST), ...f),
    stc: at.stc, stcLo: Math.min(...j), stcHi: Math.max(...j),
  };
}

// ---------- STC demand of a planned ride ----------

/**
 * STC demand in one word, from the highest share of the rider's STC the ride would draw down. The lines are quarters:
 * under a quarter leaves STC out of it, half is where the last effort starts to feel different from the first, and
 * past three quarters a tired day or a little too much power is enough to end an effort early.
 *
 * One rule for the lines (24 Dec 2026), read from the whole percent the rider sees and from nothing finer: Low is under
 * 25%, Moderate 25 to 50%, High 51 to 75%, Very high 76 to 100%, and anything more is Beyond your STC. So the most a plan
 * offers (stcRule, up to and including 75%) is always High or lower. Until then 75% itself was called Very high.
 */
export const DEMAND_MODERATE = 0.25;
export const DEMAND_HIGH = 0.5;
export const DEMAND_VERY_HIGH = 0.75;
export const DEMAND_BEYOND = 1;
export type DemandWord = 'Low' | 'Moderate' | 'High' | 'Very high' | 'Beyond your STC';
export const demandWord = (share: number): DemandWord => {
  const s = Math.round(share * 100) / 100;
  return s > DEMAND_BEYOND ? 'Beyond your STC' : s > DEMAND_VERY_HIGH ? 'Very high' : s > DEMAND_HIGH ? 'High' : s >= DEMAND_MODERATE ? 'Moderate' : 'Low';
};
export interface Demand { word: DemandWord; /** The highest share. */ peak: number; /** The share in use at the end of each effort above FTP, in order. */ efforts: number[]; /** The effort (from 1) at which it was highest, and the first that would go past the STC. */ at: number; over?: number }

/**
 * A ride's STC demand. `at` 'middle' (the word a rider is shown) rides every step at the middle of its range; 'top'
 * rides every step at the top of its range, which is what a rider who stays at the top would use (Build 2, 23 Dec 2026:
 * for the plan's rule that a ride should leave a share of the STC unused). Give the ride as shown for the rider's own
 * ranges; any other steps are ridden at the top they were written with.
 */
export function stcDemand(blocks: WorkoutBlock[], ftp: number, stc: Stc, at: 'middle' | 'top' = 'middle'): Demand | undefined {
  if (!(ftp > 0) || !(stc.joules > 0) || !blocks.length) return undefined;
  const run = new StcRun(ftp, stc);
  const efforts: number[] = [];
  let above = false;
  for (const { step } of flattenStepsWithSets(blocks)) {
    const w = at === 'top' && !step.allOut && !step.single ? step.watts?.[1] ?? (step.intensityHigh ?? step.intensity) * ftp : stepIntensity(step) * ftp, hard = w > ftp;
    for (let k = 0; k < step.seconds; k++) run.second(w);
    // Steps above FTP one after another are one effort.
    if (hard && above) efforts[efforts.length - 1] = run.used / stc.joules; else if (hard) efforts.push(run.used / stc.joules);
    above = hard;
  }
  const peak = run.peak / stc.joules;
  const most = Math.max(0, ...efforts), over = efforts.findIndex((x) => demandWord(x) === 'Beyond your STC');
  return { word: demandWord(peak), peak, efforts, at: efforts.indexOf(most) + 1, ...(over >= 0 ? { over: over + 1 } : {}) };
}

// ---------- the rider's STC, kept as FTP's history is ----------

export const STC_HISTORY = 'stcHistory';
/** One STC measured (or raised), from the day it holds. `value` is in joules, so the same merge as FTP's history serves. */
export interface StcEntry extends ThresholdEntry {
  source: 'stc' | 'rides' | 'typed';
  lo: number; hi: number;
  /** The share back after 3 minutes easy, and the fast share worked out from it. Absent when the test could not say. */
  back?: number; fast?: number;
  /** The easy power it was measured at, watts. */
  rest?: number;
  /** The FTP the same test verified, with its range. */
  ftp: number; ftpLo: number; ftpHi: number;
  /** The day of the STC test, and the ramp test it was worked out with. */
  tested: string; rampDate: string; rampFtp: number;
  /** The FTP the rider's rides alone showed on the day of the test: what later rides are compared with. */
  rideFtp?: number;
  /** From a practice test the rider chose to use: its ramp test was a made-up rider's too, and is never offered as theirs. */
  practice?: true;
}
export interface StcHistory extends ThresholdHistory { entries: StcEntry[] }

export const stcOn = (h: StcHistory | undefined | null, day: string): StcEntry | undefined => entryOn(h, day) as StcEntry | undefined;
export const stcSorted = (h: StcHistory | undefined | null): StcEntry[] => sorted(h) as StcEntry[];
/** The latest STC test's own entry: the last time FTP was verified. One from a practice ride verified nothing of the rider's. */
export const lastVerified = (h: StcHistory | undefined | null): StcEntry | undefined => stcSorted(h).filter((e) => e.source === 'stc' && !e.practice).pop();
export function withStc(h: StcHistory | undefined | null, e: Omit<StcEntry, 'at'> & { at?: string }): StcHistory {
  const at = e.at ?? new Date().toISOString();
  const { [e.from]: _gone, ...removed } = h?.removed ?? {};
  return { entries: [...(h?.entries ?? []).filter((x) => x.from !== e.from), { ...e, value: Math.round(e.value), at }].sort((a, b) => a.from.localeCompare(b.from)), ...(Object.keys(removed).length ? { removed } : {}) };
}
export const mergeStc = (a: StcHistory | undefined, b: StcHistory | undefined): StcHistory => mergeHistories(a, b) as StcHistory;
/**
 * The STC a ride is read against. Until a test has measured the rider's recovery, the last one that did is used, or the
 * usual one.
 */
export function stcOf(e: StcEntry | undefined, h?: StcHistory | null): Stc | undefined {
  if (!e) return undefined;
  const own = e.fast != null ? e : stcSorted(h).filter((x) => x.from <= e.from && x.fast != null).pop();
  return { joules: e.value, fast: own?.fast ?? USUAL_FAST };
}
/** The STC a ride was worked out with, as one word to compare. */
export const stcSig = (s: Stc | undefined): string => (s ? `${s.joules}/${Math.round(s.fast * 1000)}` : '');

/** Kilojoules as the pages show them: whole. */
export const kj = (joules: number): string => `${Math.round(joules / 1000)}`;
