import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Encoder, Profile as FitProfile } from '@garmin/fitsdk';
import { db } from '../data/db';
import { setThresholdCtx } from '../engine/thresholdCtx';
import { readFitActivity } from '../player/fitRecording';
import { NOT_ACTIVITY, readActivityFile, type ParsedActivity } from './readers';
import { addActivity, cutShort, cutShortWords, importBatches, importFiles, sameActivity, sayCutShort, undoImport } from './importer';
import { ownNumbers, perSecond } from '../engine/ownNumbers';
import { POWER_ZONES, HR_ZONES } from '../engine/zones';
import { scoreActivity } from '../sync/syncService';
import { workOut } from '../sync/ownService';
import { crc32, zipEntries, zipRead, zipStore } from './zip';
import { backupSummaryOf, makeBackupArchive, restoreBackupFile, BACKUP_DOC } from '../data/backup';
import { toRide } from '../sync/intervals';
import type { Profile, Ride } from '../engine/types';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const profile: Profile = { name: 'Sam Example', ftp: 250, lthr: 160, maxHr: 182, restingHr: 52, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 };
const ctx = { sport: 'ride' as const, ftp: 250, lthr: 160, powerZones: POWER_ZONES, hrZones: HR_ZONES, has: {} };
const FIT0 = 631065600;

/** A FIT activity from Garmin's own kit: records as given (seconds from the start), timer events, and a session. */
function fit(o: { start: number; records: Array<{ t: number; w?: number; hr?: number; cad?: number; spd?: number }>; events?: Array<{ t: number; type: 'start' | 'stopAll' }>; ftp?: number; kcal?: number; fileType?: string; sessions?: boolean }): Uint8Array {
  const e = new Encoder();
  const N = FitProfile.MesgNum;
  const at = (t: number) => o.start - FIT0 + t;
  e.onMesg(N.FILE_ID, <never>{ type: o.fileType ?? 'activity', manufacturer: 'garmin', product: 1, timeCreated: at(0) });
  const all: Array<{ t: number; kind: 'r' | 'e'; x: unknown }> = [...o.records.map((r) => ({ t: r.t, kind: 'r' as const, x: r })), ...(o.events ?? []).map((ev) => ({ t: ev.t, kind: 'e' as const, x: ev }))].sort((a, b) => a.t - b.t || (a.kind === 'e' ? -1 : 1));
  for (const m of all) {
    if (m.kind === 'e') e.onMesg(N.EVENT, <never>{ timestamp: at(m.t), event: 'timer', eventType: (m.x as { type: string }).type });
    else { const r = m.x as { t: number; w?: number; hr?: number; cad?: number; spd?: number }; e.onMesg(N.RECORD, <never>{ timestamp: at(r.t), ...(r.w != null ? { power: r.w } : {}), ...(r.hr != null ? { heartRate: r.hr } : {}), ...(r.cad != null ? { cadence: r.cad } : {}), ...(r.spd != null ? { enhancedSpeed: r.spd } : {}) }); }
  }
  const last = o.records.length ? o.records[o.records.length - 1].t : 0;
  if (o.sessions !== false) {
    e.onMesg(N.SESSION, <never>{ timestamp: at(last), startTime: at(0), sport: 'cycling', subSport: 'road', totalElapsedTime: last, totalTimerTime: last, ...(o.ftp ? { thresholdPower: o.ftp } : {}), ...(o.kcal ? { totalCalories: o.kcal } : {}) });
    e.onMesg(N.ACTIVITY, <never>{ timestamp: at(last), localTimestamp: at(last) - 4 * 3600, numSessions: 1 });
  }
  return e.close();
}
const fileOf = (name: string, bytes: Uint8Array) => new File([bytes as unknown as BlobPart], name);
const START = Date.UTC(2026, 6, 24, 13, 0, 0) / 1000;
const every = (n: number, f: (i: number) => { w?: number; hr?: number; cad?: number; spd?: number }) => Array.from({ length: n }, (_, i) => ({ t: i, ...f(i) }));

// What scoring holds in memory (Antogo's histories, the rider's corrections) is forgotten with the database.
beforeEach(async () => { setThresholdCtx(undefined); await db.delete(); await db.open(); await db.profile.put({ id: 'me', ...profile }); });

