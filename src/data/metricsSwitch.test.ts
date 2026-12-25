import 'fake-indexeddb/auto';
import { Encoder, Profile as FitProfile } from '@garmin/fitsdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, getSetting, setSetting } from './db';
import { chooseMetrics, effectiveReady, METRICS_KEY, ratioFrom, READY_KEY, refreshMetrics, TOTAL_KEY } from './metrics';
import { makeBackup, restoreBackup } from './backup';
import { localDoc, LOCAL_ONLY } from './devicesync';
import { family, needsEffective, onScale, rideLoad, rideWattsPerBeat, setFamily, type PlanScale } from '../engine/metrics';
import { diffPlan } from '../engine/adapt';
import { averagePower, effectivePower, ridePower, weightedPower } from '../engine/ridePower';
import { OWN_VERSION } from '../engine/ownNumbers';
import { READ_VERSION } from '../engine/reads';
import { setThresholdCtx } from '../engine/thresholdCtx';
import { encodeFitActivity } from '../export/activityFiles';
import type { Ride } from '../engine/types';
import { applyOwnTo, improveFromStreams, watchChangeOver, type ChangeOverState } from '../sync/ownService';
import { rescorer, scoreActivity, startChangeOver } from '../sync/syncService';
import { fitnessFromRides } from '../ui/derived';
import { loadAppData } from '../ui/store';
import { applyPlan, buildPlan, getPlans, ownScale, planFamily, planIn, plannedFitness, putPlan, rebuildScale, replan, type ActivePlan } from '../ui/planService';
import { numbersChangedDue } from '../ui/Metrics';

