import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db, getSetting, setSetting } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';

/** The day's read in this device's file (5 Dec 2026): there for the bike computer, rewritten only when it changes. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
let folder: MemoryFolder;
beforeEach(async () => {
  await db.delete(); await db.open();
  await setSetting('deviceId', 'Mac-aaaa'); await setSetting(DEVICE_VIA, 'folder');
  folder = new MemoryFolder();
});
const read = (stance: string) => ({ date: '2026-12-05', at: '2026-12-05T08:00:00.000Z', stance, reasons: ['A reason.'], session: null });

it('is written into this device\'s file, and the file is left alone when nothing changed', async () => {
  await setSetting('dayReads', [read('rest')]);
  await folderRound(folder);
  const first = folder.files.get('devices/Mac-aaaa.json')!;
  expect(JSON.parse(first).dayReads).toEqual([read('rest')]);
  // dayReads is the device's own: not among the settings that travel.
  expect(JSON.parse(first).settings.some((s: { key: string }) => s.key === 'dayReads')).toBe(false);
  await folderRound(folder);
  expect(folder.files.get('devices/Mac-aaaa.json')).toBe(first);
  await setSetting('dayReads', [read('easy')]);
  await folderRound(folder);
  expect(JSON.parse(folder.files.get('devices/Mac-aaaa.json')!).dayReads[0].stance).toBe('easy');
});

it('another device\'s reads are never taken into this one', async () => {
  await folderRound(folder);
  await folder.write('devices/Cockpit-ab12.json', JSON.stringify({ app: 'Antogo Cycling', schema: 2, exportedAt: new Date().toISOString(), device: 'Cockpit-ab12', settings: [], workouts: [], planned: [], tombstones: [], dayReads: [read('rest')] }));
  await folder.write('devices/iPad-bbbb.json', JSON.stringify({ app: 'Antogo Cycling', schema: 2, exportedAt: new Date().toISOString(), device: 'iPad-bbbb', settings: [], workouts: [], planned: [], tombstones: [], dayReads: [read('easy')] }));
  const s = await folderRound(folder, { join: true });
  expect(s.fault).toBeUndefined();
  expect(await getSetting('dayReads', null)).toBeNull();
});