describe('pauses are the device\'s own', () => {
  it('reads the timer\'s stops and starts, the FTP of the day and the file\'s kind', () => {
    const recs = [...every(100, () => ({ w: 200, hr: 140 })), ...Array.from({ length: 100 }, (_, i) => ({ t: 400 + i, w: 200, hr: 140 }))];
    const { streams, summary } = readFitActivity(fit({ start: START, records: recs, events: [{ t: 0, type: 'start' }, { t: 100, type: 'stopAll' }, { t: 400, type: 'start' }], ftp: 244, kcal: 300 }));
    expect(streams!.pauses).toEqual([[100, 400]]);
    expect(summary).toMatchObject({ thresholdPower: 244, calories: 300, fileType: 4 });
  });
  it('a long gap while the timer ran is riding (a device that records only on change); the same gap in a pause is not', () => {
    const time = [0, 1, 2, 22, 23], v = [100, 100, 100, 100, 100];
    expect(perSecond(time, v, []).filter((x) => x != null)).toHaveLength(24);
    expect(perSecond(time, v, [[3, 21]]).filter((x) => x != null)).toHaveLength(5);
    // With no word from the device, the old rule: a gap of more than five seconds is a pause.
    expect(perSecond(time, v).filter((x) => x != null)).toHaveLength(5);
  });
});

describe('a power meter that dropped out', () => {
  const T = Array.from({ length: 3000 }, (_, i) => i);
  const s = { time: T, watts: T.map((i) => (i < 1200 ? 200 : null)), heartrate: T.map(() => 120) };
  it('keeps how much of the ride has power, averages only what was recorded, and gives no drift', () => {
    const n = ownNumbers(s, ctx);
    expect(n.powerCoverage).toBe(0.4);
    expect(n.averagePower).toBe(200);
    expect(n.decoupling).toBeUndefined();
  });
  it('is scored by heart rate, and a whole recording by power', () => {
    const base: Ride = { id: 'a', date: '2026-07-24', startTime: '2026-07-24T09:00:00', name: 'x', type: 'Ride', sport: 'ride', seconds: 3000, normalizedPower: 200, averageHr: 120 };
    const part = { ...base, powerCoverage: 0.4 }; scoreActivity(part, profile);
    const whole = { ...base, powerCoverage: 1 }; scoreActivity(whole, profile);
    expect(part.tssBasis).toBe('heart-rate');
    expect(whole.tssBasis).toBe('power');
    // No heart rate to fall back on: power is still the best there is.
    const noHr = { ...base, averageHr: undefined, powerCoverage: 0.4 }; scoreActivity(noHr, profile);
    expect(noHr.tssBasis).toBe('power');
  });
});

describe('the other numbers put right', () => {
  const T = Array.from({ length: 600 }, (_, i) => i);
  it('energy burned is the device\'s when it gave one, from work otherwise', () => {
    const s = { time: T, watts: T.map(() => 200) };
    expect(ownNumbers(s, { ...ctx, has: { calories: 274 } }).calories).toBeUndefined();
    expect(ownNumbers(s, ctx).calories).toBe(120);
  });
  it('the device\'s energy figure survives being worked out twice', async () => {
    const r: Ride = { id: 'i1', date: '2026-07-24', startTime: '2026-07-24T09:00:00', name: 'x', type: 'Ride', sport: 'ride', seconds: 600, calories: 274 };
    const s = { id: 'i1', time: T, watts: T.map(() => 200) };
    const one = await workOut(r, profile, { streams: s });
    expect(one!.nums.calories).toBe(274);
    // As the first build left it: Antogo's work figure laid over the device's, the device's remembered.
    await db.own.update('i1', { nums: { ...one!.nums, calories: 120 } });
    const two = await workOut({ ...r, calories: 120, ownNumbers: true }, profile, { streams: s });
    expect(two!.nums.calories).toBe(274);
  });
  it('max heart rate must be held for three seconds', () => {
    const hr = T.map((i) => (i === 300 ? 199 : i >= 400 && i < 404 ? 171 : 150));
    expect(ownNumbers({ time: T, heartrate: hr }, ctx).maxHr).toBe(171);
  });
  it('coasting is moving without driving the bike: cranks still, or no power', () => {
    const cad = T.map((i) => (i < 100 ? 0 : 90)), w = T.map((i) => (i < 150 ? 0 : 200)), spd = T.map((i) => (i < 20 ? 0 : 8));
    expect(ownNumbers({ time: T, cadence: cad, watts: w, velocity: spd }, ctx).coastingSeconds).toBe(130);
  });
  it('drift from Intervals.icu is kept as it came', () => {
    const r = toRide({ id: 'i9', start_date_local: '2026-07-22T08:00:00', start_date: '2026-07-22T12:00:00Z', type: 'Ride', moving_time: 3600, decoupling: -20.2 } as never);
    expect(r.decoupling).toBe(-20.2);
    // The data service's own "start as a moment" is not taken: only the activity's file is trusted for that.
    expect(r.startUtc).toBeUndefined();
  });
});

