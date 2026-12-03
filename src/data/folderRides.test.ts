import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, setSetting, untracked } from './db';
import { MemoryFolder } from './folder/store';
import { forgetRides, nameOf, ridesPass, ridesProgress } from './folderRides';
import { fillDay, wellnessPass } from './folderWellness';

/**
 * Activities and wellness through the folder (stage two, 2 Dec 2026), acted out as devices sharing one folder. Taking a
 * file in is the importer's own act, which has its own tests; here it is stood in for, so what is tested is which
 * files are put, which are taken, and that nothing is put or taken twice.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const took: string[] = [];
vi.mock('../import/readers', () => ({
  NOT_ACTIVITY: 'not-activity',
  readActivityFile: async (name: string, bytes: Uint8Array) => (bytes[0] === 0 ? 'not-activity' : bytes[0] === 255 ? undefined : { name, first: bytes[0] }),
}));
vi.mock('../import/importer', () => ({
  addActivity: async (parsed: { name: string; first: number }, bytes: Uint8Array) => {
    // The duplicate rule, stood in for: a recording this device already holds is not a new activity.
    const id = `r${parsed.first}`;
    if (await db.rides.get(id)) { await db.files.put({ id, date: '2026-11-07', status: 'kept', bytes, size: bytes.byteLength, at: 'x' }); return 'already'; }
    await db.rides.put({ id, date: '2026-11-07' } as never);
    await db.files.put({ id, date: '2026-11-07', status: 'kept', bytes, size: bytes.byteLength, at: 'x' });
    took.push(id);
    return { id };
  },
  pairAdded: async () => undefined,
  mergeFileCopies: async () => 0,
}));
vi.mock('../sync/syncService', () => ({ startChangeOver: async () => 0 }));

type Dump = Record<string, unknown[]>;
const NAMES = ['settings', 'rides', 'files', 'wellness'];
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
const file = (n: number, len = 40) => { const b = new Uint8Array(len).fill(7); b[0] = n; return b; };
const keep = async (n: number, date = '2026-11-07') => { await db.rides.put({ id: `r${n}`, date } as never); await db.files.put({ id: `r${n}`, date, status: 'kept', bytes: file(n), size: 40, at: 'x' }); };
const all = async (folder: MemoryFolder) => { for (let i = 0; i < 20; i++) { const p = await ridesPass(folder); if (p.toSend + p.toTake === 0) return p; } return ridesProgress(); };
let folder: MemoryFolder;
beforeEach(async () => { devices.clear(); on = ''; took.length = 0; folder = new MemoryFolder(); await at('Mac'); await forgetRides(); });

describe('activities through the folder', () => {
  it('a file is named from its contents: the same recording, the same name', () => {
    expect(nameOf(file(1))).toBe(nameOf(file(1)));
    expect(nameOf(file(1))).not.toBe(nameOf(file(2)));
    const fit = new Uint8Array(20); fit.set([0x2e, 0x46, 0x49, 0x54], 8);
    expect(nameOf(fit)).toMatch(/^20-[0-9a-f]{8}\.fit$/);
  });

  it('a device puts its kept files there once, under the year, and another takes them in once', async () => {
    await keep(1); await keep(2, '2025-06-01');
    await db.files.put({ id: 'r9', date: '2026-01-01', status: 'none', at: 'x' });
    await all(folder);
    expect([...folder.bytes.keys()].sort()).toEqual([`rides/2025/${nameOf(file(2))}`, `rides/2026/${nameOf(file(1))}`]);
    folder.writes = [];
    await all(folder);
    expect(folder.writes).toEqual([]);
    await at('iPhone');
    const p = await all(folder);
    expect(took.sort()).toEqual(['r1', 'r2']);
    expect(p.taken).toBe(2);
    // Nothing written back for what it took, and nothing taken twice.
    folder.writes = []; took.length = 0;
    await all(folder);
    expect(folder.writes).toEqual([]);
    expect(took).toEqual([]);
  });

  it('two devices holding the same recording store it once', async () => {
    await keep(1);
    await all(folder);
    await at('iPhone');
    await keep(1);
    folder.writes = [];
    await all(folder);
    expect(folder.writes).toEqual([]);
    expect(took).toEqual([]);
    expect(folder.bytes.size).toBe(1);
  });

  it('a file put there by anything else, under any name, is taken in; what is not an activity is left alone', async () => {
    folder.bytes.set('rides/2026/Morning ride from Antogo Ride.fit', file(5));
    folder.bytes.set('rides/2026/notes.txt', file(0));
    folder.bytes.set('rides/2026/broken.fit', file(255));
    await all(folder);
    expect(took).toEqual(['r5']);
    expect(folder.bytes.has('rides/2026/notes.txt')).toBe(true);
    expect(folder.bytes.has('rides/2026/broken.fit')).toBe(true);
    // Its file is then this device's too, and is not put there a second time under the name Antogo would give it.
    await all(folder);
    expect([...folder.bytes.keys()].filter((k) => k.endsWith(nameOf(file(5))))).toEqual([]);
    expect(folder.bytes.size).toBe(3);
  });

  it('a file listed but not yet delivered waits, and is taken in when it arrives', async () => {
    await keep(1);
    await all(folder);
    await at('iPhone');
    const path = `rides/2026/${nameOf(file(1))}`;
    folder.arriving.add(path);
    const p = await all(folder);
    expect(p.waiting).toBe(1);
    expect(took).toEqual([]);
    folder.arriving.clear();
    await all(folder);
    expect(took).toEqual(['r1']);
  });

  it('many files go a few at a time until none is left', async () => {
    for (let n = 1; n <= 30; n++) await keep(n);
    const first = await ridesPass(folder);
    expect(first.toSend).toBeGreaterThan(0);
    await all(folder);
    expect(folder.bytes.size).toBe(30);
  });

  it('a folder that cannot be reached is said, and nothing is lost', async () => {
    await keep(1);
    folder.gone = true;
    const p = await ridesPass(folder);
    expect(p.fault).toBeTruthy();
    folder.gone = false;
    await all(folder);
    expect(folder.bytes.size).toBe(1);
  });
});

describe('wellness through the folder', () => {
  it('a day is filled only with what is missing; nothing held is replaced', () => {
    expect(fillDay(undefined, { date: '2026-12-01', hrv: 50 } as never)).toEqual({ date: '2026-12-01', hrv: 50 });
    expect(fillDay({ date: '2026-12-01', hrv: 44 } as never, { date: '2026-12-01', hrv: 50, restingHr: 48 } as never)).toEqual({ date: '2026-12-01', hrv: 44, restingHr: 48 });
    expect(fillDay({ date: '2026-12-01', hrv: 44 } as never, { date: '2026-12-01', hrv: 50 } as never)).toBeUndefined();
  });

  it('a device shares its days; another takes the days and readings it lacks, and each writes only its own file', async () => {
    await db.wellness.bulkPut([{ date: '2024-05-01', hrv: 40 }, { date: '2026-12-01', hrv: 44, restingHr: 48 }] as never[]);
    expect((await wellnessPass(folder)).wrote).toBe(true);
    expect((await wellnessPass(folder)).wrote).toBe(false);
    await at('iPhone');
    await db.wellness.put({ date: '2026-12-01', hrv: 51 } as never);
    const r = await wellnessPass(folder);
    expect(r.filled).toBe(2);
    expect(await db.wellness.get('2024-05-01')).toMatchObject({ hrv: 40 });
    expect(await db.wellness.get('2026-12-01')).toMatchObject({ hrv: 51, restingHr: 48 });
    expect([...folder.files.keys()].sort()).toEqual(['wellness/Mac-aaaa.json', 'wellness/iPhone-aaaa.json']);
  });
});
