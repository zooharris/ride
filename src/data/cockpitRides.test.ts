import 'fake-indexeddb/auto';
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_PROFILE, setSetting } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { forgetRides, nameOf, ridesPass } from './folderRides';
import { readActivityFile, NOT_ACTIVITY } from '../import/readers';

/**
 * Rides from Antogo Cockpit (5 Dec 2026). The file is made by the bike computer's own writer (its `encodeFit`, read
 * unchanged from its branch): a made-up hour, two laps, position every second. Taken in through the folder as the
 * platform takes any file from there.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const BYTES = new Uint8Array(readFileSync(new URL('../import/fixtures/cockpit-ride.fit', import.meta.url)));
const DAY = '2026-12-04';
let folder: MemoryFolder;

beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 200 } as never);
  await setSetting('deviceId', 'Mac-aaaa'); await setSetting(DEVICE_VIA, 'folder');
  await forgetRides();
  folder = new MemoryFolder();
  folder.bytes.set(`rides/2026/${nameOf(BYTES)}`, BYTES);
});

describe('a ride from Antogo Cockpit', () => {
  it('is read as a bike ride recorded by Antogo Cockpit, with position every second', async () => {
    const p = await readActivityFile('x.fit', BYTES);
    expect(p).not.toBe(NOT_ACTIVITY);
    if (!p || p === NOT_ACTIVITY) return;
    expect(p.type).toBe('Ride');
    expect(p.device).toBe('Antogo Cockpit');
    expect(p.elapsedS).toBeGreaterThanOrEqual(3599);
    expect(Math.round(p.distanceM ?? 0)).toBe(28800);
    expect(p.streams?.lat?.filter((x) => x != null).length).toBeGreaterThan(3500);
  });

  it('is taken in once, with its whole file kept (laps included), and a second pass adds nothing', async () => {
    const a = await ridesPass(folder);
    expect(a.taken).toBe(1);
    const rides = await db.rides.toArray();
    expect(rides.length).toBe(1);
    expect(rides[0].device).toBe('Antogo Cockpit');
    expect(rides[0].sport).toBe('ride');
    const kept = await db.files.get(rides[0].id);
    expect(kept?.status).toBe('kept');
    expect(kept?.bytes && Array.from(kept.bytes)).toEqual(Array.from(BYTES));
    const b = await ridesPass(folder);
    expect(b.taken).toBe(a.taken);   // the count is the running total since the folder's activities were last started on
    expect((await db.rides.toArray()).length).toBe(1);
  });

  it('marks the day\'s planned ride done', async () => {
    await db.workouts.put({ id: 'w1', name: 'An hour steady', kind: 'ride', family: 'endurance', setting: 'any', bases: ['power'], blocks: [{ kind: 'step', seconds: 3600, intensity: 0.85 }], source: 'mine' } as never);
    await db.planned.put({ id: 'p1', date: DAY, workoutId: 'w1', basis: 'power', status: 'planned' } as never);
    await ridesPass(folder);
    const ride = (await db.rides.toArray())[0];
    const p = await db.planned.get('p1');
    expect(p?.status).toBe('completed');
    expect(p?.activityId).toBe(ride.id);
  });

  it('recorded also on a Garmin and arrived first through a service, ends as one activity, keeping the file', async () => {
    const p = await readActivityFile('x.fit', BYTES);
    if (!p || p === NOT_ACTIVITY) throw new Error('unreadable');
    const start = new Date(p.startUnix * 1000).toISOString();
    await db.rides.put({ id: 'i1', name: 'Morning ride', date: DAY, sport: 'ride', startTime: p.startLocal, startUtc: start, seconds: 3590, elapsedSeconds: 3610, source: 'intervals', device: 'Garmin Edge 840' } as never);
    const a = await ridesPass(folder);
    expect(a.taken).toBe(1);
    const rides = await db.rides.toArray();
    expect(rides.map((r) => r.id)).toEqual(['i1']);
    expect((await db.files.get('i1'))?.status).toBe('kept');
  });

  it('taken in first, then the Garmin copy arrives through a service: the two are made one, the file kept', async () => {
    await ridesPass(folder);
    const p = await readActivityFile('x.fit', BYTES);
    if (!p || p === NOT_ACTIVITY) throw new Error('unreadable');
    await db.rides.put({ id: 'i1', name: 'Morning ride', date: DAY, sport: 'ride', startTime: p.startLocal, startUtc: new Date(p.startUnix * 1000).toISOString(), seconds: 3590, elapsedSeconds: 3610, source: 'intervals', device: 'Garmin Edge 840' } as never);
    const { mergeFileCopies } = await import('../import/importer');
    expect(await mergeFileCopies()).toBe(1);
    expect((await db.rides.toArray()).map((r) => r.id)).toEqual(['i1']);
    expect((await db.files.get('i1'))?.status).toBe('kept');
  });
});
