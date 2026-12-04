import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting, untracked } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { isBikeComputer } from '../appName';
import { folderRound, REMOVALS_ASKED_ABOVE } from './folderSync';
import { nameOf, ridesPass, forgetRides } from './folderRides';
import { noteRideRemoved, removalOf, ridesRemoved, sendToComputer, sentNow, takeBackRemoval, unsend, dropRideHere } from './marks';

/**
 * Deleting an activity travels, and so does the bike computer's list (3 Dec 2026). Acted out as devices sharing one
 * folder, each the whole of the app's store put away and brought back.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
type Dump = Record<string, unknown[]>;
const NAMES = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits', 'tombstones', 'rides', 'files'];
const devices = new Map<string, Dump>();
let on = '';
async function at(name: string): Promise<void> {
  if (on) { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
  await db.delete(); await db.open();
  const d = devices.get(name);
  if (d) await untracked(async () => { for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]); });
  else { await setSetting('deviceId', `${name}-aaaa`); await setSetting(DEVICE_VIA, 'folder'); }
  on = name;
}
const wait = (ms = 6) => new Promise((r) => setTimeout(r, ms));
/** One ride, the same on every device but for its id (one device knows it by a service's id, another by its file). */
const ride = (id: string, hour: number, more: object = {}) => ({ id, name: `Ride at ${hour}`, date: '2026-11-26', sport: 'ride', startTime: `2026-11-26T${String(hour).padStart(2, '0')}:00:00`, startUtc: `2026-11-26T${String(hour + 5).padStart(2, '0')}:00:00.000Z`, seconds: 3600, elapsedSeconds: 3600, source: 'file', ...more }) as never;
const ids = async () => ((await db.rides.toCollection().primaryKeys()) as string[]).sort();
const bytesOf = (n: number) => { const b = new Uint8Array(40).fill(7); b[0] = n; return b; };

let folder: MemoryFolder;
beforeEach(async () => { devices.clear(); on = ''; folder = new MemoryFolder(); });

async function two(): Promise<void> {
  await at('Mac');
  await db.rides.bulkPut([ride('i1', 9), ride('i2', 14)]);
  await folderRound(folder);
  await at('iPhone');
  await db.rides.bulkPut([ride('f-a', 9), ride('f-b', 14)]);
  await folderRound(folder, { join: true });
}

describe('an activity deleted on one device', () => {
  it('goes from the other, though each knows it by a different id, and nothing else goes', async () => {
    await two();
    await at('Mac');
    await noteRideRemoved((await db.rides.get('i1'))!);
    await dropRideHere('i1');
    await folderRound(folder);
    await at('iPhone');
    const s = await folderRound(folder);
    expect(s.held).toBeUndefined();
    expect(await ids()).toEqual(['f-b']);
    // And it is not owed back to the first: both now say the same.
    await at('Mac');
    await folderRound(folder);
    expect(await ids()).toEqual(['i2']);
  });

  it('more than a few at once wait for the rider\'s say, and nothing is removed until then', async () => {
    await at('Mac');
    const many = Array.from({ length: REMOVALS_ASKED_ABOVE + 2 }, (_, i) => i + 1);
    await db.rides.bulkPut(many.map((h) => ride(`i${h}`, h)));
    await folderRound(folder);
    await at('iPhone');
    await db.rides.bulkPut(many.map((h) => ride(`f${h}`, h)));
    await folderRound(folder, { join: true });
    await at('Mac');
    for (const h of many) { await noteRideRemoved((await db.rides.get(`i${h}`))!); await dropRideHere(`i${h}`); }
    await folderRound(folder);
    await at('iPhone');
    const s = await folderRound(folder);
    expect(s.held?.removed.activities).toBe(many.length);
    expect((await ids()).length).toBe(many.length);
    expect(standingCount(await ridesRemoved())).toBe(0);
    await folderRound(folder, { allowRemovals: true });
    expect(await ids()).toEqual([]);
  });

  it('is shown in the preview a joining device sees, and removed only if it joins', async () => {
    await at('Mac');
    await db.rides.put(ride('i1', 9));
    await noteRideRemoved((await db.rides.get('i1'))!);
    await dropRideHere('i1');
    await folderRound(folder);
    await at('iPad');
    await db.rides.put(ride('f1', 9));
    const s = await folderRound(folder);
    expect(s.waiting?.removed.activities).toBe(1);
    expect(await ids()).toEqual(['f1']);
  });

  it('is not put in the folder by a device that still holds its file but no activity, nor taken in where it was removed', async () => {
    await at('Mac');
    await forgetRides();
    // A file left behind by an activity since deleted, and one whose activity is here.
    await db.files.bulkPut([{ id: 'gone', date: '2026-11-26', status: 'kept', bytes: bytesOf(1), size: 40, at: 'x' }, { id: 'i2', date: '2026-11-26', status: 'kept', bytes: bytesOf(2), size: 40, at: 'x' }]);
    await db.rides.put(ride('i2', 14));
    await folderRound(folder);
    await ridesPass(folder);
    const there = [...folder.bytes.keys()];
    expect(there).toEqual([`rides/2026/${nameOf(bytesOf(2))}`]);
    // Deleted here with its file's name known: another device never takes that file in.
    await noteRideRemoved((await db.rides.get('i2'))!, nameOf(bytesOf(2)));
    await dropRideHere('i2');
    await folderRound(folder);
    await at('iPhone');
    await forgetRides();
    await folderRound(folder, { join: true });
    const p = await ridesPass(folder);
    expect(p.taken).toBe(0);
    expect(await ids()).toEqual([]);
  });

  it('added again by hand, stands again: the removal is taken back on every device', async () => {
    await two();
    await at('Mac');
    const r = (await db.rides.get('i1'))!;
    await noteRideRemoved(r);
    await dropRideHere('i1');
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder);
    expect(await ids()).toEqual(['f-b']);
    await wait();
    // The rider adds its file again on the phone.
    expect(await takeBackRemoval(r)).toBe(true);
    await db.rides.put(ride('f-new', 9));
    await folderRound(folder);
    await at('Mac');
    await folderRound(folder);
    expect(removalOf(r, await ridesRemoved())).toBeUndefined();
    await at('iPhone');
    await folderRound(folder);
    expect(await ids()).toEqual(['f-b', 'f-new']);
  });
});
const standingCount = (l: { back?: boolean }[]) => l.filter((g) => !g.back).length;

