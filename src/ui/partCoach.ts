import { coachSharesHealth, fromHealth } from '../coach/gate';
import { db } from '../data/db';
import { getSetting, setSetting } from '../data/db';
import { askActivityPart, type ActivityPartFacts } from '../coach/claude';
import type { CoachConfig } from '../coach/llm';

/**
 * The coach in an activity's chart opened large (22 Nov 2026, brief Part C6). Opening the chart only reads the last
 * answer kept with the activity; a request is sent only when the rider asks, one per question.
 */
export interface PartAnswer { q: string; a: string; at: string; part: string }

export const partCoachKey = (activityId: string) => `activityCoach:${activityId}`;

/** The last answer for this activity, shown when the large view is next opened on it. Sends nothing. */
export function lastPartAnswer(activityId: string): Promise<PartAnswer | null> {
  return getSetting<PartAnswer | null>(partCoachKey(activityId), null);
}

export const HEALTH_PART = 'This activity came from Apple Health, which you have not shared with your coach. You can change that in Settings, Connections, Your coach.';
/** Whether the coach may be asked about this activity: not one read from Apple Health, unless the rider said yes. */
export async function partAllowed(activityId: string): Promise<boolean> {
  const r = await db.rides.get(activityId);
  return !r || !fromHealth(r) || (await coachSharesHealth());
}

/** One question, one request; the answer is kept with the activity. */
export async function askPart(activityId: string, cfg: CoachConfig, facts: ActivityPartFacts, q: string, send: typeof askActivityPart = askActivityPart): Promise<PartAnswer> {
  // The coach's gate for Apple Health (coach/gate): an activity read from Apple Health goes to the coach only with the rider's yes.
  if (!(await partAllowed(activityId))) throw new Error(HEALTH_PART);
  const a = await send(cfg, facts, q);
  const answer: PartAnswer = { q, a, at: new Date().toISOString(), part: facts.part };
  await setSetting(partCoachKey(activityId), answer);
  return answer;
}
