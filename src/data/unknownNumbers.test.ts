import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../sync/intervals', async (orig) => ({ ...(await orig<typeof import('../sync/intervals')>()), uploadActivityFile: async () => { throw new Error('nothing may be sent'); } }));
import { db, DEFAULT_PROFILE, getSetting, loadProfile, riderProfile, saveProfile } from './db';
import { refreshMetrics } from './metrics';
import { family, rideLoad, setFamily } from '../engine/metrics';
import { setThresholdCtx } from '../engine/thresholdCtx';
import { knownFtp, knownRestingHr, onlyKnown, targetsStart } from '../engine/known';
import { addDays, today } from '../engine/load';
import { setupProfile } from '../ui/screens/Onboarding';
import { maxHrFound, maxHrSeen } from '../ui/maxHrSeen';
import { applyNumbers, takeThreshold } from '../ui/testService';
import { readinessToday } from '../ui/derived';
import { assess } from '../engine/assessment';
import { loadAppData } from '../ui/store';
import { startChangeOver, syncAll } from '../sync/syncService';
import { markPracticeRides } from '../sync/records';
import { uploadRide } from '../player/rides';
import { ensureHistories } from './thresholds';
import { LIBRARY } from '../library/workouts';
import type { Profile, Ride, UnsureNumber } from '../engine/types';
import type { Recording } from '../player/types';

