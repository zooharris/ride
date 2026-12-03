import { db, getSetting, setSetting } from './db';
import { deviceId } from './devicesync';
import { FolderFault, type FolderStore } from './folder/store';
import type { Wellness } from '../engine/types';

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

/** One pass: take in what the other devices' wellness files hold that this one lacks, then write this device's own if it changed. */
export async function wellnessPass(store: FolderStore): Promise<{ filled: number; wrote: boolean; waiting: number }> {
  const me = await deviceId();
  let filled = 0, waiting = 0;
  for (const e of await store.list(WELLNESS_DIR)) {
    if (e.dir || !/\.json$/i.test(e.name) || e.name === `${me}.json`) continue;
    let text: string | null;
    try { text = await store.read(`${WELLNESS_DIR}/${e.name}`); }
    catch (err) { if (err instanceof FolderFault && (err.kind === 'arriving' || err.kind === 'unreadable')) { waiting++; continue; } throw err; }
    if (!text) continue;
    let days: Wellness[];
    try { const doc = JSON.parse(text) as { days?: Wellness[] }; days = Array.isArray(doc.days) ? doc.days : []; } catch { waiting++; continue; }
    const have = new Map((await db.wellness.bulkGet(days.map((d) => d.date))).filter((d): d is Wellness => !!d).map((d) => [d.date, d]));
    const put: Wellness[] = [];
    for (const d of days) { const next = fillDay(have.get(d.date), d); if (next) put.push(next); }
    if (put.length) { await db.wellness.bulkPut(put); filled += put.length; }
  }
  const all = await db.wellness.orderBy('date').toArray();
  const body = JSON.stringify(all);
  const fp = print(body);
  let wrote = false;
  if (all.length && fp !== (await getSetting<string | null>(WROTE, null))) {
    await store.write(`${WELLNESS_DIR}/${me}.json`, JSON.stringify({ app: 'Antogo', device: me, at: new Date().toISOString(), days: all }));
    await setSetting(WROTE, fp);
    wrote = true;
  }
  return { filled, wrote, waiting };
}
