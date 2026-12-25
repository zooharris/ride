import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE } from './db';
import type { Priority } from '../engine/eventPriority';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
afterEach(() => { vi.useRealTimers(); });

/** An event's priority through the app (25 Dec 2026): what is stored with a plan, and what an older plan keeps. */
describe('a plan and its event\'s priority', () => {
  const av = { hours: [3, 1, 1.5, 1, 1.5, 0, 4], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['dumbbells', 'bench', 'bodyweight'] as never, pins: [], may: { strength: true, mobility: true, walk: false, run: false } };
  const goal = (priority: Priority) => ({ kind: 'event' as const, date: '2026-12-19', name: 'Century', eventType: 'century' as const, distanceKm: 161, climbingM: 900, priority });

  it('a plan placed before priorities counted keeps every session, whatever it is marked, until the rider builds it again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T07:00:00'));
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me' } as never);
    for (let i = 84; i >= 1; i--) {
      const d = new Date(Date.parse('2026-11-02T12:00:00') - i * 864e5), date = d.toISOString().slice(0, 10), h = d.getDay() === 6 ? 1.75 : d.getDay() === 0 ? 2.75 : d.getDay() === 3 ? 1.25 : 0;
      if (h) await db.rides.put({ id: `h${date}`, date, startTime: `${date}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: h * 3600, tss: Math.round(h * 55), averageHr: 135 } as never);
    }
    const { loadAppData } = await import('../ui/store');
    const S = await import('../ui/planService');
    const data = await loadAppData();
    // As such a plan was: built with a full taper, marked C by the rider, with nothing kept of what it was built for.
    const asA = await S.buildPlan(data, goal('A'), av, true);
    await S.applyPlan(data, asA, goal('A'), av, true);
    const { builtFor, eventMinutes, ...old } = (await S.getPlans())[0];
    expect([builtFor, eventMinutes! > 300]).toEqual(['A', true]);
    await db.plans.put({ ...old, goal: goal('C') });
    const placed = (await S.getPlans())[0];
    expect(S.builtGoal(placed)).toEqual(goal('A'));
    vi.setSystemTime(new Date('2026-11-03T07:00:00'));
    for (const w of asA.weeks) for (const x of w.sessions) if (x.date < '2026-11-03') await db.rides.put({ id: `r${x.date}${x.kind}`, date: x.date, startTime: `${x.date}T08:00:00`, name: x.workout.name, type: x.kind === 'ride' ? 'Ride' : 'WeightTraining', sport: x.kind, seconds: x.seconds, tss: x.tss } as never);
    const check = (await S.replan(await loadAppData()))!;
    expect([check.changes, check.later ?? []]).toEqual([[], []]);
    expect(check.plan.weeks.filter((w) => w.phase === 'taper').length).toBeGreaterThan(1);
    // Accepting a change of the re-check does not turn it into a C plan either.
    await S.applyPlan(await loadAppData(), check.plan, placed.goal, av, true, new Set(), { planId: placed.id });
    const after = (await S.getPlans())[0];
    expect([after.builtFor, after.goal.kind === 'event' && after.goal.priority]).toEqual(['A', 'C']);
    expect(S.goalWords(after.goal, after.builtFor)).toMatch(/priority A, the main goal.*marked it C/);
    // Edited by the rider, with nothing about the event changed, it is one, and says so: its weeks are not kept as an A plan's.
    const now = await loadAppData(), { built: asC } = await S.rebuildPlan(now, after, { goal: after.goal, availability: av, masters: true, away: [], startDate: after.start, endDate: after.goalDate });
    await S.applyPlan(now, asC, after.goal, av, true, undefined, { planId: after.id });
    const c = (await S.getPlans())[0];
    expect([c.builtFor, c.requiredCtl, c.weeks!.some((w) => w.phase === 'taper')]).toEqual(['C', 0, false]);
    expect(S.goalWords(c.goal, c.builtFor)).toContain('priority C'); expect(S.eventNote(c)).toBe('Event · hard training in your plan');
    // Rest is said of an empty day in the days that ease for the event, and only there.
    const at = (p: Priority, d: string) => S.restBefore([{ ...c, builtFor: p }], [], d);
    expect((['A', 'B', 'C'] as const).map((p) => [at(p, '2026-12-13'), at(p, '2026-12-15'), at(p, '2026-12-16'), at(p, '2026-12-18')])).toEqual([[true, true, true, true], [false, false, true, true], [false, false, false, false]]);
  }, 120_000);

  it('the two easy days after a B event go on the calendar with the plan, stay through its checks, and an older plan gets them only when it is edited', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T07:00:00'));
    await db.delete(); await db.open();
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me' } as never);
    const { loadAppData } = await import('../ui/store');
    const S = await import('../ui/planService');
    const place = async (easy: boolean) => {
      const data = await loadAppData(), plan = await S.buildPlan(data, goal('B'), av, true);
      if (!easy) delete plan.after;   // as the version before built it
      await S.applyPlan(data, plan, goal('B'), av, true);
      return (await S.getPlans())[0];
    };
    const later = async () => (await db.planned.toArray()).filter((p) => p.date > '2026-12-19').sort((a, b) => a.date.localeCompare(b.date));
    // Saturday December 19: Sunday has three hours and Monday one.
    let p = await place(true);
    expect((await later()).map((x) => [x.date, x.note])).toEqual([['2026-12-20', S.AFTER_LABEL], ['2026-12-21', S.AFTER_LABEL]]);
    expect([p.easyAfter, p.goalDate, S.lastDayOf(p)]).toEqual([true, '2026-12-19', '2026-12-21']);
    expect(S.overlapping([p], '2026-12-21', '2027-02-01')).toBe(p); expect(S.overlapping([p], '2026-12-22', '2027-02-01')).toBeUndefined();
    const check = (await S.replan(await loadAppData()))!;
    expect([...check.changes, ...(check.later ?? [])].filter((c) => c.date > '2026-12-18')).toEqual([]);
    const kept = (await later()).map((x) => x.id);
    await S.applyPlan(await loadAppData(), check.plan, p.goal, av, true, new Set(check.changes.map((c) => `${c.date}|${c.kind}`)), { planId: p.id });
    expect((await later()).map((x) => x.id)).toEqual(kept);
    expect((await S.getPlans())[0].easyAfter).toBe(true);
    await S.cancelPlan(await loadAppData(), p.id);
    expect(await later()).toEqual([]);

    // Placed by the version before: nothing is offered, and nothing changes, until the rider edits the plan.
    p = await place(false);
    const old = (await S.replan(await loadAppData()))!;
    expect([p.easyAfter, old.plan.after]).toEqual([undefined, undefined]);
    expect([...old.changes, ...(old.later ?? [])].filter((c) => c.date > '2026-12-19')).toEqual([]);
    expect(await later()).toEqual([]);
    const { built, changes } = await S.rebuildPlan(await loadAppData(), p, { goal: p.goal, availability: av, masters: true, away: [], startDate: p.start, endDate: p.goalDate });
    expect(changes.filter((c) => c.date > '2026-12-19').map((c) => [c.date, c.note])).toEqual([['2026-12-20', 'added'], ['2026-12-21', 'added']]);
    await S.applyPlan(await loadAppData(), built, p.goal, av, true, undefined, { planId: p.id });
    expect((await later()).length).toBe(2);
    // Rest is said of an empty one of the two.
    const [now] = await S.getPlans();
    expect(['2026-12-20', '2026-12-21', '2026-12-22'].map((d) => S.restBefore([now], [], d))).toEqual([true, true, false]);
  }, 120_000);
});
