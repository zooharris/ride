/**
 * The battery saver on the ride screen (brief of 9 Dec): the rider's own choice, never the battery's. With it on, the
 * screen dims after a while without a touch and the map is moved less often; the rider's look, 3D included, is kept
 * exactly as chosen. With it off, nothing changes, whatever the battery.
 */
import type { Settings } from '../settings';
import { THRESHOLDS } from './thresholds';

/** Whether the rider has the battery saver on. */
export const saverOn = (s: Pick<Settings, 'saver'>): boolean => s.saver === 'on';

/** What the ride screen draws with: the rider's own settings (never another look), when to dim (seconds without a
 *  touch; 0 never) and whether the map is moved less often. */
export function rideScreen(s: Settings): { settings: Settings; dimAfterS: number; slowMap: boolean } {
  const on = saverOn(s);
  return { settings: s, dimAfterS: on ? THRESHOLDS.saverDimAfterS : 0, slowMap: on };
}

/** What on the ride screen needs the rider's eyes: a car behind, the alerts in the strip (by key), a turn being called. */
export interface EyesNeeded { carBehind: boolean; alerts: string[]; turnCalled: boolean }

/** With the battery saver on, whether the dimmed screen brightens now, exactly as at a touch: when a car comes up behind,
 *  a new alert appears or a turn starts being called. Only a change brightens it, never a reading that merely updates. */
export function wakeScreen(before: EyesNeeded | undefined, now: EyesNeeded): boolean {
  if (!before) return false;
  return (now.carBehind && !before.carBehind) || (now.turnCalled && !before.turnCalled) || now.alerts.some((k) => !before.alerts.includes(k));
}
