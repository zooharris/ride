import { CURVE_SECONDS, meanMaxPower } from './progress';

/**
 * What the Lab's fuller charts need from a ride's second-by-second recording (28 Nov 2026), worked out once for each
 * ride and kept with its power curve: time at every 10 watts, time at every pairing of cadence and power, the best
 * heart rate held for every length of effort, and how far heart rate fell in the minute after each hard effort.
 * All of it can be worked out again from the recording, so it is a cache and is not part of a backup.
 */
export const DETAIL_VERSION = 8;
/** Time at power: steps of 10 W, the last holding everything from 790 W up. */
export const BIN_W = 10, BIN_N = 80;
/** Cadence against power: 44 steps of 2.5 rpm from 30 rpm, 30 steps of 20 W from 0 W; the last of each holds the rest. */
export const CAD0 = 30, CAD_STEP = 2.5, CAD_N = 44, PW_STEP = 20, PW_N = 30;
/**
 * A hard effort, for reading how fast heart rate comes down after it. A general rule, stated on the chart: two minutes
 * averaging at least 95% of FTP, followed at once by a minute averaging no more than 60% of it.
 */
export const EFFORT = { seconds: 120, atLeast: 0.95, easySeconds: 60, easyAtMost: 0.6 };

/** Power against heart rate (28 Nov 2026, for "are my zones right?"): 30 steps of 20 W from 0 W, 30 steps of 5 bpm from 60 bpm; the last of each holds the rest. */
export const PH_PW = 20, PH_PW_N = 30, PH_HR0 = 60, PH_HR_STEP = 5, PH_HR_N = 30;
/** The longest unbroken stretch in a zone is judged on power averaged over this many seconds, so one soft pedal stroke does not end it. A stated general rule. */
export const RUN_SMOOTH = 30;

/**
 * Steady riding (29 Nov 2026, for "are my zones right?"). The heart answers the legs a minute or two late, so power and
 * heart rate are only compared where power held steady long enough for the heart to settle: power, averaged over
 * `smooth` seconds, staying in one power zone (give or take `edge` of FTP at each end, and letting a lapse of up to
 * `lapse` seconds pass) for at least `min` seconds, with the heart rate taken from `settle` seconds in to the end.
 * Where the rider's zones are not known, the first rule stands in: within `within` of its own level. Stated general
 * rules, written on the page.
 */
// Three minutes (Todd, 29 Nov 2026, night; four before), with the first two set aside. Ninety seconds was tried with it
// and put back (30 Nov): the heart closes on its level with a time constant of about 45 seconds, so 90 seconds in it
// has covered some 86% of the way and two minutes in some 93%. Over a three-minute effort that leaves the average
// about 8% of the step short from 90 seconds and about 4% short from two minutes: on a 20-beat step, 1.6 beats
// against 0.8. The longer wait is the truer reading, and a minute of heart rate is enough to average.
export const STEADY = { smooth: 30, within: 0.05, min: 180, settle: 120, floor: 50, edge: 0.03, lapse: 30 };
/**
 * The heart rate through the first minutes of each steady stretch (29 Nov 2026): its average in each `step` seconds,
 * for `seconds` from where the stretch begins, so many stretches can be lined up at their start and averaged.
 */
export const STEADY_TRACE = { step: 20, seconds: 480 };

