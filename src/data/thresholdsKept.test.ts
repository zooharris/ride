import 'fake-indexeddb/auto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_PROFILE, saveProfile, setSetting, untracked } from './db';
import { DEVICE_VIA, localDoc, mergeRemote, type SyncDoc } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';
import { keptWords, makeBackup, restoreBackup } from './backup';
import { ensureBreathLog } from './thresholds';
import { mergeProfile, THRESHOLD_KEYS } from '../engine/profileMerge';
import { mergeProfile as merge451 } from '../engine/fixtures/profileMerge451';
import { BREATH_LOG, breathNewest, type BreathLog } from '../engine/breathLog';
import { applyAthleteNumbers } from '../sync/intervals';
import { setupProfile } from '../ui/screens/Onboarding';
import type { Profile } from '../engine/types';

/**
 * No threshold is ever lost as a side effect (22 Dec 2026). A profile holding every threshold there is goes down every
 * path a profile can take, and every value must still be there at the end. The numbers are made up.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
type P = Profile & { id: 'me' };
const T: Partial<Profile> = {
  ftp: 251, ftpSetOn: '2026-10-02', lthr: 158, lthrSetOn: '2026-10-03', footLthr: 163, maxHr: 187, thresholdPaceSec: 300,
  vt1Ve: 51, vt2Ve: 72.5, breathSetOn: '2026-10-04',
  powerZoneMode: 'abs', powerZonePcts: [54, 74, 89, 104, 119, 149], powerZoneWatts: [135, 186, 223, 261, 299, 374],
  hrZoneMode: 'abs', hrZonePcts: [80, 88, 93, 99, 102, 106], hrZoneTops: [126, 139, 147, 156, 161, 168],
  footHrZoneMode: 'abs', footHrZonePcts: [79, 87, 92, 98, 101, 105], footHrZoneTops: [129, 142, 150, 160, 165, 171],
  breathZoneMode: 'abs', breathZonePcts: [60, 70, 100, 118], breathZoneTops: [43, 51, 72.5, 85.5],
};
const full = (): Profile => ({ ...DEFAULT_PROFILE, name: 'R', ...T });
/** The same rider on a copy that never had them: only what every profile must hold. */
const bare = (): Profile => ({ ...DEFAULT_PROFILE, name: 'R' });
const STC = { entries: [{ from: '2026-12-01', value: 15000, source: 'stc', at: '2026-12-01T10:00:00.000Z', lo: 14000, hi: 16000, back: 0.6, fast: 0.4, ftp: 251, ftpLo: 247, ftpHi: 255, tested: '2026-12-01', rampDate: '2026-11-20', rampFtp: 250 }] };
const me = async () => (await db.profile.get('me')) as P;
const log = async () => (await db.settings.get(BREATH_LOG))?.value as BreathLog | undefined;
const wait = () => new Promise((r) => setTimeout(r, 4));
const later = (ms = 60_000) => new Date(Date.now() + ms).toISOString();
/** Every threshold, and the STC with its recovery, as they were. */
async function allThere(but: string[] = []): Promise<void> {
  const p = await me() as unknown as Record<string, unknown>;
  for (const k of THRESHOLD_KEYS) if (!but.includes(k)) expect(p[k], k).toEqual((T as Record<string, unknown>)[k]);
  expect((await db.settings.get('stcHistory'))?.value).toMatchObject(STC);
}
/** A document from another device. `changed` left out: written by a version from before numbers carried times. */
const doc = (profile: object, more: object = {}): SyncDoc => ({ app: 'Antogo', schema: 2, exportedAt: later(), profile, settings: [], workouts: [], planned: [], tombstones: [], ...more }) as never;

beforeEach(async () => {
  await db.delete(); await db.open();
  await saveProfile(full());
  await setSetting('stcHistory', STC);
  await wait();
});

describe('the test itself', () => {
  it('holds a value for every threshold the rule covers', () => {
    for (const k of THRESHOLD_KEYS) expect((T as Record<string, unknown>)[k], k).toBeTruthy();
  });
});

