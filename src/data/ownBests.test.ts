import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE } from './db';
import { MemoryFolder } from './folder/store';
import { ridesPass } from './folderRides';
import { encodeFitActivity } from '../export/activityFiles';
import { importFiles } from '../import/importer';
import { startChangeOver } from '../sync/syncService';
import { bestEfforts } from '../engine/bests';
import { assess } from '../engine/assessment';
import { addDays } from '../engine/load';
import type { Ride } from '../engine/types';

/**
 * Fault 1 (24 Dec 2026): Antogo stands alone. The plan, its re-check, Insights and the judgment of what holds a rider back
 * read the best efforts of every ride from Antogo's own record, however the ride came.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = '2026-12-24';
const RIDES = [40, 33, 26, 19, 16, 12, 9, 5].map((d) => addDays(T, -d));
/** An hour at 150 W; the ride 16 days ago holds twenty minutes at 276 W, and the one 9 days ago five at 334 W and one at 493 W. */
const wattsOn = (d: string) => (i: number) => (d === RIDES[4] && i >= 900 && i < 2100 ? 276 : d === RIDES[6] && i >= 900 && i < 1200 ? 334 : d === RIDES[6] && i >= 2400 && i < 2460 ? 493 : 150);
const time = Array.from({ length: 3600 }, (_, i) => i);
const fit = (d: string) => encodeFitActivity({ id: 'x', date: d, startTime: `${d}T08:00:00`, name: 'R', type: 'Ride', sport: 'ride', seconds: 3600 } as Ride,
  { time, watts: time.map(wattsOn(d)), heartrate: time.map(() => 135) } as never);
const file = (d: string) => new File([fit(d) as unknown as BlobPart], `${d}.fit`);

const waysIn: Record<string, () => Promise<void>> = {
  files: async () => { await importFiles(RIDES.map(file), () => {}); },
  folder: async () => {
    const folder = new MemoryFolder();
    for (const d of RIDES) await folder.writeBytes(`rides/2026/${d}.fit`, fit(d));
    for (let i = 0; i < 5; i++) await ridesPass(folder);
    await startChangeOver();
  },
  // Half from files, half already here from Intervals.icu, whose own curve covers only what it was sent. No account is connected now, and one ride has no recording to be had.
  mixed: async () => {
    await importFiles(RIDES.filter((_, i) => i % 2 === 0).map(file), () => {});
    for (const d of RIDES.filter((_, i) => i % 2)) {
      await db.rides.put({ id: `i${d}`, date: d, startTime: `${d}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600, averagePower: 150, normalizedPower: 150, tss: 40 } as Ride);
      if (d !== RIDES[7]) await db.streams.put({ id: `i${d}`, time, watts: time.map(wattsOn(d)) } as never);
    }
  },
};

describe.each(Object.keys(waysIn))('rides brought in by %s', { timeout: 60_000 }, (way) => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${T}T12:00:00`));
    await db.delete(); await db.open();
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', name: 'Sam Example', ftp: 255, lthr: 165, basis: 'power' } as never);
    await waysIn[way]();
  }, 60_000);

  it('the plan, its findings and Insights have the best efforts and the hard riding; no test is asked for', async () => {
    const { loadAppData } = await import('../ui/store');
    const { buildPlan, currentFindings } = await import('../ui/planService');
    const { readBests } = await import('../ui/bests');
    const data = await loadAppData();
    expect(data.rides).toHaveLength(RIDES.length);
    // Nobody has opened a page that reads rides: the plan being built has them read.
    const av = { hours: [3, 1, 1, 1, 1, 0, 3], outdoor: [true, false, false, false, false, false, true], noBike: Array(7).fill(false), equipment: ['bodyweight', 'trainer'] as never, pins: [] };
    const plan = await buildPlan(data, { kind: 'ftp', weeks: 8, targetWatts: 270 }, av, false);
    expect(plan.weeks.flatMap((w) => w.sessions).some((s) => s.workout.family === 'test')).toBe(false);
    const bests = await readBests(), a = assess({ today: T, profile: data.profile!, rides: data.rides, wellness: [], planned: [], ...bests });
    const at = (s: number) => bestEfforts(data.rides, bests.record!, T).find((e) => e.seconds === s)!.watts;
    expect([at(60), at(300), at(1200)]).toEqual([493, 334, 276]);
    expect(a.powerProfile.note).toBe('Best efforts versus FTP: 5 s ×1.93, 1 min ×1.93, 5 min ×1.31, 20 min ×1.08.');
    expect(a.ftpStatus.value).toBe('fresh');
    const said = (await currentFindings(data)).lines.map((l) => l.note).join(' ');
    expect(said).toContain('5 min ×1.31'); expect(said).not.toMatch(/not on record|no hard|No ride in the last six weeks/);
  });

  it('a ride that arrives later is read without a page being opened, and a deleted one goes from the record', async () => {
    const { loadAppData } = await import('../ui/store');
    const { keepBests, readBests } = await import('../ui/bests');
    await keepBests(await loadAppData());
    await importFiles([new File([encodeFitActivity({ id: 'y', date: T, startTime: `${T}T06:00:00`, name: 'R', type: 'Ride', sport: 'ride', seconds: 3600 } as Ride, { time, watts: time.map((i) => (i < 1200 ? 290 : 140)) } as never) as unknown as BlobPart], 'new.fit')], () => {});
    const data = await loadAppData();
    await keepBests(data);
    const best20 = async (rides = data.rides) => bestEfforts(rides, (await readBests()).record!, T).find((e) => e.seconds === 1200)!.watts;
    expect(await best20()).toBe(290);
    expect(await best20(data.rides.filter((r) => r.date !== T))).toBe(276);
  });

  it('a record read before a power spike was left out is read again before the plan goes by it (25 Dec 2026)', async () => {
    const { loadAppData } = await import('../ui/store');
    const { bestsForPlan, keepBests } = await import('../ui/bests');
    const data = await loadAppData();
    await keepBests(data);
    const one = (await db.powerCurves.toArray()).find((c) => c.w[0] > 0)!;
    await db.powerCurves.put({ ...one, sv: undefined, w: [2600, ...one.w.slice(1)] });
    const top = bestEfforts(data.rides, (await bestsForPlan(data)).record!, T)[0];
    expect(top.watts).toBeLessThan(1000);
  });
});

