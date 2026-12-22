/**
 * The one calculation of a ride's power figures (Build 1, Stage 0, 21 Dec 2026), used by Antogo and by Antogo Cockpit.
 * This file is the same in both apps: change it in Antogo and copy it to Cockpit's src/cycling (scripts/drift.mjs
 * there checks). It has no imports and touches nothing outside itself.
 *
 * Two families come from the same second-by-second power:
 *  - Weighted power: the 30-second rolling average, to the fourth power, averaged, fourth root.
 *  - Effective Power: power followed with a 60-second exponential delay, squared, averaged, square root.
 *
 * The rules, the same for a whole ride, a lap, a workout step or a chosen part:
 *  - The delay starts at the first power reading, never at zero. Laps, steps and parts take the running delay and the
 *    running 30-second window from the ride; neither ever starts again.
 *  - Stopped time is left out: the seconds strictly between the timer stopping and starting again count for nothing.
 *    Across a stop the window and the delay stay as they were.
 *  - Coasting while moving is zero power, and counts.
 *  - Power missing for up to 5 seconds (from one reading to the next) is bridged by holding the last reading. Missing
 *    for longer, it is treated as a stop.
 *  - A device that writes a record only now and then is not a gap in the riding: where the file records its timer and
 *    shows no stop between one record and the next, the last power is held for up to 60 seconds. Records that are
 *    there but carry no power are a lost reading, and keep the 5-second rule.
 *  - The first 29 seconds of a ride have no full 30-second window, so they add nothing to the fourth-power average.
 *  - With fewer than 30 seconds counted, Weighted power is the average power.
 */

export const WINDOW_S = 30;
export const DELAY_S = 60;
/** Longest time from one power reading to the next that is still bridged, seconds. */
export const BRIDGE_S = 5;
/** The same between two records with none between them, where the file records its timer and shows no stop, seconds. */
export const HOLD_S = 60;

const FOLLOW = 1 - Math.exp(-1 / DELAY_S);

/** What a stretch of riding adds up to. Sums and counts only, so stretches can be joined and taken apart again. */
export interface PowerSums {
  /** Seconds counted, and the watts added up over them. */
  n: number; sum: number;
  /** Seconds with a full 30-second window, and the fourth powers of its average added up. */
  qN: number; q4: number;
  /** The squares of the delayed power added up, over `n` seconds. */
  e2: number;
}
export const noPower = (): PowerSums => ({ n: 0, sum: 0, qN: 0, q4: 0, e2: 0 });
/** Two stretches as one (undoing a lap). */
export const joinPower = (a: PowerSums, b: PowerSums): PowerSums => ({ n: a.n + b.n, sum: a.sum + b.sum, qN: a.qN + b.qN, q4: a.q4 + b.q4, e2: a.e2 + b.e2 });
/** A stretch with a part of it taken away again. */
export const takePower = (whole: PowerSums, part: PowerSums): PowerSums => ({ n: whole.n - part.n, sum: whole.sum - part.sum, qN: whole.qN - part.qN, q4: whole.q4 - part.q4, e2: whole.e2 - part.e2 });

export const averagePower = (s: PowerSums): number | undefined => (s.n > 0 ? s.sum / s.n : undefined);
export const weightedPower = (s: PowerSums): number | undefined => (s.n < WINDOW_S || s.qN <= 0 ? averagePower(s) : Math.max(0, s.q4 / s.qN) ** 0.25);
export const effectivePower = (s: PowerSums): number | undefined => (s.n > 0 ? Math.sqrt(Math.max(0, s.e2 / s.n)) : undefined);

/** Either family's intensity: its power as a share of FTP. */
export const intensityOf = (power: number | undefined, ftp: number): number | undefined => (power != null && ftp > 0 ? power / ftp : undefined);
/**
 * Either family's load: moving seconds × intensity² ÷ 36, so an hour at FTP is 100. The power is taken to the whole
 * watt, as it is shown and kept, so the same ride has the same load wherever it is worked out.
 */
export const loadOf = (movingSeconds: number, power: number | undefined, ftp: number): number | undefined =>
  (power != null && ftp > 0 && movingSeconds > 0 ? (movingSeconds * (Math.round(power) / ftp) ** 2) / 36 : undefined);

/** What one reading added: the sums, and how many seconds before it were bridged. */
export interface Added { sums: PowerSums; bridged: number }

/** The running calculation, told of one second at a time: a ride as it is ridden, or a recording read through. */
export class PowerRun {
  private window: number[] = [];
  private at = 0;
  private delayed?: number;
  private lastT?: number;
  private lastW = 0;
  private stopped = false;

