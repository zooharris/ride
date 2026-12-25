import type { Ride } from '../engine/types';
import { estimatedRideTss, powerTss, rideTss } from '../engine/load';

/**
 * Figures filled into an activity from the same workout in Apple Health (24 Dec 2026). An activity that came without an
 * average heart rate or its calories takes them from there, and `healthFill` on it says which and what they were, so
 * that they can be left out again: for a coach the rider has not shared Apple Health with (coach/gate), and when the
 * rider removes what was read from Apple Health. Until then they lost their origin on the way in.
 */
export function withoutFill(r: Ride): Ride {
  const f = r.healthFill;
  if (!f) return r;
  const out: Ride = { ...r };
  delete out.healthFill;
  if (f.calories != null && r.calories === f.calories) delete out.calories;
  if (f.averageHr != null && r.averageHr === f.averageHr) {
    delete out.averageHr;
    delete out.lthrAtRide;
    // A load worked out from that heart rate goes with it: what the activity counts without one takes its place.
    if (r.tssBasis === 'heart-rate' || r.tssBasis === 'waiting') {
      const l = loadWithoutHr(r);
      if (r.uncountedTss != null) out.uncountedTss = l.tss; else out.tss = l.tss;
      out.tssBasis = l.basis;
      delete out.effectiveLoad;
      if (l.effective != null && r.uncountedTss == null) out.effectiveLoad = l.effective;
    }
  }
  return out;
}

/** An activity's load with no heart rate, by the same rules as sync/syncService's scoreActivity. */
function loadWithoutHr(r: Ride): { tss: number; basis: Ride['tssBasis']; effective?: number } {
  if (r.sport === 'ride' && r.normalizedPower && r.ftpAtRide) return { tss: rideTss({ ...r, averageHr: undefined }, r.ftpAtRide, 0), basis: 'power', ...(r.effectivePower ? { effective: powerTss(r.seconds, r.effectivePower, r.ftpAtRide) } : {}) };
  if (r.icuLoad && (r.sport !== 'strength' || r.type === 'WeightTraining')) return { tss: r.icuLoad, basis: 'intervals' };
  if (r.sport === 'ride') return { tss: estimatedRideTss(r.seconds), basis: 'estimate', effective: estimatedRideTss(r.seconds, 'effective') };
  const perHour = r.sport === 'walk' ? 38 : r.sport === 'run' ? 55 : r.sport === 'strength' ? 32 : 8;
  return { tss: Math.round((r.seconds / 3600) * perHour), basis: 'estimate' };
}

/**
 * An activity that was filled before this was recorded: matched to an Apple Health workout on this device, with an
 * average heart rate and nothing else a recording of heart rate gives (no highest, no time in zones).
 */
export const looksFilled = (r: Ride): boolean => !r.health && !r.healthFill && r.averageHr != null && r.maxHr == null && !r.hrZoneSeconds?.length && !r.ownNumbers;
