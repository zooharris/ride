import { db, getSetting, setSetting } from '../data/db';
import { deleteEvent, IntervalsError, type IntervalsCredentials } from './intervals';
import type { PlannedWorkout } from '../engine/types';

/**
 * Copies of sessions still to come off Intervals.icu (26 Dec 2026). A session changed or taken off the calendar had its
 * copy there deleted first, one call at a time, before anything was changed here. Now the calendar changes first, whole,
 * and the copies to delete are noted in the same step. Whatever closing the app, or being offline, leaves undone is
 * finished at its next start.
 */
export const LEAVING = 'leavingService';
interface Leaving { athlete: string; id: number }
const list = () => getSetting<Leaving[]>(LEAVING, []);

/** Note the copies of these sessions as ones to delete. Part of the step that changes the calendar. */
export async function noteLeaving(c: IntervalsCredentials | null, from: Array<Pick<PlannedWorkout, 'icuEventId'>>): Promise<void> {
  const ids = from.flatMap((p) => (p.icuEventId ? [p.icuEventId] : []));
  if (c && ids.length) await setSetting(LEAVING, [...(await list()), ...ids.map((id): Leaving => ({ athlete: c.athleteId, id }))]);
}

/** Try again later: the service was not reached, or could not answer now. Any other answer is the last word on that copy. */
const again = (e: unknown): boolean => e instanceof IntervalsError ? e.status == null || e.status === 401 || e.status === 403 || e.status === 429 || e.status >= 500 : true;

/** Delete the copies noted. One that a session on the calendar holds (a backup brought it back) is left where it is. */
export async function finishLeaving(c: IntervalsCredentials | null): Promise<void> {
  if (!c) return;
  const due = (await list()).filter((x) => x.athlete === c.athleteId);
  if (!due.length) return;
  const held = new Set((await db.planned.toArray()).map((p) => p.icuEventId));
  const done = new Set<number>();
  for (const { id } of due) {
    try { if (!held.has(id)) await deleteEvent(c, id); done.add(id); } catch (e) {
      if (!again(e)) { done.add(id); continue; }
      if (!(e instanceof IntervalsError) || e.status == null) break;   // not reached: none of the others will be
    }
  }
  await db.transaction('rw', db.settings, async () => {
    const left = (await list()).filter((x) => x.athlete !== c.athleteId || !done.has(x.id));
    await setSetting(LEAVING, left);
  });
}