  /**
   * A second ridden, with its power. `t` is the second it belongs to (whole seconds, rising). A second with no power
   * reading is simply not told. `hold` is the longest time since the last reading that is still bridged. Returns what
   * it added, or nothing when the second was already counted.
   */
  second(t: number, watts: number, hold = BRIDGE_S): Added | undefined {
    if (!isFinite(watts) || (this.lastT != null && t <= this.lastT)) return undefined;
    const gap = this.lastT == null ? 1 : t - this.lastT;
    const bridged = !this.stopped && gap > 1 && gap <= hold ? gap - 1 : 0;
    const sums = noPower();
    for (let k = 0; k < bridged; k++) this.count(this.lastW, sums);
    this.lastT = t;
    this.lastW = Math.max(0, watts);
    this.stopped = false;
    this.count(this.lastW, sums);
    return { sums, bridged };
  }
  /** The timer stopped: whatever time passes before the next second told is left out, however short. */
  stop(): void { this.stopped = true; }

  private count(w: number, into: PowerSums): void {
    if (this.window.length < WINDOW_S) this.window.push(w);
    else { this.window[this.at] = w; this.at = (this.at + 1) % WINDOW_S; }
    this.delayed = this.delayed == null ? w : this.delayed + (w - this.delayed) * FOLLOW;
    into.n++;
    into.sum += w;
    into.e2 += this.delayed ** 2;
    if (this.window.length === WINDOW_S) {
      let sum = 0;
      for (let i = 0; i < WINDOW_S; i++) sum += this.window[i];
      into.qN++;
      into.q4 += (sum / WINDOW_S) ** 4;
    }
  }
}

export type Stops = Array<[number, number]>;
/** Whether a second is strictly inside a stop. The seconds the timer stopped and started at were ridden. */
export const insideStop = (t: number, stops: Stops | undefined): boolean => !!stops?.some(([a, b]) => t > a && t < b);

export interface PowerRecording {
  /** Seconds, rising. */
  time: number[];
  /** Watts at each time; missing (null, undefined or NaN) where there was no reading. */
  watts: Array<number | null | undefined>;
  /** When the timer was stopped and started again, in the same seconds. Left out when the file does not record its timer; empty when it does and shows no stop. */
  stops?: Stops;
}
export interface RidePower {
  ride: PowerSums;
  /** One for each part asked for. */
  parts: PowerSums[];
  /** Power on a one-second grid from the first time in the recording: empty where a second did not count. */
  seconds: Array<number | undefined>;
}

/**
 * A whole recording, and any parts of it (from and to, both included). Read through the same running calculation a
 * live ride uses. A bridged second belongs to the part in which the power came back.
 */
export function ridePower(rec: PowerRecording, parts: Array<{ from: number; to: number }> = []): RidePower {
  const { time, watts } = rec;
  const stops = [...(rec.stops ?? [])].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const t0 = time.length ? Math.round(time[0]) : 0;
  const out: RidePower = { ride: noPower(), parts: parts.map(noPower), seconds: time.length ? new Array(Math.max(0, Math.round(time[time.length - 1]) - t0) + 1).fill(undefined) : [] };
  const run = new PowerRun();
  let s = 0, lastW = 0;
  // The second of the record before this one, and of the last reading counted: the same when no record lies between.
  let before: number | undefined, here: number | undefined, counted: number | undefined;
  for (let i = 0; i < time.length; i++) {
    const w = watts[i], t = Math.round(time[i]);
    if (t !== here) { before = here; here = t; }
    if (w == null || !isFinite(w)) continue;
    // Two readings in the same second: the later one is the second's.
    const n = watts[i + 1];
    if (i + 1 < time.length && Math.round(time[i + 1]) === t && n != null && isFinite(n)) continue;
    // Every stop that began before this second has stopped the timer since the last one counted.
    while (s < stops.length && stops[s][1] <= t) { run.stop(); s++; }
    if (s < stops.length && stops[s][0] < t) { run.stop(); continue; }
    const got = run.second(t, w, rec.stops && counted === before ? HOLD_S : BRIDGE_S);
    if (!got) continue;
    counted = t;
    add(out.ride, got.sums);
    for (let k = 0; k < parts.length; k++) if (time[i] >= parts[k].from && time[i] <= parts[k].to) add(out.parts[k], got.sums);
    for (let k = 1; k <= got.bridged; k++) out.seconds[t - t0 - k] = lastW;
    out.seconds[t - t0] = lastW = Math.max(0, w);
  }
  return out;
}
/** Add one stretch's sums into another, in place. */
export function add(into: PowerSums, more: PowerSums): void {
  into.n += more.n; into.sum += more.sum; into.qN += more.qN; into.q4 += more.q4; into.e2 += more.e2;
}

/** A plain run of one-second readings, with no stops or gaps. */
export const powerOfSeconds = (watts: number[]): PowerSums => ridePower({ time: watts.map((_, i) => i), watts }).ride;
