import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, STREAMS_VERSION } from '../data/db';
import { addDays, today } from '../engine/load';
import type { PlannedWorkout, Profile, Ride } from '../engine/types';
import { LIBRARY } from '../library/workouts';
import { testMatches } from '../ui/screens/Workout';
import { recheckMatches, testsAgain } from './syncService';

/** A threshold heart-rate test ridden outdoors is recognized by its recording (the third tester's fault 4, 25 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today(), test = LIBRARY.find((w) => w.id === 'lib-lthr-30')!, long = LIBRARY.find((w) => w.id === 'lib-z2-60')!;
const hearts = (...parts: Array<[seconds: number, to: number]>): number[] => { const out: number[] = []; let h = 100; for (const [n, to] of parts) for (let t = 0; t < n; t++) { h += (to - h) / 40; out.push(Math.round(h)); } return out; };
/** Heart rate rises a little through an even effort, as it does in a well-ridden test. */
const tested = hearts([900, 122], ...Array.from({ length: 6 }, (_, i): [number, number] => [300, 161 + i]), [600, 118]), easy = hearts([3300, 128]), firm = hearts([900, 122], [1800, 142], [600, 128]);
const put = async (id: string, hr: number[], date = T, name = 'Morning Ride') => {
  await db.rides.put({ id, date, startTime: `${date}T08:00:00`, name, type: 'Ride', sport: 'ride', seconds: hr.length, elapsedSeconds: hr.length, averageHr: 145 } as Ride);
  await db.streams.put({ id, v: STREAMS_VERSION, time: hr.map((_, i) => i), heartrate: hr });
};
const plan = (o: Partial<PlannedWorkout> = {}) => db.planned.put({ id: 't', date: T, workoutId: test.id, basis: 'hr', status: 'planned', planId: 'p', ...o });
const at = async (id = 't') => { const p = (await db.planned.get(id))!; return [p.status, p.activityId]; };
beforeEach(async () => { await db.delete(); await db.open(); await db.profile.put({ id: 'me', name: '', ftp: 200, lthr: 155, maxHr: 184, restingHr: 0, weightKg: 70, basis: 'hr', unsure: { ftp: {}, lthr: {} }, masters: false, units: 'metric', rideDays: [], hoursPerWeek: 5 } as unknown as Profile & { id: 'me' }); });

describe('the threshold heart-rate test, ridden outdoors', () => {
  it('its recording completes it, whatever its name, and changes no number', async () => {
    await plan(); await put('r', tested);
    await recheckMatches();
    expect(await at()).toEqual(['completed', 'r']);
    await recheckMatches();   // and it stays
    expect(await at()).toEqual(['completed', 'r']);
    expect((await db.profile.get('me'))!.unsure).toMatchObject({ lthr: {} });
  });
  it('it is not given to a longer ride planned that day', async () => {
    await plan(); await db.planned.put({ id: 'z', date: T, workoutId: long.id, basis: 'hr', status: 'planned' }); await put('r', tested);
    await recheckMatches();
    expect(await at()).toEqual(['completed', 'r']); expect((await at('z'))[0]).toBe('planned');
  });
  it('an ordinary ride, an even firm one, another day’s, or one the rider said was not it, does not', async () => {
    await plan(); await put('e', easy); await recheckMatches(); expect((await at())[0]).toBe('planned');
    await put('e', firm); await recheckMatches(); expect((await at())[0]).toBe('planned');
    await db.rides.clear(); await put('y', tested, addDays(T, -1)); await recheckMatches(); expect((await at())[0]).toBe('planned');
    await db.rides.clear(); await put('n', tested); await plan({ notActivityIds: ['n'] }); await recheckMatches(); expect((await at())[0]).toBe('planned');
  });
  it('from Intervals.icu, it is recognized as soon as its recording is here, not at the next start', async () => {
    await plan(); await put('i', tested); await db.streams.clear();
    await recheckMatches(); expect((await at())[0]).toBe('planned');       // the ride has come, and not yet its recording
    await put('i', tested);
    expect(await testsAgain()).toBeGreaterThan(0); expect(await at()).toEqual(['completed', 'i']);
    expect(await testsAgain()).toBe(0);                                    // nothing left to look for
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/sync/syncService.ts', 'utf8')).toMatch(/keepHistory\(c.*testsAgain\(\)/);
  });
  it('a test’s page never promises that any recording completes it', () => {
    for (const k of ['ramp', '20min', 'lthr', 'stc'] as const) expect(testMatches(k)).toMatch(/match it to this session\.$/);
  });
});