describe('one activity across time zones', () => {
  const a = { sport: 'ride' as const, startTime: '2026-05-01T09:00:00', seconds: 3600, distanceM: 30000 };
  it('the same moment in time, whatever the clocks say', () => {
    expect(sameActivity({ ...a, startUtc: '2026-05-01T07:00:00.000Z' }, { ...a, startTime: '2026-05-01T03:00:00', startUtc: '2026-05-01T07:01:00.000Z' })).toBe(true);
    const exact = { startFromFile: true };
    expect(sameActivity({ ...a, ...exact, startUtc: '2026-05-01T07:00:00.000Z' }, { ...a, ...exact, startUtc: '2026-05-01T13:00:00.000Z' })).toBe(false);
    // A start that is not from the file is a hint only: the same clock time, kind and length is still the same activity.
    expect(sameActivity({ ...a, ...exact, startUtc: '2026-05-01T07:00:00.000Z' }, { ...a, startUtc: '2026-05-01T08:00:00.000Z' })).toBe(true);
  });
  it('only clock times, a whole zone step apart: the same when they last the same and went as far', () => {
    const abroad = { ...a, startTime: '2026-05-01T15:00:20' };
    expect(sameActivity(a, abroad)).toBe(true);
    expect(sameActivity(a, { ...abroad, seconds: 3700 })).toBe(false);
    expect(sameActivity(a, { ...abroad, distanceM: 31000 })).toBe(false);
    // Not a zone step apart: two different rides.
    expect(sameActivity(a, { ...a, startTime: '2026-05-01T15:07:00' })).toBe(false);
  });
});

