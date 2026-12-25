import { addDays } from './load';
import { RISE } from './ftpCheck';
import { lastVerified, stcOn, stcSorted, type StcHistory } from './stc';
import type { ThresholdEntry } from './thresholdHistory';

/**
 * What Today says to a rider whose FTP an STC test has verified (Build 1, Stage 3). Riding can raise a verified FTP and
 * an STC, never lower them, and only with the rider's yes; and after about ten weeks the test is suggested again.
 * Nothing here compares a ride-based figure with a measured one: the figure the rides show is compared with itself as it
 * stood on the day of the test. Pure.
 */

/** A verified FTP is ten weeks old: the test is suggested again. */
export const RETEST_DAYS = 70;
/** "Not now" is left alone for this long. */
export const RETEST_QUIET_DAYS = 28;
/** An effort showing more than this many times the STC is more likely a power reading gone wrong than a rider. */
export const STC_MOST = 1.5;

export interface StcCheckState { keptRise?: number; keptStc?: number; retestNotNowAt?: string }
export interface StcRide { id: string; date: string; name: string; joules: number }
export type StcCheck =
  | { kind: 'ftp'; to: number; verified: number; tested: string }
  | { kind: 'stc'; to: number; now: number; ride: StcRide }
  | { kind: 'retest'; tested: string; weeks: number };

/** Whether the FTP in force is the verified one, or that one raised by the rider's rides. */
export const verifiedInUse = (h: StcHistory | undefined, now: ThresholdEntry | undefined): boolean =>
  !!lastVerified(h) && (now?.source === 'stc' || (now?.source === 'rides' && now.from >= lastVerified(h)!.tested));

export function stcCheck(o: {
  history: StcHistory | undefined; ftpEntry: ThresholdEntry | undefined; ftp: number;
  /** The FTP the rider's rides show now, the tests' own days left out. */
  rideFtp?: number;
  /** The rides since the test, with the most work above FTP each held in one effort. */
  rides: StcRide[];
  /** The latest day an STC test was ridden, used or not. */
  lastStcTest?: string;
  state: StcCheckState; today: string;
}): StcCheck | undefined {
  const v = lastVerified(o.history), stc = stcOn(o.history, o.today);
  if (!v || !stc) return undefined;
  if (verifiedInUse(o.history, o.ftpEntry)) {
    if (v.rideFtp && o.rideFtp && o.rideFtp >= v.rideFtp * RISE) {
      const to = Math.round(v.ftp * (o.rideFtp / v.rideFtp));
      if (to >= o.ftp * RISE && !(o.state.keptRise && to < o.state.keptRise * RISE)) return { kind: 'ftp', to, verified: v.ftp, tested: v.tested };
    }
    const most = o.rides.filter((r) => r.date > stc.tested && r.joules >= stc.value * RISE && r.joules <= stc.value * STC_MOST).sort((a, b) => b.joules - a.joules)[0];
    if (most && !(o.state.keptStc && most.joules < o.state.keptStc * RISE)) return { kind: 'stc', to: most.joules, now: stc.value, ride: most };
  }
  const since = [v.tested, o.lastStcTest ?? ''].sort().pop()!;
  if (since <= addDays(o.today, -RETEST_DAYS) && !(o.state.retestNotNowAt && o.state.retestNotNowAt > addDays(o.today, -RETEST_QUIET_DAYS))) {
    return { kind: 'retest', tested: v.tested, weeks: Math.round((Date.parse(`${o.today}T12:00:00Z`) - Date.parse(`${v.tested}T12:00:00Z`)) / 6048e5) };
  }
  return undefined;
}

/** Every STC the rider has had, newest first: for the history list. */
export const stcNewest = (h: StcHistory | undefined) => stcSorted(h).reverse();