describe('saving', () => {
  it('a page that did not load or show them', async () => {
    const p = await me();
    for (const k of ['vt1Ve', 'vt2Ve', 'breathSetOn', 'breathZoneMode', 'breathZonePcts', 'breathZoneTops', 'footLthr', 'powerZoneWatts', 'thresholdPaceSec'] as const) delete (p as Partial<Profile>)[k];
    await saveProfile({ ...p, hoursPerWeek: 9 });
    await allThere();
    expect((await me()).hoursPerWeek).toBe(9);
  });
  it('values left blank: undefined, zero, an empty table, not a number', async () => {
    await saveProfile({ ...(await me()), vt1Ve: undefined, vt2Ve: 0, breathZoneTops: [], ftp: NaN, lthr: 0 });
    await allThere();
  });
  it('the same through a copy read a while ago', async () => {
    const from = await me();
    await saveProfile({ ...bare(), hoursPerWeek: 9 }, {}, { ...from });
    const p = await me() as unknown as Record<string, unknown>;
    for (const k of THRESHOLD_KEYS) expect(p[k] || (p[k] as unknown[])?.length, k).toBeTruthy();
    expect(p).toMatchObject({ vt1Ve: 51, vt2Ve: 72.5, breathZoneTops: [43, 51, 72.5, 85.5], footLthr: 163 });
  });
  it('first-run setup finished over a profile already here, with every number answered "I don\'t know"', async () => {
    const unknown = { source: 'unknown' as const };
    await saveProfile(setupProfile({ ...DEFAULT_PROFILE }, { ftp: unknown, lthr: unknown, maxHr: unknown, weightKg: unknown }, 5, true, true, false));
    await allThere();
    expect((await me()).unsure).toBeUndefined();
  });
  it('a sync with Intervals.icu, which has no breathing zones, and here has nothing at all', async () => {
    const p = await me();
    await saveProfile(applyAthleteNumbers(p, { name: 'R', restingHr: 48 } as never), { from: 'service' }, p);
    await allThere();
  });
  it('removed by the rider: it goes, and only it; and its last value can still be seen', async () => {
    await saveProfile({ ...(await me()), vt1Ve: undefined, vt2Ve: undefined }, { removes: ['vt1Ve'] });
    await allThere(['vt1Ve']);
    expect((await me()).vt1Ve).toBeUndefined();
    expect((await log())!.entries.some((e) => e.set.vt1Ve === 51)).toBe(true);
  });
});

