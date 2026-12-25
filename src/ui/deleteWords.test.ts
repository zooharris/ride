import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from '../data/db';
import { ridesRemoved } from '../data/marks';
import { deleteRecording } from '../sync/records';
import { ridesPass } from '../data/folderRides';
import { MemoryFolder } from '../data/folder/store';
import { localDoc } from '../data/devicesync';
import { whatStays } from './deleteWords';
import type { Ride } from '../engine/types';

/** The question before an activity is deleted says what stays, and that is what stays (24 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const ride: Ride = { id: 'local-1', date: '2026-12-10', startTime: '2026-12-10T07:00:00', startUtc: '2026-12-10T12:00:00Z', name: 'Morning ride', type: 'Ride', sport: 'ride', seconds: 3600, distanceM: 30000, source: 'file' };
beforeEach(async () => {
  await db.delete(); await db.open();
  await db.rides.put(ride);
  await db.files.put({ id: ride.id, date: ride.date, status: 'kept', bytes: new Uint8Array(200).fill(7), size: 200, at: 'x' });
});

describe('what stays when an activity is deleted', () => {
  it('in a folder: the file by its name there, and the record', async () => {
    const f = new MemoryFolder();
    await setSetting('deviceVia', 'folder'); await setSetting('folderSync', { joined: '2026-12-01' });
    await ridesPass(f);
    const words = await whatStays(ride);
    await deleteRecording(ride.id);
    const left = [...f.bytes.keys()];
    expect(left).toHaveLength(1);
    expect(words).toContain(`Its name is ${left[0].split('/').pop()}`);
    expect(words).toContain('in “rides” in your Antogo folder');
    expect(words).toContain('and in your Antogo folder, so that');
    // The record: exactly what the words name, and the file's name.
    const [g] = await ridesRemoved();
    expect(Object.keys(g).filter((k) => !['k', 'at', 'files', 'startUtc'].includes(k)).sort()).toEqual(['date', 'distanceM', 'name', 'seconds', 'sport', 'startTime']);
    expect((await localDoc()).ridesRemoved).toHaveLength(1);
  });
  it('through Intervals.icu, or standing alone, names no folder', async () => {
    await setSetting('deviceVia', 'note'); await setSetting('intervals', { athleteId: 'i1', apiKey: 'k' });
    expect(await whatStays(ride)).toContain('private note in your Intervals.icu calendar');
    await setSetting('deviceVia', 'off');
    expect(await whatStays(ride)).not.toMatch(/folder|Intervals/);
  });
});
