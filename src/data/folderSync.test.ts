import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, saveProfile, setSetting, getSetting, untracked } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderCheck, folderRound, folderState, REMOVALS_ASKED_ABOVE } from './folderSync';

/**
 * Devices kept in step through a folder (2 Dec 2026), acted out as two and three devices sharing one folder. Each
 * "device" is the whole of the app's store, put away and brought back, so what one writes to the folder is all the
 * others ever see of it.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
type Dump = Record<string, unknown[]>;
const NAMES = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits', 'tombstones'];
const devices = new Map<string, Dump>();
let on = '';
async function put(): Promise<void> { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
/** Switch to a device, new or seen before. */
async function at(name: string): Promise<void> {
  if (on) await put();
  await db.delete(); await db.open();
  const d = devices.get(name);
  // Brought back exactly as it was put away: the times kept with each thing are its own.
  if (d) await untracked(async () => { for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]); });
  else { await setSetting('deviceId', `${name}-aaaa`); await setSetting(DEVICE_VIA, 'folder'); }
  on = name;
}
const wait = (ms = 6) => new Promise((r) => setTimeout(r, ms));
const workout = (id: string, name: string) => ({ id, name, kind: 'ride', setting: 'any', steps: [], family: 'x', source: 'mine' }) as never;
const names = async () => (await db.workouts.toArray()).map((w) => `${w.id}:${w.name}`).sort();
const P = (hoursPerWeek: number, more: object = {}) => ({ units: 'metric', ftp: 200, hoursPerWeek, ...more }) as never;

let folder: MemoryFolder;
beforeEach(async () => { devices.clear(); on = ''; folder = new MemoryFolder(); });

describe('the first device, and the second', () => {
  it('an empty folder is joined at once, and this device writes only its own file', async () => {
    await at('Mac');
    await db.workouts.put(workout('w1', 'Hills'));
    const s = await folderRound(folder);
    expect(s.joined).toBeTruthy();
    expect(s.waiting).toBeUndefined();
    expect([...folder.files.keys()].sort()).toEqual(['antogo-folder.json', 'devices/Mac-aaaa.json']);
    // Nothing changed: nothing written again.
    folder.writes = [];
    await folderRound(folder);
    expect(folder.writes).toEqual([]);
  });

  it('a second device finding data is shown what joining would do, and nothing is combined until it says so', async () => {
    await at('Mac');
    await db.workouts.bulkPut([workout('w1', 'Hills'), workout('w2', 'Flats')]);
    await folderRound(folder);
    await at('iPhone');
    await db.workouts.put(workout('w9', 'Mine alone'));
    const s = await folderRound(folder);
    expect(s.joined).toBeUndefined();
    expect(s.waiting?.added.workouts).toBe(2);
    expect(s.waiting?.adds).toBe(true);
    expect(s.waiting?.devices.map((d) => d.id)).toEqual(['Mac-aaaa']);
    expect(await names()).toEqual(['w9:Mine alone']);
    expect([...folder.files.keys()]).not.toContain('devices/iPhone-aaaa.json');
    // The rider says yes.
    const j = await folderRound(folder, { join: true });
    expect(j.joined).toBeTruthy();
    expect(await names()).toEqual(['w1:Hills', 'w2:Flats', 'w9:Mine alone']);
    // And the first hears of the second's at its next round.
    await at('Mac');
    await folderRound(folder);
    expect(await names()).toEqual(['w1:Hills', 'w2:Flats', 'w9:Mine alone']);
  });
});

async function two(): Promise<void> {
  await at('Mac');
  await saveProfile(P(6));
  await db.workouts.bulkPut([workout('w1', 'Hills'), workout('w2', 'Flats')]);
  await folderRound(folder);
  await at('iPhone');
  await folderRound(folder, { join: true });
  await at('Mac');
  await folderRound(folder);
}

