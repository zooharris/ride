import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, riderProfile } from './db';
import { addDays } from '../engine/load';
import { setThresholdCtx } from '../engine/thresholdCtx';
import { applyPlan, buildPlan, getPlans, replan } from '../ui/planService';
import { loadAppData } from '../ui/store';
import { findWorkout } from '../ui/store';
import { takeThreshold } from '../ui/testService';

/** After the threshold heart-rate test's day (24 Dec 2026): nothing harder stays on a number nobody has. A made-up rider. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T0 = '2026-11-02', HARD = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'];
const goTo = (day: string) => vi.setSystemTime(new Date(`${day}T07:00:00`));
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); goTo(T0); setThresholdCtx(undefined);
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, ftp: 175, lthr: 162, maxHr: 180, basis: 'hr', hasPower: false, hasHr: true, unsure: { ftp: {}, lthr: {}, maxHr: {} }, id: 'me' } as never);
  const av = { hours: [2, 1, 1, 1, 1, 0, 2.5], outdoor: [true, false, false, false, false, false, true], noBike: Array(7).fill(false) as boolean[], equipment: ['bodyweight'] as never, pins: [], may: { strength: false, walk: false, mobility: false, run: false } };
  const goal = { kind: 'event' as const, date: '2027-01-22', name: 'Century', eventType: 'century' as const, distanceKm: 100, climbingM: 500, priority: 'A' as const };
  const data = await loadAppData();
  await applyPlan(data, await buildPlan(data, goal, av, true), goal, av, true);
});
afterEach(() => { vi.useRealTimers(); });

const hardAhead = async (from: string) => { const d = await loadAppData(); return d.planned.filter((p) => p.date >= from && HARD.includes(findWorkout(d.mine, p.workoutId)!.family)); };
const theTest = async () => (await db.planned.toArray()).find((p) => p.workoutId === 'lib-lthr-30')!;

describe('the plan after the test’s day', () => {
  it('the test first, then easy rides by feel; the harder rides start the week after', async () => {
    const t = await theTest(), hard = await hardAhead(T0), nextWeek = addDays(T0, 7);
    expect(hard.length).toBeGreaterThan(5); expect(hard.every((p) => p.date >= nextWeek && p.date > t.date)).toBe(true);
  });
  it.each([['skipped', 'missed'], ['ridden, and its number not accepted', 'completed']] as const)('%s: the next morning no harder ride rests on the number', async (_n, status) => {
    const t = await theTest(), day = addDays(t.date, 1);
    if (status === 'completed') await db.rides.put({ id: 'r', date: t.date, startTime: `${t.date}T08:00:00`, name: 'LTHR Test, 30 minutes', type: 'Ride', sport: 'ride', seconds: 3300, averageHr: 145, tssBasis: 'waiting' } as never);
    await db.planned.update(t.id, { status, ...(status === 'completed' ? { activityId: 'r' } : {}) });
    goTo(day);
    const check = (await replan(await loadAppData()))!, changed = new Set([...check.changes, ...(check.later ?? [])].map((c) => c.date));
    const ahead = check.plan.weeks.flatMap((w) => w.sessions).filter((x) => x.date >= day), again = ahead.find((x) => x.workout.family === 'test');
    // Ridden with no number taken: every ride is easy, to the end. Skipped: the test comes back, and harder rides wait for the week after it.
    const from = status === 'missed' ? addDays(check.plan.weeks.find((w) => w.sessions.some((x) => x === again))!.start, 7) : '9999';
    expect(ahead.filter((x) => x.date < from && HARD.includes(x.workout.family)).map((x) => x.date)).toEqual([]);
    expect((await hardAhead(day)).filter((p) => p.date < from && !changed.has(p.date)).map((p) => p.date), 'harder rides left as they are').toEqual([]);
    // A missed test comes back; one that was ridden is not asked for again.
    expect(!!again).toBe(status === 'missed');
  }, 60_000);
  it('skipped week after week: no week is ever ridden on a number nobody has', async () => {
    for (let k = 0; k < 3; k++) {
      const day = addDays(T0, 7 * k + 3); goTo(day);
      for (const p of await db.planned.toArray()) if (p.date < day && p.status === 'planned') await db.planned.update(p.id, { status: p.workoutId === 'lib-lthr-30' ? 'missed' : 'completed' });
      const check = (await replan(await loadAppData()))!, end = addDays(T0, 7 * k + 7);
      expect(check.plan.weeks.flatMap((w) => w.sessions).filter((x) => x.date >= day && x.date < end && HARD.includes(x.workout.family)), day).toEqual([]);
    }
  }, 60_000);
  it('ridden, and its number accepted: the harder rides stay', async () => {
    const t = await theTest();
    await db.rides.put({ id: 'r', date: t.date, startTime: `${t.date}T08:00:00`, name: 'LTHR Test, 30 minutes', type: 'Ride', sport: 'ride', seconds: 3300, averageHr: 145, tss: 45, tssBasis: 'hr' } as never);
    await db.planned.update(t.id, { status: 'completed', activityId: 'r' });
    expect((await takeThreshold({ lthr: 164 }, { name: 'Threshold heart-rate test', day: t.date })).ok).toBe(true);
    const p = (await riderProfile())!; expect(p.lthr).toBe(164); expect(p.unsure?.lthr).toBeUndefined(); expect(p.unsure?.ftp).toEqual({});
    const day = addDays(t.date, 1); goTo(day);
    const check = (await replan(await loadAppData()))!, hard = check.plan.weeks.flatMap((w) => w.sessions).filter((x) => x.date >= day && HARD.includes(x.workout.family));
    expect(hard.length).toBeGreaterThan(5);
    expect((await getPlans())).toHaveLength(1);
  }, 60_000);
});
