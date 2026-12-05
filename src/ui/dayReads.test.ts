import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db, DEFAULT_PROFILE, getSetting } from '../data/db';
import { addDays, today } from '../engine/load';
import { refreshDayReads, readToday, DAY_READS } from './dayReads';
import { loadAppData } from './store';
import type { DayRead } from '../engine/dayRead';

/** The day's read worked out from the app's own data, as a round through the folder does it (5 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const ride = (daysAgo: number, minutes: number, intensityFactor: number) => ({ id: `r${daysAgo}`, name: 'Ride', date: addDays(T, -daysAgo), sport: 'ride', startTime: `${addDays(T, -daysAgo)}T07:00:00`, seconds: minutes * 60, elapsedSeconds: minutes * 60, tss: Math.round(minutes * intensityFactor * intensityFactor * 100 / 60), intensityFactor, source: 'file' });

beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 200 } as never);
  await db.rides.bulkPut([2, 4, 6, 9, 11, 13].map((d) => ride(d, 60, 0.7)) as never[]);
});

it('an unplanned day gets a suggestion; worked out again with nothing changed, the kept list is left as it was', async () => {
  await refreshDayReads();
  const list = (await getSetting<DayRead[] | null>(DAY_READS, null))!;
  expect(list.map((r) => r.date)).toEqual([T]);
  expect(list[0].session?.type).toBeTruthy();
  expect(list[0].session!.minutes).toBe(list[0].stance === 'lighter' ? 45 : 60);
  expect(list[0].session!.reason.length).toBeGreaterThan(10);
  await refreshDayReads();
  expect(await getSetting(DAY_READS, null)).toEqual(list);
});

it('a day with a ride planned is judged but gets no suggestion', async () => {
  await db.workouts.put({ id: 'w1', name: 'Hills', kind: 'ride', family: 'threshold', setting: 'any', bases: ['power'], blocks: [{ kind: 'step', seconds: 3600, intensity: 0.7 }], source: 'mine' } as never);
  await db.planned.put({ id: 'p1', date: T, workoutId: 'w1', basis: 'power', status: 'planned' } as never);
  const r = await readToday(await loadAppData(), T);
  expect(r?.session).toBeNull();
  expect(r?.stance).toBeTruthy();
});

it('a day already ridden gets no suggestion', async () => {
  await db.rides.put(ride(0, 45, 0.6) as never);
  const r = await readToday(await loadAppData(), T);
  expect(r?.session).toBeNull();
});
