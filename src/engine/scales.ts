/**
 * Instrument scales (brief of 5 Dec 2026, section 11). Every dial, tape and bar for power, heart rate, speed and
 * cadence starts at zero. Its top is the rider's own best with room above, rounded up to a tidy number; if the ride goes
 * past the top, the scale steps up at once to the next tidy number above the new reading and stays there for the ride.
 * There are no fixed tops: Todd rode above 600 W on a scale that ended below 400 (5 Dec).
 */
import { THRESHOLDS } from './thresholds';

export type ScaleKind = 'pw' | 'hr' | 'spd' | 'cad';
/** One ride's highest readings: watts (3-second), beats a minute, metres a second, turns a minute. */
export interface RideBests { at: number; pw?: number; hr?: number; spd?: number; cad?: number }

/** How far back the rider's own best is looked for, and how many rides are kept for it. */
export const SCALE_KEEP = { days: 90, rides: 40 } as const;
/**
 * Before a rider has a ride of their own, the top is worked out from what the app knows of them: power from FTP,
 * heart rate from their maximum; speed and cadence from what a strong ride reaches. These are starting points only.
 */
export const SCALE_START = { pwOfFtp: 2.5, hrOfMax: 1, spdMps: 13.4, cad: 120, /** With the FTP or the maximum not known: only where an empty scale ends, as for speed. */ pwNoFtp: 500, hrNoMax: 180 } as const;

/** Round up to a number a scale can carry: watts in fifties (hundreds past a thousand), beats and turns in tens. Speed
 *  is rounded in the rider's own units (5 mph or 5 km/h), so it is passed in already converted. */
export function tidyUp(v: number, kind: ScaleKind): number {
  const step = kind === 'pw' ? (v > 1000 ? 100 : 50) : kind === 'spd' ? 5 : 10;
  return Math.max(step, Math.ceil(v / step) * step);
}

/** The rider's best of a kind across recent rides, or nothing if no ride has one. */
export function bestOf(rides: RideBests[] | undefined, kind: ScaleKind, now = Date.now()): number | undefined {
  const from = now - SCALE_KEEP.days * 86400000;
  let best: number | undefined;
  for (const r of rides ?? []) { const v = r[kind]; if (r.at >= from && v != null && Number.isFinite(v) && (best == null || v > best)) best = v; }
  return best;
}

/** The highest readings of the ride now under way. Reset when a ride starts; fed every second. */
const ride: Partial<Record<ScaleKind, number>> = {};
export function resetRideScale(): void { for (const k of Object.keys(ride) as ScaleKind[]) delete ride[k]; }
export function noteRide(kind: ScaleKind, v: number | undefined): void { if (v != null && Number.isFinite(v) && v > 0 && (ride[kind] == null || v > ride[kind]!)) ride[kind] = v; }
export function rideHigh(kind: ScaleKind): number | undefined { return ride[kind]; }

/**
 * The top of a scale, in the units the rider reads it in. `toShown` converts from the stored units (only speed needs
 * it). `now` is the reading on screen, so a needle is never past the end even between seconds.
 */
export function scaleTop(kind: ScaleKind, opts: { rides?: RideBests[]; ftp: number; maxHr: number; toShown?: (v: number) => number; now?: number }): number {
  const shown = opts.toShown ?? ((v: number) => v);
  const start = kind === 'pw' ? (opts.ftp > 0 ? opts.ftp * SCALE_START.pwOfFtp : SCALE_START.pwNoFtp) : kind === 'hr' ? (opts.maxHr > 0 ? opts.maxHr * SCALE_START.hrOfMax : SCALE_START.hrNoMax) : kind === 'spd' ? SCALE_START.spdMps : SCALE_START.cad;
  // Heart rate's top is the rider's maximum; the other three, the best of recent rides.
  const best = kind === 'hr' ? Math.max(opts.maxHr || 0, bestOf(opts.rides, 'hr') ?? 0) || start : bestOf(opts.rides, kind) ?? start;
  const top = tidyUp(shown(best) * (1 + THRESHOLDS.scaleRoomAbove), kind);
  // Past the top on this ride: the next tidy number above the highest reading, kept for the rest of the ride.
  const high = Math.max(rideHigh(kind) != null ? shown(rideHigh(kind)!) : 0, opts.now ?? 0);
  return high >= top ? tidyAbove(high, kind) : top;
}
/** The first tidy number strictly above a reading. */
export const tidyAbove = (v: number, kind: ScaleKind): number => tidyUp(Math.floor(v) + 1, kind);

/** Keep one ride's highest readings, newest first, within the number of rides kept. */
export function keepRideBests(rides: RideBests[] | undefined, b: RideBests): RideBests[] {
  const from = b.at - SCALE_KEEP.days * 86400000;
  return [b, ...(rides ?? []).filter((r) => r.at >= from)].slice(0, SCALE_KEEP.rides);
}
