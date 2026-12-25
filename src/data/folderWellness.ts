import { db, getSetting, setSetting } from './db';
import { deviceId } from './devicesync';
import { FolderFault, type FolderStore } from './folder/store';
import type { Wellness } from '../engine/types';
import { HEALTH_REMOVED_APPLIED, removedAt, sinceRemoval } from './healthRemoved';
import { isHealth, mergeReadings, plainDays, takeReadings, UNRECORDED, type Reading } from './sources';

/**
 * Wellness days through the folder (Build B, stage two, 2 Dec 2026): weight, resting heart rate, HRV, sleep and the
 * rest, one line per day.
 *
 *   wellness/<device>.json       every day this device holds; written by that device only
 *
 * What a device takes from another's is only what it lacks: a day it does not have, or a reading missing from a day it
 * has. It never replaces a reading it holds with another device's. So nothing is counted twice, a device that fetched
 * years of readings from the rider's watch shares them with one that could not, and two devices fed by different
 * sources never fight over a day. (Choosing between two sources of the same reading is the rider's, and comes with
 * direct connections.)
 */
export const WELLNESS_DIR = 'wellness';
const WROTE = 'folderWellnessWrote';

function print(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${text.length}:${(h >>> 0).toString(16)}`;
}

/** Fill a day from another device's: only what is missing here. Returns the day to store, or undefined when nothing was missing. */
export function fillDay(mine: Wellness | undefined, theirs: Wellness): Wellness | undefined {
  if (!theirs?.date) return undefined;
  if (!mine) return theirs;
  let out: Wellness | undefined;
  const m = mine as unknown as Record<string, unknown>, t = theirs as unknown as Record<string, unknown>;
  for (const k of Object.keys(t)) {
    if (k === 'date' || t[k] == null || m[k] != null) continue;
    out = { ...(out ?? mine), [k]: t[k] } as Wellness;
  }
  return out;
}

/**
 * One pass: take in what the other devices' wellness files hold that this one lacks, then write this device's own if it changed.
 *
 * Sources (11 Dec 2026): a device on this version also writes `sources`, every reading it holds with the source it came
 * from, Apple Health's included; and it takes another such device's readings from there, each as its own source's. An
 * older copy of Antogo reads only `days`, so `days` is worked out without anything from Apple Health (it would not keep
 * those from its coach) and without the marks; and a file with only `days`, from an older copy, is taken as readings
 * whose source was not recorded, leaving out what only echoes this device's own.
 */
export async function wellnessPass(store: FolderStore): Promise<{ filled: number; wrote: boolean; waiting: number }> {
  const me = await deviceId();
  const removed = await removedAt();
  let filled = 0, waiting = 0;
  for (const e of await store.list(WELLNESS_DIR)) {
    if (e.dir || !/\.json$/i.test(e.name) || e.name === `${me}.json`) continue;
    let text: string | null;
    try { text = await store.read(`${WELLNESS_DIR}/${e.name}`); }
    catch (err) { if (err instanceof FolderFault && (err.kind === 'arriving' || err.kind === 'unreadable')) { waiting++; continue; } throw err; }
    if (!text) continue;
    let doc: { days?: Wellness[]; sources?: Reading[]; healthRemoved?: string };
    try { doc = JSON.parse(text) as typeof doc; } catch { waiting++; continue; }
    if (Array.isArray(doc.sources)) filled += await mergeReadings(sinceRemoval(doc.healthRemoved, removed) ? doc.sources : doc.sources.filter((r) => !isHealth(r?.source)));
    else if (Array.isArray(doc.days)) filled += await takeReadings(UNRECORDED, doc.days.filter((d) => d && typeof d.date === 'string'), { fill: true, echo: true });
  }
  const days = await plainDays();
  const sources = await db.readings.orderBy('date').toArray();
  const applied = await getSetting<string | null>(HEALTH_REMOVED_APPLIED, null), was = await getSetting<string | null>(WROTE, null);
  const fp = print(JSON.stringify([days, sources, ...(applied ? [applied] : [])]));
  let wrote = false;
  // With nothing left (the last readings removed), a file written before is still written again, empty.
  if ((days.length || sources.length || was) && fp !== was) {
    await store.write(`${WELLNESS_DIR}/${me}.json`, JSON.stringify({ app: 'Antogo', device: me, at: new Date().toISOString(), days, sources, ...(applied ? { healthRemoved: applied } : {}) }));
    await setSetting(WROTE, fp);
    wrote = true;
  }
  return { filled, wrote, waiting };
}
