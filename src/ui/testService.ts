/**
 * What the fitness tests change: the rider takes a suggested FTP or threshold
 * heart rate from a test, and it is saved and sent to Intervals.icu exactly as
 * Save in Settings does it. Also the "re-send this week's rides" offer.
 */
import { saveProfile, setSetting, type ChangeWhy, riderProfile } from '../data/db';
import { addDays, today } from '../engine/load';
import type { PlannedWorkout, Profile, Workout } from '../engine/types';
import { garminSendable } from '../engine/workout';
import { validTops } from '../engine/zones';
import { numbersToPush, pushAthleteNumbers } from '../sync/intervals';
import { credentials, startChangeOver } from '../sync/syncService';
import { sendPlanned } from './planService';
import { findWorkout, notify } from './store';
import { weekStart } from './derived';

/** Whether the power zones move with FTP (set as shares of it, or the standard ones) rather than being fixed in watts. Mirrors how the zone table is read. */
export function zonesFollowFtp(p: Pick<Profile, 'powerZoneMode' | 'powerZonePcts' | 'powerZoneWatts'>): boolean {
  if (p.powerZoneMode === 'pct' && validTops(p.powerZonePcts)) return true;
  if (p.powerZoneMode !== 'pct' && validTops(p.powerZoneWatts)) return false;
  return true;
}

/**
 * Take a test's FTP or threshold heart rate: saved here (the day FTP changed
 * is stamped with it), the coach's note made fresh, and the numbers sent to
 * Intervals.icu. The words say what happened, as Settings does.
 */
export async function takeThreshold(change: { ftp?: number; lthr?: number }, test?: { name: string; day?: string }): Promise<{ ok: boolean; text: string }> {
  const what = [change.ftp != null ? `FTP ${change.ftp} W` : '', change.lthr != null ? `threshold heart rate ${change.lthr} bpm` : ''].filter(Boolean).join(' and ');
  // A test done in Antogo adds an entry to the history on the day of the test (22 Nov 2026).
  return applyNumbers(change, what, test ? { from: 'test', note: test.name, on: test.day } : undefined);
}

/** Breathing to apply: the two thresholds (L/min) and the zone tops, as shares of VT2 or in L/min. */
export interface BreathPatch { vt1Ve?: number; vt2Ve?: number; pcts?: number[]; tops?: number[] }

/**
 * Zone tables (tops of zones 1-6) applied as watts and bpm, and the breathing
 * thresholds and table: saved, and the power and heart-rate tables sent to
 * Intervals.icu (breathing stays in Antogo; Intervals.icu has no breathing zones).
 */
export async function applyZones(powerTops?: number[], hrTops?: number[], breath?: BreathPatch, from: ChangeWhy['breath'] = 'test'): Promise<{ ok: boolean; text: string }> {
  const patch: Partial<Profile> = {
    ...(powerTops ? { powerZoneMode: 'abs' as const, powerZoneWatts: powerTops } : {}),
    ...(hrTops ? { hrZoneMode: 'abs' as const, hrZoneTops: hrTops } : {}),
    ...breathProfile(breath),
  };
  const words = [powerTops ? 'the power zones' : '', hrTops ? 'the heart-rate zones' : '', breath && (breath.pcts || breath.tops || breath.vt2Ve) ? 'the breathing zones' : ''].filter(Boolean);
  const what = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0] ?? 'nothing';
  return applyNumbers(patch, what, { breath: from });
}

/** A breathing patch as profile fields: thresholds stamped with today's date, the table as shares of VT2 or in L/min. */
export function breathProfile(b?: BreathPatch): Partial<Profile> {
  if (!b) return {};
  return {
    ...(b.vt1Ve ? { vt1Ve: b.vt1Ve } : {}),
    ...(b.vt2Ve ? { vt2Ve: b.vt2Ve, breathSetOn: today() } : {}),
    ...(b.pcts ? { breathZoneMode: 'pct' as const, breathZonePcts: b.pcts } : {}),
    ...(b.tops ? { breathZoneMode: 'abs' as const, breathZoneTops: b.tops } : {}),
  };
}

/** Save numbers on the profile, freshen the coach's note, and send them to Intervals.icu, saying what happened as Settings does. */
export async function applyNumbers(change: Partial<Profile>, what: string, why?: ChangeWhy): Promise<{ ok: boolean; text: string }> {
  const before = await riderProfile();
  if (!before) return { ok: false, text: 'No profile on this device yet.' };
  const next: Profile = { ...before, ...change };
  await saveProfile(next, why, before);
  await setSetting('coachNote', null);
  void startChangeOver().catch(() => {});
  notify();
  const c = await credentials();
  // Antogo stands alone: a service the rider has not connected is not offered after each save (24 Dec 2026).
  if (!c?.apiKey) return { ok: true, text: `Saved: ${what}.` };
  try {
    await pushAthleteNumbers(c, numbersToPush(next));
    return { ok: true, text: `Saved, and sent to Intervals.icu: ${what}. Workouts sent to your devices and Intervals.icu now use it.` };
  } catch (e) {
    return { ok: false, text: `Saved here, but Intervals.icu was not updated: ${(e as Error).message} Until it is, workouts sent to your devices use the numbers Intervals.icu has.` };
  }
}

/** Rides already on the Garmin this week or next (from today), which still carry the old watts. */
export function sentRidesAhead(planned: PlannedWorkout[], mine: Workout[], on = today()): Array<{ p: PlannedWorkout; w: Workout }> {
  const end = addDays(weekStart(on), 13);
  return planned
    .filter((p) => p.status === 'sent' && p.icuEventId && p.date >= on && p.date <= end)
    .map((p) => ({ p, w: findWorkout(mine, p.workoutId)! }))
    .filter((x) => x.w && x.w.kind === 'ride' && garminSendable(x.w));
}

/** Send those rides again, each replacing its copy on the Garmin with the new numbers. */
export async function resendRides(items: Array<{ p: PlannedWorkout; w: Workout }>): Promise<{ ok: boolean; text: string }> {
  const c = await credentials();
  if (!c) return { ok: false, text: 'Connect Intervals.icu in Settings to send rides to your devices.' };
  const profile = await riderProfile();
  let sent = 0;
  try {
    for (const { p, w } of items) { await sendPlanned(c, p, w, profile ?? undefined); sent++; }
    notify();
    return { ok: true, text: `Sent ${sent} ride${sent === 1 ? '' : 's'} again with the new numbers. Intervals.icu replaces the copies it passed to your devices at its next upload.` };
  } catch (e) {
    notify();
    return { ok: false, text: `Sent ${sent}, then: ${(e as Error).message}` };
  }
}
