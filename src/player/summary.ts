/**
 * The numbers on the riding screen's totals strip and the Ride complete
 * screen, worked out from the recording itself (no waiting for Intervals.icu).
 * Pure, so they are tested.
 */
import { hrTss, powerTss } from '../engine/load';
import { averagePower, effectivePower, ridePower, weightedPower, type Stops } from '../engine/ridePower';
import { averagesOver } from '../engine/laps';
import { family } from '../engine/metrics';
import type { Ladders } from '../engine/zones';
import type { RideEvent, Sample } from './types';
import type { TimelineStep } from './timeline';

export interface Totals {
  /** Seconds of riding: one sample per second ridden. */
  seconds: number;
  avgPower?: number;
  maxPower?: number;
  np?: number;
  /** Training load, from power when there is power, else from heart rate. */
  tss: number;
  intensity?: number;
  /** Antogo's metrics: Effective Power, its load and its intensity. A ride by heart rate has one load, `tss`. */
  effective?: { power: number; load: number; intensity?: number };
  kj?: number;
  avgHr?: number;
  maxHr?: number;
  avgCadence?: number;
  distanceM: number;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

/** When the ride was paused and carried on again, from its events. A pause it ended in has no end. */
export function stopsOf(events: RideEvent[] | undefined): Stops {
  const out: Stops = [];
  let from: number | undefined;
  for (const e of events ?? []) {
    if (e.type === 'pause') from ??= e.t;
    else if (e.type === 'resume' && from != null) { if (e.t > from) out.push([from, e.t]); from = undefined; }
  }
  return out;
}

/**
 * The ride's totals. Training load comes from power when there is power,
 * else from heart rate; a ride by heart rate (`basis` 'hr') takes it from
 * heart rate whenever there is heart rate, since that is what it was ridden to.
 */
export function totals(samples: Sample[], ftp: number, lthr: number, ladders?: Ladders, basis: 'power' | 'hr' = 'power', stops: Stops = []): Totals {
  const watts = samples.map((s) => s.w ?? 0);
  const hasPower = samples.some((s) => s.w != null);
  const hrs = samples.map((s) => s.hr).filter((x): x is number => x != null && x > 0);
  const cads = samples.map((s) => s.cad).filter((x): x is number => x != null && x > 0);
  const seconds = samples.length;
  // The calculation the whole app uses, so the figures here are the ones the saved ride is given.
  const power = hasPower ? ridePower({ time: samples.map((s) => s.t), watts: samples.map((s) => s.w), stops }).ride : undefined;
  const np = power && weightedPower(power), avg = power && averagePower(power);
  const avgHr = mean(hrs);
  const tss = basis === 'hr' && avgHr ? hrTss(seconds, avgHr, lthr, ladders) : np ? powerTss(seconds, np, ftp) : avgHr ? hrTss(seconds, avgHr, lthr, ladders) : 0;
  const ep = power && effectivePower(power);
  const last = [...samples].reverse().find((s) => s.d != null);
  return {
    seconds,
    avgPower: avg != null ? Math.round(avg) : undefined,
    maxPower: hasPower ? Math.max(...watts) : undefined,
    np: np != null ? Math.round(np) : undefined,
    tss,
    intensity: np && ftp ? np / ftp : undefined,
    ...(np && ep ? { effective: { power: Math.round(ep), load: basis === 'hr' && avgHr ? tss : powerTss(seconds, ep, ftp), ...(ftp ? { intensity: ep / ftp } : {}) } } : {}),
    kj: hasPower ? Math.round(watts.reduce((a, b) => a + b, 0) / 1000) : undefined,
    avgHr: avgHr != null ? Math.round(avgHr) : undefined,
    maxHr: hrs.length ? Math.max(...hrs) : undefined,
    avgCadence: cads.length ? Math.round(mean(cads)!) : undefined,
    distanceM: last?.d ?? 0,
  };
}

/**
 * The totals as the screens show them: power, load and intensity in the family of metrics that leads. The ride's file is
 * written from the totals themselves, which always hold the conventional figures in their usual places.
 */
export function shownTotals(t: Totals): Totals {
  return family() === 'effective' && t.effective ? { ...t, np: t.effective.power, tss: t.effective.load, intensity: t.effective.intensity } : t;
}

export interface StepStats {
  step: TimelineStep;
  seconds: number;
  avgPower?: number;
  avgHr?: number;
  maxHr?: number;
  /** Average ventilation, L/min (Step 5, 11 Nov 2026), when the strap was worn. */
  avgVe?: number;
  /** Share of the step's seconds inside its band (0..1): power on a power ride, heart rate on a heart-rate ride. None for an all-out step. */
  onTarget?: number;
}

/** Each step's average power and heart rate, by the calculation the activity's page uses (engine/laps). A step gone back to is ridden in more than one stretch. */
function stepAverages(samples: Sample[], tl: TimelineStep[], stops: Stops): Array<{ watts?: number; hr?: number }> {
  const runs: Array<{ step?: number; start: number; end: number; n: number }> = [];
  for (const s of samples) { const r = runs[runs.length - 1]; if (r && r.step === s.s) { r.end = s.t + 1; r.n++; } else runs.push({ step: s.s, start: s.t, end: s.t + 1, n: 1 }); }
  const got = averagesOver({ time: samples.map((s) => s.t), watts: samples.map((s) => s.w), heartrate: samples.map((s) => s.hr), pauses: stops }, runs);
  return tl.map((step) => {
    const mine = runs.map((r, i) => ({ n: r.n, ...got[i], step: r.step })).filter((r) => r.step === step.index);
    const over = (of: 'watts' | 'hr') => { const xs = mine.filter((r) => r[of] != null), n = xs.reduce((a, r) => a + r.n, 0); return n ? xs.reduce((a, r) => a + r[of]! * r.n, 0) / n : undefined; };
    return { watts: over('watts'), hr: over('hr') };
  });
}

/** Each step ridden: its averages and how much of it was on target. `band(step)` gives the step's band, in watts (by 'power') or bpm (by 'hr'). */
export function stepStats(samples: Sample[], tl: TimelineStep[], band: (s: TimelineStep) => { low: number; high: number } | undefined, by: 'power' | 'hr' | 'breath' = 'power', stops: Stops = []): StepStats[] {
  const ridden = stepAverages(samples, tl, stops);
  return tl.map((step, k) => {
    const xs = samples.filter((s) => s.s === step.index);
    if (!xs.length) return { step, seconds: 0 };
    const w = xs.map((s) => s.w).filter((x): x is number => x != null);
    const h = xs.map((s) => s.hr).filter((x): x is number => x != null && x > 0);
    const v = xs.map((s) => s.ve).filter((x): x is number => x != null && x > 0);
    const b = band(step);
    return {
      step,
      seconds: xs.length,
      avgPower: ridden[k].watts != null ? Math.round(ridden[k].watts!) : undefined,
      avgHr: ridden[k].hr != null ? Math.round(ridden[k].hr!) : undefined,
      maxHr: h.length ? Math.max(...h) : undefined,
      avgVe: v.length ? Math.round(mean(v)! * 10) / 10 : undefined,
      // A sprint is all out and has no target, so no part of it was on or off one; nor has a step ridden by feel.
      onTarget: step.step.allOut || !b ? undefined : by === 'breath'
        ? (v.length ? v.filter((x) => x >= b.low && x <= b.high).length / v.length : undefined)
        : by === 'hr'
        ? (h.length ? h.filter((x) => x >= b.low && x <= b.high).length / h.length : undefined)
        : (w.length ? w.filter((x) => x >= b.low && x <= b.high).length / w.length : undefined),
    };
  });
}

/**
 * One plain sentence about the ride, from its own numbers, or nothing: how
 * heart rate moved across equal work steps at the same power (cardiac drift).
 * Needs at least two finished work steps of the same target and length.
 */
export function observation(stats: StepStats[]): string | undefined {
  const done = stats.filter((s) => s.step.work && s.avgHr && s.seconds >= s.step.seconds * 0.9);
  if (done.length < 2) return undefined;
  const key = (s: StepStats) => `${s.step.low}-${s.step.high}-${Math.round(s.step.seconds / 30)}`;
  const groups = new Map<string, StepStats[]>();
  for (const s of done) groups.set(key(s), [...(groups.get(key(s)) ?? []), s]);
  const best = [...groups.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length)[0];
  if (!best) return undefined;
  const first = best[0].avgHr!, last = best[best.length - 1].avgHr!;
  const diff = last - first;
  const pct = (diff / first) * 100;
  const n = best.length === 2 ? 'two' : best.length === 3 ? 'three' : String(best.length);
  if (Math.abs(diff) <= 2) return `Heart rate held steady across the ${n} efforts at the same power: a well-paced, comfortable session for you today.`;
  if (diff < 0) return `Heart rate fell ${-diff} bpm from the first effort to the last at the same power: you warmed into it.`;
  const verdict = pct < 5 ? 'A small drift, normal for efforts like these.' : pct < 10 ? 'Normal for efforts this long, and worth watching on the next one.' : 'More than usual: heat, fatigue or too little fuel are the common causes.';
  return `Heart rate rose ${diff} bpm from the first effort to the last at the same power (about ${Math.round(pct)}%). ${verdict}`;
}

/**
 * The steps the summary tables as efforts. By power, the hard ones. By heart
 * rate, also the long steady blocks (five minutes or more, zone 2 and up),
 * since a ride by heart rate is mostly those; never the warm-up, cool-down or
 * recoveries.
 */
export function isEffort(step: TimelineStep, by: 'power' | 'hr' | 'breath'): boolean {
  if (step.work) return true;
  return by !== 'power' && step.seconds >= 300 && !step.noFloor && step.intensity >= 0.6 && !/warm|cool|recover|easy|spin/i.test(step.name);
}

/**
 * Time in the target zone on a ride by heart rate: seconds whose heart rate
 * sat inside its step's band, and their share of the seconds ridden in steps.
 */
export function timeInZone(samples: Sample[], tl: TimelineStep[], band: (s: TimelineStep) => { low: number; high: number } | undefined, value: (x: Sample) => number | undefined = (x) => x.hr): { seconds: number; share?: number } {
  const bands = new Map(tl.map((s) => [s.index, band(s)]));
  let inside = 0, counted = 0;
  for (const x of samples) {
    const v = value(x);
    if (x.s == null || v == null || v <= 0) continue;
    const b = bands.get(x.s);
    if (!b) continue;
    counted++;
    if (v >= b.low && v <= b.high) inside++;
  }
  return { seconds: inside, share: counted ? inside / counted : undefined };
}

/**
 * On a ride by heart rate: how power moved across equal work steps held at
 * the same heart rate. Less power for the same heart rate later on is the
 * same drift as on a power ride, seen from the other side.
 */
export function observationHr(stats: StepStats[], zoneWord = 'heart-rate'): string | undefined {
  const done = stats.filter((s) => isEffort(s.step, 'hr') && s.avgPower && s.seconds >= s.step.seconds * 0.9);
  if (done.length < 2) return undefined;
  const key = (s: StepStats) => `${s.step.low}-${s.step.high}-${Math.round(s.step.seconds / 30)}`;
  const groups = new Map<string, StepStats[]>();
  for (const s of done) groups.set(key(s), [...(groups.get(key(s)) ?? []), s]);
  const best = [...groups.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length)[0];
  if (!best) return undefined;
  const first = best[0].avgPower!, last = best[best.length - 1].avgPower!;
  const diff = last - first;
  const pct = Math.abs(diff / first) * 100;
  const n = best.length === 2 ? 'two' : best.length === 3 ? 'three' : String(best.length);
  if (Math.abs(diff) <= 3) return `Power held steady across the ${n} efforts in the same ${zoneWord} zone: a well-paced, comfortable session for you today.`;
  if (diff > 0) return `Power rose ${diff} W from the first effort to the last in the same ${zoneWord} zone: you warmed into it.`;
  const verdict = pct < 5 ? 'A small drift, normal for efforts like these.' : pct < 10 ? 'Normal for efforts this long, and worth watching on the next one.' : 'More than usual: heat, fatigue or too little fuel are the common causes.';
  return `Power fell ${-diff} W from the first effort to the last in the same ${zoneWord} zone (about ${Math.round(pct)}%). ${verdict}`;
}