/** Antogo's metrics beside the conventional ones, on a device (Build 1, Stage 1). Every rider here is made up. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T0 = '2026-10-30';
const day = (from: string, n: number) => { const d = new Date(Date.parse(`${from}T12:00:00`) + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const uneven = (i: number) => (i % 240 < 60 ? 340 : 120);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${T0}T12:00:00`));
  setThresholdCtx(undefined); setFamily('conventional');
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, ftp: 250, lthr: 160, id: 'me' } as never);
});
afterEach(() => { vi.useRealTimers(); setFamily('conventional'); });

const plain = (id: string, date: string, o: Partial<Ride> = {}): Ride => ({ id, date, startTime: `${date}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600, elapsedSeconds: 3600, normalizedPower: 220, averagePower: 170, averageHr: 140, ftpAtRide: 250, tss: 77, tssBasis: 'power', ...o });
async function withFile(id: string, date: string, w = uneven): Promise<void> {
  const time = Array.from({ length: 3600 }, (_, i) => i), r = plain(id, date);
  const bytes = encodeFitActivity(r, { time, watts: time.map(w), heartrate: time.map(() => 140) });
  await db.rides.put(r);
  await db.files.put({ id, date, status: 'kept', bytes, size: bytes.byteLength, at: 'x' });
}

describe('past rides are worked out once', () => {
  it('a ride with a file holds both families from its recording, on the ride and in its kept record', async () => {
    await withFile('a', '2026-10-20');
    await startChangeOver();
    const r = (await db.rides.get('a'))!, own = (await db.own.get('a'))!, sums = ridePower({ time: Array.from({ length: 3600 }, (_, i) => i), watts: Array.from({ length: 3600 }, (_, i) => uneven(i)) }).ride;
    expect(OWN_VERSION).toBe(7); expect(READ_VERSION).toBe(5); expect(own.v).toBe(7);
    expect(r.normalizedPower).toBe(Math.round(weightedPower(sums)!)); expect(r.averagePower).toBe(Math.round(averagePower(sums)!));
    expect(r.effectivePower).toBe(Math.round(effectivePower(sums)!)); expect(r.effectiveFrom).toBe('recording'); expect(own.nums.effectivePower).toBe(r.effectivePower);
    expect(r.tss).toBe(Math.round((3600 * (r.normalizedPower! / 250) ** 2) / 36)); expect(r.effectiveLoad).toBe(Math.round((3600 * (r.effectivePower! / 250) ** 2) / 36));
    expect(r.effectiveCarbsG).toBeGreaterThan(0);
    expect(await startChangeOver()).toBe(0);   // read once
  });
  it('never shows a mixture: the conventional figures lead until every past ride is done, then all change at once', async () => {
    for (let i = 0; i < 6; i++) await withFile(`f${i}`, day(T0, -3 * i - 1));
    for (let i = 0; i < 30; i++) await db.rides.put(plain(`s${i}`, day(T0, -20 - i), { effectiveFrom: undefined }));
    expect((await loadAppData()).rides.length).toBe(36);
    expect(family()).toBe('conventional');                                       // the setting says Antogo's metrics; this device is not ready
    const seen: Array<{ s: ChangeOverState; f: string; waiting: number }> = [];
    const off = watchChangeOver((s) => { seen.push({ s, f: family(), waiting: -1 }); });
    await startChangeOver(); off();
    const during = seen.filter((x) => x.s.running && x.s.past);
    expect(during[0].s.past).toEqual({ done: 0, total: 36 });
    expect(during[during.length - 1].s.past).toEqual({ done: 36, total: 36 });
    expect(during.filter((x) => x.s.past!.done < 36).every((x) => x.f === 'conventional')).toBe(true);
    expect((await db.rides.toArray()).some(needsEffective)).toBe(false);
    expect(await effectiveReady()).toBe(true); expect(family()).toBe('effective'); expect(await db.settings.get(TOTAL_KEY)).toBeUndefined();
    const { rides } = await loadAppData();
    expect(rides.every((r) => rideLoad(r) === r.effectiveLoad)).toBe(true);
  });
  it('closed half-way, it carries on where it stopped, and the count with it', async () => {
    for (let i = 0; i < 10; i++) await db.rides.put(plain(`s${i}`, day(T0, -i - 1)));
    await setSetting(TOTAL_KEY, 25);                                            // 15 of 25 were done before the app was closed
    expect((await loadAppData(), family())).toBe('conventional');
    const seen: ChangeOverState[] = []; const off = watchChangeOver((s) => { if (s.past) seen.push(s); });
    await startChangeOver(); off();
    expect(seen[0].past).toEqual({ done: 15, total: 25 });
    expect(await effectiveReady()).toBe(true);
  });
  it('a file that cannot be read does not hold everything up: the ride\'s own totals serve', async () => {
    await db.rides.put(plain('bad', '2026-10-20'));
    await db.files.put({ id: 'bad', date: '2026-10-20', status: 'kept', bytes: new Uint8Array([1, 2, 3]), size: 3, at: 'x' });
    await startChangeOver();
    expect((await db.rides.get('bad'))!.effectiveFrom).toBe('summary'); expect(await effectiveReady()).toBe(true);
  });
  it('with no rides at all, it is ready at once', async () => { await startChangeOver(); expect(await effectiveReady()).toBe(true); expect(family()).toBe('effective'); });
});

describe('a ride with no file', () => {
  const time = Array.from({ length: 3600 }, (_, i) => i), stream = { id: 'x', time, watts: time.map(uneven) }, expected = Math.round(effectivePower(ridePower(stream).ride)!);
  it('uses second-by-second data already on the device, before the ride\'s totals', async () => {
    await db.rides.put(plain('x', '2026-10-20')); await db.streams.put(stream as never);
    await startChangeOver();
    expect(await db.rides.get('x')).toMatchObject({ effectiveFrom: 'stream', effectivePower: expected, normalizedPower: 220 });   // the record keeps its own weighted power
  });
  it('asks the data service for it once, keeps it through a sync, and does not ask again where there is none', async () => {
    for (const id of ['x', 'y']) { await db.rides.put(plain(id, '2026-10-20')); await db.files.put({ id, date: '2026-10-20', status: 'none', at: 'x' }); }
    await startChangeOver();
    expect((await db.rides.get('x'))!.effectiveFrom).toBe('summary');
    const asked: string[] = [], get = async (id: string) => { asked.push(id); return id === 'x' ? (stream as never) : undefined; };
    expect(await improveFromStreams(get, rescorer(), () => {}, 0)).toBe(1);
    expect(await db.rides.get('x')).toMatchObject({ effectiveFrom: 'stream', effectivePower: expected, effectiveLoad: Math.round((3600 * (expected / 250) ** 2) / 36) });
    expect(await db.rides.get('y')).toMatchObject({ effectiveFrom: 'summary', effectiveTried: true });
    await improveFromStreams(get, rescorer(), () => {}, 0);
    expect(asked.sort()).toEqual(['x', 'y']);
    const [fresh] = await applyOwnTo([plain('x', '2026-10-20')]);              // as the next sync sends it
    expect(fresh).toMatchObject({ effectiveFrom: 'stream', effectivePower: expected });
    const [changed] = await applyOwnTo([plain('x', '2026-10-20', { normalizedPower: 230 })]);
    expect(changed.effectiveFrom).toBeUndefined();                              // a different ride now: worked out afresh
  });
  it('a figure worked out this way by the rule before (23 Dec 2026) is worked out once more, and kept where the service no longer has the data', async () => {
    for (const id of ['x', 'y']) { await db.rides.put(plain(id, '2026-10-20', { effectivePower: 190, effectiveIntensity: 0.76, effectiveLoad: 58, effectiveFrom: 'stream' })); await db.files.put({ id, date: '2026-10-20', status: 'none', at: 'x' }); }
    const asked: string[] = [], get = async (id: string) => { asked.push(id); return id === 'x' ? (stream as never) : undefined; };
    await improveFromStreams(get, rescorer(), () => {}, 0);
    expect(await db.rides.get('x')).toMatchObject({ effectivePower: expected, effectiveLoad: Math.round((3600 * (expected / 250) ** 2) / 36), streamV: 2 });
    expect(await db.rides.get('y')).toMatchObject({ effectivePower: 190, effectiveLoad: 58, effectiveFrom: 'stream' });
    await db.rides.bulkPut(await applyOwnTo([plain('x', '2026-10-20')])); expect((await db.rides.get('x'))!.streamV).toBe(2);   // through a sync
    await improveFromStreams(get, rescorer(), () => {}, 0);
    expect(asked.sort()).toEqual(['x', 'y']);
  });
  it('not reached: it stops, and the figures from the totals stay', async () => {
    await db.rides.put(plain('x', '2026-10-20')); await db.files.put({ id: 'x', date: '2026-10-20', status: 'none', at: 'x' });
    await startChangeOver();
    await expect(improveFromStreams(async () => { throw new Error('offline'); }, rescorer(), () => {}, 0)).rejects.toThrow();
    expect(await db.rides.get('x')).toMatchObject({ effectiveFrom: 'summary' }); expect((await db.rides.get('x'))!.effectiveTried).toBeUndefined();
  });
});

describe('the setting', () => {
  it('is Antogo\'s metrics until the rider chooses, changes every figure at once, and touches no ride', async () => {
    for (let i = 0; i < 40; i++) await db.rides.put(plain(`s${i}`, day(T0, -i - 1)));
    await startChangeOver();
    const before = JSON.stringify(await db.rides.toArray()), fit = async () => { const d = await loadAppData(); return fitnessFromRides(d.rides).pop()!.ctl; };
    expect(family()).toBe('effective');
    const eff = await fit();
    await chooseMetrics('conventional');
    expect(family()).toBe('conventional');
    const conv = await fit();
    expect(conv).toBeGreaterThan(eff);
    await chooseMetrics('effective');
    expect(await fit()).toBe(eff);
    expect(JSON.stringify(await db.rides.toArray())).toBe(before);
  });
  it('travels with the rider\'s settings and in a backup; whether a device is ready does not', async () => {
    await chooseMetrics('conventional'); await setSetting(READY_KEY, true); await setSetting('numbersChangedSeen', true);
    const keys = (await localDoc()).settings.map((s) => s.key);
    expect(keys).toContain(METRICS_KEY);
    for (const k of [READY_KEY, TOTAL_KEY, 'numbersChangedSeen']) { expect(LOCAL_ONLY.has(k)).toBe(true); expect(keys).not.toContain(k); }
    const text = JSON.stringify(await makeBackup());
    await chooseMetrics('effective');
    await restoreBackup(text, 'device');
    expect(await getSetting(METRICS_KEY, null)).toBe('conventional'); expect(family()).toBe('conventional');
  });
  it('rides restored from a backup made before this version: the conventional figures lead again until they are worked out', async () => {
    await startChangeOver(); expect(family()).toBe('effective');
    const text = JSON.stringify({ ...(await makeBackup()), history: { rides: [plain('old', '2026-09-01')], wellness: [], files: [] } });
    await restoreBackup(text, 'device');
    expect(await effectiveReady()).toBe(false); expect(family()).toBe('conventional');
    await startChangeOver(); expect(family()).toBe('effective');
  });
  it('the sheet is due once, for a rider with rides from before, and not where conventional metrics were chosen', async () => {
    expect(await numbersChangedDue()).toBe(false);                             // no rides: nothing has changed
    await db.rides.put(plain('a', '2026-10-01'));
    expect(await numbersChangedDue()).toBe(true); expect(await numbersChangedDue()).toBe(true);
    await setSetting('numbersChangedSeen', true); expect(await numbersChangedDue()).toBe(false);
    await db.settings.delete('numbersChangedSeen'); await chooseMetrics('conventional'); expect(await numbersChangedDue()).toBe(false);
  });
  it('the sheet stays due until it is closed, though the rides are done meanwhile', async () => {
    await db.rides.put(plain('a', '2026-10-01'));
    expect(await numbersChangedDue()).toBe(true);
    await startChangeOver(); expect(await effectiveReady()).toBe(true);
    expect(await numbersChangedDue()).toBe(true);
  });
  it('an empty device marks nothing, so the sheet is due once a backup from before is restored on it; a new rider never has it', async () => {
    const text = JSON.stringify({ ...(await makeBackup()), history: { rides: [plain('old', '2026-09-01')], wellness: [], files: [] } });
    await db.profile.clear();
    expect(await numbersChangedDue()).toBe(false); expect(await db.settings.get('numbersChangedSeen')).toBeUndefined();
    await startChangeOver();
    await restoreBackup(text, 'device');
    expect(await numbersChangedDue()).toBe(true);
    // A new rider: the rides are scored, both ways, as they arrive.
    await db.settings.clear(); await db.rides.clear();
    const fresh = plain('n', '2026-10-20'); scoreActivity(fresh, await db.profile.get('me')); await db.rides.put(fresh);
    expect(await numbersChangedDue()).toBe(false); await startChangeOver(); expect(await numbersChangedDue()).toBe(false);
  });
});

/** A device's file whose timer was stopped from one second to another, though it went on recording. */
function recorded(sport: string, records: Array<{ t: number; hr: number; w?: number }>, stop: [number, number]): Uint8Array {
  const e = new Encoder(), N = FitProfile.MesgNum, at = (t: number) => Date.UTC(2026, 9, 20, 8) / 1000 - 631065600 + t, last = records[records.length - 1].t;
  const timer = (t: number, eventType: string) => e.onMesg(N.EVENT, <never>{ timestamp: at(t), event: 'timer', eventType });
  e.onMesg(N.FILE_ID, <never>{ type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: at(0) });
  timer(0, 'start');
  for (const r of records) { e.onMesg(N.RECORD, <never>{ timestamp: at(r.t), heartRate: r.hr, ...(r.w != null ? { power: r.w } : {}) }); if (r.t === stop[0]) timer(r.t, 'stopAll'); if (r.t === stop[1]) timer(r.t, 'start'); }
  timer(last, 'stopAll');
  e.onMesg(N.SESSION, <never>{ timestamp: at(last), startTime: at(0), sport, totalElapsedTime: last, totalTimerTime: last - (stop[1] - stop[0]) });
  return e.close();
}

