import { db, deviceMade } from './db';

/**
 * Text Antogo itself saved with words it no longer uses (Build 1, Stage 2, 22 Dec 2026). A ride built with no
 * description was given one ending in its load, "Built in the app: 1:00:00, 60 TSS."; the load goes, since it now
 * depends on the metrics that lead. Only Antogo's own sentence, whole, is touched: anything a rider typed is theirs.
 * Kept coach conversations and reviews are left as they were said.
 *
 * Looked for at every start, so a workout restored from an older backup or arriving from a device on an older version is
 * corrected too. Written as the device's own doing (see deviceMade): it never outranks a change the rider made elsewhere,
 * and two devices doing it write the same words.
 */
const BUILT = /^(Built in the app: \d+(?::\d\d){1,2}), \d+ TSS\.$/;
/**
 * What three of the Library's runs said of the days around them (26 Dec 2026): a copy on the calendar says it whatever the
 * plan has there, and a rider can run on two days in a row, or on the day after the long ride. The run's own page says what the run is.
 */
const RUNS = new Map([
  ['Thirty easy minutes on foot: aerobic work with the impact cycling lacks, at a heart rate low enough to run again in two days.',
    'Thirty easy minutes on foot: aerobic work with the impact cycling lacks, at a low heart rate, so that your legs recover quickly.'],
  ['An hour at an easy heart rate, two or more days clear of the long ride: time on feet without adding much fatigue.',
    'An hour at an easy heart rate: time on your feet without adding much fatigue.'],
  ['Fifty-five minutes at an easy heart rate, two or more days clear of the long ride.',
    'Fifty-five minutes at an easy heart rate: time on your feet without adding much fatigue.'],
]);
export const withoutOldWords = (purpose: string): string => RUNS.get(purpose) ?? purpose.replace(BUILT, '$1.');
const isOld = (purpose: unknown): purpose is string => typeof purpose === 'string' && withoutOldWords(purpose) !== purpose;

export async function correctSavedWords(): Promise<number> {
  const old = (await db.workouts.toArray()).filter((w) => isOld(w.purpose));
  for (const w of old) {
    await deviceMade('workouts', [w.id], () => db.transaction('rw', db.workouts, async () => {
      const now = await db.workouts.get(w.id);
      if (now && isOld(now.purpose)) await db.workouts.update(w.id, { purpose: withoutOldWords(now.purpose) });
    }));
  }
  return old.length;
}
