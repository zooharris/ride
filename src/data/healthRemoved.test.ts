import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyHealthRemoval, HEALTH_READ, readHealth, removeHealthReadings, turnReadOn, type HealthPort, type HealthReadReply } from '../health';
import { db, getSetting, setSetting } from './db';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';
import { healthPass } from './folderHealth';
import { wellnessPass } from './folderWellness';
import { chooseSource, healthSource, isHealth, takeReadings } from './sources';

/** "Remove what was read" means removed: here, on the rider's other devices, and from the folder (24 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const DAY = '2026-12-10';
const at = (h: number) => new Date(`${DAY}T0${h}:00:00`).getTime();
const reply: HealthReadReply = {
  days: [{ date: DAY, writer: 'Apple Watch', values: { restingHr: 37, sleepSeconds: 21000 } }],
  workouts: [{ uuid: 'w1', start: at(7), end: at(8), seconds: 3600, kind: 'cycling', distanceM: 30000, avgHr: 141, writer: 'Apple Watch' }],
};
const port = { healthAllowRead: async () => ({ asked: true, available: true }), healthRead: async () => reply, healthWorkout: async () => ({ found: true, hr: Array.from({ length: 360 }, (_, i) => [at(7) + i * 10000, 141] as [number, number]) }) } as unknown as HealthPort;

/** Several devices, one database at a time: each device's whole store is put aside and brought back. */
type Store = Record<string, unknown[]>;
const stores = new Map<string, Store>();
let now = '';
async function on(id: string): Promise<void> {
  if (now) stores.set(now, Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()] as const))));
  await db.delete(); await db.open();
  now = id;
  const s = stores.get(id);
  if (s) { for (const t of db.tables) if (s[t.name]?.length) await t.bulkPut(s[t.name] as never[]); return; }
  await db.profile.put({ id: 'me', name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 70, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 } as never);
  await setSetting('deviceId', id); await setSetting('deviceVia', 'folder');
}
/** What a round through the folder does, in the order the app does it (data/inStep, afterRound). */
async function round(f: MemoryFolder): Promise<void> {
  await folderRound(f, { join: true });
  await applyHealthRemoval();
  await wellnessPass(f); await healthPass(f);
}
const held = async () => ({ readings: await db.readings.filter((r) => isHealth(r.source)).count(), rides: await db.rides.filter((r) => !!r.health).count() });
const text = (f: MemoryFolder) => [...f.files].filter(([k]) => /^(wellness|health)\//.test(k)).map(([, v]) => v).join('\n');

beforeEach(() => { stores.clear(); now = ''; });

describe('removing what was read from Apple Health', () => {
  it('stays removed at the next opening: reading is turned off with it', async () => {
    await on('iPhone-aaaa'); await setSetting(HEALTH_READ, true); await readHealth(port);
    expect(await held()).toEqual({ readings: 1, rides: 1 });
    expect(await removeHealthReadings()).toEqual({ days: 1, activities: 1 });
    expect(await getSetting(HEALTH_READ, true)).toBe(false);
    await readHealth(port);
    expect(await held()).toEqual({ readings: 0, rides: 0 });
    expect(await db.wellness.count()).toBe(0);
  });

  it('is not undone by another device’s file, goes from that device too, and from the folder', async () => {
    const f = new MemoryFolder();
    await on('iPhone-aaaa'); await setSetting(HEALTH_READ, true); await readHealth(port); await round(f);
    await on('Mac-bbbb'); await takeReadings('garmin', [{ date: DAY, hrv: 60 }]); await round(f);
    expect(await held()).toEqual({ readings: 1, rides: 1 });
    // Removed on the phone, while the Mac's file still holds a copy.
    await on('iPhone-aaaa'); await round(f); await removeHealthReadings(); await round(f); await round(f);
    expect(await held()).toEqual({ readings: 0, rides: 0 });
    expect([...f.bytes].filter(([k]) => k.startsWith('health/')).every(([, b]) => b.byteLength < 60)).toBe(true);
    // The Mac hears of it: its copies go, its own reading stays, and its files say so.
    await on('Mac-bbbb'); await round(f);
    expect(await held()).toEqual({ readings: 0, rides: 0 });
    expect(await db.wellness.get(DAY)).toMatchObject({ hrv: 60 });
    expect(text(f)).not.toMatch(/Apple Watch|"restingHr":37/);
    await on('iPhone-aaaa'); await round(f);
    expect(await held()).toEqual({ readings: 0, rides: 0 });
    // A device that joins later gets none of it either.
    await on('iPad-cccc'); await round(f);
    expect(await held()).toEqual({ readings: 0, rides: 0 });
  });

  it('works from a device that reads nothing itself, and turns the phone’s reading off', async () => {
    const f = new MemoryFolder();
    await on('iPhone-aaaa'); await setSetting(HEALTH_READ, true); await readHealth(port); await round(f);
    await on('Mac-bbbb'); await round(f); await removeHealthReadings(); await round(f);
    await on('iPhone-aaaa'); await round(f);
    expect(await getSetting(HEALTH_READ, true)).toBe(false);
    expect(await held()).toEqual({ readings: 0, rides: 0 });
  });

  it('turned on again later, what is read then reaches the other devices as before', async () => {
    const f = new MemoryFolder();
    await on('iPhone-aaaa'); await setSetting(HEALTH_READ, true); await readHealth(port); await round(f);
    await on('Mac-bbbb'); await round(f);
    await on('iPhone-aaaa'); await removeHealthReadings(); await round(f);
    await on('Mac-bbbb'); await round(f);
    await on('iPhone-aaaa'); await turnReadOn(port); await readHealth(port); await round(f);
    expect(await held()).toEqual({ readings: 1, rides: 1 });
    await on('Mac-bbbb'); await round(f);
    expect(await held()).toEqual({ readings: 1, rides: 1 });
    await on('iPhone-aaaa'); await round(f);
    expect(await held()).toEqual({ readings: 1, rides: 1 });
  });

  it('takes the figures filled into another activity, and a choice of Apple Health as a source, back out', async () => {
    await on('iPhone-aaaa');
    await db.rides.put({ id: 'o', date: DAY, startTime: `${DAY}T07:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600, tss: 50, tssBasis: 'estimate' });
    await takeReadings('garmin', [{ date: DAY, restingHr: 50 }]);
    await setSetting(HEALTH_READ, true); await readHealth(port);
    await chooseSource('restingHr', healthSource('Apple Watch'), DAY);
    expect((await db.wellness.get(DAY))!.restingHr).toBe(37);
    expect((await db.rides.get('o'))!.averageHr).toBe(141);
    await removeHealthReadings();
    expect((await db.wellness.get(DAY))!.restingHr).toBe(50);
    expect((await db.rides.get('o'))!.averageHr).toBeUndefined();
  });
});
