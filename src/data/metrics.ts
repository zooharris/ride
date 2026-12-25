import { db, getSetting, setSetting } from './db';
import { needsEffective, ownRatio, setFamily, family, type MetricFamily } from '../engine/metrics';
import { addDays, fitnessSeries, historyStart, today } from '../engine/load';
import type { Ride } from '../engine/types';

/**
 * Which metrics lead (Build 1, Stage 1, 22 Dec 2026): the rider's setting, and whether this device is ready for it.
 *
 * The setting ('metrics') is the rider's, so it travels with their other settings through the folder and in a backup.
 * Whether every past ride on this device has its Effective figures is this device's own matter: until then the
 * conventional ones lead whatever the setting says, and the change is made once, for everything together.
 */
export const METRICS_KEY = 'metrics';
export const READY_KEY = 'effectiveReady';
/** How many past rides the first working-out had to do, so the count carries on after the app was closed. */
export const TOTAL_KEY = 'effectiveTotal';
export const DEFAULT_METRICS: MetricFamily = 'effective';

export async function metricsChoice(): Promise<MetricFamily> {
  return (await getSetting<MetricFamily | undefined>(METRICS_KEY, undefined)) === 'conventional' ? 'conventional' : DEFAULT_METRICS;
}
export const effectiveReady = (): Promise<boolean> => getSetting<boolean>(READY_KEY, false);

/** Read the setting and whether this device is ready, and put the family in force. Called before anything is drawn from the data. */
export async function refreshMetrics(): Promise<MetricFamily> {
  const [choice, done] = await Promise.all([metricsChoice(), effectiveReady()]);
  const ready = done || (choice === 'effective' && await nothingToWorkOut());
  setFamily(choice === 'effective' && ready ? 'effective' : 'conventional');
  return family();
}
/**
 * A device with no past ride waiting for its Effective figures has nothing to work out, so the setting leads from the
 * first screen (24 Dec 2026). The change-over used to be the only thing that said so, and it had already run, and found no
 * rider, before a new rider finished setup: their first session was in conventional figures until something else set it
 * going, and a second tab, which found a rider at its start, showed the other family. Kept once there is a rider.
 */
async function nothingToWorkOut(): Promise<boolean> {
  if ((await db.rides.toArray()).some(needsEffective)) return false;
  if (await db.profile.get('me')) await setSetting(READY_KEY, true);
  return true;
}
/** The rider chose. Nothing is worked out again: the figures are all here. */
export async function chooseMetrics(f: MetricFamily): Promise<void> {
  await setSetting(METRICS_KEY, f);
  await refreshMetrics();
}

/** Every past ride has its Effective figures: from here on the setting is followed. */
export async function markEffectiveReady(): Promise<void> {
  if (!(await effectiveReady())) await setSetting(READY_KEY, true);
  await db.settings.delete(TOTAL_KEY);
  await refreshMetrics();
}
/** Activities were replaced from outside (a backup made before this version): not ready again until they are worked out. */
export async function recheckReady(): Promise<void> {
  if ((await db.rides.toArray()).some(needsEffective)) await setSetting(READY_KEY, false);
  await refreshMetrics();
}

/** The rider's own Effective fitness over their conventional one, today (see engine/metrics ownRatio). Whichever family leads. */
export function ratioFrom(rides: Ride[], on = today()): number {
  const counted = rides.filter((r) => !r.notTraining && r.date <= on);
  const from = historyStart(counted.map((r) => r.date), on);
  const ctl = (of: (r: Ride) => number | undefined) => fitnessSeries(counted.map((r) => ({ date: r.date, tss: of(r) ?? 0 })), from, on).pop()?.ctl ?? 0;
  const recent = addDays(on, -41);
  return ownRatio({ conventional: ctl((r) => r.tss), effective: ctl((r) => r.effectiveLoad ?? r.tss), days: new Set(counted.filter((r) => r.date >= recent && (r.tss ?? 0) > 0).map((r) => r.date)).size });
}
