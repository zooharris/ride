import { addDays } from './load';
import type { Wellness } from './types';

/**
 * A morning reading that used to arrive and has stopped, while the rider's other readings still arrive
 * (1 Dec 2026). One rider's heart rate asleep went quiet for five weeks when its source was disconnected from the
 * service the readings pass through, and nothing said so: the chart simply ended.
 *
 * The rule is the rider's own record, never a fixed list of devices: a reading counts as one that "used to arrive"
 * when it was there on most of the thirty days up to its last; it has "stopped" when a week has passed without it;
 * and it is worth saying only while other readings keep coming, so the watch is plainly still sending.
 */
export const STOPPED = { window: 30, usedToArrive: 21, quietDays: 7, othersInWeek: 4, forgetAfter: 120 } as const;

/** The readings a device sends each day or night, with the words the app uses for each. */
const DAILY: Array<[keyof Wellness, string]> = [
  ['hrv', 'heart-rate variability'], ['restingHr', 'resting heart rate'], ['sleepSeconds', 'sleep'], ['sleepScore', 'sleep score'],
  ['avgSleepingHr', 'heart rate asleep'], ['respiration', 'breathing rate overnight'], ['spO2', 'blood oxygen'],
  ['deviceReadiness', 'your device’s readiness score'], ['steps', 'steps'], ['hrvSdnn', 'heart-rate variability (SDNN)'],
];

export interface StoppedReading { field: string; name: string; last: string; days: number }

export function stoppedReadings(wellness: Wellness[], today: string): StoppedReading[] {
  const has = new Map<string, Set<string>>();
  for (const [f] of DAILY) has.set(f, new Set());
  for (const w of wellness) for (const [f] of DAILY) if (w[f] != null && w.date <= today) has.get(f)!.add(w.date);
  const weekAgo = addDays(today, -(STOPPED.quietDays - 1));
  const arriving = (f: string) => { let n = 0; for (const d of has.get(f)!) if (d >= weekAgo) n++; return n >= STOPPED.othersInWeek; };
  const out: StoppedReading[] = [];
  for (const [f, name] of DAILY) {
    const days = [...has.get(f)!].sort();
    const last = days[days.length - 1];
    if (!last) continue;
    const quiet = Math.round((Date.parse(today) - Date.parse(last)) / 864e5);
    if (quiet < STOPPED.quietDays || quiet > STOPPED.forgetAfter) continue;
    const from = addDays(last, -(STOPPED.window - 1));
    if (days.filter((d) => d >= from).length < STOPPED.usedToArrive) continue;
    if (!DAILY.some(([g]) => g !== f && arriving(g))) continue;
    out.push({ field: f, name, last, days: quiet });
  }
  return out;
}
