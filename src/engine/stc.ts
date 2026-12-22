import { entryOn, mergeHistories, sorted, type ThresholdEntry, type ThresholdHistory } from './thresholdHistory';
import type { WorkoutBlock } from './types';
import { flattenStepsWithSets, stepIntensity } from './workout';

/**
 * Supra-Threshold Capacity (STC), verified FTP and recovery (Build 1, Stage 3, 22 Dec 2026): the arithmetic of the STC
 * test, and what a ride asks of a rider's STC. Pure, and all of it on the device.
 *
 * The model is the field's own (critical power, called FTP here once it is measured): power above FTP draws on a fixed
 * amount of work, the STC, in joules; below FTP it comes back, quickly at first and then slowly, and faster the further below.
 */

// ---------- recovery, in two phases ----------

/** The two phases' time constants, seconds (Chorley and others, 2022). */
export const FAST_S = 22;
export const SLOW_S = 377;
/** The easy riding between the STC test's two efforts, seconds. */
export const REST_S = 180;
/**
 * The fast share used until a test has measured the rider's own (a second effort that could not be read). Between the
 * two phases above, this one matches the recovery Ferguson and others (2010) measured: 37% after 2 minutes, 65% after 6.
 */
export const USUAL_FAST = 0.12;

/**
 * How fast an STC comes back depends on how far below FTP the riding is (22 Dec 2026). The test measures it at one easy
 * power, this share of the FTP it was set from (kept with its result; this share of the day's FTP where it was not kept).
 * The two time constants above hold there.
 */
export const REST_SHARE = 0.5;
/**
 * The rate of recovery at a power, against the rate at the test's easy power: the watts below FTP now over the watts
 * below FTP then. Nothing comes back at FTP, less near it, and more the easier the riding, down to a stop. In the
 * published models (Skiba and others, 2012 and 2015) recovery also follows the gap below the threshold; the straight
 * line is Antogo's choice. Each time constant is divided by it.
 */
export function recoveryRate(watts: number, ftp: number, rest?: number): number {
  const easy = rest != null && rest > 0 && rest < ftp ? rest : ftp * REST_SHARE;
  return Math.max(0, (ftp - Math.max(0, watts)) / (ftp - easy));
}

const backAfter = (seconds: number, fast: number, rate = 1): number => fast * (1 - Math.exp(-seconds * rate / FAST_S)) + (1 - fast) * (1 - Math.exp(-seconds * rate / SLOW_S));
/** The share of a spent STC that is back after some seconds, for a rider's fast share: at the test's easy power, or at another power's rate. */
export const shareBack = backAfter;
/** The rider's fast share from the share that came back in the test's 3 minutes, kept between 0 and 1. */
export function fastShare(back: number): number {
  const slow = backAfter(REST_S, 0), quick = backAfter(REST_S, 1);
  return Math.max(0, Math.min(1, (back - slow) / (quick - slow)));
}

/** An STC a ride is read against: its size in joules, and the rider's recovery. */
export interface Stc { joules: number; fast: number; /** The easy power that share was measured at, watts. */ rest?: number }

/** How far an STC is drawn down, followed one second at a time. */
export class StcRun {
  private quick = 0;
  private slow = 0;
  /** The deepest it has been drawn down, joules. */
  peak = 0;
  /** The share of each phase left after a second at the power last asked for: a step's seconds are all at one power. */
  private at = NaN; private quickLeft = 1; private slowLeft = 1;
  constructor(private ftp: number, private fast: number, private rest?: number) {}
  get used(): number { return this.quick + this.slow; }
  /** One second at a power. A second stopped, or with no power reading, is a second at rest. */
  second(watts: number | undefined): void {
    const w = watts ?? 0, over = w - this.ftp;
    if (over > 0) {
      this.quick += over * this.fast; this.slow += over * (1 - this.fast);
      if (this.used > this.peak) this.peak = this.used;
    } else if (over < 0) {
      if (w !== this.at) { const rate = recoveryRate(w, this.ftp, this.rest); this.at = w; this.quickLeft = Math.exp(-rate / FAST_S); this.slowLeft = Math.exp(-rate / SLOW_S); }
      this.quick *= this.quickLeft; this.slow *= this.slowLeft;
    }
  }
}

/** Peak STC use: the deepest a ride drew the STC down, as a share of it. 0 for a ride that never went above FTP. */
export function peakStcUse(seconds: Array<number | undefined>, ftp: number, stc: Stc): number | undefined {
  if (!(ftp > 0) || !(stc.joules > 0) || !seconds.some((w) => w != null)) return undefined;
  const run = new StcRun(ftp, stc.fast, stc.rest);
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
 */
export const DEMAND_MODERATE = 0.25;
export const DEMAND_HIGH = 0.5;
export const DEMAND_VERY_HIGH = 0.75;
export const DEMAND_BEYOND = 1;
export type DemandWord = 'Low' | 'Moderate' | 'High' | 'Very high' | 'Beyond your STC';
export const demandWord = (share: number): DemandWord => {
  const s = Math.round(share * 100) / 100;
  return s > DEMAND_BEYOND ? 'Beyond your STC' : s >= DEMAND_VERY_HIGH ? 'Very high' : s >= DEMAND_HIGH ? 'High' : s >= DEMAND_MODERATE ? 'Moderate' : 'Low';
};
export interface Demand { word: DemandWord; /** The highest share. */ peak: number; /** The share in use at the end of each effort above FTP, in order. */ efforts: number[]; /** The effort (from 1) at which it was highest, and the first that would go past the STC. */ at: number; over?: number }

/** A ride's STC demand, ridden at the middle of its targets as shares of FTP. */
export function stcDemand(blocks: WorkoutBlock[], ftp: number, stc: Stc): Demand | undefined {
  if (!(ftp > 0) || !(stc.joules > 0) || !blocks.length) return undefined;
  const run = new StcRun(ftp, stc.fast, stc.rest);
  const efforts: number[] = [];
  let above = false;
  for (const { step } of flattenStepsWithSets(blocks)) {
    const w = stepIntensity(step) * ftp, hard = w > ftp;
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
}
export interface StcHistory extends ThresholdHistory { entries: StcEntry[] }

export const stcOn = (h: StcHistory | undefined | null, day: string): StcEntry | undefined => entryOn(h, day) as StcEntry | undefined;
export const stcSorted = (h: StcHistory | undefined | null): StcEntry[] => sorted(h) as StcEntry[];
/** The latest STC test's own entry: the last time FTP was verified. */
export const lastVerified = (h: StcHistory | undefined | null): StcEntry | undefined => stcSorted(h).filter((e) => e.source === 'stc').pop();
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
  const known = e.fast != null ? e : stcSorted(h).filter((x) => x.from <= e.from && x.fast != null).pop();
  return { joules: e.value, fast: known?.fast ?? USUAL_FAST, ...(known?.rest ? { rest: known.rest } : {}) };
}
/** The STC a ride was worked out with, as one word to compare. */
export const stcSig = (s: Stc | undefined): string => (s ? `${s.joules}/${Math.round(s.fast * 1000)}/${s.rest ?? 'half'}` : '');

/** Kilojoules as the pages show them: whole. */
export const kj = (joules: number): string => `${Math.round(joules / 1000)}`;
