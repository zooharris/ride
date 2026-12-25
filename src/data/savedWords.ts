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
export const withoutOldWords = (purpose: string): string => purpose.replace(BUILT, '$1.');

export async function correctSavedWords(): Promise<number> {
  const old = (await db.workouts.toArray()).filter((w) => typeof w.purpose === 'string' && BUILT.test(w.purpose));
  for (const w of old) {
    await deviceMade('workouts', [w.id], () => db.transaction('rw', db.workouts, async () => {
      const now = await db.workouts.get(w.id);
      if (now?.purpose && BUILT.test(now.purpose)) await db.workouts.update(w.id, { purpose: withoutOldWords(now.purpose) });
    }));
  }
  return old.length;
}