describe('an activity worked out before stays as it was recorded', () => {
  const zones = [{ hrZoneMode: 'abs', hrZoneTops: [116, 128, 139, 148, 162, 170] }, { hrZoneMode: 'abs', hrZoneTops: [122, 138, 150, 158, 170, 178] }];
  /** Three activities worked out with one set of zones, as version 4 kept them; then the rider's zones change. */
  async function before(): Promise<Map<string, Ride>> {
    const time = Array.from({ length: 3600 }, (_, i) => i), hr = time.map((i) => 115 + (i % 40));
    for (const [id, sport, type] of [['hr', 'ride', 'Ride'], ['walk', 'walk', 'Walk'], ['pw', 'ride', 'Ride']] as const) {
      const r = plain(id, '2026-10-20', { sport, type, tss: undefined, tssBasis: undefined, ...(id === 'pw' ? {} : { normalizedPower: undefined, averagePower: undefined }) });
      const bytes = encodeFitActivity(r, { time, heartrate: hr, ...(id === 'pw' ? { watts: time.map(uneven) } : {}) });
      await db.rides.put(r); await db.files.put({ id, date: r.date, status: 'kept', bytes, size: bytes.byteLength, at: 'x' });
    }
    await db.profile.update('me', zones[0] as never);
    await startChangeOver();
    const strip = <T extends object>(x: T): T => { const y = { ...x } as Record<string, unknown>; for (const k of ['effectivePower', 'effectiveIntensity', 'effectiveCarbsG', 'effectiveFrom', 'effectiveLoad']) delete y[k]; return y as T; };
    await db.rides.bulkPut((await db.rides.toArray()).map((r) => ({ ...strip(r), ...(r.id === 'pw' ? { normalizedPower: r.normalizedPower! + 3 } : {}) })));
    await db.own.bulkPut((await db.own.toArray()).map((o) => ({ ...o, v: 4, nums: strip(o.nums) })));
    await setSetting(READY_KEY, false);
    const p1 = { ...(await db.profile.get('me'))!, ...zones[1] } as never;
    await db.profile.put(p1);
    // On the zones of today a load by heart rate would be another one: what the update must not do.
    const moved = { ...(await db.rides.get('hr'))! }, had = moved.tss; scoreActivity(moved, p1); expect(moved.tss).not.toBe(had);
    return new Map((await db.rides.toArray()).map((r) => [r.id, r]));
  }
  const KEPT = ['hrZoneSeconds', 'powerZoneSeconds', 'sweetSpotSeconds', 'averageHr', 'maxHr', 'calories'] as const;
  const same = (a: Ride, b: Ride) => { for (const k of KEPT) expect(b[k], `${a.id} ${k}`).toEqual(a[k]); };
  it.each([['with its kept record', false], ['restored from a backup, without it', true]])('the update adds the Effective figures and moves no load by heart rate and no time in zones: %s', async (_n, noRecord) => {
    const was = await before(); if (noRecord) await db.own.clear();
    await startChangeOver();
    for (const id of ['hr', 'walk', 'pw']) { const r = (await db.rides.get(id))!; same(was.get(id)!, r); expect((await db.own.get(id))!.v).toBe(OWN_VERSION); }
    for (const id of ['hr', 'walk']) expect(await db.rides.get(id)).toMatchObject({ tss: was.get(id)!.tss, tssBasis: 'heart-rate' });
    const pw = (await db.rides.get('pw'))!;
    expect(pw.effectiveFrom).toBe('recording'); expect(pw.effectiveLoad).toBeGreaterThan(0);
    expect(pw.normalizedPower).toBe(was.get('pw')!.normalizedPower! - 3);        // the figures from power are read again
    expect(await startChangeOver()).toBe(0);
  });
  // 23 Dec 2026: average heart rate counted the time stopped where the device had recorded through it.
  it.each([['with its kept record', false], ['restored from a backup, without it', true]])('average heart rate and Watts per heartbeat are put right once, without the time stopped; zones and a load by heart rate stay as scored: %s', async (_n, noRecord) => {
    // An hour at 150 bpm around a half-hour stop at 90 bpm.
    const n = 5400, time = Array.from({ length: n }, (_, i) => i), still = (i: number) => i > 1799 && i < 3600, hr = time.map((i) => (still(i) ? 90 : 150));
    for (const [id, sport, type] of [['hr', 'ride', 'Ride'], ['run', 'run', 'Run'], ['pw', 'ride', 'Ride'], ['mine', 'ride', 'Ride']] as const) {
      const power = id === 'pw' || id === 'mine';
      const r = plain(id, '2026-10-20', { sport, type, elapsedSeconds: n, tss: undefined, tssBasis: undefined, ...(power ? {} : { normalizedPower: undefined, averagePower: undefined }) });
      const bytes = recorded(id === 'run' ? 'running' : 'cycling', time.map((t) => ({ t, hr: hr[t], ...(power ? { w: still(t) ? 0 : 200 } : {}) })), [1799, 3600]);
      await db.rides.put(r); await db.files.put({ id, date: r.date, status: 'kept', bytes, size: bytes.byteLength, at: 'x' });
    }
    await db.activityEdits.put({ id: 'mine', date: '2026-10-20', noHr: true } as never);   // the rider left this one's heart rate out
    await startChangeOver();
    // As version 6 left them: the stop in the average, in zone 1 and in the load by heart rate.
    const old = <T extends object>(x: T): T => { const y = { ...x } as Record<string, unknown>; if (y.averageHr) { y.averageHr = 130; y.hrZoneSeconds = [1800, 0, 0, 3600, 0, 0, 0]; } if (y.efficiencyFactor) y.efficiencyFactor = 1.54; return y as T; };
    await db.rides.bulkPut((await db.rides.toArray()).map((r) => ({ ...old(r), ...(r.tssBasis === 'heart-rate' ? { tss: 61 } : {}) })));
    await db.own.bulkPut((await db.own.toArray()).map((o) => ({ ...o, v: 6, nums: old(o.nums) })));
    if (noRecord) await db.own.clear();
    const mine = await db.rides.get('mine');
    await startChangeOver();
    for (const id of ['hr', 'run', 'pw']) expect(await db.rides.get(id), id).toMatchObject({ averageHr: 150, hrZoneSeconds: [1800, 0, 0, 3600, 0, 0, 0] });
    for (const id of ['hr', 'run']) expect(await db.rides.get(id)).toMatchObject({ tss: 61, tssBasis: 'heart-rate' });
    expect((await db.rides.get('pw'))!.efficiencyFactor).toBe(1.33); expect(rideWattsPerBeat((await db.rides.get('pw'))!)).toBe(1.33);
    const now = (await db.rides.get('mine'))!;
    expect(now.averageHr).toBeUndefined(); expect(now.setAside?.hr).toBeDefined(); expect(now.effectiveLoad).toBe(mine!.effectiveLoad);
    expect(await startChangeOver()).toBe(0);
  });
  it('the device\'s own energy figure comes back from a backup, and stands when the ride is worked out in full later: with its record in the file, and without (an older backup)', async () => {
    for (const older of [false, true]) {
      await db.delete(); await db.open(); await db.profile.put({ ...DEFAULT_PROFILE, ftp: 250, lthr: 160, id: 'me' } as never);
      await withFile('k', '2026-10-20'); await db.rides.update('k', { calories: 555 });
      await startChangeOver();
      const was = (await db.rides.get('k'))!; expect(was.calories).toBe(555);
      const b = await makeBackup(); expect(b.history!.own!.map((o) => o.id)).toEqual(['k']); if (older) delete b.history!.own;
      await db.delete(); await db.open();
      await restoreBackup(JSON.stringify(b), 'device');
      const { recheckMatches } = await import('../sync/syncService'); await recheckMatches();
      expect(await startChangeOver()).toBe(0);
      expect(await db.rides.get('k')).toEqual(was);
      await db.activityEdits.put({ id: 'k', date: '2026-10-20', ftp: 230 }); await startChangeOver();
      expect(await db.rides.get('k')).toMatchObject({ ftpAtRide: 230, calories: 555 });
    }
  });
  it('a restored activity scored by heart rate is not moved to the zones of today by the launch after it', async () => {
    const was = await before(); const text = JSON.stringify(await makeBackup());
    await db.delete(); await db.open(); await restoreBackup(text, 'device');
    const { recheckMatches } = await import('../sync/syncService'); await recheckMatches(); await startChangeOver();
    for (const id of ['hr', 'walk']) expect((await db.rides.get(id))!.tss).toBe(was.get(id)!.tss);
  });
  it('a threshold that changes over its day still works it out in full', async () => {
    const was = await before(); await startChangeOver();
    const { LTHR_HISTORY } = await import('../engine/thresholdCtx');
    const { withEntry } = await import('../engine/thresholdHistory');
    await setSetting(LTHR_HISTORY, withEntry(await getSetting(LTHR_HISTORY, undefined as never), { from: '2026-10-01', value: 150, source: 'settings' }));
    await startChangeOver();
    const r = (await db.rides.get('hr'))!;
    expect(r.lthrAtRide).toBe(150); expect(r.tss).not.toBe(was.get('hr')!.tss); expect(r.hrZoneSeconds).not.toEqual(was.get('hr')!.hrZoneSeconds);
  });
  it('a correction still works it out in full, and an STC measured later does not', async () => {
    const was = await before(); await startChangeOver();
    const known = (await db.own.get('hr'))!; await db.own.put({ ...known, stc: '2026-10-19|15000' });   // another STC than the one in force
    await startChangeOver(); same(was.get('hr')!, (await db.rides.get('hr'))!); expect((await db.rides.get('hr'))!.tss).toBe(was.get('hr')!.tss);
    const { setFix } = await import('../sync/records');
    await setFix({ id: 'hr', date: '2026-10-20' }, { trim: { from: 0, to: 1800 } });
    const r = (await db.rides.get('hr'))!; expect(r.seconds).toBeLessThan(1900); expect(r.tss).toBeLessThan(was.get('hr')!.tss!); expect(r.hrZoneSeconds).not.toEqual(was.get('hr')!.hrZoneSeconds);
  });
});

