import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getSetting, saveProfile, setSetting, untracked } from '../data/db';
import { localDoc, mergeRemote, notForService } from '../data/devicesync';
import { makeBackup, restoreBackup } from '../data/backup';
import { readHistory, readStc, refreshThresholds } from '../data/thresholds';
import { encodeFitActivity } from '../export/activityFiles';
import { addDays, today } from '../engine/load';
import { fastShare, lastVerified, stcOn, STC_HISTORY } from '../engine/stc';
import { FTP_HISTORY } from '../engine/thresholdCtx';
import { entryOn } from '../engine/thresholdHistory';
import { ftpStatus } from '../engine/thresholdStatus';
import type { Profile, Ride } from '../engine/types';
import { LIBRARY } from '../library/workouts';
import type { StcFound } from '../player/stcTest';
import { rampPowerKey, stcResultKey, testResultKey } from '../player/tests';
import { startChangeOver } from '../sync/syncService';
import { gateWords } from './StcTest';
import { demandOf, latestRampFtp, practiceSetup, raiseStc, removeStc, stcGate, stcInUse, takeRampFtp, takeStcTest, takeVerified } from './stcService';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const P: Profile = { name: 'Pat Example', ftp: 254, lthr: 166, maxHr: 186, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as Profile;
const found: StcFound = { outcome: 'ok', watts: 280, easy: 127, share: 1.1, rampFtp: 254, rampDate: addDays(T, -5), first: 650, second: 390, ftp: 258, ftpLo: 254, ftpHi: 262, stc: 14300, stcLo: 12000, stcHi: 16000, back: 0.6, fast: fastShare(0.6, 127, 258) };
const ftpNow = async () => { const e = entryOn(await readHistory(FTP_HISTORY), T)!; return { ...e, words: ftpStatus(e, (d) => d).words }; };
const ride = (id: string, date: string, name = 'Ride'): Ride => ({ id, date, name, type: 'Ride', sport: 'ride', seconds: 1800, source: 'file' } as unknown as Ride);
/** A ride with its original file kept: 10 minutes easy, 300 W for `s` seconds, then easy again. */
async function ridden(id: string, date: string, s = 200): Promise<void> {
  const watts = Array.from({ length: 1800 }, (_, i) => (i >= 600 && i < 600 + s ? 300 : 150)), time = watts.map((_, i) => i);
  const r = { ...ride(id, date), startTime: `${date}T08:00:00`, averagePower: 165, normalizedPower: 190 } as Ride;
  await db.rides.put(r);
  await db.files.put({ id, date, status: 'kept', at: '', bytes: encodeFitActivity(r as never, { time, watts, heartrate: watts.map(() => 140) } as never) });
}
async function ramp(date: string, ftp = 254, more: object = {}): Promise<void> {
  await db.rides.put(ride(`ramp-${date}`, date, 'Ramp Test'));
  await setSetting(testResultKey(`ramp-${date}`), { kind: 'ramp', ftpEstimate: ftp, ...more });
  await setSetting(rampPowerKey(`ramp-${date}`), [[140, 60], [260, 60], [300, 60]]);
}

beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ ...P, id: 'me', ftpSetOn: addDays(T, -60) });
  await setSetting(FTP_HISTORY, { entries: [{ from: addDays(T, -60), value: 254, source: 'test', note: 'Ramp Test', at: '2026-01-01T00:00:00.000Z' }] });
  await setSetting('effectiveReady', true);
  await refreshThresholds();
});