describe('another device', () => {
  it('3 December: an older version, whose copy has none of them, saves a weight and so writes its whole profile later than all of ours', async () => {
    const older = { ...bare(), id: 'me', weightKg: 81, updatedAt: later() };
    await mergeRemote(doc(older));
    await allThere();
    expect((await me()).weightKg).toBe(81);
    // And the older version takes them back: it goes by the later record.
    expect((await me()).updatedAt! > older.updatedAt).toBe(true);
    // Settled: hearing the same copy again changes nothing.
    const once = await me();
    await mergeRemote(doc(older));
    expect(await me()).toEqual(once);
  });
  it('what 3 December left behind: the same merge on the build of that day lost them, and the record of it was dropped by the next merge', () => {
    const REST = '2026-12-01T12:43:07.143Z', AT = '2026-12-03T01:42:12.624Z';
    const { powerZoneWatts: _w, hrZonePcts: _h, ...held } = full();
    const here = { ...held, id: 'me' as const, updatedAt: '2026-12-02T19:13:39.000Z', changed: { '*': REST, vt1Ve: '2026-12-02T19:13:39.000Z', vt2Ve: '2026-12-02T19:13:39.000Z' } };
    const none = Object.fromEntries(Object.entries(here).filter(([k]) => !/^(vt|breath)/.test(k) && k !== 'changed'));
    const older = { ...none, updatedAt: AT } as never as typeof here;
    const lost = merge451(here, older).merged;
    expect(lost.vt1Ve).toBeUndefined();
    expect(lost.changed).toMatchObject({ '*': REST, ftp: AT, vt1Ve: AT });
    const next = merge451(lost, older).merged;
    expect(Object.entries(next.changed!).filter(([k]) => k !== '*').every(([, v]) => v === AT)).toBe(true);
    expect(next.changed!.vt1Ve).toBeUndefined();
    // Today's rule, given the same two copies, whichever device does it.
    for (const [a, b] of [[here, older], [older, here]] as const) expect(mergeProfile(a, b).merged).toMatchObject({ vt1Ve: 51, vt2Ve: 72.5, breathZoneTops: [43, 51, 72.5, 85.5] });
  });
  it('a copy that already lost them, on the build before this one, with the loss stamped later than our values', async () => {
    const at = later(), lost = { ...bare(), id: 'me', updatedAt: at, changed: { '*': '2026-12-01T00:00:00.000Z', ...Object.fromEntries(THRESHOLD_KEYS.filter((k) => !['ftp', 'lthr', 'maxHr'].includes(k)).map((k) => [k, at])) } };
    await mergeRemote(doc(lost));
    await allThere();
    // That build goes by the later time for each number: given ours, it now takes them.
    const there = merge451(lost as never as P, await me()).merged;
    expect(there).toMatchObject({ vt1Ve: 51, vt2Ve: 72.5, footLthr: 163 });
  });
  it('an older version\'s different numbers, in a record written later for another reason, do not replace ones known to have been changed here', async () => {
    await saveProfile({ ...(await me()), vt1Ve: 51.5, ftp: 252 });
    await saveProfile({ ...(await me()), vt1Ve: 51, ftp: 251, ftpSetOn: '2026-10-02' });
    await mergeRemote(doc({ ...full(), vt1Ve: 40, ftp: 230, id: 'me', updatedAt: later() }));
    await allThere();
  });
  it('a device that does not know the field, set up later with nothing known', async () => {
    const at = later();
    await mergeRemote(doc({ ...bare(), id: 'me', unsure: { ftp: {}, lthr: {}, maxHr: {} }, updatedAt: at, changed: { '*': at } }));
    await allThere();
  });
  it('adopting a folder where every other device lacks them; and they reach those devices', async () => {
    const folder = new MemoryFolder();
    await folder.write('antogo-folder.json', '{}');
    await folder.write('devices/Mac-bbbb.json', JSON.stringify(doc({ ...bare(), id: 'me', updatedAt: later() }, { app: (await localDoc()).app, device: 'Mac-bbbb' })));
    await setSetting('deviceId', 'iPhone-aaaa'); await setSetting(DEVICE_VIA, 'folder');
    await folderRound(folder, { join: true });
    await allThere();
    const wrote = JSON.parse(folder.files.get('devices/iPhone-aaaa.json') as never) as SyncDoc;
    expect(wrote.profile).toMatchObject({ vt1Ve: 51, vt2Ve: 72.5 });
  });
  it('a document with no profile at all', async () => { await mergeRemote(doc({}, { profile: undefined })); await allThere(); });
  it('a removal reaches the other devices and stays, a whole record written later included; set again, it is back', async () => {
    const old = await me();
    await saveProfile({ ...old, vt1Ve: undefined }, { removes: ['vt1Ve'] });
    await mergeRemote(doc({ ...old, updatedAt: later(), changed: { '*': '2026-12-01T00:00:00.000Z' } }));
    await allThere(['vt1Ve']);
    expect((await me()).vt1Ve).toBeUndefined();
    await wait();
    await saveProfile({ ...(await me()), vt1Ve: 51 });
    await allThere();
    expect((await me()).removed).toBeUndefined();
  });
});

