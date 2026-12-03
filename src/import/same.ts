import type { Ride } from '../engine/types';

export type Same = Pick<Ride, 'sport' | 'startTime' | 'seconds' | 'elapsedSeconds'> & Partial<Pick<Ride, 'startUtc' | 'startFromFile' | 'distanceM' | 'movingSeconds'>>;
/**
 * The duplicate rule: the same kind, starting within 2 minutes, lasting within 10% of each other. The start is compared
 * as a moment in time where both say it. Where one gives only a clock time (an older activity, or a file that names no
 * time zone, read on a device in another zone than the ride), the clocks may differ by a whole time-zone step; then the
 * two are the same only if they also last the same (within 1%) and went as far (within 1%).
 */
export function sameActivity(a: Same, b: Same): boolean {
  // Lasting the same, like with like: start to finish against start to finish, or time moving against time moving. One
  // copy may carry only its moving time and the other both (22 Nov 2026: on a real history, moving time set against
  // start-to-finish time on rides with long stops left second copies), so any like pair that agrees will do.
  const pairs: Array<[number | undefined, number | undefined]> = [[a.elapsedSeconds, b.elapsedSeconds], [a.movingSeconds, b.movingSeconds], [a.seconds, b.seconds], [a.seconds, b.movingSeconds], [a.movingSeconds, b.seconds]];
  const within = (f: number) => pairs.some(([x, y]) => !!x && !!y && Math.abs(x - y) <= Math.max(x, y) * f);
  const da = a.elapsedSeconds || a.seconds, dbb = b.elapsedSeconds || b.seconds;
  if (a.startUtc && b.startUtc) {
    const d = Math.abs(Date.parse(a.startUtc) - Date.parse(b.startUtc));
    // Two files that begin at the very same moment are the same recording, whatever kind each copy is now called and
    // however each counts its length.
    if (d <= 5_000 && (within(0.1) || (a.startFromFile && b.startFromFile))) return true;
    if (a.sport === b.sport && d <= 120_000 && within(0.1)) return true;
    // Both read from the activities' own files: they are different moments, and that settles it. A start from anywhere
    // else is only a hint (22 Nov 2026: trusting one that was off left second copies on a real history), so the clocks decide.
    if (a.startFromFile && b.startFromFile) return false;
  }
  if (a.sport !== b.sport) return false;
  const ta = Date.parse(a.startTime), tb = Date.parse(b.startTime);
  if (!isFinite(ta) || !isFinite(tb)) return false;
  const diff = Math.abs(ta - tb);
  if (diff <= 120_000) return within(0.1);
  // A whole time-zone step apart (zones are quarter-hours), up to 14 hours.
  const step = 900_000, off = Math.abs(diff - Math.round(diff / step) * step);
  if (diff > 14 * 3600_000 + 60_000 || off > 60_000 || !within(0.01)) return false;
  if (a.distanceM && b.distanceM) return Math.abs(a.distanceM - b.distanceM) <= Math.max(a.distanceM, b.distanceM) * 0.01;
  return !a.distanceM && !b.distanceM && Math.abs(da - dbb) <= 2;
}
