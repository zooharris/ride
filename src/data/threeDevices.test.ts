import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, loadProfile, saveProfile, setSetting, untracked } from './db';
import { DEVICE_VIA, localDoc, mergeRemote, type SyncDoc } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';
import { makeBackup, restoreBackup } from './backup';
import { mergeProfile, setTime, THRESHOLD_KEYS } from '../engine/profileMerge';
import { mergeProfile as merge451 } from '../engine/fixtures/profileMerge451';
import type { Profile } from '../engine/types';

/**
 * Three devices' copies combined one after another (23 Dec 2026): the value the rider set last wins in every order, and
 * a value kept over a copy that lacks it never passes for one set now. The numbers are made up.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
type P = Profile & { id: 'me' };
type Loose = Record<string, unknown>;
const day = (n: number, h = 8) => `2026-12-${String(n).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const OLD: Loose = {
  ftp: 251, ftpSetOn: '2026-12-02', lthr: 158, lthrSetOn: '2026-12-02', footLthr: 163, maxHr: 187, thresholdPaceSec: 300, vt1Ve: 51, vt2Ve: 72.5, breathSetOn: '2026-12-02',
  powerZoneMode: 'abs', powerZonePcts: [54, 74, 89, 104, 119, 149], powerZoneWatts: [135, 186, 223, 261, 299, 374],
  hrZoneMode: 'abs', hrZonePcts: [80, 88, 93, 99, 102, 106], hrZoneTops: [126, 139, 147, 156, 161, 168],
  footHrZoneMode: 'abs', footHrZonePcts: [79, 87, 92, 98, 101, 105], footHrZoneTops: [129, 142, 150, 160, 165, 171],
  breathZoneMode: 'abs', breathZonePcts: [60, 70, 100, 118], breathZoneTops: [43, 51, 72.5, 85.5],
};
const NEW: Loose = {
  ftp: 260, ftpSetOn: '2026-12-10', lthr: 161, lthrSetOn: '2026-12-10', footLthr: 166, maxHr: 190, thresholdPaceSec: 290, vt1Ve: 53, vt2Ve: 75, breathSetOn: '2026-12-10',
  powerZoneMode: 'pct', powerZonePcts: [55, 75, 90, 105, 120, 150], powerZoneWatts: [143, 195, 234, 273, 312, 390],
  hrZoneMode: 'pct', hrZonePcts: [81, 89, 94, 100, 103, 107], hrZoneTops: [130, 143, 151, 161, 166, 172],
  footHrZoneMode: 'pct', footHrZonePcts: [80, 88, 93, 99, 102, 106], footHrZoneTops: [133, 146, 154, 164, 169, 176],
  breathZoneMode: 'pct', breathZonePcts: [61, 71, 100, 119], breathZoneTops: [45, 53, 75, 88],
};
const rest = { name: 'R', restingHr: 50, weightKg: 80, units: 'metric' };
/** Every number set on one day, each known to have been. */
const setAll = (t: Loose, d: number): P => ({ ...rest, ...t, id: 'me', updatedAt: day(d), changed: { '*': day(1), ...Object.fromEntries(Object.keys(t).map((k) => [k, day(d)])) } }) as never;
const first = () => setAll(OLD, 2), second = () => setAll(NEW, 10);
/** A device that has none of them, written as a whole later than both. */
const lacksOld = (o: Loose = {}): P => ({ ...rest, weightKg: 81, id: 'me', updatedAt: day(20), ...o }) as never;                      // from before numbers carried times
const lacksNew = (): P => ({ ...lacksOld(), changed: { '*': day(20) } }) as never;
const lostThem = (): P => ({ ...lacksOld(), changed: { '*': day(1), ...Object.fromEntries(Object.keys(OLD).map((k) => [k, day(20)])) } }) as never;
/** One set up later whose rider answered "I don't know": the app's own figures stand in for the numbers. */
const notKnown = (): P => ({ ...lacksOld({ ftp: 200, lthr: 155, maxHr: 175, unsure: { ftp: {}, lthr: {}, maxHr: {} } }), changed: { '*': day(20) } }) as never;
const doc = (profile: object, more: object = {}): SyncDoc => ({ app: 'Antogo', schema: 2, exportedAt: day(21), profile, settings: [], workouts: [], planned: [], tombstones: [], ...more }) as never;
const orders = <X,>(xs: X[]): X[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
const me = async () => (await db.profile.get('me')) as P;
/** The first copy is this device's own; the others arrive one after another, as in a round. */
async function combined(copies: P[]): Promise<P> {
  await untracked(async () => { await db.profile.clear(); await db.settings.clear(); await db.profile.put(copies[0]); });
  for (const c of copies.slice(1)) await mergeRemote(doc(c));
  return me();
}
const holds = (p: P, t: Loose, but: string[] = []) => { for (const k of THRESHOLD_KEYS) if (!but.includes(k)) expect((p as unknown as Loose)[k], k).toEqual(t[k]); };

beforeEach(async () => { await db.delete(); await db.open(); });

describe('three devices, in every order', () => {
  it('the sample covers every threshold and zone table', () => { for (const k of THRESHOLD_KEYS) { expect(OLD[k], k).toBeTruthy(); expect(NEW[k], k).not.toEqual(k in OLD ? OLD[k] : undefined); } });
  for (const [name, third] of [
    ['lacks them all, on a version from before numbers carried times', lacksOld], ['lacks them all, written as a whole later', lacksNew], ['had lost them, each loss under a later time', lostThem],
    ['was set up later with "I don\'t know"', notKnown],
    ['still has the first values, on an old version that has since saved a weight', () => lacksOld(OLD)],
    ['has values older still, on such a version', () => lacksOld({ ...OLD, ftp: 230, ftpSetOn: '2026-10-01', lthr: 150, lthrSetOn: '2026-10-01', vt1Ve: 40, breathZoneTops: [30, 40, 60, 70], powerZoneWatts: [1, 2, 3, 4, 5, 6] })],
    ['has the first values, updated from such a version since', () => ({ ...lacksOld(OLD), changed: { '*': day(20) } }) as P],
  ] as const) it(`every number set last wins where the third device ${name}`, async () => {
    for (const o of orders([first(), second(), third()])) {
      const p = await combined(o);
      holds(p, NEW);
      expect(p.weightKg).toBe(81);
      expect(p.unsure).toBeUndefined();
      expect(setTime(p, 'vt1Ve')).toEqual({ at: day(10), known: true });       // and is still known to have been set on the 10th
    }
  });
  it('the fault as found: 51 (2 December), a copy without it (20 December), 53 (10 December)', async () => {
    for (const o of orders([first(), lacksOld(), second()])) expect((await combined(o)).vt1Ve).toBe(53);
  });
  it('a max heart rate the rider typed last wins over one typed before, whatever a third device has learned since', async () => {
    const learned = { ...lacksOld({ maxHr: 195, maxHrLearned: 195 }), changed: { '*': day(1), maxHr: day(20), maxHrLearned: day(20) } } as P;
    for (const o of orders([first(), second(), learned])) expect((await combined(o)).maxHr).toBe(190);
  });
  it('the weight, too', async () => {
    const w = (kg: number, d: number) => { const p = setAll({}, d); return { ...p, weightKg: kg, changed: { ...p.changed, weightKg: day(d) } } as P; };
    for (const o of orders([w(80, 2), w(78, 10), { ...lacksOld({ weightKg: 70, unsure: { weightKg: { estimate: 'a usual weight' } } }), changed: { '*': day(20) } } as P])) expect((await combined(o)).weightKg).toBe(78);
  });
  it('an FTP changed later on an old version, which says only its day, wins', async () => {
    for (const o of orders([first(), second(), lacksOld({ ftp: 270, ftpSetOn: '2026-12-15' })])) expect(await combined(o)).toMatchObject({ ftp: 270, ftpSetOn: '2026-12-15', vt1Ve: 53 });
  });
});

describe('a removal by the rider', () => {
  const removed = (d: number): P => { const p = first(); delete (p as Partial<Profile>).vt1Ve; return { ...p, updatedAt: day(d), changed: { ...p.changed, vt1Ve: day(d) }, removed: { vt1Ve: day(d) } }; };
  it('removes an earlier value in every order, whatever a third copy lacks or still has', async () => {
    for (const third of [lacksOld(), lostThem(), lacksOld(OLD)]) for (const o of orders([first(), removed(12), third])) {
      const p = await combined(o);
      expect(p.vt1Ve).toBeUndefined();
      holds(p, OLD, ['vt1Ve']);
    }
  });
  it('gives way to a value set after it, and only to that', async () => {
    const later = setAll({ vt1Ve: 54 }, 14);
    for (const o of orders([first(), removed(12), { ...first(), vt1Ve: 54, changed: { ...first().changed, ...later.changed } } as P])) expect((await combined(o)).vt1Ve).toBe(54);
    for (const o of orders([second(), removed(12), lacksOld()])) expect((await combined(o)).vt1Ve).toBeUndefined();
  });
  it('is taken by a device on build 451 that holds the value under a time made later', async () => {
    const raised = await combined([first(), lacksOld()]);
    expect(raised.changed!.vt1Ve > day(20)).toBe(true);
    const gone = await combined([raised, removed(12)]);
    expect(gone.vt1Ve).toBeUndefined();
    expect(merge451(raised, gone).merged.vt1Ve).toBeUndefined();
  });
});

describe('the times kept with a number', () => {
  it('a value kept over a later copy goes out under a later time, and still says when it was set', async () => {
    const p = await combined([first(), lacksOld()]);
    expect(p.changed!.vt1Ve > day(20)).toBe(true);
    expect(p.setAt!.vt1Ve).toEqual({ at: day(2), stamp: p.changed!.vt1Ve });
    expect(merge451(lostThem() as never, p).merged.vt1Ve).toBe(51);             // so a device on build 451 takes it
  });
  it('set again by the rider, on this version or on build 451, the note no longer applies', async () => {
    const p = await combined([first(), lacksOld()]);
    await saveProfile({ ...(await loadProfile())!, vt1Ve: 55 });
    const mine = await me();
    expect(setTime(mine, 'vt1Ve')).toEqual({ at: mine.changed!.vt1Ve, known: true });
    expect(setTime(mine, 'vt2Ve')).toEqual({ at: day(2), known: true });          // the others keep theirs through a save
    const on451 = { ...p, vt1Ve: 56, updatedAt: day(28), changed: { ...p.changed, vt1Ve: day(28) } } as P;
    for (const o of orders([on451, second(), lacksOld()])) expect((await combined(o)).vt1Ve).toBe(56);
  });
  it('passed on by a device on build 451, the value still gives way to the one set later', async () => {
    const kept = await combined([first(), lacksOld()]);
    const through = merge451(lostThem() as never, kept).merged as P;
    expect(through.vt1Ve).toBe(51);
    for (const o of orders([through, second(), lacksOld()])) expect((await combined(o)).vt1Ve).toBe(53);
  });
  it('no page is handed the notes, so none can write them back or take them for a change', async () => {
    await combined([first(), lacksOld()]);
    expect(await loadProfile()).not.toHaveProperty('setAt');
  });
  it('put back from a backup on every device, the backup\'s numbers win over all set before', async () => {
    await combined([first(), lacksOld()]);
    const file = JSON.stringify(await makeBackup());
    await untracked(() => db.profile.put(second()));
    await restoreBackup(file, 'everywhere');
    const p = await me();
    for (const o of orders([p, second(), lacksOld()])) holds(await combined(o), OLD);
  });
  it('put back on this device alone, a number kept from here keeps the time it was set', async () => {
    const b = await (async () => { await combined([lacksNew()]); return JSON.stringify(await makeBackup()); })();
    await combined([first(), lacksOld()]);
    await restoreBackup(b, 'device');
    expect((await me()).vt1Ve).toBe(51);
    await mergeRemote(doc(second()));
    holds(await me(), NEW);
  });
});

describe('through the folder', () => {
  it('whichever device\'s file is read first, all end with the value set last, and settle', async () => {
    const app = (await localDoc()).app;
    // Named so that the old Mac's file comes before, between or after the others.
    for (const names of orders(['aaaa', 'bbbb', 'cccc'])) for (const own of [0, 1]) {
      await db.delete(); await db.open();
      const copies = [first(), second()], folder = new MemoryFolder();
      await folder.write('antogo-folder.json', '{}');
      await untracked(() => db.profile.put(copies[own]));
      await setSetting('deviceId', `iPhone-${names[0]}`); await setSetting(DEVICE_VIA, 'folder');
      await folder.write(`devices/Mac-${names[1]}.json`, JSON.stringify(doc(lacksOld(), { app, device: `Mac-${names[1]}` })));
      await folder.write(`devices/iPad-${names[2]}.json`, JSON.stringify(doc(copies[1 - own], { app, device: `iPad-${names[2]}` })));
      await folderRound(folder, { join: true });
      holds(await me(), NEW);
      const wrote = JSON.parse(folder.files.get(`devices/iPhone-${names[0]}.json`) as never) as SyncDoc;
      holds(wrote.profile as P, NEW);
      const once = await me();
      await folderRound(folder);
      expect(await me()).toEqual(once);
    }
  });
});

describe('any three copies', () => {
  it('give one answer in every order, the value set last, and combining them again changes nothing', () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const KEYS = ['ftp', 'footLthr', 'vt2Ve', 'powerZoneWatts'];
    for (let i = 0; i < 1500; i++) {
      const copies = [0, 1, 2].map((c) => {
        const p: Loose = { ...rest, id: 'me', updatedAt: day(12 + rnd(12), c) }, changed: Loose = { '*': day(1, c) };
        for (const k of KEYS) if (rnd(3)) { p[k] = k === 'powerZoneWatts' ? [c, i % 50] : 100 * (c + 1) + rnd(50); changed[k] = day(2 + rnd(20), c); }
        return { ...p, changed } as never as P;
      });
      const want: Loose = {};
      for (const k of KEYS) { const w = copies.filter((c) => (c as unknown as Loose)[k] != null).sort((a, b) => a.changed![k].localeCompare(b.changed![k])).pop(); if (w) want[k] = (w as unknown as Loose)[k]; }
      for (const o of orders(copies)) {
        const all = o.slice(1).reduce((a, b) => mergeProfile(a, b, day(25)).merged, o[0]) as unknown as Loose;
        for (const k of KEYS) expect(all[k], `${i} ${k}`).toEqual(want[k]);
        for (const c of copies) { const m = mergeProfile(all as never as P, c, day(26)); expect(m.changedHere, `${i}`).toBe(false); }
      }
    }
  });
});