describe('restoring a backup', () => {
  /** An older backup: from a device that had none of the breathing numbers, tables or STC. */
  const older = async () => { const b = await makeBackup(); return JSON.stringify({ ...b, profile: { ...bare(), ftp: 240, ftpSetOn: '2026-08-01', lthr: 150, maxHr: 180, id: 'me', updatedAt: '2026-09-01T00:00:00.000Z' }, settings: [] }); };
  for (const mode of ['device', 'everywhere'] as const) {
    it(`"${mode}": what it has replaces, what it lacks is kept and named`, async () => {
      const r = await restoreBackup(await older(), mode);
      await allThere(['ftp', 'ftpSetOn', 'lthr', 'lthrSetOn', 'maxHr']);
      expect(await me()).toMatchObject({ ftp: 240, ftpSetOn: '2026-08-01', lthr: 150, maxHr: 180 });
      expect(r.kept).toEqual(expect.arrayContaining(['first breathing threshold', 'second breathing threshold', 'breathing zones', 'power zones', 'STC and recovery']));
      expect(r.kept).not.toContain('FTP');
      expect(keptWords(r.kept)).toContain('breathing zones');
    });
    it(`"${mode}": a backup that has other breathing numbers replaces them, and the ones before stay in the history`, async () => {
      const b = await makeBackup();
      await restoreBackup(JSON.stringify({ ...b, profile: { ...b.profile, vt1Ve: 44, vt2Ve: 60, breathZoneTops: [38, 44, 60, 70] } }), mode);
      expect(await me()).toMatchObject({ vt1Ve: 44, vt2Ve: 60 });
      expect((await log())!.entries.map((e) => e.set.vt1Ve)).toEqual(expect.arrayContaining([44, 51]));
    });
  }
  it('"add", on a device in step', async () => { await restoreBackup(await older(), 'add'); await allThere(); });
  it('put back everywhere, then met by a device that still has them', async () => {
    const theirs = await me();
    await untracked(() => db.profile.put({ ...bare(), id: 'me' }));
    await restoreBackup(await older(), 'everywhere');
    await mergeRemote(doc(theirs));
    expect(await me()).toMatchObject({ vt1Ve: 51, vt2Ve: 72.5, ftp: 240 });
  });
});

describe('the breathing history', () => {
  it('keeps each set, and any can be put back', async () => {
    await saveProfile({ ...(await me()), vt1Ve: 55, vt2Ve: 76, breathZoneTops: [46, 55, 76, 90] });
    const first = breathNewest(await log()).find((e) => e.set.vt1Ve === 51)!;
    await saveProfile({ ...(await me()), ...first.set }, { breath: 'back' });
    await allThere();
    expect((await log())!.entries.map((e) => e.set.vt2Ve)).toContain(76);
  });
  it('is filled in from a suggestion the rider took and a test they used, for one who lost them before it existed', async () => {
    await db.delete(); await db.open();
    await db.profile.put({ ...bare(), id: 'me' });
    await db.rides.put({ id: 'r1', date: '2026-10-01', sport: 'ride' } as never);
    await setSetting('testResult:r1', { kind: 'ramp', vt2Action: 'set', breath: { vt2: { ve: 70.04 } } });
    await setSetting('thresholdAdvice:zones', { date: '2026-10-09', choice: 'applied', advice: { breathTops: [43, 51, 72.5, 85.5] } });
    const l = breathNewest(await ensureBreathLog());
    expect(l.map((e) => [e.day, e.source, e.set.vt1Ve, e.set.vt2Ve])).toEqual([['2026-10-09', 'coach', 51, 72.5], ['2026-10-01', 'test', undefined, 70]]);
    expect(await ensureBreathLog()).toEqual(await log());
    // Nothing is put back by itself.
    expect((await me()).vt1Ve).toBeUndefined();
  });
  it('two devices\' lists are made one', async () => {
    const mine = (await log())!;
    const other = { id: 'x', day: '2026-09-01', source: 'test', at: '2026-09-01T00:00:00.000Z', set: { vt2Ve: 66 } };
    await mergeRemote(doc((await me()), { settings: [{ key: BREATH_LOG, value: { entries: [other] }, updatedAt: later() }] }));
    expect((await log())!.entries).toHaveLength(mine.entries.length + 1);
  });
});

describe('there is no other way to write the profile', () => {
  it('only the save, the merge and the restore write it, and each keeps thresholds', () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const x = join(d, f); if (statSync(x).isDirectory()) walk(x); else if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)) files.push(x); } };
    walk('src');
    const writes = files.filter((f) => /\bdb\.profile\.(put|add|update|upsert|bulk\w+|delete|clear|toCollection|where)\b|table\('profile'\)/.test(readFileSync(f, 'utf8'))).map((f) => f.replace(/\\/g, '/')).sort();
    expect(writes).toEqual(['src/data/backup.ts', 'src/data/db.ts', 'src/data/devicesync.ts']);
  });
});
