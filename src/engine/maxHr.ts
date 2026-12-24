/**
 * What the rider's riding says about their maximum heart rate (24 Dec 2026). Until then the highest heart rate in any
 * recording was taken as it stood, and at once: a warm-up still being ridden set one rider's maximum at 123.
 *
 * A heart rate is only near the maximum when the rider was near theirs, so one counts only from a finished activity with
 * real evidence of a hard, sustained effort in it; it is only ever offered, never set; and never a lower number than the
 * one the rider has. Practice rides are left out before this is asked. Pure.
 */

/** An activity's highest heart rate held for thirty seconds, and what else is known of how hard it was. */
export interface HeartEffort {
  date: string;
  /** The highest 30-second average heart rate. */
  hr30: number;
  /** The best 5-minute power, and the FTP it was ridden against, when both are known. */
  best5?: number;
  ftp?: number;
  /** A fitness test the readings show was ridden all-out. */
  allOutTest?: boolean;
}

/** Heart rate this far over a known threshold is held only in a hard effort. */
const OVER_THRESHOLD = 1.05;

export function hardEffort(e: HeartEffort, lthr?: number): boolean {
  return !!e.allOutTest || (!!lthr && e.hr30 >= lthr * OVER_THRESHOLD) || (!!e.best5 && !!e.ftp && e.best5 >= e.ftp);
}

/** The maximum heart rate to offer the rider, or undefined when nothing they have ridden is evidence of one above what they have. */
export function maxHrOffer(o: { efforts: HeartEffort[]; known?: number; lthr?: number; /** The one they last said "Not now" to. */ declined?: number }): { bpm: number; date: string } | undefined {
  const top = o.efforts.filter((e) => e.hr30 > 0 && hardEffort(e, o.lthr)).sort((a, b) => b.hr30 - a.hr30 || a.date.localeCompare(b.date))[0];
  if (!top) return undefined;
  const bpm = Math.round(top.hr30);
  return bpm > (o.known ?? 0) && bpm > (o.declined ?? 0) ? { bpm, date: top.date } : undefined;
}
