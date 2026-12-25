import { getSetting, setSetting } from '../data/db';
import { bandOf } from '../engine/readiness';
import { addDays, today, reachesIntensity, ridingRatio } from '../engine/load';
import { dayReadOf, isQualityFamily, phaseOn, withRead, type DayRead } from '../engine/dayRead';
import { dayJudgment, getJudgment, signatureOf } from './judgeService';
import { getActivePlan } from './planService';
import { findWorkout, loadAppData, type AppData } from './store';

/**
 * The day's read, kept here and written into this device's file in the rider's folder (5 Dec 2026). It is worked out
 * whenever a round through the folder is about to write, which happens on opening, after a sync, after a change here
 * and after rides or wellness arrive. It is worked out again only when what the day is judged from has changed.
 */
export const DAY_READS = 'dayReads';

let lastSig = '';

/** Today's read from the data as it is, or undefined when there is nothing to judge from (no profile yet). */
export async function readToday(data: AppData, date = today(), at = new Date().toISOString()): Promise<DayRead | undefined> {
  if (!data.profile) return undefined;
  const own = await dayJudgment(data, date);
  if (!own) return undefined;
  // When the rider's coach has judged today, its view is the one Antogo shows on Today, so it is the one passed on.
  const coach = await getJudgment();
  const byCoach = coach && coach.date === date && !coach.failed ? coach : undefined;
  const active = await getActivePlan();
  const inPlan = !!active && active.start <= date && date <= active.goalDate;
  const { phase, progression } = inPlan ? phaseOn(active!.weeks, date) : {};
  const rideOn = (d: string) => data.planned.filter((p) => p.date === d).map((p) => findWorkout(data.mine, p.workoutId)).filter((w) => w?.kind === 'ride');
  const tomorrow = addDays(date, 1), ownRate = ridingRatio(data.rides, date);
  return dayReadOf({
    date, at,
    stance: byCoach ? byCoach.stance : own.stance,
    band: bandOf(own.score),
    reasons: byCoach ? [byCoach.note] : own.reasons,
    ...(phase ? { phase, progression } : {}),
    inPlan,
    plannedRideToday: rideOn(date).length > 0,
    rodeToday: data.rides.some((r) => r.date === date && r.sport === 'ride'),
    qualityTomorrow: rideOn(tomorrow).some((w) => isQualityFamily(w!.family as string)),
    recentRides: data.rides.filter((r) => r.sport === 'ride').map((r) => ({ date: r.date, seconds: r.seconds, hard: reachesIntensity(r, 'hard', 0, undefined, ownRate) })),
    hoursToday: active?.availability?.hours?.[new Date(`${date}T00:00:00`).getDay()],
  });
}

/** Work out today's read again if anything it rests on has changed, and keep it. Never throws. */
export async function refreshDayReads(): Promise<void> {
  try {
    const data = await loadAppData();
    if (!data.profile) return;
    const date = today();
    const coach = await getJudgment();
    const sig = `${signatureOf(data, date)}|${coach?.date === date ? coach.at : ''}`;
    const list = (await getSetting<DayRead[] | null>(DAY_READS, null)) ?? [];
    if (sig === lastSig && list.some((r) => r.date === date)) return;
    const read = await readToday(data, date);
    if (!read) return;
    const next = withRead(list, read, date);
    if (next.changed) await setSetting(DAY_READS, next.list);
    lastSig = sig;
  } catch { /* the bike computer falls back to its own rules; tried again at the next round */ }
}
