import 'fake-indexeddb/auto';
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_PROFILE, setSetting } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { forgetRides, nameOf, ridesPass } from './folderRides';
import { THUMB_VERSION } from './thumbs';
import { addActivity, importFiles } from '../import/importer';
import { NOT_ACTIVITY, readActivityFile, type ParsedActivity } from '../import/readers';
import { keepThumb, onThumbKept } from '../sync/ownService';
import { setThresholdCtx } from '../engine/thresholdCtx';

/**
 * The small map in the Activities list and the month for a ride that comes as a file (15 Dec 2026): Todd's rides from
 * Cockpit showed an empty box, because the small picture was drawn only from a recording fetched from Intervals.icu or
 * one already opened on the device, and a ride that came through the folder has neither. Now the picture is drawn from
 * the ride's own file as it comes in, by any route, and from the kept file for a ride already in.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
// The fixture's made-up hour runs in a straight line, so its route simplifies to its two ends.
const BYTES = new Uint8Array(readFileSync(new URL('../import/fixtures/cockpit-ride.fit', import.meta.url)));
const parsed = async () => { const p = await readActivityFile('x.fit', BYTES); if (!p || p === NOT_ACTIVITY) throw new Error('unreadable'); return p as ParsedActivity; };

beforeEach(async () => {
  setThresholdCtx(undefined);
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 200 } as never);
  await setSetting('deviceId', 'Mac-aaaa'); await setSetting(DEVICE_VIA, 'folder');
  await forgetRides();
});

describe('the small picture of a ride that comes as a file', () => {
  it('a Cockpit ride through the folder has its route at once, without opening it', async () => {
    const folder = new MemoryFolder();
    folder.bytes.set(`rides/2026/${nameOf(BYTES)}`, BYTES);
    const told: string[] = [];
    const off = onThumbKept((t) => told.push(t.id));
    await ridesPass(folder);
    off();
    const [ride] = await db.rides.toArray();
    const t = await db.thumbs.get(ride.id);
    expect(t?.v).toBe(THUMB_VERSION);
    expect(t?.route?.length).toBeGreaterThanOrEqual(2);
    expect(told).toEqual([ride.id]);
  });

  it('a file added by hand (Add files) has its route too', async () => {
    const file = new File([BYTES], 'ride.fit');
    await importFiles([file], () => {});
    const [ride] = await db.rides.toArray();
    expect((await db.thumbs.get(ride.id))?.route?.length).toBeGreaterThanOrEqual(2);
  });

  it('any other route that hands a file in (Garmin by key, the player, Apple Health) goes through the same door', async () => {
    const r = await addActivity(await parsed(), BYTES, { ...DEFAULT_PROFILE, ftp: 200 } as never);
    if (r === 'already') throw new Error('not added');
    expect((await db.thumbs.get(r.id))?.route?.length).toBeGreaterThanOrEqual(2);
  });

  it('a ride already in, from an earlier build, gets its picture from its kept file', async () => {
    const r = await addActivity(await parsed(), BYTES, undefined, { defer: true });
    if (r === 'already') throw new Error('not added');
    await db.thumbs.clear();
    const t = await keepThumb(r.id);
    expect(t?.route?.length).toBeGreaterThanOrEqual(2);
    expect((await db.thumbs.get(r.id))?.route).toEqual(t?.route);
  });

  it('an empty picture (an activity Intervals.icu passed on without its detail) is drawn again from the file; a full one is left alone', async () => {
    const r = await addActivity(await parsed(), BYTES, undefined, { defer: true });
    if (r === 'already') throw new Error('not added');
    await db.thumbs.put({ id: r.id, v: THUMB_VERSION });
    expect((await keepThumb(r.id))?.route?.length).toBeGreaterThanOrEqual(2);
    const full = { id: r.id, v: THUMB_VERSION, route: [[1, 2], [3, 4]] as Array<[number, number]> };
    await db.thumbs.put(full);
    expect(await keepThumb(r.id)).toEqual(full);
  });

  it('the file arriving for an activity that came first through a service, without detail, draws its picture', async () => {
    const p = await parsed();
    await db.rides.put({ id: 'i1', name: 'Morning ride', date: p.startLocal.slice(0, 10), sport: 'ride', startTime: p.startLocal, startUtc: new Date(p.startUnix * 1000).toISOString(), seconds: 3590, elapsedSeconds: 3610, source: 'intervals', device: 'Garmin Edge 840' } as never);
    await db.thumbs.put({ id: 'i1', v: THUMB_VERSION });
    const folder = new MemoryFolder();
    folder.bytes.set(`rides/2026/${nameOf(BYTES)}`, BYTES);
    await ridesPass(folder);
    expect((await db.rides.toArray()).map((r) => r.id)).toEqual(['i1']);
    expect((await db.thumbs.get('i1'))?.route?.length).toBeGreaterThanOrEqual(2);
  });

  it('an activity with no file has nothing to draw from here', async () => {
    expect(await keepThumb('none')).toBeUndefined();
  });
});