describe('“Use these”', () => {
  it('verifies the FTP from the day of the test, with the STC and recovery beside it', async () => {
    expect((await takeStcTest(found, T)).ok).toBe(true);
    expect((await db.profile.get('me'))!).toMatchObject({ ftp: 258, ftpSetOn: T });
    expect(await ftpNow()).toMatchObject({ value: 258, source: 'stc', tested: T, words: `verified · ${T}` });
    expect(stcOn(await readStc(), T)).toMatchObject({ value: 14300, lo: 12000, hi: 16000, back: 0.6, ftp: 258, ftpLo: 254, rampFtp: 254 });
    expect(stcInUse()).toEqual({ joules: 14300, fast: found.fast });
  });
  it('verifies the figure the rider already had', async () => {
    await takeStcTest({ ...found, ftp: 254 }, T);
    expect(await ftpNow()).toMatchObject({ value: 254, source: 'stc', words: `verified · ${T}` });
  });
  it('changes nothing from a test that could not be measured from', async () => {
    expect((await takeStcTest({ ...found, outcome: 'short', ftp: undefined, stc: undefined }, T)).ok).toBe(false);
    expect(await readStc()).toBeUndefined(); expect((await db.profile.get('me'))!.ftp).toBe(254);
  });
  it('typing over it: "entered by you", the verified figure still known, and the way back to it', async () => {
    await takeStcTest(found, addDays(T, -3));
    const p = (await db.profile.get('me'))!; await saveProfile({ ...p, ftp: 245 });
    expect(await ftpNow()).toMatchObject({ value: 245, words: 'entered by you' });
    const v = lastVerified(await readStc())!; expect([v.ftp, v.tested]).toEqual([258, addDays(T, -3)]);
    await takeVerified(v);
    expect(await ftpNow()).toMatchObject({ value: 258, words: `verified · ${addDays(T, -3)}` });
    await takeRampFtp(254);
    expect(await ftpNow()).toMatchObject({ value: 254, words: 'from ramp test' });
    expect((await db.profile.get('me'))!.ftp).toBe(254);
  });
  it('a later ramp test’s FTP is the one offered beside the verified one', async () => {
    await takeStcTest(found, addDays(T, -10));
    expect(await latestRampFtp(await readStc())).toBe(254);
    await ramp(addDays(T, -2), 261);
    expect(await latestRampFtp(await readStc())).toBe(261);
  });
});

describe('Peak STC use on rides', () => {
  it('appears on rides from the day of the first test, worked out again when the STC changes, and goes when it is removed', async () => {
    await ridden('before', addDays(T, -10)); await ridden('after', addDays(T, -1));
    await startChangeOver();
    expect((await db.rides.get('after'))!.peakStc).toBeUndefined();
    await takeStcTest(found, addDays(T, -3)); await startChangeOver();
    const after = (await db.rides.get('after'))!;
    expect(after.ftpAtRide).toBe(258); expect(after.peakStc).toBeCloseTo((200 * 42) / 14300, 2); expect(after.stcEffortJ).toBe(200 * 42);
    expect((await db.rides.get('before'))!.peakStc).toBeUndefined();
    await raiseStc(16000, addDays(T, -1)); await startChangeOver();
    expect((await db.rides.get('after'))!.peakStc).toBeCloseTo((200 * 42) / 16000, 2);
    expect(stcOn(await readStc(), T)).toMatchObject({ source: 'rides', value: 16000, back: 0.6, ftp: 258 });
    await removeStc(addDays(T, -1)); await removeStc(addDays(T, -3)); await startChangeOver();
    const gone = (await db.rides.get('after'))!;
    expect([gone.peakStc, gone.stcEffortJ, gone.stcSig]).toEqual([undefined, undefined, undefined]);
    expect(await startChangeOver()).toBe(0);   // settled: nothing is worked out for ever
  });
  it('a ride with no file is worked out from the data its chart was drawn from, and is looked at once', async () => {
    const date = addDays(T, -1), watts = Array.from({ length: 1800 }, (_, i) => (i >= 600 && i < 800 ? 300 : 150));
    await db.rides.put({ ...ride('s', date), source: undefined, averagePower: 165, normalizedPower: 190, effectivePower: 170, effectiveFrom: 'stream' } as Ride);
    await db.streams.put({ id: 's', time: watts.map((_, i) => i), watts } as never);
    await takeStcTest(found, addDays(T, -3)); await startChangeOver();
    expect((await db.rides.get('s'))!.peakStc).toBeCloseTo((200 * 42) / 14300, 2);
    expect(await startChangeOver()).toBe(0);
  });
});

