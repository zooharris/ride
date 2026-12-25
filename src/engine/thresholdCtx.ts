import type { ActivityEdit, Profile, Ride } from './types';
import { footLthr } from './zones';
import { onlyKnown } from './known';
import { STC_HISTORY, stcOf, stcOn, type Stc, type StcHistory } from './stc';
import { ftpFor, lthrFor, type FtpScoring, type ThresholdHistory, type Used } from './thresholdHistory';

/**
 * What every activity's scoring reads (22 Nov 2026): Antogo's FTP history, its threshold heart-rate histories, the
 * rider's choice of which FTP scores rides, and their corrections to single activities. Held here once, read without
 * waiting, and read again from storage whenever any of it changes (data/thresholds).
 */
export const FTP_HISTORY = 'ftpHistory';
export const LTHR_HISTORY = 'lthrHistory';
export const FOOT_LTHR_HISTORY = 'footLthrHistory';
export const HISTORY_KEYS = [FTP_HISTORY, LTHR_HISTORY, FOOT_LTHR_HISTORY] as const;
export type HistoryKey = typeof HISTORY_KEYS[number];
/** The setting: 'antogo' (the default) or 'device'. */
export const FTP_SCORING = 'ftpScoring';

export interface ThresholdCtx {
  ftp?: ThresholdHistory;
  lthr?: ThresholdHistory;
  footLthr?: ThresholdHistory;
  /** The rider's STC history (engine/stc): what a ride's Peak STC use is measured against. */
  stc?: StcHistory;
  scoring: FtpScoring;
  edits: Map<string, ActivityEdit>;
}

let ctx: ThresholdCtx | undefined;
export function setThresholdCtx(c: ThresholdCtx | undefined): void { ctx = c; }
export function getThresholdCtx(): ThresholdCtx | undefined { return ctx; }

export { STC_HISTORY };
/**
 * The STC in force on a ride's day. A ride from before the first STC test has none: what the rider had then was never
 * measured.
 */
export function stcForRide(r: Pick<Ride, 'date' | 'sport'>, c: ThresholdCtx | undefined = ctx): Stc | undefined {
  return r.sport === 'ride' ? stcOf(stcOn(c?.stc, r.date), c?.stc) : undefined;
}

type P = Pick<Profile, 'ftp' | 'lthr'> & Partial<Profile>;
type R = Pick<Ride, 'id' | 'date' | 'sport'> & Partial<Pick<Ride, 'ftpDevice' | 'ftpAtRide' | 'scoreByDay'>>;

/**
 * The FTP and threshold heart rate an activity is scored with, and why. Before Antogo's history exists on this device
 * (it is filled in once, after the first merge with the rider's other devices), an activity keeps the FTP it came
 * with, as it always did.
 */
export function thresholdsOf(r: R, p: P | undefined | null, c: ThresholdCtx | undefined = ctx): { ftp?: Used; lthr?: Used } {
  const edit = c?.edits.get(r.id);
  const onFoot = r.sport === 'walk' || r.sport === 'run';
  // Only a number the rider has: with none, the activity is scored with none (24 Dec 2026).
  if (p) p = onlyKnown(p as Profile);
  const nowLthr = p ? (onFoot ? footLthr(p as Profile) : p.lthr) : 0;
  // Antogo's own recording is not a device with a setting of its own: the FTP in its file was Antogo's that day, which
  // the history answers for (and, in a ride from before an FTP was known, a stand-in).
  const device = edit?.source === 'veloiq' ? undefined : r.ftpDevice;
  let ftp: Used | undefined;
  if (c?.ftp) ftp = ftpFor(r.date, { history: c.ftp, scoring: c.scoring, device, own: edit?.ftp, now: p?.ftp, ofDay: r.scoreByDay });
  else if (edit?.ftp) ftp = { value: edit.ftp, why: { kind: 'you' } };
  else { const v = r.ftpAtRide || (r.scoreByDay ? device : p?.ftp); ftp = v ? { value: v, why: { kind: 'now' } } : undefined; }
  // On foot: the foot history when the rider has one; otherwise the bike's, as the setting itself falls back.
  const hist = onFoot && c?.footLthr?.entries.length ? c.footLthr : onFoot && p?.footLthr ? undefined : c?.lthr;
  const lthr = lthrFor(r.date, { history: hist, own: edit?.lthr, now: nowLthr || undefined });
  return { ftp, lthr };
}
