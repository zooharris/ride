import { db, getSetting, setSetting } from '../data/db';
import { isHealth, withoutHealth } from '../data/sources';
import { withoutFill } from '../data/healthFill';
import type { PlannedWorkout, Ride, Wellness } from '../engine/types';
import { providerName, type Provider } from './llm';

/**
 * The coach's one gate for Apple Health (11 Dec 2026, brief section 5).
 *
 * Before anything from Apple Health is sent to the rider's AI provider, Antogo asks once. The answer is kept with the
 * rider's settings (it travels to their other devices) with its date and the provider it was given for; unanswered,
 * or given for another provider, counts as no.
 *
 * Everything the coach is given is built from the rider's data through `forCoach` (or `coachView`, which reads the
 * answer first), and every request goes out through `complete` in coach/llm, which asks `gateNote` here what the coach
 * must be told. Unless the answer is yes: every reading that came from Apple Health is taken out (the days' readings
 * marked as Apple Health's, the activities read from it, the figures filled into another activity from it, and the
 * calendar's sessions that such an activity completed), so every number worked out for the coach from what is
 * left (readiness, fitness, trends) holds nothing of them; and the coach is told that recovery readings from Apple
 * Health are not shared with it. coach/gate.test.ts fails the build if anything from Apple Health gets through.
 */
export const COACH_HEALTH = 'coachHealth';
export interface HealthAnswer { answer: 'yes' | 'no'; at: string; provider: Provider }

/** The words the coach is given when Apple Health's readings are held back. */
export const WITHHELD_NOTE = 'The rider has not shared their Apple Health readings with you. Recovery readings from Apple Health (sleep, resting heart rate, HRV, breathing rate, blood oxygen, weight) and the workouts in it are left out of everything you are given, and so is anything worked out from them. Do not ask for them; advise from what you have.';

/** Whether Apple Health may reach the coach: only a yes, given for the provider in use now. */
export const shares = (a: HealthAnswer | null | undefined, provider: Provider): boolean => a?.answer === 'yes' && a.provider === provider;

export async function healthAnswer(): Promise<HealthAnswer | null> {
  const a = await getSetting<HealthAnswer | null>(COACH_HEALTH, null);
  return a && (a.answer === 'yes' || a.answer === 'no') && typeof a.provider === 'string' ? a : null;
}
export async function answerHealth(answer: 'yes' | 'no', provider: Provider): Promise<void> {
  await setSetting(COACH_HEALTH, { answer, at: new Date().toISOString(), provider } satisfies HealthAnswer);
}
async function providerNow(): Promise<Provider> { return getSetting<Provider>('coachProvider', 'anthropic'); }

/** The provider's own name, as the question says it: "Anthropic", not "Anthropic (Claude)". */
export const companyName = (p: Provider): string => providerName(p).replace(/\s*\(.*\)$/, '');

/** Whether the coach may have Apple Health's readings now. */
export async function coachSharesHealth(): Promise<boolean> { return shares(await healthAnswer(), await providerNow()); }

/** An activity read from Apple Health. */
export const fromHealth = (r: Pick<Ride, 'health'>): boolean => !!r.health;

interface Sendable { rides: Ride[]; ridesAll?: Ride[]; wellness: Wellness[]; wellnessAll?: Wellness[]; planned?: PlannedWorkout[] }

/** The rider's data as the coach may have it: with Apple Health's readings and activities taken out unless `shared`. */
export function forCoach<T extends Sendable>(data: T, shared: boolean): T {
  if (shared || !holdsAny(data)) return data;
  const days = (ws: Wellness[]) => ws.map(withoutHealth).filter((w) => Object.keys(w).some((k) => k !== 'date' && k !== 'from'));
  const rides = (rs: Ride[]) => rs.filter((r) => !fromHealth(r)).map(withoutFill);
  // A session an Apple Health workout completed is left out altogether: "done" would say there was a workout, and "to do" or "missed" would be untrue.
  const gone = new Set((data.ridesAll ?? data.rides).filter(fromHealth).map((r) => r.id));
  return {
    ...data,
    rides: rides(data.rides),
    ...(data.ridesAll ? { ridesAll: rides(data.ridesAll) } : {}),
    ...(data.planned ? { planned: data.planned.filter((p) => !p.activityId || !gone.has(p.activityId)) } : {}),
    wellness: days(data.wellness),
    ...(data.wellnessAll ? { wellnessAll: days(data.wellnessAll) } : {}),
  };
}

/** Whether the data holds anything from Apple Health. */
export function holdsAny(data: Sendable): boolean {
  const day = (w: Wellness) => !!w.from && Object.values(w.from).some(isHealth);
  return (data.ridesAll ?? data.rides).some((r) => fromHealth(r) || !!r.healthFill) || (data.wellnessAll ?? data.wellness).some(day);
}

/** The same, reading the rider's answer first. */
export async function coachView<T extends Sendable>(data: T): Promise<T> { return forCoach(data, await coachSharesHealth()); }

/** Said in the coach's facts themselves when something was left out of them, beside the note every request carries. */
export const WITHHELD_LINE = 'Some readings or activities came from Apple Health and are withheld from you, as the rider chose. Everything here is worked out without these readings.';

/**
 * The coach's earlier words that may be sent back to it. Text written while Apple Health was shared may rest on it, so
 * once the answer is no only what was written since that answer goes; where a yes stands for another provider, none.
 */
export async function earlierAllowed(at: string | undefined): Promise<boolean> {
  const a = await healthAnswer();
  if (!a || shares(a, await providerNow())) return true;
  if (a.answer === 'yes') return !(await holdsHealth());
  return !!at && at >= a.at;
}

/** Whether this device holds anything from Apple Health at all. */
export async function holdsHealth(): Promise<boolean> {
  return (await db.readings.filter((r) => isHealth(r.source)).count()) > 0 || (await db.rides.filter((r) => !!r.health || !!r.healthFill).count()) > 0;
}

/** What `complete` adds to the coach's instructions: the note above when Apple Health's readings are held back from it. */
export async function gateNote(): Promise<string | undefined> {
  try {
    if (await coachSharesHealth()) return undefined;
    return (await holdsHealth()) ? WITHHELD_NOTE : undefined;
  } catch { return undefined; }
}

/** The readings the question names, in the words it uses. */
export const ASKED_READINGS = 'Sleep · resting heart rate · HRV · breathing rate · blood oxygen · weight · workouts';

/**
 * Whether the question is due on this device: a coach key is saved, Apple Health is on (here, or on another of the
 * rider's devices, as readings from it are here), and there is no answer for the provider in use now. Whichever came
 * second brings it up; a change of provider asks again.
 */
export async function healthQuestionDue(): Promise<{ provider: Provider; name: string } | null> {
  const key = (await getSetting<string>('coachKey', '')).trim();
  if (!key) return null;
  const on = (await getSetting<boolean>('healthRead', false)) || (await holdsHealth());
  if (!on) return null;
  const provider = await providerNow();
  const a = await healthAnswer();
  if (a && a.provider === provider) return null;
  return { provider, name: companyName(provider) };
}