export interface RideDetail {
  /** Seconds in each 10 W step. */
  bins?: number[];
  /** Seconds at each pairing of cadence and power, as [cell, seconds] where cell = powerStep * CAD_N + cadenceStep; only cells with time. */
  cp?: Array<[number, number]>;
  /** The best mean heart rate held for each of CURVE_SECONDS. */
  hrc?: number[];
  /** Hard efforts followed by a minute of easy riding, and the median beats heart rate fell in that minute. */
  hrDrop?: { n: number; drop: number };
  /** Seconds at each pairing of power and heart rate, as [cell, seconds] where cell = powerStep * PH_HR_N + heartStep; only cells with time. */
  ph?: Array<[number, number]>;
  /** The longest unbroken stretch, in seconds, in each power zone, and the zone tops (shares of FTP) it was worked out with. */
  zrun?: number[];
  zt?: number[];
  /** Each steady stretch: [watts held, heart rate once settled, seconds into the ride it began, its length in seconds]. */
  steady?: Array<[number, number, number, number]>;
  /** For each steady stretch, in the same order: its heart rate in each STEADY_TRACE.step seconds from its start (0 where there was none). */
  sth?: number[][];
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

export function rideDetail(time: number[], watts: number[] | undefined, heartrate: number[] | undefined, cadence: number[] | undefined, ftp: number, zoneTops?: number[]): RideDetail {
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
  if (w && hr && w.some((v) => v > 0)) {
    const cells = new Map<number, number>();
    for (let i = 0; i < w.length && i < hr.length; i++) {
      const p = w[i], h = hr[i];
      if (!(p > 0) || !(h >= PH_HR0)) continue;
      const cell = Math.min(PH_PW_N - 1, Math.floor(p / PH_PW)) * PH_HR_N + Math.min(PH_HR_N - 1, Math.floor((h - PH_HR0) / PH_HR_STEP));
      cells.set(cell, (cells.get(cell) ?? 0) + 1);
    }
    if (cells.size) out.ph = [...cells].sort((a, b) => a[0] - b[0]);
  }
  if (w && ftp > 0 && zoneTops?.length && w.some((v) => v > 0)) {
    // The last whole watt in each zone, as the zone table has it (engine/zones, topOf).
    const runs = new Array<number>(zoneTops.length + 1).fill(0), tops = zoneTops.map((t) => Math.floor(t * ftp + 1e-6));
    let sum = 0, cur = -1, len = 0;
    for (let i = 0; i < w.length; i++) {
      sum += w[i] > 0 ? w[i] : 0;
      if (i >= RUN_SMOOTH) sum -= w[i - RUN_SMOOTH] > 0 ? w[i - RUN_SMOOTH] : 0;
      if (i < RUN_SMOOTH - 1) continue;
      const f = Math.round(sum / RUN_SMOOTH);
      let z = tops.findIndex((t) => f <= t); if (z < 0) z = zoneTops.length;
      if (z === cur) len++; else { cur = z; len = RUN_SMOOTH; }
      if (len > runs[z]) runs[z] = len;
    }
    out.zrun = runs; out.zt = zoneTops.map((t) => Math.round(t * 1000) / 1000);
  }
  if (w && hr) { const st = steadyStretches(w, hr, ftp > 0 && zoneTops?.length ? { tops: zoneTops.map((t) => t * ftp), edge: STEADY.edge * ftp } : undefined); if (st.length) { out.steady = st; out.sth = st.map(([, , at, len]) => steadyTrace(hr, at, len)); } }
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

/** Many rides' power against heart rate, added up, as a full grid of PH_PW_N rows of PH_HR_N. */
export function sumPh(list: Array<Array<[number, number]> | undefined>): number[] {
  const out = new Array<number>(PH_PW_N * PH_HR_N).fill(0);
  for (const ph of list) if (ph) for (const [cell, sec] of ph) if (cell >= 0 && cell < out.length) out[cell] += sec;
  return out;
}

/**
 * Power zones against heart-rate zones: seconds in each pairing, from the power-against-heart-rate grid and the tops of
 * each ladder (watts and bpm; the last zone of each is open). Each cell of the grid is placed by its middle.
 */
export function zoneMatrix(grid: number[], powerTops: number[], hrTops: number[]): number[][] {
  const m = Array.from({ length: powerTops.length + 1 }, () => new Array<number>(hrTops.length + 1).fill(0));
  const zone = (v: number, tops: number[]) => { const k = tops.findIndex((t) => v < t); return k < 0 ? tops.length : k; };
  for (let p = 0; p < PH_PW_N; p++) for (let h = 0; h < PH_HR_N; h++) {
    const sec = grid[p * PH_HR_N + h]; if (!sec) continue;
    m[zone((p + 0.5) * PH_PW, powerTops)][zone(PH_HR0 + (h + 0.5) * PH_HR_STEP, hrTops)] += sec;
  }
  return m;
}

/** Mean heart rate while power sat between two figures, from the grid; undefined with under a minute there. */
export function hrAtPower(grid: number[], lo: number, hi: number): number | undefined {
  let sec = 0, sum = 0;
  for (let p = 0; p < PH_PW_N; p++) { const mid = (p + 0.5) * PH_PW; if (mid < lo || mid >= hi) continue; for (let h = 0; h < PH_HR_N; h++) { const x = grid[p * PH_HR_N + h]; sec += x; sum += x * (PH_HR0 + (h + 0.5) * PH_HR_STEP); } }
  return sec >= 60 ? sum / sec : undefined;
}

/** One steady stretch's heart rate from its start, in steps (see STEADY_TRACE); it stops where the stretch does. */
export function steadyTrace(hr: number[], at: number, len: number): number[] {
  const out: number[] = [];
  for (let t = 0; t + STEADY_TRACE.step <= Math.min(len, STEADY_TRACE.seconds); t += STEADY_TRACE.step) {
    let sum = 0, n = 0;
    for (let k = at + t; k < at + t + STEADY_TRACE.step && k < hr.length; k++) if (hr[k] > 0) { sum += hr[k]; n++; }
    out.push(n >= STEADY_TRACE.step / 2 ? Math.round(sum / n) : 0);
  }
  return out;
}

/** The steady stretches of one ride, from its power and heart rate second by second (see STEADY). */
export function steadyStretches(w: number[], hr: number[], zones?: { tops: number[]; edge: number }): Array<[number, number, number, number]> {
  const n = Math.min(w.length, hr.length), out: Array<[number, number, number, number]> = [];
  if (n < STEADY.min) return out;
  // Power averaged over the smoothing window, ending at each second.
  const p = new Array<number>(n).fill(0);
  let sum = 0;
  for (let i = 0; i < n; i++) { sum += w[i] > 0 ? w[i] : 0; if (i >= STEADY.smooth) sum -= w[i - STEADY.smooth] > 0 ? w[i - STEADY.smooth] : 0; p[i] = i >= STEADY.smooth - 1 ? sum / STEADY.smooth : NaN; }
  // With the rider's zones (29 Nov 2026, evening): a stretch lasts while the power stays in the zone it began in, give
  // or take a little at each edge. Within 5% of its own level, the first rule, is what a trainer holds and the road
  // does not: Todd's year of riding gave too few stretches to judge any zone but one.
  const band = (v: number): [number, number] => { const k = zones!.tops.findIndex((t) => v <= t); const lo = k < 0 ? zones!.tops[zones!.tops.length - 1] : k ? zones!.tops[k - 1] : 0, hi = k < 0 ? Infinity : zones!.tops[k]; return [lo - zones!.edge, hi + zones!.edge]; };
  let i = STEADY.smooth - 1;
  while (i < n) {
    if (!(p[i] >= STEADY.floor)) { i++; continue; }
    let j = i, tot = 0;
    if (zones) {
      // A lapse outside the zone of up to `lapse` seconds is let pass (a short rise, a corner); the stretch ends where it was last inside.
      const [lo, hi] = band(p[i]); let k = i, inside = i;
      for (; k < n; k++) { if (!(p[k] >= STEADY.floor)) break; if (p[k] < lo || p[k] > hi) { if (k - inside > STEADY.lapse) break; } else inside = k; }
      j = inside + 1; for (let q = i; q < j; q++) tot += p[q];
    }
    else for (; j < n; j++) { const mean = j > i ? tot / (j - i) : p[i]; if (!(p[j] >= STEADY.floor) || Math.abs(p[j] - mean) > STEADY.within * mean) break; tot += p[j]; }
    const len = j - i;
    if (len >= STEADY.min) {
      let hs = 0, hn = 0, ws = 0;
      for (let k = i + STEADY.settle; k < j; k++) if (hr[k] > 0) { hs += hr[k]; hn++; }
      for (let k = i; k < j; k++) ws += w[k] > 0 ? w[k] : 0;
      // The heart rate must be there for most of the settled part.
      if (hn >= 0.8 * (len - STEADY.settle)) out.push([Math.round(ws / len), Math.round(hs / hn * 10) / 10, i, len]);
    }
    i = j > i ? j : i + 1;
  }
  return out;
}
