/**
 * Weight and power to weight, reimagined (28 Nov 2026): which of the two moved your watts per kilo, and what a
 * different weight is worth on a climb. Both are arithmetic and physics on the rider's own figures; nothing is drawn
 * from other riders.
 */

/**
 * A change in watts per kilo split into the part that came from FTP and the part that came from weight. The split is
 * exact: the two parts add up to the change. (Each part is the change's share by the logarithm of how far that
 * figure moved, the usual way of dividing a ratio's change between its top and its bottom.)
 */
export function wkgSplit(ftp0: number, kg0: number, ftp1: number, kg1: number): { change: number; fromFtp: number; fromWeight: number } | undefined {
  if (!(ftp0 > 0 && kg0 > 0 && ftp1 > 0 && kg1 > 0)) return undefined;
  const a = ftp0 / kg0, b = ftp1 / kg1, change = b - a;
  if (Math.abs(change) < 1e-9) {
    // No net change: the two moved in step, each by the same amount in opposite directions.
    const part = a * Math.log(ftp1 / ftp0);
    return { change: 0, fromFtp: part, fromWeight: -part };
  }
  const mean = change / Math.log(b / a);
  return { change, fromFtp: mean * Math.log(ftp1 / ftp0), fromWeight: mean * Math.log(kg0 / kg1) };
}

/** What the climb sum assumes, written out on the page beside the answer. */
export const CLIMB = { bikeKg: 9, rolling: 0.005, dragArea: 0.35, air: 1.225, drivetrain: 0.97, gravity: 9.81 };

/**
 * Seconds to ride a steady climb at a steady power: the speed at which the power reaching the wheel equals what
 * gravity, rolling and the air take, found by halving. Undefined for a power or a climb that makes no sense.
 */
export function climbSeconds(watts: number, riderKg: number, km: number, gradePct: number): number | undefined {
  if (!(watts > 0 && riderKg > 0 && km > 0 && gradePct >= 0)) return undefined;
  const m = riderKg + CLIMB.bikeKg, slope = Math.atan(gradePct / 100), wheel = watts * CLIMB.drivetrain;
  const need = (v: number) => m * CLIMB.gravity * (Math.sin(slope) + CLIMB.rolling * Math.cos(slope)) * v + 0.5 * CLIMB.air * CLIMB.dragArea * v * v * v;
  let lo = 0, hi = 30;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (need(mid) > wheel) hi = mid; else lo = mid; }
  const v = (lo + hi) / 2;
  return v > 0.1 ? (km * 1000) / v : undefined;
}

/** The newest value on or before a day, no older than `maxDays`; undefined when there is none. */
export function carried(by: Map<string, number>, day: string, maxDays: number, addDays: (d: string, n: number) => string): number | undefined {
  for (let k = 0; k <= maxDays; k++) { const v = by.get(addDays(day, -k)); if (v != null) return v; }
  return undefined;
}