describe('bringing files in, hardened', () => {
  const ride = (start = START, extra: Partial<Parameters<typeof fit>[0]> = {}) => fit({ start, records: every(1800, () => ({ w: 180, hr: 130, cad: 85, spd: 8 })), events: [{ t: 0, type: 'start' }], ...extra });
  it('a device file that is not an activity is passed over and counted, not listed as a failure', async () => {
    const monitoring = fit({ start: START, records: [], fileType: 'monitoringB', sessions: false });
    expect(await readActivityFile('m.fit', monitoring)).toBe(NOT_ACTIVITY);
    const r = await importFiles([fileOf('m.fit', monitoring), fileOf('a.fit', ride())], () => {});
    expect(r).toMatchObject({ added: 1, notActivities: 1, unreadable: [] });
  });
  it('the FTP its file says the device had set is kept with the activity, beside the one that scores it', async () => {
    const own = await addActivity((await readActivityFile('a.fit', ride(START, { ftp: 244 }))) as ParsedActivity, ride(), profile) as Ride;
    expect(own.ftpDevice).toBe(244);
    // Which figure scores it is the rule's (Antogo's FTP history, or the device's): see sync/ftpHistory.test.ts.
    expect(own.tss).toBeGreaterThan(0);
  });
  it('a ride-player ride whose recording arrives through the folder is the same activity, not a second one', async () => {
    // On another of the rider's devices the ride is already here (it came from their service), marked as the player's.
    const made = await addActivity((await readActivityFile('a.fit', ride())) as ParsedActivity, ride(), profile) as Ride;
    await db.rides.delete(made.id); await db.files.delete(made.id);
    const first = { ...made, id: 'i555' };
    await db.rides.put(first);
    await db.activityEdits.put({ id: first.id, date: first.date, source: 'veloiq' });
    // Brought in by hand it stays apart (which copy is kept is the player's own rule)...
    const byHand = await addActivity((await readActivityFile('a.fit', ride())) as ParsedActivity, ride(), profile);
    expect(byHand).not.toBe('already');
    await db.rides.delete((byHand as Ride).id); await db.files.delete((byHand as Ride).id);
    // ...but arriving through the folder it is that activity's own recording, kept with it.
    expect(await addActivity((await readActivityFile('a.fit', ride())) as ParsedActivity, ride(), profile, { fromFolder: true })).toBe('already');
    expect((await db.files.get(first.id))?.status).toBe('kept');
    expect((await db.rides.toArray()).map((r) => r.id)).toEqual(['i555']);
  });
  it('a run of bringing files in can be undone: its activities and the wellness it added go, what was here stays', async () => {
    await db.wellness.put({ date: '2026-07-01', restingHr: 50 });
    const well = new TextEncoder().encode(JSON.stringify([{ calendarDate: '2026-07-01', restingHeartRate: 61, totalSteps: 9000 }, { calendarDate: '2026-07-02', restingHeartRate: 49 }]));
    const r = await importFiles([fileOf('a.fit', ride()), fileOf('DI_CONNECT/DI-Connect-Aggregator/UDSFile_2026.json', well)], () => {});
    expect(r).toMatchObject({ added: 1, wellnessDays: 2 });
    // Sources (11 Dec 2026): the file's reading is used over one whose source was not recorded; that one is kept apart.
    expect(await db.wellness.get('2026-07-01')).toMatchObject({ restingHr: 61, steps: 9000 });
    expect((await db.readings.get('2026-07-01|unrecorded'))?.values).toEqual({ restingHr: 50 });
    const [b] = await importBatches();
    expect(b.id).toBe(r.batchId);
    expect(await undoImport(b.id)).toEqual({ rides: 1, days: 2 });
    expect(await db.rides.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
    expect(await db.wellness.get('2026-07-01')).toEqual({ date: '2026-07-01', restingHr: 50, from: { restingHr: 'unrecorded' } });
    expect(await db.wellness.get('2026-07-02')).toBeUndefined();
    expect(await importBatches()).toEqual([]);
  });
  it('a run the closing of the app cut short is named, once, and can be undone; bringing the same files in again ends it (fault 25)', async () => {
    const part = { id: 'imp-1', at: '2026-12-24T10:00:00Z', label: '1514 files', rides: ['r1'], wellness: [], part: { read: 1365, of: 1514 } };
    await db.imports.put(part);
    expect((await cutShort())?.id).toBe('imp-1');
    expect(cutShortWords(part, 'Antogo')).toContain('1,365 of 1,514 had been read');
    const said: string[] = [];
    await sayCutShort((b) => said.push(b.id)); await sayCutShort((b) => said.push(b.id));
    expect(said).toEqual(['imp-1']);
    expect((await cutShort())?.id).toBe('imp-1');                                  // still said where files are added
    await importFiles([fileOf('a.fit', ride())], () => {});
    expect(await cutShort()).toBeUndefined();
    expect((await importBatches()).map((b) => [b.id === 'imp-1', b.part])).toEqual([[false, undefined], [true, undefined]]);
  });
  it('what has come in is on record while the run goes on, and a run with every file read is not called cut short', async () => {
    let during: unknown;
    await importFiles([fileOf('a.fit', ride())], () => { void db.imports.toArray().then((b) => { during ??= b[0]?.part; }); });
    expect(during).toEqual({ read: 0, of: 1 });
    await db.imports.put({ id: 'imp-2', at: '2026-12-24T10:00:00Z', label: 'x', rides: ['r1'], wellness: [], part: { read: 3, of: 3 } });
    expect(await cutShort()).toBeUndefined();
    expect((await db.imports.get('imp-2'))!.part).toBeUndefined();
  });
});

describe('the backup as an archive', () => {
  it('a ZIP written here reads back, entry for entry', async () => {
    const a = new TextEncoder().encode('hello'), b = new Uint8Array(70000).map((_, i) => i % 251);
    expect(crc32(a)).toBe(0x3610a686);
    const z = zipStore([{ name: 'a.txt', data: a }, { name: 'dir/b.bin', data: b }]);
    const es = await zipEntries(z);
    expect(es.map((e) => e.name)).toEqual(['a.txt', 'dir/b.bin']);
    expect(new TextDecoder().decode(await zipRead(z, es[0]))).toBe('hello');
    expect(await zipRead(z, es[1])).toEqual(b);
  });
  it('holds the document and each original file beside it, and restores both on a fresh device', async () => {
    const bytes = fit({ start: START, records: every(60, () => ({ w: 150 })) });
    await db.rides.put({ id: 'i1', date: '2026-07-24', startTime: '2026-07-24T09:00:00', name: 'x', type: 'Ride', sport: 'ride', seconds: 60 });
    await db.files.put({ id: 'i1', date: '2026-07-24', status: 'kept', bytes, size: bytes.byteLength, at: '2026-11-22T00:00:00Z' });
    await db.files.put({ id: 'i2', date: '2026-07-25', status: 'none', at: '2026-11-22T00:00:00Z' });
    const z = await makeBackupArchive();
    const names = (await zipEntries(z)).map((e) => e.name);
    expect(names).toEqual([BACKUP_DOC, 'activity-files/2026-07-24_i1.fit']);
    // The document itself carries no file as text.
    expect(new TextDecoder().decode(await zipRead(z, (await zipEntries(z))[0]))).not.toContain('b64');
    expect((await backupSummaryOf(z)).words).toContain('1 activity, 1 original activity file');
    await db.delete(); await db.open();
    await restoreBackupFile(z);
    expect((await db.rides.get('i1'))?.name).toBe('x');
    expect((await db.files.get('i1'))?.bytes).toEqual(bytes);
    expect((await db.files.get('i2'))?.status).toBe('none');
  });
});

describe('a real export\'s wellness, by the shapes seen in one', () => {
  it('a night: sleep, score, breathing, and the blood oxygen and heart rate in its own summary', async () => {
    const { wellnessFromJson } = await import('./wellnessExport');
    const d = wellnessFromJson([{ calendarDate: '2026-07-14', deepSleepSeconds: 4000, lightSleepSeconds: 15000, remSleepSeconds: 6000, averageRespiration: 13.2, spo2SleepSummary: { averageSPO2: 95.7, averageHR: 60, lowestSPO2: 90 }, sleepScores: { overallScore: 76 } }]).get('2026-07-14');
    expect(d).toEqual({ sleepSeconds: 25000, sleepScore: 76, respiration: 13.2, avgSleepingHr: 60, spO2: 95.7 });
  });
  it('the health-status list: a 0 is no reading, and its "HR" is the night\'s, not the resting one', async () => {
    const { wellnessFromJson } = await import('./wellnessExport');
    const j = [{ calendarDate: '2026-07-14', metrics: [{ type: 'HRV', value: 33 }, { type: 'HR', value: 59 }, { type: 'SPO2', value: 0 }, { type: 'RESPIRATION', value: 14.3 }, { type: 'SKIN_TEMP_C', value: 0.2 }] },
      { calendarDate: '2026-07-15', metrics: [{ type: 'HRV', value: 0 }, { type: 'HR', value: 0 }] }];
    const d = wellnessFromJson(j);
    expect(d.get('2026-07-14')).toEqual({ hrv: 33, avgSleepingHr: 59, respiration: 14.3 });
    expect(d.has('2026-07-15')).toBe(false);
  });
  it('weight in its own record, dated in the record\'s details, in grams', async () => {
    const { wellnessFromJson } = await import('./wellnessExport');
    const d = wellnessFromJson([{ metaData: { calendarDate: '2026-07-14T00:00:00.0', sequence: 1 }, height: 180, weight: { weight: 81500, sourceType: 'x' } }, { metaData: { calendarDate: '2026-07-15T00:00:00.0' }, height: 180 }]);
    expect(d.get('2026-07-14')).toEqual({ weightKg: 81.5 });
    expect(d.has('2026-07-15')).toBe(false);
  });
});

describe('a second copy of one recording, whatever each is called', () => {
  const ride = fit({ start: START, records: every(1800, () => ({ w: 180, hr: 130, cad: 85, spd: 8 })), events: [{ t: 0, type: 'start' }] });
  it('the same moment and the same length is the same recording, even when the kinds differ', () => {
    const a = { sport: 'ride' as const, startTime: '2026-07-24T09:00:00', seconds: 1800, startUtc: '2026-07-24T13:00:00.000Z' };
    expect(sameActivity(a, { ...a, sport: 'strength' })).toBe(true);
    expect(sameActivity(a, { ...a, sport: 'strength', startUtc: '2026-07-24T13:01:00.000Z' })).toBe(false);
  });
  it('a file for an activity already here under another kind is kept with it, not added: the kept file says when it began', async () => {
    await db.rides.put({ id: 'i7', date: '2026-07-24', startTime: '2026-07-24T09:00:00', name: 'Strength', type: 'WeightTraining', sport: 'strength', seconds: 1799, elapsedSeconds: 1799 });
    await db.files.put({ id: 'i7', date: '2026-07-24', status: 'kept', bytes: ride, size: ride.byteLength, at: 'x' });
    const r = await importFiles([fileOf('a.fit', ride)], () => {});
    expect(r).toMatchObject({ added: 0, already: 1 });
    expect((await db.rides.get('i7'))?.startUtc).toBe(new Date(START * 1000).toISOString());
  });
  it('one that slipped in before is made one with the activity already here, which stays as it was', async () => {
    await db.rides.put({ id: 'i7', date: '2026-07-24', startTime: '2026-07-24T09:00:00', name: 'Strength', type: 'WeightTraining', sport: 'strength', seconds: 1799, elapsedSeconds: 1799 });
    await db.files.put({ id: 'i7', date: '2026-07-24', status: 'kept', bytes: ride, size: ride.byteLength, at: 'x' });
    await db.rides.put({ id: 'file-1-Ride', date: '2026-07-24', startTime: '2026-07-24T09:00:00', startUtc: new Date(START * 1000).toISOString(), name: 'Morning ride', type: 'Ride', sport: 'ride', seconds: 1799, elapsedSeconds: 1799, source: 'file' });
    const { mergeFileCopies } = await import('./importer');
    expect(await mergeFileCopies()).toBe(1);
    expect((await db.rides.toArray()).map((x) => [x.id, x.sport])).toEqual([['i7', 'strength']]);
  });
});

describe('a start that came from somewhere other than the file, and is an hour out', () => {
  const ride = fit({ start: START, records: every(1800, () => ({ w: 180, hr: 130, cad: 85, spd: 8 })), events: [{ t: 0, type: 'start' }] });
  const here: Ride = { id: 'i8', date: '2026-07-24', startTime: '2026-07-24T09:00:00', startUtc: new Date((START + 3600) * 1000).toISOString(), name: 'Loudoun', type: 'Ride', sport: 'ride', seconds: 1798, elapsedSeconds: 1799 };
  it('does not stop the file being recognized as already here', async () => {
    await db.rides.put(here);
    const r = await importFiles([fileOf('a.fit', ride)], () => {});
    expect(r).toMatchObject({ added: 0, already: 1 });
  });
  it('and a second copy left by that mistake is made one with the original', async () => {
    await db.rides.put(here);
    await db.files.put({ id: 'i8', date: '2026-07-24', status: 'kept', bytes: ride, size: ride.byteLength, at: 'x' });
    await db.rides.put({ ...here, id: 'file-1-Ride', name: 'Afternoon ride', startUtc: new Date(START * 1000).toISOString(), startFromFile: true, source: 'file' });
    const { mergeFileCopies } = await import('./importer');
    expect(await mergeFileCopies()).toBe(1);
    const left = await db.rides.toArray();
    expect(left.map((x) => x.name)).toEqual(['Loudoun']);
    expect(left[0]).toMatchObject({ startFromFile: true, startUtc: new Date(START * 1000).toISOString() });
  });
});

describe('lasting the same, like with like', () => {
  // A ride with long stops: 49:40 moving, 60:35 start to finish. The copy already here carries only its moving time.
  const here = { sport: 'ride' as const, startTime: '2026-07-24T16:47:13', seconds: 2978, movingSeconds: 2978 };
  const file = { sport: 'ride' as const, startTime: '2026-07-24T16:47:13', seconds: 2980, movingSeconds: 2980, elapsedSeconds: 3635 };
  it('moving time is set against moving time, not against start-to-finish time', () => {
    expect(sameActivity(here, file)).toBe(true);
    expect(sameActivity(file, here)).toBe(true);
    expect(sameActivity(here, { ...file, seconds: 4000, movingSeconds: 4000, elapsedSeconds: 4100 })).toBe(false);
  });
});
