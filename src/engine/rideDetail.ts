import { CURVE_SECONDS, meanMaxPower } from './progress';

/**
 * What the Lab's fuller charts need from a ride's second-by-second recording (28 Nov 2026), worked out once for each
 * ride and kept with its power curve: time at every 10 watts, time at every pairing of cadence and power, the best
 * heart rate held for every length of effort, and how far heart rate fell in the minute after each hard effort.
 * All of it can be worked out again from the recording, so it is a cache and is not part of a backup.
 */
export const DETAIL_VERSION = 1;
/** Time at power: steps of 10 W, the last holding everything from 790 W up. */
export const BIN_W = 10, BIN_N = 80;
/** Cadence against power: 44 steps of 2.5 rpm from 30 rpm, 30 steps of 20 W from 0 W; the last of each holds the rest. */
export const CAD0 = 30, CAD_STEP = 2.5, CAD_N = 44, PW_STEP = 20, PW_N = 30;
/**
 * A hard effort, for reading how fast heart rate comes down after it. A general rule, stated on the chart: two minutes
 * averaging at least 95% of FTP, followed at once by a minute averaging no more than 60% of it.
 */
export const EFFORT = { seconds: 120, atLeast: 0.95, easySeconds: 60, easyAtMost: 0.6 };

export interface RideDetail {
  /** Seconds in each 10 W step. */
  bins?: number[];
  /** Seconds at each pairing of cadence and power, as [cell, seconds] where cell = powerStep * CAD_N + cadenceStep; only cells with time. */
  cp?: Array<[number, number]>;
  /** The best mean heart rate held for each of CURVE_SECONDS. */
  hrc?: number[];
  /** Hard efforts followed by a minute of easy riding, and the median beats heart rate fell in that minute. */
  hrDrop?: { n: number; drop: number };
}

/** A recording laid on a one-second grid; a gap of more than ten seconds is a pause and is left out. NaN where nothing was read. */
function seconds(time: number[], vals?: number[]): number[] | undefined {
  if (!vals?.length || !time.length) return undefined;
  const out: number[] = [];
  for (let i = 0; i < time.length; i++) {
    const v = vals[i], next = i + 1 < time.length ? time[i + 1] - time[i] : 1;
    const n = next > 10 || !(next >= 1) ? 1 : Math.round(next);
    for (let k = 0; k < n; k++) out.push(typeof v === 'number' && isFinite(v) ? v : NaN);
  }
  return out;
}

export function rideDetail(time: number[], watts: number[] | undefined, heartrate: number[] | undefined, cadence: number[] | undefined, ftp: number): RideDetail {
  const w = seconds(time, watts), hr = seconds(time, heartrate), cad = seconds(time, cadence);
  const out: RideDetail = {};
  if (w?.some((v) => v > 0)) {
    const bins = new Array<number>(BIN_N).fill(0);
    for (const v of w) if (v >= 0) bins[Math.min(BIN_N - 1, Math.floor(v / BIN_W))] += 1;
    out.bins = bins;
    if (cad?.some((v) => v > 0)) {
      const cells = new Map<number, number>();
      for (let i = 0; i < w.length && i < cad.length; i++) {
        const p = w[i], c = cad[i];
        if (!(p > 0) || !(c >= CAD0)) continue;
        const cell = Math.min(PW_N - 1, Math.floor(p / PW_STEP)) * CAD_N + Math.min(CAD_N - 1, Math.floor((c - CAD0) / CAD_STEP));
        cells.set(cell, (cells.get(cell) ?? 0) + 1);
      }
      if (cells.size) out.cp = [...cells].sort((a, b) => a[0] - b[0]);
    }
  }
  if (heartrate?.some((v) => v > 0)) {
    out.hrc = meanMaxPower(time, heartrate.map((v) => (v > 0 ? v : 0)), CURVE_SECONDS).map((v) => Math.round(v));
    if (w && hr && ftp > 0) {
      // Running sums, so each window's mean is one subtraction.
      const sum = [0]; for (const v of w) sum.push(sum[sum.length - 1] + (v > 0 ? v : 0));
      const mean = (a: number, b: number) => (sum[b] - sum[a]) / (b - a);
      const drops: number[] = [];
      const fits = (t: number) => mean(t - EFFORT.seconds, t) >= EFFORT.atLeast * ftp && mean(t, t + EFFORT.easySeconds) <= EFFORT.easyAtMost * ftp;
      for (let t = EFFORT.seconds; t + EFFORT.easySeconds < w.length && t + EFFORT.easySeconds < hr.length; t++) {
        if (!fits(t)) continue;
        // The effort's end is where hard gives way to easy most sharply, among the seconds that fit.
        let end = t, sharp = -Infinity;
        for (; t + EFFORT.easySeconds < w.length && t + EFFORT.easySeconds < hr.length && fits(t); t++) { const c = mean(t - EFFORT.seconds, t) - mean(t, t + EFFORT.easySeconds); if (c > sharp) { sharp = c; end = t; } }
        const a = hr[end], b = hr[end + EFFORT.easySeconds];
        if (a > 0 && b > 0) drops.push(a - b);
        t += EFFORT.seconds;   // one reading for each effort
      }
      if (drops.length) { const s = [...drops].sort((x, y) => x - y), m = Math.floor(s.length / 2); out.hrDrop = { n: s.length, drop: Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) }; }
    }
  }
  return out;
}

/** Many rides' time at power, added up. */
export function sumBins(list: Array<number[] | undefined>): number[] {
  const out = new Array<number>(BIN_N).fill(0);
  for (const b of list) if (b) for (let i = 0; i < BIN_N && i < b.length; i++) out[i] += b[i];
  return out;
}
/** Many rides' cadence against power, added up, as a full grid of PW_N rows of CAD_N. */
export function sumCp(list: Array<Array<[number, number]> | undefined>): number[] {
  const out = new Array<number>(PW_N * CAD_N).fill(0);
  for (const cp of list) if (cp) for (const [cell, s] of cp) if (cell >= 0 && cell < out.length) out[cell] += s;
  return out;
}