describe('two and three devices in step', () => {
  it('both changed while apart: the later change to each thing wins, on both', async () => {
    await two();
    await db.workouts.put(workout('w1', 'Hills, by the Mac'));
    await saveProfile(P(8), {}, P(6));
    await at('iPhone');
    await wait();
    await db.workouts.put(workout('w2', 'Flats, by the phone'));
    await db.workouts.put(workout('w1', 'Hills, by the phone, later'));
    await folderRound(folder);
    await at('Mac');
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder);
    const want = ['w1:Hills, by the phone, later', 'w2:Flats, by the phone'];
    expect(await names()).toEqual(want);
    expect((await db.profile.get('me') as never as { hoursPerWeek: number }).hoursPerWeek).toBe(8);
    await at('Mac');
    expect(await names()).toEqual(want);
  });

  it('a deletion travels as a marker, and the other device\'s file is never removed', async () => {
    await two();
    await db.workouts.delete('w2');
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder);
    expect(await names()).toEqual(['w1:Hills']);
    expect([...folder.files.keys()].sort()).toEqual(['antogo-folder.json', 'devices/Mac-aaaa.json', 'devices/iPhone-aaaa.json']);
  });

  it('a third device rejoining after weeks cannot put older things back', async () => {
    await two();
    await at('iPad');
    await folderRound(folder, { join: true });
    // The iPad sleeps. Meanwhile the others move on.
    await at('Mac');
    await wait();
    await db.workouts.put(workout('w1', 'Hills, renamed since'));
    await db.workouts.delete('w2');
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder);
    // The iPad wakes with its old copy.
    await at('iPad');
    await folderRound(folder);
    expect(await names()).toEqual(['w1:Hills, renamed since']);
    await at('Mac');
    await folderRound(folder);
    expect(await names()).toEqual(['w1:Hills, renamed since']);
  });

  it('more than a few removals in one round are held until the rider says so', async () => {
    await at('Mac');
    const many = Array.from({ length: REMOVALS_ASKED_ABOVE + 3 }, (_, i) => workout(`w${i}`, `Ride ${i}`));
    await db.workouts.bulkPut(many);
    await folderRound(folder);
    await at('iPhone');
    await folderRound(folder, { join: true });
    await at('Mac');
    await wait();
    await db.workouts.clear();
    await folderRound(folder);
    await at('iPhone');
    const held = await folderRound(folder);
    expect(held.held?.removed.workouts).toBe(REMOVALS_ASKED_ABOVE + 3);
    expect((await db.workouts.count())).toBe(REMOVALS_ASKED_ABOVE + 3);
    const done = await folderRound(folder, { allowRemovals: true });
    expect(done.held).toBeUndefined();
    expect(await db.workouts.count()).toBe(0);
  });
});

describe('a device that has not joined, and files that have not arrived', () => {
  it('waits, joins nothing, and shows the preview once the file is here', async () => {
    await at('Mac');
    await db.workouts.bulkPut([workout('w1', 'Hills'), workout('w2', 'Flats')]);
    await folderRound(folder);
    await at('iPhone');
    folder.arriving.add('devices/Mac-aaaa.json');
    const s = await folderRound(folder);
    expect(s.joined).toBeUndefined();
    expect(s.arriving).toEqual(['Mac-aaaa.json']);
    expect([...folder.files.keys()]).not.toContain('devices/iPhone-aaaa.json');
    folder.arriving.clear();
    const t = await folderRound(folder);
    expect(t.joined).toBeUndefined();
    expect(t.waiting?.added.workouts).toBe(2);
    expect((await folderRound(folder, { join: true })).joined).toBeTruthy();
  });
});

