import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getSetting, setSetting, untracked } from './db';
import { DEVICE_VIA, MOVED, chooseDevices, deviceVia, readRemote, syncDevices } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderState } from './folderSync';
import { chooseWay, keepInStep } from './inStep';

/**
 * One way at a time (2 Dec 2026): a device is kept in step through a folder, through the note in Intervals.icu, or not
 * at all, and a device that moves to a folder leaves a mark in the note so the others cannot drift apart unnoticed.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const C = { athleteId: 'i1', apiKey: 'k' };
type Event = { id: number; name: string; description: string };
let events: Event[] = [];
let asked: string[] = [];
beforeEach(() => {
  events = []; asked = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    asked.push(`${method} ${new URL(url).pathname}`);
    const reply = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (method === 'GET') return reply(events);
    const body = JSON.parse(String(init?.body ?? '{}')) as Event;
    const m = /\/events\/(\d+)$/.exec(new URL(url).pathname);
    if (method === 'PUT' && m) { events = events.map((e) => (e.id === Number(m[1]) ? { ...e, ...body } : e)); return reply({}); }
    const e = { ...body, id: events.length + 1 }; events.push(e); return reply(e);
  }));
});
afterEach(() => vi.unstubAllGlobals());

type Dump = Record<string, unknown[]>;
const NAMES = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits', 'tombstones'];
const devices = new Map<string, Dump>();
let on = '';
async function at(name: string): Promise<void> {
  if (on) { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
  await db.delete(); await db.open();
  const d = devices.get(name);
  if (d) await untracked(async () => { for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]); });
  else await setSetting('deviceId', `${name}-aaaa`);
  on = name;
}
const workout = (id: string, name: string) => ({ id, name, kind: 'ride', setting: 'any', steps: [], family: 'x', source: 'mine' }) as never;
const writes = () => asked.filter((a) => !a.startsWith('GET'));

describe('one way at a time', () => {
  beforeEach(() => { devices.clear(); on = ''; });

  it('a device from before the choice is on the note, unless it was kept separate', async () => {
    await at('Mac');
    expect(await deviceVia()).toBe('note');
    await chooseDevices('separate', C);
    expect(await deviceVia()).toBe('off');
    await chooseDevices('sync', C);
    expect(await deviceVia()).toBe('note');
  });

  it('moving to a folder leaves a mark in the note, and this device then never touches the note', async () => {
    await at('Mac');
    await db.workouts.put(workout('w1', 'Hills'));
    await syncDevices(C);
    const folder = new MemoryFolder();
    const s = await chooseWay('folder', { store: folder, credentials: C });
    expect(s?.joined).toBeTruthy();
    expect(await deviceVia()).toBe('folder');
    const note = await readRemote(C);
    expect(note?.settings.find((x) => x.key === MOVED)?.value).toMatchObject({ device: 'Mac-aaaa' });
    asked = [];
    await db.workouts.put(workout('w2', 'Made after the move'));
    await syncDevices(C);
    await keepInStep(C);
    expect(asked).toEqual([]);
    expect([...folder.files.keys()]).toContain('devices/Mac-aaaa.json');
    expect(JSON.stringify(await readRemote(C))).not.toContain('Made after the move');
  });

  it('a device still on the note hears of the move, says so, and writes the note no more', async () => {
    await at('Mac');
    await db.workouts.put(workout('w1', 'Hills'));
    await syncDevices(C);
    await at('iPhone');
    await chooseDevices('sync', C);
    await at('Mac');
    await chooseWay('folder', { store: new MemoryFolder(), credentials: C });
    await at('iPhone');
    await db.workouts.put(workout('w3', 'Made on the phone'));
    asked = [];
    const s = await syncDevices(C);
    expect(s.moved?.device).toBe('Mac-aaaa');
    expect(writes()).toEqual([]);
    // Nothing of the phone's is lost: it is all still on the phone, for the folder when it is chosen there.
    expect((await db.workouts.toArray()).map((w) => w.id).sort()).toEqual(['w1', 'w3']);
  });

  it('choosing the note again clears the mark; switching off leaves everything on the device', async () => {
    await at('Mac');
    await db.workouts.put(workout('w1', 'Hills'));
    await syncDevices(C);
    const folder = new MemoryFolder();
    await chooseWay('folder', { store: folder, credentials: C });
    await chooseWay('note', { credentials: C });
    expect(await deviceVia()).toBe('note');
    expect(await getSetting(MOVED, null)).toBeNull();
    expect((await folderState()).joined).toBeUndefined();
    expect((await syncDevices(C)).moved).toBeUndefined();
    await chooseWay('off');
    expect(await getSetting(DEVICE_VIA, null)).toBe('off');
    asked = [];
    await keepInStep(C);
    expect(asked).toEqual([]);
    expect(await db.workouts.count()).toBe(1);
  });

  it('a rider with no Intervals.icu connection is kept in step through a folder all the same', async () => {
    await at('Mac');
    await db.workouts.put(workout('w1', 'Hills'));
    const folder = new MemoryFolder();
    await chooseWay('folder', { store: folder });
    expect(asked).toEqual([]);
    expect(folder.files.get('devices/Mac-aaaa.json')).toContain('Hills');
  });
});
