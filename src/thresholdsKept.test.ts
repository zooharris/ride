import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryFolder } from './cycling/data/folder/store';
import { mergeProfile } from './cycling/engine/profileMerge';
import type { Profile } from './cycling/engine/types';
import { deviceDoc, numbersFrom, readShared } from './link';
import { defaults, type Settings } from './settings';
import { setupBody } from './setupBackup';

/**
 * No threshold or zone table is ever lost as a side effect (the platform's rule of 22 Dec 2026), in Cockpit: whatever a
 * copy in the Antogo folder lacks, and in whatever order the copies are read. The numbers are made up.
 */
const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
g.window ??= globalThis;
g.document ??= { addEventListener() {}, hidden: false };
let hub: typeof import('./hub').hub;
beforeAll(async () => { hub = (await import('./hub')).hub; });

type P = Profile & { id: 'me'; updatedAt?: string };
const T: Partial<Profile> = {
  ftp: 251, ftpSetOn: '2026-10-02', lthr: 158, lthrSetOn: '2026-10-03', footLthr: 163, maxHr: 187, thresholdPaceSec: 300,
  vt1Ve: 51, vt2Ve: 72.5, breathSetOn: '2026-10-04',
  powerZoneMode: 'abs', powerZonePcts: [54, 74, 89, 104, 119, 149], powerZoneWatts: [135, 186, 223, 261, 299, 374],
  hrZoneMode: 'abs', hrZonePcts: [80, 88, 93, 99, 102, 106], hrZoneTops: [126, 139, 147, 156, 161, 168],
  footHrZoneMode: 'abs', footHrZonePcts: [79, 87, 92, 98, 101, 105], footHrZoneTops: [129, 142, 150, 160, 165, 171],
  breathZoneMode: 'abs', breathZonePcts: [60, 70, 100, 118], breathZoneTops: [43, 51, 72.5, 85.5],
};
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T08:00:00.000Z`;
/** The copy that has them all, each number known to have been set on 2 December. */
const full = (over: object = {}): P => ({ name: 'R', restingHr: 50, weightKg: 80, units: 'metric', ...T, id: 'me', updatedAt: day(2), changed: { '*': day(1), ...Object.fromEntries(Object.keys(T).map((k) => [k, day(2)])) }, ...over }) as P;
/** The fault of 22 December: an older version, whose copy has none of these, saves a weight later and so writes its whole profile. */
const older = (over: object = {}): P => ({ name: 'R', restingHr: 50, weightKg: 81, units: 'metric', ftp: 251, lthr: 158, maxHr: 187, id: 'me', updatedAt: day(20), ...over }) as P;
/** The same loss as a newer version passed it on: each missing number stamped as changed when the older copy was written. */
const passedOn = (): P => ({ ...older(), changed: { '*': day(1), ...Object.fromEntries(Object.keys(T).filter((k) => !['ftp', 'lthr', 'maxHr'].includes(k)).map((k) => [k, day(20)])), weightKg: day(20) } });

function folder(...profiles: Array<P | undefined>): MemoryFolder {
  const f = new MemoryFolder();
  f.files.set('antogo-folder.json', JSON.stringify({ app: 'Antogo', layout: 1 }));
  profiles.forEach((profile, i) => f.files.set(`devices/Mac-aaa${i}.json`, JSON.stringify({ device: `Mac-aaa${i}`, exportedAt: day(21), profile, workouts: [], planned: [], tombstones: [] })));
  return f;
}
const read = async (f: MemoryFolder, held?: Profile) => (await readShared(f, '2026-12-22', 'Cockpit-zzzz', [], [], undefined, held)).profile!;
/** The same copies in every order the folder might list them. */
const orders = <X,>(xs: X[]): X[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));

describe('a copy that lacks a threshold or zone table never takes it away', () => {
  for (const [name, bare] of [['an older version, whose whole profile was written later', older], ['a newer version that had already lost them', passedOn]] as const)
    it(name, async () => {
      for (const o of orders([full(), bare()])) {
        const p = await read(folder(...o));
        expect(p).toMatchObject(T);
        expect(p.weightKg).toBe(81);                                      // what that copy does say is taken
      }
    });
  it('the zones on Cockpit\'s screens stay the rider\'s own', async () => {
    const own = numbersFrom(full());
    expect(own.powerTops).toEqual(T.powerZoneWatts);
    const n = numbersFrom(await read(folder(full(), older())));
    expect(n.powerTops).toEqual(own.powerTops);
    expect(n.hrTops).toEqual(own.hrTops);
  });
  it('three copies: the rider\'s later change wins over an earlier one, whatever a copy without it says, in any order', async () => {
    const newer = full({ vt1Ve: 53, updatedAt: day(10) }); newer.changed = { ...newer.changed, vt1Ve: day(10) };
    for (const bare of [older(), passedOn()]) for (const o of orders([full(), newer, bare])) expect((await read(folder(...o))).vt1Ve).toBe(53);
  });
  it('and over an earlier one that another device has already kept, and written to the folder under a later time', async () => {
    const newer = full({ vt1Ve: 53, updatedAt: day(10) }); newer.changed = { ...newer.changed, vt1Ve: day(10) };
    // An Antogo device combined the first copy with the one that lacks it, on 21 December, before it heard of the newer value.
    const kept = mergeProfile(full(), older(), day(21)).merged;
    expect(kept.changed!.vt1Ve > day(20)).toBe(true);
    for (const o of orders([kept, newer, older({ updatedAt: day(22) })])) expect((await read(folder(...o))).vt1Ve).toBe(53);
  });
  it('the same for a max heart rate and an FTP a later copy had only learned or did not know', async () => {
    const newer = full({ maxHr: 190, ftp: 260, updatedAt: day(10) }); newer.changed = { ...newer.changed, maxHr: day(10), ftp: day(10) };
    const unsure = { ...older({ maxHr: 175, maxHrLearned: 175, ftp: 200, unsure: { ftp: {} } }), changed: { '*': day(20) } } as P;
    for (const o of orders([full(), newer, unsure])) {
      const p = await read(folder(...o));
      expect([p.maxHr, p.ftp, p.unsure]).toEqual([190, 260, undefined]);
    }
  });
  it('two older versions with an old number, written later, do not replace one the rider is known to have changed', async () => {
    for (const o of orders([full(), older({ vt1Ve: 40 }), older({ vt1Ve: 41, updatedAt: day(21) })])) expect((await read(folder(...o))).vt1Ve).toBe(51);
  });
  it('one the rider removed goes, and does not come back from an older copy; set again, it is there', async () => {
    const gone = full({ removed: { vt1Ve: day(12) }, updatedAt: day(12) }); delete gone.vt1Ve; gone.changed = { ...gone.changed, vt1Ve: day(12) };
    for (const o of orders([full(), gone, older({ vt1Ve: 51 })])) {
      const p = await read(folder(...o), full());
      expect(p.vt1Ve).toBeUndefined();
      expect(p.vt2Ve).toBe(72.5);
    }
    const again = full({ vt1Ve: 54, updatedAt: day(14) }); again.changed = { ...again.changed, vt1Ve: day(14) };
    for (const o of orders([gone, again, older()])) expect((await read(folder(...o))).vt1Ve).toBe(54);
  });
});

/** Without the days FTP and threshold heart rate were set: those go with the number, and the older copy has the numbers itself. */
const { ftpSetOn: _f, lthrSetOn: _l, ...KEPT } = T;
describe('what this phone had before', () => {
  it('fills in for a device whose file has not arrived, or was cut short', async () => {
    const f = folder(full(), older());
    f.arriving.add('devices/Mac-aaa0.json');
    expect(await read(f, full())).toMatchObject({ ...KEPT, weightKg: 81 });
    const cut = folder(full(), older());
    cut.files.set('devices/Mac-aaa0.json', '{"device":"Mac');
    expect(await read(cut, full())).toMatchObject(KEPT);
    const none = folder(full());
    none.arriving.add('devices/Mac-aaa0.json');
    expect(await read(none, full())).toMatchObject(T);
  });
  it('never wins over what a file says now', async () => {
    const f = folder(full({ vt1Ve: 53, ftp: 260 }));
    expect(await read(f, full({ updatedAt: day(30), changed: { '*': day(30) } }))).toMatchObject({ vt1Ve: 53, ftp: 260 });
  });
});

describe('through the app itself', () => {
  beforeEach(() => { store.clear(); });
  it('a later reading without them leaves the numbers and tables as they were, here and in what is kept for the next opening', async () => {
    const f = folder(full(), older());
    g.antogoPretendFolder = f;
    hub.settings = { ...defaults(), numbers: 'cycling', folder: 'Antogo', deviceId: 'Cockpit-zzzz' } as Settings;
    expect(await hub.readFolder()).toBe(true);
    expect(hub.profile()).toMatchObject(T);
    f.arriving.add('devices/Mac-aaa0.json');
    expect(await hub.readFolder()).toBe(true);
    expect(hub.profile()).toMatchObject(KEPT);
    expect([...store.values()].some((v) => v.includes('"vt1Ve":51'))).toBe(true);
    expect(hub.settings.ftp).toBe(251);
    delete g.antogoPretendFolder;
  });
});

describe('what Cockpit writes to the folder', () => {
  it('carries no profile and no list that could remove anything', () => {
    const doc = JSON.parse(deviceDoc('Cockpit-zzzz', 'Phone', { sent: [], ridesRemoved: [] })) as Record<string, unknown>;
    expect(Object.keys(doc).sort()).toEqual(['app', 'device', 'deviceName', 'exportedAt', 'planned', 'ridesRemoved', 'schema', 'sent', 'settings', 'tombstones', 'workouts']);
    for (const k of ['settings', 'workouts', 'planned', 'tombstones']) expect(doc[k]).toEqual([]);
  });
  it('the setup backed up has none of the rider\'s numbers', () => {
    const { setup } = JSON.parse(setupBody('Cockpit-zzzz', 'Phone', { ...defaults(), hand: { ftp: 251, maxHr: 187, lthr: 158, weightKg: 80, units: 'metric' } } as Settings)) as { setup: object };
    for (const k of ['ftp', 'maxHr', 'lthr', 'weightKg', 'age', 'hand', 'numbers']) expect(setup).not.toHaveProperty(k);
  });
});