describe('whether the test can be ridden', () => {
  it('needs a ramp test ridden in Antogo, on an earlier day, in the last 21', async () => {
    expect(await stcGate(T)).toEqual({ ok: false, why: 'none' });
    await ramp(addDays(T, -22)); expect(await stcGate(T)).toMatchObject({ ok: false, why: 'old' });
    await ramp(T); expect(await stcGate(T)).toMatchObject({ ok: false, why: 'today' });
    await ramp(addDays(T, -21), 250); expect(await stcGate(T)).toMatchObject({ ok: true, setup: { rampFtp: 250, share: 1.1 } });
    await ramp(addDays(T, -1), 256); expect(await stcGate(T)).toMatchObject({ ok: true, setup: { rampFtp: 256, rampDate: addDays(T, -1) } });
  });
  it('one from another recording, or practiced on the simulated trainer, does not count', async () => {
    await ramp(addDays(T, -2), 254, { fromStreams: true }); expect(await stcGate(T)).toMatchObject({ ok: false, why: 'none' });
    await ramp(addDays(T, -2), 254, { simulated: true }); expect(await stcGate(T)).toEqual({ ok: false, why: 'practice', date: addDays(T, -2) });
    // The page says so, and never that none was ridden; after a real one today, that it is done and counts from tomorrow.
    expect(gateWords({ ok: false, why: 'practice', date: '2026-12-22' }).text).toContain('December 22 was a practice ride on the simulated trainer');
    const today = gateWords({ ok: false, why: 'today', date: '2026-12-24' });
    expect(today).toMatchObject({ head: 'Your ramp test is done', ramp: false });
    expect(today.text).toContain('can be ridden from tomorrow'); expect(today.text).toContain('within 21 days of the ramp test: by January 14');
    expect(await practiceSetup(P, T)).toMatchObject({ practice: true, rampFtp: 254, rampDate: addDays(T, -2) });
  });
  it('after one too long or too short: another day, at a wattage a step up or down', async () => {
    await ramp(addDays(T, -4));
    const rode = async (date: string, outcome: string, share: number) => { await db.rides.put(ride(`stc-${date}`, date, 'STC test')); await setSetting(stcResultKey(`stc-${date}`), { kind: 'stc', stc: { ...found, outcome, share, rampDate: addDays(T, -4) } }); };
    await rode(T, 'long', 1.1); expect(await stcGate(T)).toMatchObject({ ok: false, why: 'tomorrow' });
    expect(await stcGate(addDays(T, 1))).toMatchObject({ ok: true, setup: { share: 1.15 } });
    await rode(T, 'short', 1.1); expect(await stcGate(addDays(T, 1))).toMatchObject({ ok: true, setup: { share: 1.05 } });
    await rode(T, 'short', 1.05); expect(await stcGate(addDays(T, 1))).toMatchObject({ ok: false, why: 'new-ramp' });
    // A new ramp test starts afresh.
    await ramp(addDays(T, 1), 240); expect(await stcGate(addDays(T, 2))).toMatchObject({ ok: true, setup: { share: 1.1, rampFtp: 240 } });
  });
});

describe('STC demand', () => {
  it('is nothing for a rider without an STC, for a test, and for a ride by heart rate alone', async () => {
    const w = LIBRARY.find((x) => x.name === 'Clarks Crossing')!;
    expect(demandOf(w, P)).toBeUndefined();
    await takeStcTest(found, T);
    expect(demandOf(w, { ...P, ftp: 258 })?.word).toBeTruthy();
    expect(demandOf(LIBRARY.find((x) => x.id === 'lib-ramp')!, P)).toBeUndefined();
    expect(demandOf({ ...w, id: 'hr-only', bases: ['hr'] }, P)).toBeUndefined();
  });
});

