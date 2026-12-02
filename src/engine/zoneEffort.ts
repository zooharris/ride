/**
 * "Are my zones right?", as the rider's average steady effort in each power zone (29 Nov 2026). Every steady stretch of
 * the weeks measured is sorted into the power zone it was ridden in; within a zone the stretches are lined up at their
 * start and averaged, giving one curve of heart rate that climbs and levels off. Where it levels off is set against
 * the heart-rate zone of the same number. Riding above threshold, and stretches that begin late in long rides, are
 * never part of it (the same rules as the boundary check in zoneCheck.ts).
 */
import { STEADY, STEADY_TRACE } from './rideDetail';
import { EARLY_SECONDS, GAP_BEATS, NEAR_COUNT } from './zoneCheck';

export interface SteadyEffort { watts: number; hr: number; at: number; len: number; trace?: number[]; id?: string; date?: string }

export interface ZoneEffort {
  /** The power zone's number, from 1. */
  zone: number;
  /** The zone's edges in watts (the first zone starts at 0). */
  from: number; to: number;
  efforts: SteadyEffort[];
  /** How far the reading can be leaned on, from the number of efforts behind it (1 Dec 2026: every zone with any steady riding is judged, and says how surely). */
  sure?: 'tentative' | 'fair' | 'firm';
  /** Their average power, and where that sits in the zone: 0 at its foot, 1 at its top. */
  watts?: number; place?: number;
  /** Where the heart settles: the average of each effort's settled heart rate. */
  settles?: number;
  /** The settled heart rates of the efforts, lowest and highest once the outer tenth at each end is set aside. */
  low?: number; high?: number;
  /** The average heart rate in each STEADY_TRACE.step from the start, with the spread at each step; steps with too few efforts are left out. */
  curve: Array<{ t: number; hr: number; low: number; high: number }>;
  /** Seconds from the start until the average comes within SETTLE_WITHIN beats of where it settles, and stays. */
  settleSeconds?: number;
  /** The heart-rate zone of the same number, in beats (the first starts at 0). */
  hrFrom: number; hrTo: number;
  /** The heart-rate zone the heart settles in, from 1. */
  hrZone?: number;
  /** Beats outside the heart-rate zone of the same number: negative below it, positive above, 0 inside. */
  outside?: number;
  reading: 'match' | 'close' | 'off' | 'few';
}

/** The average curve is drawn at each step where at least this many efforts were still going. */
export const CURVE_MIN = 3;
/** The average is called settled once it is within this many beats of where it ends up. */
export const SETTLE_WITHIN = 2;

const pct = (sorted: number[], q: number) => { const i = (sorted.length - 1) * q, a = Math.floor(i), b = Math.ceil(i); return sorted[a] + (sorted[b] - sorted[a]) * (i - a); };

/**
 * The rider's average steady effort in each power zone up to threshold. `powerTops` are the tops of the power zones in
 * watts, lowest first, and `hrTops` the tops of the heart-rate zones in beats; only zones whose top is at or below
 * `ftp` are judged. Every zone with a steady effort in it is judged (Todd, 1 Dec 2026: judge what there is, and say when it is tentative); only a zone with none reads 'few'.
 */
export function zoneEfforts(all: SteadyEffort[], powerTops: number[], hrTops: number[], ftp: number): ZoneEffort[] {
  const tops = powerTops.filter((t) => t > 0 && t <= ftp * 1.001);
  if (tops.length && tops[tops.length - 1] < ftp * 0.999) tops.push(ftp);
  const early = all.filter((e) => e.at < EARLY_SECONDS && e.watts <= ftp);
  return tops.map((to, k) => {
    const from = k ? tops[k - 1] : 0, hrFrom = k ? hrTops[k - 1] ?? 0 : 0, hrTo = hrTops[k] ?? Infinity;
    const efforts = early.filter((e) => e.watts > from && e.watts <= to);
    const out: ZoneEffort = { zone: k + 1, from, to, efforts, curve: [], hrFrom, hrTo, reading: 'few' };
    if (!efforts.length) return out;
    out.watts = efforts.reduce((t, e) => t + e.watts, 0) / efforts.length;
    out.place = (out.watts - from) / (to - from);
    out.sure = efforts.length < NEAR_COUNT ? 'tentative' : efforts.length < NEAR_COUNT * 4 ? 'fair' : 'firm';
    const settled = efforts.map((e) => e.hr).sort((a, b) => a - b);
    out.settles = settled.reduce((t, h) => t + h, 0) / settled.length;
    out.low = pct(settled, 0.1); out.high = pct(settled, 0.9);
    const steps = STEADY_TRACE.seconds / STEADY_TRACE.step;
    for (let i = 0; i < steps; i++) {
      const at = efforts.map((e) => e.trace?.[i] ?? 0).filter((h) => h > 0).sort((a, b) => a - b);
      if (at.length < Math.min(CURVE_MIN, efforts.length)) continue;
      out.curve.push({ t: (i + 0.5) * STEADY_TRACE.step, hr: at.reduce((t, h) => t + h, 0) / at.length, low: pct(at, 0.1), high: pct(at, 0.9) });
    }
    // Settled: the first step from which the average stays within SETTLE_WITHIN beats of its level over the settled part.
    const level = out.curve.filter((c) => c.t >= STEADY.settle);
    if (level.length) {
      const end = level.reduce((t, c) => t + c.hr, 0) / level.length;
      let first = out.curve.length;
      for (let i = out.curve.length - 1; i >= 0 && Math.abs(out.curve[i].hr - end) <= SETTLE_WITHIN; i--) first = i;
      if (first < out.curve.length) out.settleSeconds = first ? out.curve[first].t : 0;
    }
    const s = Math.round(out.settles);
    out.hrZone = hrTops.findIndex((t) => s < t) + 1 || hrTops.length + 1;
    out.outside = s < hrFrom ? s - Math.round(hrFrom) : s >= hrTo ? s - Math.round(hrTo) + 1 : 0;
    out.reading = out.outside === 0 ? 'match' : Math.abs(out.outside) <= GAP_BEATS ? 'close' : 'off';
    return out;
  });
}

/** Which third of its power zone the efforts sat in, in words; nothing for the first zone, which has no foot. */
export function placeWords(z: ZoneEffort): string {
  if (z.zone === 1 || z.place == null) return '';
  return `in the ${z.place < 1 / 3 ? 'lower' : z.place < 2 / 3 ? 'middle' : 'upper'} third of this power zone`;
}