describe('a plan under way', () => {
  const av = { hours: [3, 1, 1.5, 1, 1.5, 0, 4], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['dumbbells', 'bench', 'bodyweight', 'kettlebell', 'band'] as never, pins: [], may: { strength: true, walk: true, mobility: true, run: false } };
  const goal = { kind: 'event' as const, date: '2027-01-22', name: 'Century', eventType: 'century' as const, distanceKm: 161, climbingM: 900, priority: 'A' as const };
  /** A rider whose uneven outdoor rides come out at about 0.7 of their conventional load. */
  const past = (id: string, date: string, tss: number, seconds: number, o: Partial<Ride> = {}): Ride => ({ ...plain(id, date), seconds, elapsedSeconds: seconds, normalizedPower: undefined, averagePower: undefined, tss, effectiveLoad: Math.round(tss * 0.7), effectiveFrom: 'load', averageHr: 135, tssBasis: 'power', ...o });
  async function placed(): Promise<void> {
    for (let i = 84; i >= 1; i--) {
      const date = day(T0, -i), dw = new Date(`${date}T12:00:00`).getDay(), h = dw === 6 ? 1.75 : dw === 0 ? 2.75 : dw === 3 ? 1.25 : dw === 1 ? 1 : 0;
      if (h) await db.rides.put(past(`h${date}`, date, Math.round(h * 55), h * 3600));
    }
    const data = await loadAppData();
    await applyPlan(data, await buildPlan(data, goal, av, true, undefined, undefined, undefined, undefined, undefined, false, { family: 'conventional', scoring: 'steps' }), goal, av, true);
    // As a version from before would have saved it: nothing said about metrics.
    for (const p of await db.plans.toArray()) { const { metrics: _m, ...rest } = p; await db.plans.put(rest as ActivePlan); }
  }
  /** `asWritten`: ridden exactly as the plan has it, in both families; otherwise as unevenly as this rider rides. */
  async function rideThePlanTo(to: string, asWritten = false): Promise<void> {
    for (const p of await db.planned.toArray()) {
      if (p.date >= to || p.status === 'completed') continue;
      const { mine } = await loadAppData(); const { findWorkout } = await import('../ui/store'); const { inFamily, plannedLoad } = await import('../engine/metrics'); const { contribution } = await import('../engine/contribution');
      const w = findWorkout(mine, p.workoutId)!, tss = plannedLoad(w);
      await db.rides.put(past(`r${p.id}`, p.date, tss, Math.round(contribution(w).minutes * 60), w.kind === 'ride' ? (asWritten ? { tss: inFamily('conventional', () => plannedLoad(w)), effectiveLoad: inFamily('effective', () => plannedLoad(w)) } : {}) : { sport: w.kind, tssBasis: 'effort', effectiveLoad: undefined }));
      await db.planned.update(p.id, { status: 'completed', activityId: `r${p.id}` });
    }
  }
  const calendar = async () => (await db.planned.toArray()).map((p) => `${p.date} ${p.workoutId} ${p.status}`).sort();

  it('is restated by the rider\'s own ratio, moves no session on any morning after the update, and is as it was after there and back', async () => {
    await placed();
    const stored = (await db.plans.toArray())[0], cal = await calendar();
    expect(stored.metrics).toBeUndefined();
    await setSetting(READY_KEY, true); await refreshMetrics(); expect(family()).toBe('effective');
    const [p] = await getPlans(), data = await loadAppData(), ratio = ratioFrom(data.rides);
    expect(ratio).toBeGreaterThan(0.65); expect(ratio).toBeLessThan(0.75);
    expect(p.metrics).toEqual({ family: 'conventional', ratio });
    const shown = planIn(p);
    expect(shown.requiredCtl).toBe(Math.round(stored.requiredCtl * ratio));
    expect(shown.weeks![2].budget).toBe(Math.round(stored.weeks![2].budget! * ratio)); expect(shown.projection[10].ctl).toBeCloseTo(stored.projection[10].ctl * ratio, 0);
    // The rider's fitness in Effective figures sits on the restated line today.
    const now = fitnessFromRides(data.rides).pop()!.ctl;
    expect(Math.abs(now - shown.projection.find((f) => f.date === T0)!.ctl)).toBeLessThan(2.2);
    const said: string[] = [];
    for (const morning of [T0, day(T0, 1), day(T0, 3), day(T0, 7), day(T0, 12)]) {
      vi.setSystemTime(new Date(`${morning}T07:00:00`));
      await rideThePlanTo(morning);
      for (const f of ['effective', 'conventional'] as const) {
        await chooseMetrics(f);
        const check = (await replan(await loadAppData()))!;
        expect([...check.changes, ...(check.later ?? [])].map((c) => `${morning} ${f}: ${c.date} ${c.kind} ${c.before ?? '-'} > ${c.after ?? '-'}`)).toEqual([]);
        said.push(check.summary[0].replace(/\d+ points?/, 'some points'));
      }
      expect(said[said.length - 1]).toBe(said[said.length - 2]);               // on the line or off it, the same in both
    }
    // The stored figures were never rewritten: there and back, the plan is as it was.
    const after = (await db.plans.toArray())[0];
    for (const k of ['weeks', 'projection', 'requiredCtl'] as const) expect(after[k]).toEqual(stored[k]);
    expect(planIn(after, 'conventional')).toBe(after);
    expect((await calendar()).map((x) => x.replace(/ (planned|completed)$/, ''))).toEqual(cal.map((x) => x.replace(/ (planned|completed)$/, '')));
  }, 60_000);

  it('missed work shows as the same gap in either family, and the same changes are offered', async () => {
    await placed();
    await setSetting(READY_KEY, true); await refreshMetrics();
    vi.setSystemTime(new Date(`${day(T0, 21)}T07:00:00`));                     // three weeks with nothing done
    const of = async (f: 'effective' | 'conventional') => { await chooseMetrics(f); return (await replan(await loadAppData()))!; };
    const c = await of('conventional'), e = await of('effective');
    expect(c.changes.length + (c.later?.length ?? 0)).toBeGreaterThan(0);
    expect(e.changes).toEqual(c.changes); expect(e.later).toEqual(c.later);
    expect(c.summary[0]).toContain('below what the plan expected'); expect(e.summary[0]).toContain('below what the plan expected');
    expect(e.fitnessPlanned! - e.fitnessNow).toBeCloseTo((c.fitnessPlanned! - c.fitnessNow) * (await getPlans())[0].metrics!.ratio!, 5);
  }, 60_000);

  it('on the day a plan is placed its page expects the fitness the rider has, in either family', async () => {
    await placed(); await setSetting(READY_KEY, true);
    for (const f of ['conventional', 'effective'] as const) {
      await chooseMetrics(f);
      const data = await loadAppData(), [p] = await getPlans(), at = planIn(p), now = fitnessFromRides(data.rides).pop()!.ctl;
      expect(plannedFitness(data, at, T0)).toBeCloseTo(now, 1);
    }
  }, 60_000);

  it('a new plan is built and kept on the scale that leads, and says so', async () => {
    await placed();
    await db.plans.clear(); await db.planned.clear();
    await setSetting(READY_KEY, true); await refreshMetrics();
    const data = await loadAppData(), plan = await buildPlan(data, goal, av, true);
    expect(plan.family).toBe('effective'); expect(plan.scoring).toBe('simulated');
    await applyPlan(data, plan, goal, av, true);
    const [p] = await getPlans();
    expect(p.metrics!.family).toBe('effective'); expect(p.metrics!.scoring).toBe('simulated'); expect(p.metrics!.numbers).toBe(2); expect(planIn(p)).toBe(p);
    expect(planIn(p, 'conventional').requiredCtl).toBe(Math.round(p.requiredCtl / p.metrics!.ratio!));
    // Checked again under the conventional setting, it stays on its own scale: nothing moves.
    await chooseMetrics('conventional');
    expect((await replan(await loadAppData()))!.changes).toEqual([]);
  }, 60_000);

  /** A plan as the app built it between 22 Dec and the correction of 23 Dec 2026: on Antogo's metrics, by the first set of fixed numbers, and unmarked. */
  const FIRST: PlanScale = { family: 'effective', scoring: 'simulated', numbers: 1 };
  async function onFirstNumbers(): Promise<ActivePlan> {
    await placed(); await db.plans.clear(); await db.planned.clear();
    await setSetting(READY_KEY, true); await refreshMetrics();
    const data = await loadAppData(), plan = await buildPlan(data, goal, av, true, undefined, undefined, undefined, undefined, undefined, false, FIRST);
    expect(plan.numbers).toBeUndefined();
    await applyPlan(data, plan, goal, av, true);
    const [p] = await getPlans(); expect(p.metrics).toEqual({ family: 'effective', scoring: 'simulated', ratio: p.metrics!.ratio }); expect(ownScale(p)).toEqual(FIRST);
    return p;
  }
  it('built on the first set of numbers, it is offered no change by the correction, on any morning, under either setting', async () => {
    const stored = await onFirstNumbers(), cal = await calendar();
    for (const morning of [T0, day(T0, 1), day(T0, 3), day(T0, 7), day(T0, 12), day(T0, 18)]) {
      vi.setSystemTime(new Date(`${morning}T07:00:00`)); await rideThePlanTo(morning, true);
      for (const f of ['effective', 'conventional'] as const) {
        await chooseMetrics(f);
        const check = (await replan(await loadAppData()))!;
        expect([...check.changes, ...(check.later ?? [])].map((c) => `${morning} ${f}: ${c.date} ${c.kind} ${c.before ?? '-'} > ${c.after ?? '-'}`)).toEqual([]);
      }
    }
    const after = (await db.plans.toArray())[0];
    for (const k of ['weeks', 'projection', 'requiredCtl', 'metrics'] as const) expect(after[k]).toEqual(stored[k]);
    expect((await calendar()).map((x) => x.replace(/ (planned|completed)$/, ''))).toEqual(cal.map((x) => x.replace(/ (planned|completed)$/, '')));
  }, 60_000);
  it('off its line too, it is worked out again by the numbers it was built on; accepting a change leaves it on them', async () => {
    const p = await onFirstNumbers();
    vi.setSystemTime(new Date(`${day(T0, 21)}T07:00:00`));                     // three weeks with nothing done
    const data = await loadAppData(), check = (await replan(data))!;
    expect(check.summary[0]).toContain('below what the plan expected');
    // What the corrected numbers would have said is something else: were the plan read as one of theirs, the list would differ.
    await putPlan({ ...p, metrics: { ...p.metrics!, numbers: 2 } });
    const asNew = (await replan(await loadAppData()))!;
    const budgets = (c: typeof check) => c.plan.weeks.filter((w) => w.phase !== 'recovery' && w.phase !== 'taper').map((w) => w.targetTss);
    expect(asNew.plan.numbers).toBe(2); expect(budgets(asNew)[1]).toBeGreaterThan(budgets(check)[1]);
    await putPlan(p);
    expect(check.plan.numbers).toBeUndefined();
    await applyPlan(await loadAppData(), check.plan, goal, av, true, undefined, { planId: p.id });
    const [kept] = await getPlans(); expect(kept.metrics!.numbers).toBeUndefined(); expect(ownScale(kept)).toEqual(FIRST);
  }, 60_000);
  it('the rider editing it builds it again on the corrected numbers, and says so; a conventional plan and one scored by its steps are untouched by them', async () => {
    const p = await onFirstNumbers(), data = await loadAppData(), again = (s: PlanScale) => buildPlan(data, goal, av, true, p.start, undefined, undefined, undefined, undefined, false, s);
    const was = await again(ownScale(p)), now = await again(rebuildScale(p));
    expect(now.numbers).toBe(2);
    const light = (x: typeof was) => x.weeks.filter((w) => w.phase === 'recovery').reduce((t, w) => t + w.hours, 0);
    expect(light(now)).toBeGreaterThan(light(was));
    const workouts = new Map(data.mine.map((w) => [w.id, w]));
    expect(onScale(rebuildScale(p), () => diffPlan(data.planned, workouts, now)).length).toBeGreaterThan(0);
    await applyPlan(data, now, goal, av, true, undefined, { planId: p.id });
    expect((await getPlans())[0].metrics!.numbers).toBe(2);
    expect((await replan(await loadAppData()))!.changes).toEqual([]);
    const conv = { ...p, metrics: { family: 'conventional' as const, scoring: 'simulated' as const } }, a = await again(ownScale(conv)), b = await again(rebuildScale(conv));
    expect(b).toEqual(a); expect(b.numbers).toBeUndefined();
    expect(rebuildScale({})).toEqual({ family: 'conventional', scoring: 'steps', numbers: 1 });
  }, 60_000);

  it('a plan whose record arrives while its sessions are being looked at is not replaced by one rebuilt from them', async () => {
    await placed();
    const [p] = await db.plans.toArray();
    await setSetting('deviceSync', { last: 'x' });
    await db.plans.clear(); await db.tombstones.clear();                        // the sessions are on the calendar, the record not yet
    const real = db.workouts.toArray.bind(db.workouts);
    const spy = vi.spyOn(db.workouts, 'toArray').mockImplementationOnce((async () => { await db.plans.put(p); return real(); }) as never);
    const plans = await getPlans(); spy.mockRestore();
    expect(plans).toHaveLength(1); expect(plans[0].projection.length).toBeGreaterThan(0);
    expect((await db.plans.get(p.id))!.projection).toEqual(p.projection);
  }, 60_000);

  it('is not checked again on a scale this version does not know, or on Effective figures this device does not have yet', async () => {
    await placed();
    const [p] = await db.plans.toArray();
    await putPlan({ ...p, metrics: { family: 'something-newer' as never, ratio: 0.8 } });
    expect(planFamily((await getPlans())[0])).toBeUndefined();
    expect(planFamily({ metrics: { family: 'effective', scoring: 'simulated', numbers: 3 as never } })).toBeUndefined();
    expect(await replan(await loadAppData())).toBeNull();
    await putPlan({ ...p, metrics: { family: 'effective', ratio: 0.8 } });
    await db.rides.put(plain('old', day(T0, -30))); await setSetting(READY_KEY, false);
    expect(await replan(await loadAppData())).toBeNull();                      // not ready: a past ride still waits for its figures
    await db.rides.delete('old'); await setSetting(READY_KEY, true); await refreshMetrics();
    expect(await replan(await loadAppData())).not.toBeNull();
  }, 60_000);
});
