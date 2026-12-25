import type { Workout } from './types';
import { rideVersion, type Where } from './ranges';
import { stcDemand, type Stc } from './stc';
import { ADDED_FOR_STC } from '../library/batch3';
import { NOT_PROPOSED } from '../library/batch4';

/**
 * Which rides the app proposes to a rider whose STC has been measured (Build 2, Stage C, 24 Dec 2026; the owner's
 * decision of 23 Dec): none that would use more than three quarters of it. Every ride stays the same for every rider;
 * nothing is sized, and a ride that uses more of the STC is not preferred to one that uses less. It holds where the app
 * proposes a ride: a plan being built, the re-check, the Replace list, the coach, the day judge. It never takes a ride
 * off a calendar, and a rider without a measured STC is chosen for exactly as before.
 */
export const PLAN_STC_MOST = 0.75;

/** A rider as the rule reads them: the FTP in use and the STC measured. */
export interface RiderStc { ftp: number; stc: Stc }

const kept = new Map<string, number | undefined>();
/**
 * The highest share of the rider's STC a ride would draw down, to the whole percent its page shows, at the middle of its
 * ranges: in the version its day is ridden in, the road's on a day outdoors, and in the trainer's where no day is known
 * (24 Dec 2026; until then the rule read the trainer's for every day, while a day outdoors showed the road's). Undefined where a page shows none (a test, a ride without power).
 */
export function shownShare(w: Workout, r: RiderStc, where: Where = 'trainer'): number | undefined {
  if (w.kind !== 'ride' || w.family === 'test' || !w.bases.includes('power')) return undefined;
  const steps = w.source === 'library' && !w.libraryId ? w.id : `${w.id}:${JSON.stringify(w.blocks)}`;
  const key = `${where}:${r.ftp}:${r.stc.joules}:${r.stc.fast}:${steps}`;
  if (!kept.has(key)) {
    if (kept.size > 4000) kept.clear();
    const d = stcDemand(rideVersion(w, where, r.ftp).blocks, r.ftp, r.stc);
    kept.set(key, d && Math.round(d.peak * 100) / 100);
  }
  return kept.get(key);
}
export const withinStc = (w: Workout, r: RiderStc, where?: Where): boolean => (shownShare(w, r, where) ?? 0) <= PLAN_STC_MOST;

/** Whether a ride is one the app proposes to anyone (library/batch4, PROPOSE_BATCH4). A rider's own workout, or their edited copy of any ride, always is. */
export const isProposed = (w: Workout): boolean => w.source === 'mine' || !NOT_PROPOSED.has(w.libraryId ?? w.id);

/**
 * Whether the app may propose a ride at all. The rides added with this rule are for riders whose STC is known, so that
 * nobody else's plan moves because the Library grew. Those of batch 4 are proposed to nobody until the owner turns them on.
 */
export const mayPropose = (w: Workout, r?: RiderStc, where?: Where): boolean => isProposed(w) && (r ? withinStc(w, r, where) : !ADDED_FOR_STC.has(w.libraryId ?? w.id));

/** The ride of a list that uses the least of the rider's STC; the first of them, where several do. */
export const leastDemand = (list: Workout[], r: RiderStc, where?: Where): Workout =>
  list.reduce((a, b) => ((shownShare(b, r, where) ?? 0) < (shownShare(a, r, where) ?? 0) ? b : a));

/**
 * The rides of a list the app may choose from for a need. Where every ride that meets the need is above the limit, the
 * one that uses the least; `keep` are the rides already on the calendar, which the rule never takes away.
 */
export function proposable(list: Workout[], r: RiderStc | undefined, meets: (w: Workout) => boolean = () => true, keep?: (w: Workout) => boolean, where?: Where): Workout[] {
  if (!r) return list;
  const ok = list.filter((w) => keep?.(w) || withinStc(w, r, where));
  if (ok.some(meets)) return ok;
  const last = list.filter(meets);
  return last.length ? [leastDemand(last, r, where)] : ok;
}