describe('workouts sent to the bike computer', () => {
  it('travel as a list, each device adding to it, and one taken off is off everywhere', async () => {
    await at('Mac');
    await sendToComputer('lib-hills');
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder, { join: true });
    await sendToComputer('lib-flats');
    await folderRound(folder);
    expect((await sentNow()).map((s) => s.id).sort()).toEqual(['lib-flats', 'lib-hills']);
    await at('Mac');
    await folderRound(folder);
    expect((await sentNow()).map((s) => s.id).sort()).toEqual(['lib-flats', 'lib-hills']);
    await wait();
    await unsend('lib-hills');
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder);
    expect((await sentNow()).map((s) => s.id)).toEqual(['lib-flats']);
    // The lists are in each device's own file, where the bike computer reads them.
    const doc = JSON.parse(folder.files.get('devices/iPhone-aaaa.json')!);
    expect(doc.sent.map((s: { id: string; gone?: boolean }) => `${s.id}${s.gone ? ':off' : ''}`).sort()).toEqual(['lib-flats', 'lib-hills:off']);
  });
});

describe('the bike computer in the folder', () => {
  it('its file, which holds less than a full copy, is read like any other and removes nothing; files Antogo does not know are left alone', async () => {
    await at('Mac');
    await db.workouts.put({ id: 'w1', name: 'Hills', kind: 'ride', setting: 'any', steps: [], family: 'x', source: 'mine' } as never);
    await db.rides.put(ride('i1', 9));
    await folderRound(folder);
    await folder.write('devices/Ride-ab12.json', JSON.stringify({ app: 'Antogo Cycling', schema: 2, exportedAt: new Date().toISOString(), device: 'Ride-ab12', sent: [{ id: 'lib-x', at: new Date().toISOString(), gone: true }] }));
    await folder.write('routes/loop.gpx', '<gpx/>');
    await folder.write('ride-setup.json', '{}');
    const before = new Map(folder.files);
    const s = await folderRound(folder);
    expect(s.fault).toBeUndefined();
    expect(s.problems ?? []).toEqual([]);
    expect(s.devices?.find((d) => d.id === 'Ride-ab12')?.name).toBe('Antogo Cockpit');
    for (const id of ['Cockpit-zz99', 'Pilot-zz99']) expect(isBikeComputer(id)).toBe(true);
    expect(isBikeComputer('Mac-l8ud')).toBe(false);
    expect((await db.workouts.toArray()).length).toBe(1);
    expect(await ids()).toEqual(['i1']);
    expect(folder.files.get('routes/loop.gpx')).toBe(before.get('routes/loop.gpx'));
    expect(folder.files.get('ride-setup.json')).toBe('{}');
  });
});
