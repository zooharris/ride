import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getSetting, setSetting } from './db';
import { DEVICE_VIA, deviceId, deviceKind, deviceName, localDoc, setAppKind } from './devicesync';
import { checkName, checkText, devicesWords, deviceWords, deviceWordsFirst } from './deviceWords';
import { MemoryFolder } from './folder/store';
import { folderCheck, folderRound } from './folderSync';
import { appDevice, thisDevice } from '../shell';

/**
 * The rider's devices, in the rider's words (10 Dec 2026). The folder check's last line listed the other devices by
 * their codes ("Mac-l8ud, iPhone-i8xm"), and an iPad, which tells a web page it is a Mac, was "Mac-…". A device is now
 * named as its rider named it, or by what it is; its code never shows, and never changes.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const CODE = /\b(Mac|iPhone|iPad|Android|Windows|device)-[a-z0-9]{4}\b/;

describe('a device in words', () => {
  it('by the name its rider gave it, or by what it is; never by its code', () => {
    expect(deviceWords({ id: 'Mac-l8ud', name: 'Kitchen Mac' })).toBe('Kitchen Mac');
    expect(deviceWords({ id: 'Mac-l8ud', name: 'iPad' })).toBe('an iPad');
    expect(deviceWords({ id: 'iPhone-i8xm', name: 'iPhone' })).toBe('an iPhone');
    expect(deviceWords({ id: 'Mac-l8ud', name: 'Safari on an iPad' })).toBe('Safari on an iPad');
    // Nothing known but the code: it says only what the device took itself for, and an iPad took itself for a Mac.
    expect(deviceWords({ id: 'Mac-l8ud' })).toBe('a Mac or an iPad');
    expect(deviceWords({ id: 'iPhone-i8xm' })).toBe('an iPhone');
    expect(deviceWords({ id: 'Cockpit-ab12' })).toBe('Antogo Cockpit');
    expect(deviceWords({})).toBe('a device');
    expect(deviceWordsFirst({ id: 'Mac-l8ud', name: 'Mac' })).toBe('A Mac');
    expect(deviceWordsFirst({ name: 'alex’s iPad' })).toBe('alex’s iPad');
  });

  it('several: two alike are counted, never told apart by a code', () => {
    const words = devicesWords([{ id: 'Mac-aaaa', name: 'Mac' }, { id: 'Mac-bbbb', name: 'Mac' }, { id: 'iPhone-cccc', name: 'Road iPhone' }, { id: 'Mac-dddd', name: 'iPad' }]);
    expect(words).toBe('2 Macs, Road iPhone and an iPad');
    expect(devicesWords([{ id: 'Mac-aaaa' }, { id: 'Mac-bbbb' }])).toBe('2 Macs or iPads');
    expect(devicesWords([{ id: 'x', name: 'Chrome on a Mac' }, { id: 'y', name: 'Chrome on a Mac' }])).toBe('Chrome on 2 Macs');
    expect(devicesWords([{ id: 'x', name: 'Studio' }, { id: 'y', name: 'Studio' }])).toBe('2 devices called “Studio”');
    expect(devicesWords([])).toBe('');
    expect(words).not.toMatch(CODE);
  });

  it('the check file carries the name on a line of its own; the first line is as it always was', () => {
    const text = checkText('Mac-aaaa', 'Kitchen Mac', '2026-12-10T08:00:00.000Z');
    expect(text.split('\n')[0]).toBe('Antogo folder check, Mac-aaaa, 2026-12-10T08:00:00.000Z');
    expect(checkName(text)).toBe('Kitchen Mac');
    // A check file from a copy of the app from before (one line), or from the bike computer, or not Antogo's at all.
    expect(checkName('Antogo folder check, Mac-aaaa, 2026-12-09T08:00:00.000Z')).toBeUndefined();
    expect(checkName('Antogo folder check, Mac-aaaa, x\nnot json')).toBeUndefined();
    expect(checkName(null)).toBeUndefined();
  });
});

type Dump = Record<string, unknown[]>;
const NAMES = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits', 'tombstones'];
const devices = new Map<string, Dump>();
let on = '';
async function at(name: string, code = `${name}-aaaa`): Promise<void> {
  if (on) { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
  await db.delete(); await db.open();
  const d = devices.get(name);
  if (d) for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]);
  else { await setSetting('deviceId', code); await setSetting(DEVICE_VIA, 'folder'); }
  on = name;
}

describe('the folder check names the other devices', () => {
  let folder: MemoryFolder;
  beforeEach(() => { devices.clear(); on = ''; folder = new MemoryFolder(); });

  it('as named, or by what each is; a device on an earlier version by its name in its file, else by what its code says', async () => {
    // The iPad, set up before (its code begins "Mac"), and named by its rider.
    await at('iPad', 'Mac-ipad');
    await setSetting('deviceName', 'Kitchen iPad');
    await folderCheck(folder);
    // A device on an earlier version: a check file of one line, with nothing else of it in the folder.
    await folder.write('checks/Mac-l8ud.txt', 'Antogo folder check, Mac-l8ud, 2026-12-09T08:00:00.000Z');
    // Another on an earlier version, whose file of data is in the folder with its name.
    await folder.write('checks/iPhone-i8xm.txt', 'Antogo folder check, iPhone-i8xm, 2026-12-09T08:00:00.000Z');
    await folder.write('devices/iPhone-i8xm.json', JSON.stringify({ app: 'Antogo Cycling', schema: 2, exportedAt: '2026-12-09T08:00:00.000Z', device: 'iPhone-i8xm', deviceName: 'iPhone', settings: [], workouts: [], planned: [], tombstones: [] }));
    await at('Mac');
    await folderRound(folder, { join: true });
    const steps = await folderCheck(folder);
    const last = steps.find((s) => s.step === 'others')!.words;
    expect(last).toBe('Seen here from your other devices: an iPhone, Kitchen iPad and a Mac or an iPad.');
    expect(last).not.toMatch(CODE);
    // Every step passed, and this device's own file still opens with the line every version reads.
    expect(steps.every((s) => s.ok)).toBe(true);
    expect(folder.files.get('checks/Mac-aaaa.txt')!.split('\n')[0]).toMatch(/^Antogo folder check, Mac-aaaa, \d{4}-/);
  });

  it('a check file still arriving is named as last known, and the check carries on', async () => {
    await at('Mac');
    folder.files.set('checks/Mac-zzzz.txt', 'x');
    folder.arriving.add('checks/Mac-zzzz.txt');
    const steps = await folderCheck(folder);
    expect(steps.find((s) => s.step === 'others')!.words).toBe('Seen here from your other devices: a Mac or an iPad.');
  });

  it('a build-440 device\'s own check, done its way (its whole file read back), passes beside the new files', async () => {
    await at('Mac');
    await folderCheck(folder);
    // Build 440 writes its one line, reads it back whole, and lists the folder: nothing of the others' is read.
    const mine = 'Antogo folder check, iPhone-old1, 2026-12-10T09:00:00.000Z';
    await folder.write('checks/iPhone-old1.txt', mine);
    expect(await folder.read('checks/iPhone-old1.txt')).toBe(mine);
    expect((await folder.list('checks')).map((e) => e.name).sort()).toEqual(['Mac-aaaa.txt', 'iPhone-old1.txt'].sort());
  });
});

describe('an iPad is an iPad, and keeps its code', () => {
  afterEach(() => { vi.unstubAllGlobals(); setAppKind(() => null, () => null); });

  it('what it is: from the app\'s own side, else the page\'s signs; in a browser, by its touch screen', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    vi.stubGlobal('navigator', { userAgent: mac, maxTouchPoints: 5 });
    expect(deviceKind('ios')).toBe('iPad');
    expect(deviceKind('ios', 'iPad')).toBe('iPad');
    expect(deviceKind(null)).toBe('Safari on an iPad');
    vi.stubGlobal('navigator', { userAgent: mac, maxTouchPoints: 0 });
    // In the iPhone and iPad app the pages may not see the touch screen yet: a page saying "Mac" there is an iPad.
    expect(deviceKind('ios')).toBe('iPad');
    expect(deviceKind('mac')).toBe('Mac');
    expect(deviceKind(null)).toBe('Safari on a Mac');
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 });
    expect(deviceKind('ios')).toBe('iPhone');
  });

  it('the pages\' "this iPad", in the iPhone and iPad app', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 });
    vi.stubGlobal('window', { antogoApp: { kind: 'ios' } });
    expect(appDevice()).toBe('iPad');
    expect(thisDevice()).toBe('this iPad');
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 });
    expect(thisDevice()).toBe('this iPhone');
    vi.stubGlobal('window', { antogoApp: { kind: 'mac' } });
    expect(appDevice()).toBe('Mac');
    expect(thisDevice()).toBe('this computer');
  });

  it('an iPad set up before keeps its code; its name says iPad; a name its rider gave is never replaced', async () => {
    devices.clear(); on = '';
    await at('iPad', 'Mac-ipad');
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 });
    setAppKind(() => 'ios', () => 'iPad');
    expect(await deviceId()).toBe('Mac-ipad');
    expect(await deviceName()).toBe('iPad');
    const doc = await localDoc();
    expect(doc.device).toBe('Mac-ipad');
    expect(doc.deviceName).toBe('iPad');
    await setSetting('deviceName', 'Studio');
    expect(await deviceName()).toBe('Studio');
    expect(await getSetting('deviceId', null)).toBe('Mac-ipad');
  });
});
