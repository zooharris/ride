/**
 * The Auto look: Daylight from sunrise to sunset, however grey the sky, and Antogo Night after dark.
 * Sunrise and sunset come from where the rider is; with no position yet, the hours below stand in.
 */
import { sunTimes } from './sun';

export const AUTO_LOOK = {
  /** Without a position: Daylight from this hour of the morning to this hour of the evening. */
  fallbackDayFrom: 7, fallbackDayTo: 17,
  /** How often the look is checked, in milliseconds. */
  checkEveryMs: 60000,
} as const;

export function autoLookFor(now: Date, lat?: number, lon?: number): 'day' | 'night' {
  const sun = lat != null && lon != null ? sunTimes(lat, lon, now) : undefined;
  if (sun) return now >= sun.rise && now < sun.set ? 'day' : 'night';
  const h = now.getHours();
  return h >= AUTO_LOOK.fallbackDayFrom && h < AUTO_LOOK.fallbackDayTo ? 'day' : 'night';
}