/** A rider who answered "I don't know" to everything, with nothing connected (24 Dec 2026). No number may be made up for them. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const none = { source: 'unknown' as const };
const casey = (): Profile => setupProfile({ ...DEFAULT_PROFILE, name: 'Casey' }, { ftp: none, lthr: none, maxHr: none, weightKg: none } as Record<UnsureNumber, typeof none>, 6, true, true, false);
const w = LIBRARY.find((x) => x.kind === 'ride' && !x.test)!;
const rec = (o: Partial<Recording> = {}, seconds = 1800): Recording => ({
  id: 'r1', status: 'finished', startedAt: `${T}T07:00:00`, startMs: Date.parse(`${T}T07:00:00`), date: T, name: w.name, basis: 'power', ftp: 0, lthr: 0,
  samples: Array.from({ length: seconds }, (_, t) => ({ t, p: t, w: 150, hr: 120, cad: 88 })), laps: [], events: [], timerSeconds: seconds, distanceM: 0, savedMs: 0, workoutId: w.id, plannedId: 'p1', ...o,
});

beforeEach(async () => {
  setThresholdCtx(undefined); setFamily('conventional');
  await db.delete(); await db.open();
  await saveProfile(casey());
  await ensureHistories();
});

describe('a number the rider does not know', () => {
  it('reaches every screen and calculation as not known, while the stored record keeps what older versions expect', async () => {
    const p = (await loadProfile())!, stored = (await db.profile.get('me'))!;
    expect([p.ftp, p.lthr, p.maxHr, p.weightKg, p.restingHr]).toEqual([0, 0, 0, 0, 0]);
    expect(p.rideDays).toEqual([]);
    expect([stored.ftp, stored.lthr, stored.maxHr].every((x) => x > 0)).toBe(true);
    expect(targetsStart(p)).toMatch(/ride by feel/); expect(targetsStart(p)).not.toMatch(/start on heart rate/);
  });
  it('is not made known by saving something else', async () => {
    const p = (await loadProfile())!;
    await saveProfile({ ...p, name: 'C' }); await saveProfile({ ...(await loadProfile())!, hoursPerWeek: 7 }, {}, (await loadProfile())!);
    const q = (await loadProfile())!, stored = (await db.profile.get('me'))!;
    expect(q.unsure).toEqual({ ftp: {}, lthr: {}, maxHr: {}, weightKg: {} }); expect(q.ftp).toBe(0); expect(stored.ftp).toBeGreaterThan(0); expect(stored.weightKg).toBe(75);
  });
  it('becomes the rider\'s when they give it, the very figure of the stand-in included; and targets go to power with an FTP', async () => {
    const standIn = (await db.profile.get('me'))!.ftp;
    expect((await loadProfile())!.basis).toBe('hr');
    await applyNumbers({ ftp: standIn }, 'FTP');
    const p = (await loadProfile())!;
    expect(knownFtp(p)).toBe(standIn); expect(p.basis).toBe('power');
  });
  it('heart rate chosen by the rider stays chosen', async () => {
    await new Promise((r) => setTimeout(r, 5));
    const p = (await loadProfile())!; await saveProfile({ ...p, basis: 'power' }, {}, p);
    await new Promise((r) => setTimeout(r, 5));
    const q = (await loadProfile())!; await saveProfile({ ...q, basis: 'hr' }, {}, q);
    await applyNumbers({ ftp: 199 }, 'FTP');
    expect((await loadProfile())!.basis).toBe('hr');
  });
  it('a resting heart rate of 55 that setup filled in is not theirs; one they typed is', () => {
    const at = '2026-12-20T10:00:00.000Z', p = { ...DEFAULT_PROFILE, restingHr: 55, rideDays: [0, 2, 4, 6], changed: { '*': '', name: at, restingHr: at, rideDays: at } };
    expect(knownRestingHr(p)).toBeUndefined(); expect(onlyKnown(p)).toMatchObject({ restingHr: 0, rideDays: [] });
    expect(knownRestingHr({ ...p, changed: { ...p.changed, restingHr: '2026-12-21T10:00:00.000Z' } })).toBe(55);
    expect(onlyKnown({ ...p, changed: undefined })).toMatchObject({ restingHr: 55, rideDays: [0, 2, 4, 6] });   // from before numbers carried times: kept
  });
});

describe('a ride ridden before there is an FTP or a threshold heart rate', () => {
  it('has no load, intensity or zones, and says it waits; the first FTP gives it them, marked as the first', async () => {
    await db.planned.add({ id: 'p1', date: T, workoutId: w.id, basis: 'power', status: 'planned' });
    await db.recordings.put(rec());
    const saved = await uploadRide('r1');
    expect(saved.ok).toBe(true);
    const r = (await db.rides.get(saved.activityId!))!;
    expect(r.averagePower).toBe(150); expect(r.averageHr).toBe(120);
    expect(r.tssBasis).toBe('waiting');
    for (const k of ['tss', 'effectiveLoad', 'intensityFactor', 'effectiveIntensity', 'ftpAtRide', 'lthrAtRide', 'powerZoneSeconds', 'hrZoneSeconds'] as Array<keyof Ride>) expect(r[k], k).toBeUndefined();
    expect(await startChangeOver()).toBe(0);
    await takeThreshold({ ftp: 199 }, { name: 'Ramp Test', day: T });
    await startChangeOver();
    const q = (await db.rides.get(r.id))!;
    expect(q).toMatchObject({ ftpAtRide: 199, tssBasis: 'power' }); expect(q.tss).toBeGreaterThan(20); expect(q.powerZoneSeconds!.length).toBe(7);
    expect(q.hrZoneSeconds).toBeUndefined();
  });
  it('one scored against a stand-in before is put right', async () => {
    await db.recordings.put(rec({ ftp: 185, lthr: 162 }));
    const { activityId: id } = await uploadRide('r1');
    await db.rides.update(id!, { tss: 60, tssBasis: 'power', ftpAtRide: 185, lthrAtRide: 162, intensityFactor: 0.81, hrZoneSeconds: [1, 2, 3], powerZoneSeconds: [1, 2, 3] });
    await db.own.update(id!, { ftp: 185, lthr: 162 });
    await startChangeOver();
    const r = (await db.rides.get(id!))!;
    expect(r.tssBasis).toBe('waiting');
    for (const k of ['tss', 'ftpAtRide', 'lthrAtRide', 'intensityFactor', 'hrZoneSeconds', 'powerZoneSeconds'] as Array<keyof Ride>) expect(r[k], k).toBeUndefined();
  });
});

describe('a practice ride', () => {
  it('is saved as one: no load, no session, not sent, no maximum heart rate from it', async () => {
    await applyNumbers({ ftp: 200, lthr: 150 }, 'numbers');
    await db.planned.add({ id: 'p1', date: T, workoutId: w.id, basis: 'power', status: 'planned' });
    await db.recordings.put(rec({ simulated: true }));
    const saved = await uploadRide('r1');
    expect(saved.text).toMatch(/practice ride/);
    expect((await db.rides.get(saved.activityId!))!).toMatchObject({ notTraining: 'practice', tss: 0 });
    expect((await db.planned.get('p1'))!.status).toBe('planned');
    expect((await loadAppData()).rides).toEqual([]); expect((await loadAppData()).ridesAll).toHaveLength(1);
    expect(await maxHrSeen()).toBeUndefined();
  });
  it('one saved before is marked by its own recording, and nothing is deleted', async () => {
    await applyNumbers({ ftp: 200 }, 'numbers');
    await db.recordings.put(rec());
    const { activityId: id } = await uploadRide('r1');
    expect(rideLoad((await db.rides.get(id!))!)).toBeGreaterThan(0);
    await db.planned.where('activityId').equals(id!).modify({ planId: 'x' }).catch(() => db.planned.toCollection().modify({ planId: 'x' }));
    await db.recordings.update('r1', { simulated: true });
    expect(await markPracticeRides()).toBe(1); expect(await markPracticeRides()).toBe(0);
    await startChangeOver();
    expect((await db.rides.get(id!))!).toMatchObject({ notTraining: 'practice', tss: 0 });
    expect((await db.planned.toArray()).every((p) => p.status !== 'completed')).toBe(true);
  });
});

describe('the first session', () => {
  it('runs in Antogo\'s metrics from the first screen, in every tab', async () => {
    setFamily('conventional');
    expect(await refreshMetrics()).toBe('effective');
    setFamily('conventional'); await loadAppData(); expect(family()).toBe('effective');
  });
  it('a try with nothing connected is not a failed sync', async () => {
    await expect(syncAll()).rejects.toThrow();
    expect(await db.sync.get('intervals')).toBeUndefined();
    expect(await getSetting('intervals', null)).toBeNull();
  });
  it('readiness has nothing to say until there is evidence', () => {
    const empty = readinessToday([], undefined, T, []);
    expect(empty).toMatchObject({ known: false, score: 0 });
    expect(readinessToday([], undefined, T, [{ date: T, tss: 50 }, { date: T, tss: 60 }]).known).toBe(false);
    expect(readinessToday([], undefined, T, Array.from({ length: 7 }, (_, i) => ({ date: addDays(T, -i), tss: 50 }))).known).toBe(true);
    const mornings = Array.from({ length: 9 }, (_, i) => ({ date: addDays(T, -i), hrv: 50 }));
    expect(readinessToday(mornings, undefined, T, []).drivers.map((d) => d.name)).toEqual(['HRV']);
  });
  it('no best at a length never ridden, and none at all from a ride or two', async () => {
    const p = { ...(await riderProfile())!, ftp: 199, unsure: undefined };
    const ride = (i: number): Ride => ({ id: `${i}`, date: addDays(T, -i), startTime: '', name: 'r', type: 'Ride', sport: 'ride', seconds: 660, averagePower: 150, normalizedPower: 155 });
    const curve = [60, 120, 300, 600].map((seconds) => ({ seconds, watts: 180 }));
    const a = (n: number) => assess({ today: T, profile: p, rides: Array.from({ length: n }, (_, i) => ride(i)), wellness: [], planned: [], powerCurve: curve }).powerProfile;
    expect(a(1).confidence).toBe('none');
    expect(a(6).value.p20m).toBe(0); expect(a(6).note).not.toMatch(/20 min/);
  });
  it('a maximum heart rate is not taken from a ride in progress, nor offered from an easy one', async () => {
    const samples = Array.from({ length: 80 }, (_, t) => ({ t, p: t, w: 60, hr: 123 }));
    await db.recordings.put(rec({ status: 'recording', samples }));
    expect(await maxHrSeen()).toBeUndefined();
    await db.recordings.put(rec({ status: 'finished', samples }));
    expect(await maxHrFound((await loadProfile())!)).toBeUndefined();
  });
});