describe('where it is kept', () => {
  const fill = async () => { await ramp(addDays(T, -5)); await db.rides.put(ride('stc', T, 'STC test')); await setSetting(stcResultKey('stc'), { kind: 'stc', stc: found, ftpAction: 'updated' }); await takeStcTest(found, T); };
  const kept = async () => ({ stc: (await readStc())?.entries.map((e) => [e.from, e.value, e.back, e.ftp, e.tested]), ftp: (await ftpNow()).words, profile: (await db.profile.get('me'))?.ftp, result: ((await getSetting<{ stc?: StcFound } | null>(stcResultKey('stc'), null))?.stc)?.ftp });
  const whole = { stc: [[T, 14300, 0.6, 258, T]], ftp: `verified · ${T}`, profile: 258, result: 258 };
  it('another device takes it all from the folder', async () => {
    await fill();
    const doc = JSON.parse(JSON.stringify(await localDoc()));
    await db.delete(); await db.open();
    await untracked(() => db.profile.put({ ...P, id: 'me', updatedAt: '2026-01-01T00:00:00.000Z' } as never));
    await mergeRemote(doc);
    await refreshThresholds();
    expect(await kept()).toEqual(whole); expect(stcInUse()?.joules).toBe(14300);
    // Nothing is owed back, so the two do not write to each other for ever.
    expect((await mergeRemote(doc)).applied).toBe(0);
  });
  it('is in a backup, and comes back from it', async () => {
    await fill();
    const text = JSON.stringify(await makeBackup());
    await db.delete(); await db.open();
    await restoreBackup(text, 'device');
    await refreshThresholds();
    expect(await kept()).toEqual(whole);
  });
  it('none of it is in the note kept in Intervals.icu, and the note is not asked for it', async () => {
    await fill();
    // A save starts the app's own filling in of the other histories in the background: it is part of the note once it is there.
    await vi.waitFor(async () => { expect(await getSetting('lthrHistory', null)).not.toBeNull(); });
    const note = JSON.parse(JSON.stringify(await localDoc({ note: true })));
    const keys: string[] = note.settings.map((s: { key: string }) => s.key);
    expect(keys.filter(notForService)).toEqual([]);
    expect(JSON.stringify(note)).not.toContain('14300');
    expect([STC_HISTORY, 'stcTest:x', 'rampPower:x', 'ftpHistory', 'testResult:x'].map(notForService)).toEqual([true, true, true, false, false]);
    expect((await mergeRemote(note, undefined, true)).localNewer).toBe(false);
  });
  it('nothing is sent anywhere but the FTP itself, to Intervals.icu, as before', async () => {
    await setSetting('intervals', { apiKey: 'made-up', athleteId: 'i1' });
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_: string, o?: { body?: string }) => { sent.push(String(o?.body ?? '')); return new Response(JSON.stringify({ sportSettings: [{ id: 1, types: ['Ride'], ftp: 254 }] }), { status: 200 }); });
    try { await takeStcTest(found, T); } finally { vi.unstubAllGlobals(); }
    const all = sent.join(' ');
    expect(all).toContain('258'); expect(all).not.toMatch(/14300|stc|"back"/i);
  });
  it('a practice STC test the rider used never offers its made-up ramp test as theirs (24 Dec 2026)', async () => {
    await ramp(addDays(T, -5), 199);
    await takeStcTest({ ...found, practice: true, rampFtp: 217 }, T);
    expect(stcOn(await readStc(), T)).toMatchObject({ practice: true, rampFtp: 217 });
    expect(await latestRampFtp(await readStc())).toBe(199);
    // It verified nothing: no screen calls it verified, and nothing offers to go back to it as if it were.
    expect(lastVerified(await readStc())).toBeUndefined();
  });
});
