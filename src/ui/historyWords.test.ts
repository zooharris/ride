import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from '../data/db';
import { DEVICE_CHOICE, DEVICE_VIA } from '../data/devicesync';
import { inStepNow, keptLines, otherDevicesWords, sourceWords } from './historyWords';
import { activitySources } from '../sync/keeper';
import { applyNumbers } from './testService';
import type { Ride } from '../engine/types';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
beforeEach(async () => { for (const t of db.tables) await t.clear(); });
const connect = () => setSetting('intervals', { athleteId: 'i1', apiKey: 'k' });

describe('what Settings, History says of the other devices (23 Dec 2026)', () => {
  it('goes by how this device is kept in step', async () => {
    expect(await inStepNow()).toBe('separate');                       // nothing set up: nothing is shared
    await connect(); expect(await inStepNow()).toBe('intervals');
    await setSetting(DEVICE_CHOICE, 'separate'); expect(await inStepNow()).toBe('separate');
    await setSetting(DEVICE_VIA, 'folder'); expect(await inStepNow()).toBe('folder');
    await setSetting(DEVICE_VIA, 'off'); expect(await inStepNow()).toBe('separate');
  });
  it('a saved copy still waiting for an answer shares nothing yet', async () => {
    await connect(); await setSetting('deviceSync', { waiting: { savedAt: '2026-12-01T00:00:00Z' } });
    expect(await inStepNow()).toBe('separate');
  });
  it('only the folder is said to carry activities', () => {
    expect(otherDevicesWords('folder').rest).toContain('goes into your Antogo folder as its original file');
    expect(otherDevicesWords('folder').rest).not.toMatch(/each of your devices|do not travel|stay on/);
    expect(otherDevicesWords('intervals').rest).toContain('do not travel this way');
    expect(otherDevicesWords('separate').rest).toContain('stay on this device');
  });
});

describe('a rider with nothing connected (24 Dec 2026)', () => {
  const ride = (id: string, x: Partial<Ride> = {}) => ({ id, date: '2026-12-01', startTime: '2026-12-01T08:00:00', name: id, type: 'Ride', sport: 'ride', seconds: 3600, ...x } as Ride);
  const day = (d: string) => d;
  it('is told nothing of Intervals.icu under History, and a ride ridden in Antogo is not a file they added', async () => {
    await db.rides.bulkPut([ride('file-1', { source: 'file' }), ride('file-2', { source: 'file' }), ride('file-3', { source: 'file' })]);
    await db.activityEdits.put({ id: 'file-3', date: '2026-12-01', source: 'veloiq' } as never);
    const s = await activitySources();
    expect(s).toEqual({ player: 1, garmin: 0, files: 2, service: 0 });
    const l = keptLines({ kept: 3, none: 0, total: 3 }, false, day, '1.5 MB');
    const all = [...sourceWords(s), l.why, l.whole, l.files].join(' ');
    expect(all).not.toMatch(/Intervals|Garmin/);
    expect(all).toContain('**1** ridden in Antogo');
    expect(all).toContain('**2** from files you added');
    expect(l.files).toBe('Original files: **3** of **3** activities (1.5 MB).');
  });
  it('one who has connected Intervals.icu still reads what it holds', () => {
    expect(sourceWords({ player: 0, garmin: 2, files: 0, service: 5 })).toEqual(['**5** from Intervals.icu', '**2** straight from Garmin']);
    expect(sourceWords({ player: 0, garmin: 0, files: 0, service: 5 })).toEqual([]);
    const l = keptLines({ from: '2020-01-02', kept: 4, none: 1, total: 5 }, true, day, '2 MB');
    expect(l.whole).toContain('Everything Intervals.icu holds for you, which starts on **2020-01-02**');
    expect(l.files).toContain('1 has no file at Intervals.icu');
  });
  it('is not offered a service after saving a number (fault 49)', async () => {
    await db.profile.put({ id: 'me', name: 'A', ftp: 200, lthr: 160, maxHr: 180, restingHr: 50, weightKg: 70, hoursPerWeek: 5, rideDays: [1], basis: 'power', units: 'metric', updatedAt: '2026-12-01T00:00:00Z' } as never);
    expect((await applyNumbers({ ftp: 218 }, 'FTP 218 W')).text).toBe('Saved: FTP 218 W.');
  });
});
