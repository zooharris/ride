/**
 * The rider's own numbers when they are not known (24 Dec 2026, Antogo's rule: engine/known). A number the rider has not
 * given is 0 in Settings, never a figure that stands in for it. Whatever rests on it shows a dash, or says "not known yet".
 */
import type { Basis, Profile, Workout } from '../cycling/engine/types';
import { NOT_KNOWN } from '../cycling/engine/known';
import { targetBand, type TimelineStep } from '../cycling/player/timeline';
import type { Live } from './recorder';

export interface RiderNumbers { ftp: number; maxHr: number; lthr: number; weightKg: number }

/** "251 W", "187 bpm", or "not known yet". */
export const numberWords = (v: number, unit: string, digits = 0): string => (v > 0 ? `${v.toFixed(digits)} ${unit}` : NOT_KNOWN);

/** What a step says in place of its target when the number the target rests on is not known. The watch says "ride by feel". */
export const BY_FEEL = 'by feel';
/** A step's target, as Antogo works it out; with the FTP (by power) or the threshold heart rate (by heart rate) not known, none. */
export function bandFor(s: TimelineStep, basis: Basis, profile: Profile, scale = 1): { low: number; high: number; mid: number; text: string } {
  if (!s.step.allOut && !s.step.letGo && !((basis === 'power' ? profile.ftp : profile.lthr) > 0)) return { low: 0, high: 0, mid: 0, text: BY_FEEL };
  return targetBand(s, basis, profile, basis === 'power' ? scale : 1);
}

/** What a ride is followed by, on its card: its power or heart rate, or neither while the number its targets rest on is not known (the Ramp Test's watts are its own). */
export const basisWords = (basis: Basis, n: Pick<RiderNumbers, 'ftp' | 'lthr'>, w?: Pick<Workout, 'test'>): string => ((basis === 'power' ? n.ftp : n.lthr) > 0 || (basis === 'power' && w?.test === 'ramp') ? `by ${basis === 'power' ? 'power' : 'heart rate'}` : BY_FEEL);

/** An example ride's numbers, for the readings in a page's preview while the rider's own are not known. Never saved or used on a ride. */
export const EXAMPLE = { ftp: 264, maxHr: 181 } as const;
/** Example readings as this rider would see them: what rests on a number not known is empty, as it is on a ride. */
export function onlyKnownReadings<T extends Partial<Live>>(l: T, n: RiderNumbers): T {
  const out = { ...l };
  if (!(n.ftp > 0)) for (const k of ['intensity', 'pctFtp', 'pZone', 'load', 'eIntensity', 'eLoad', 'lapIntensity', 'lapLoad', 'lapEIntensity', 'lapELoad'] as const) out[k] = undefined;
  if (!(n.maxHr > 0)) out.hrPct = undefined;
  if (!(n.lthr > 0)) out.hrZone = undefined;
  if (!(n.weightKg > 0)) out.wkg = undefined;
  return out;
}