describe('faults in the storage', () => {
  it('a file still arriving, or cut short, is set aside and named; the round carries on', async () => {
    await two();
    await at('iPad');
    await folderRound(folder, { join: true });
    await at('Mac');
    await db.workouts.put(workout('w5', 'New on the Mac'));
    await folderRound(folder);
    await at('iPhone');
    folder.arriving.add('devices/iPad-aaaa.json');
    let s = await folderRound(folder);
    expect(s.problems).toEqual([{ file: 'iPad-aaaa.json', kind: 'arriving' }]);
    expect(await names()).toContain('w5:New on the Mac');
    folder.arriving.clear();
    folder.files.set('devices/iPad-aaaa.json', folder.files.get('devices/iPad-aaaa.json')!.slice(0, 40));
    s = await folderRound(folder);
    expect(s.problems?.[0].kind).toBe('arriving');
    expect(s.fault).toBeUndefined();
  });

  it('a file that is not Antogo\'s is named and left alone', async () => {
    await two();
    folder.files.set('devices/notes.json', '{"hello":1}');
    const s = await folderRound(folder);
    expect(s.problems).toEqual([{ file: 'notes.json', kind: 'unreadable' }]);
    expect(folder.files.get('devices/notes.json')).toBe('{"hello":1}');
  });

  it('a conflicting copy made by the storage service is read, and named', async () => {
    await two();
    await at('iPhone');
    await wait();
    await db.workouts.put(workout('w7', 'Only in the conflicting copy'));
    await folderRound(folder);
    // The service keeps the phone's newer file as a "conflicted copy" and puts an older one back under its name.
    const newer = folder.files.get('devices/iPhone-aaaa.json')!;
    folder.files.set('devices/iPhone-aaaa (conflicted copy).json', newer);
    await at('Mac');
    const s = await folderRound(folder);
    expect(s.problems?.some((p) => p.kind === 'conflict' && p.file === 'iPhone-aaaa (conflicted copy).json')).toBe(true);
    expect(await names()).toContain('w7:Only in the conflicting copy');
  });

  it('a folder that disappears is said, nothing is lost, and the round works again when it returns', async () => {
    await two();
    await db.workouts.put(workout('w8', 'Made while the folder was gone'));
    folder.gone = true;
    const s = await folderRound(folder);
    expect(s.fault?.kind).toBe('unreachable');
    expect(await names()).toContain('w8:Made while the folder was gone');
    folder.gone = false;
    const back = await folderRound(folder);
    expect(back.fault).toBeUndefined();
    await at('iPhone');
    await folderRound(folder);
    expect(await names()).toContain('w8:Made while the folder was gone');
  });

  it('a folder that cannot be written to is said', async () => {
    await at('Mac');
    folder.readOnly = true;
    const s = await folderRound(folder);
    expect(s.fault?.kind).toBe('unwritable');
  });
});

describe('what never goes into the folder, and switching off', () => {
  it('keys stay on the device', async () => {
    await at('Mac');
    await setSetting('intervals', { athleteId: 'i1', apiKey: 'SECRET-ONE' });
    await setSetting('claudeKey', 'SECRET-TWO');
    await setSetting('garminPersonalKey', 'SECRET-THREE');
    await folderRound(folder);
    const all = [...folder.files.values()].join('\n');
    expect(all).not.toContain('SECRET');
    expect(all).not.toContain('folderHold');
  });

  it('a device not set to the folder neither reads nor writes it', async () => {
    await two();
    await at('iPhone');
    await setSetting(DEVICE_VIA, 'off');
    folder.writes = [];
    await db.workouts.put(workout('w6', 'Stays here'));
    await folderRound(folder);
    expect(folder.writes).toEqual([]);
    expect(await getSetting(DEVICE_VIA, null)).toBe('off');
    expect((await folderState()).joined).toBeTruthy();
  });
});

describe('the folder check', () => {
  it('passes on a working folder, and sees the other device\'s check, by the name its rider gave it (10 Dec 2026)', async () => {
    await at('Mac');
    await setSetting('deviceName', 'Kitchen Mac');
    const a = await folderCheck(folder);
    expect(a.map((s) => [s.step, s.ok])).toEqual([['write', true], ['read', true], ['list', true], ['hold', true], ['others', true]]);
    expect(a[4].words).toContain('No other device');
    await at('iPhone');
    const b = await folderCheck(folder);
    expect(b[4].words).toBe('Seen here from your other devices: Kitchen Mac.');
    expect(b[4].words).not.toContain('Mac-aaaa');
  });
  it('says plainly when the folder cannot be written to', async () => {
    await at('Mac');
    folder.readOnly = true;
    const a = await folderCheck(folder);
    expect(a).toHaveLength(1);
    expect(a[0].ok).toBe(false);
  });
});