it('what Intervals.icu works out is used only until every recent ride has been read here', () => {
  const ride = (id: string, d: string) => ({ id, date: d, startTime: d, name: 'r', type: 'Ride', sport: 'ride', seconds: 3600, averagePower: 150 } as Ride);
  const rides = [1, 2, 3, 4, 5, 6].map((d) => ride(`r${d}`, addDays(T, -d))), w = (x: number) => [x, x, x, x, x, x, x, x, x, x, x, 0, 0];
  const service = [60, 300, 1200].map((seconds) => ({ seconds, watts: 300 })), profile = { ...DEFAULT_PROFILE, ftp: 200 } as never;
  const p5 = (n: number) => assess({ today: T, profile, rides, wellness: [], planned: [], powerCurve: service, record: rides.slice(0, n).map((r) => ({ id: r.id, date: r.date, w: w(250) })) }).powerProfile.value.p5m;
  expect(p5(3)).toBe(1.5); expect(p5(6)).toBe(1.25);
});

it('fault 19: the last four weeks are 28 days, today among them, as Insights counts them', () => {
  const ride = (back: number) => ({ id: `r${back}`, date: addDays(T, -back), startTime: '', name: 'r', type: 'Ride', sport: 'ride', seconds: 7200, tss: 80 } as Ride);
  const a = assess({ today: T, profile: { ...DEFAULT_PROFILE } as never, rides: [0, 7, 14, 27, 28, 40].map(ride), wellness: [], planned: [] });
  expect(a.weeklyHours.value).toBe(2);
});

it('intervals close to the FTP show that it is current; sweet spot and easy riding do not; by heart rate, an effort at threshold does', () => {
  const ride = { id: 'a', date: addDays(T, -3), startTime: '', name: 'r', type: 'Ride', sport: 'ride', seconds: 5400, averagePower: 160, normalizedPower: 185, intensityFactor: 0.74 } as Ride;
  const status = (w: number[], hrc?: number[], r = ride) => assess({ today: T, profile: { ...DEFAULT_PROFILE, ftp: 250, lthr: 160 } as never, rides: [r], wellness: [], planned: [], record: [{ id: 'a', date: r.date, w, hrc }] }).ftpStatus;
  const at = (five: number, ten: number, twenty: number) => [five, five, five, five, five, five, five, ten, twenty, 160, 160, 0, 0];
  expect(status(at(262, 240, 225)).value).toBe('fresh');      // 3 × 8 minutes at 105%
  expect(status(at(230, 230, 230)).value).toBe('stale');      // sweet spot at 92%
  expect(status(at(230, 230, 230)).note).toContain('No ride in the last six weeks holds an effort');
  const hr = { ...ride, averagePower: undefined, normalizedPower: undefined, intensityFactor: undefined, averageHr: 132 } as Ride;
  expect(status([], at(163, 160, 155), hr).value).toBe('fresh');
  expect(status([], at(140, 138, 135), hr).value).toBe('stale');
});
