import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE } from './db';
import { changeKeys, longBreak, QUALITY_FAMILIES, restartWords, type Change } from '../engine/adapt';
import { contribution } from '../engine/contribution';
import type { PlannedWorkout } from '../engine/types';

/**
 * After a long break "Check the plan" offers to build the weeks ahead again from today's fitness, as Help has always said
 * (26 Dec 2026). Six weeks of nothing used to leave every hard ride where it was, beside "27 points below".
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const at = (n: number, from = '2026-11-04') => { const d = new Date(`${from}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const av = { hours: [3, 0.5, 1, 0.5, 1, 0, 3], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight', 'dumbbells', 'bench', 'trainer'] as never, pins: [], may: { strength: true, mobility: true, walk: true, run: false } };
const goal = { kind: 'ftp' as const, weeks: 14, targetWatts: 250 };
const load = async () => (await import('../ui/store')).loadAppData();
const S = () => import('../ui/planService');
const J = () => import('../ui/judgeService');
const go = (day: string) => vi.setSystemTime(new Date(`${day}T07:00:00`));
const calendar = async () => (await db.planned.toArray()).map((p) => `${p.date} ${p.workoutId} ${p.status}`).sort();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); go(at(0));
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 230, lthr: 160, maxHr: 182, hasPower: true, hasHr: true } as never);
  for (let i = 84; i >= 1; i--) { const d = at(-i), w = new Date(`${d}T12:00:00`).getDay(); if ([0, 2, 4, 6].includes(w)) await db.rides.put({ id: `h${d}`, date: d, startTime: `${d}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: 5400, tss: w % 6 ? 50 : 100, averageHr: 135 } as never); }
  const data = await load(), { applyPlan, buildPlan } = await S();
  await applyPlan(data, await buildPlan(data, goal, av, false), goal, av, false, undefined, { saveFindings: true });
});
afterEach(() => { vi.useRealTimers(); });

/** Nothing ridden from the day the plan was placed. */
async function away(days: number) {
  go(at(days));
  for (const p of (await db.planned.toArray()).filter((x) => x.date < at(days))) await db.planned.update(p.id, { status: 'missed' });
  const { replan, getActivePlan } = await S(), data = await load();
  return { data, check: (await replan(data))!, active: (await getActivePlan())! };
}
/** Keeps the store as it is, to be put back. */
async function calendarOf(): Promise<() => Promise<void>> {
  const T = [db.planned, db.plans, db.workouts, db.rides, db.settings], was = await Promise.all(T.map((t) => t.toArray()));
  return async () => { for (const [i, t] of T.entries()) { await t.clear(); await (t as typeof db.planned).bulkPut(was[i] as never); } await db.tombstones.clear(); };
}
const hardAhead = async (from: string) => { const { findWorkout } = await import('../ui/store'), mine = await db.workouts.toArray(); return (await db.planned.toArray()).filter((p) => p.date >= from && p.date < at(14, from)).map((p) => findWorkout(mine, p.workoutId)!).filter((w) => w.kind === 'ride' && QUALITY_FAMILIES.has(w.family)); };

describe('the rule', () => {
  it('goes by the plan’s own line: far below it, and no higher than when it was drawn', () => {
    expect(longBreak({ now: 21, planned: 38, then: 35 })).toBe(true);
    expect(longBreak({ now: 29, planned: 39, then: 35 })).toBe(false);          // behind, and not far below
    expect(longBreak({ now: 5, planned: 8.6, then: 0 })).toBe(false);           // a new rider doing part of the plan is gaining
    expect(longBreak({ now: 0, planned: 11, then: 0 })).toBe(true);             // one who has done none of it is not
    expect(longBreak({ now: 1, planned: 2, then: 1 })).toBe(false);             // under the 3 points that count as off the line
    expect(longBreak({ now: 21, planned: undefined, then: 35 })).toBe(false);
  });
  it('says what becomes of the hard rides', () => {
    expect(restartWords({ hardGo: 3, hardStay: 1, own: 0 })[1]).toBe('They take off or replace 3 hard rides. One hard ride stays, because the weeks built from your fitness today have it too.');
    expect(restartWords({ hardGo: 0, hardStay: 0, own: 0, recoveryMoves: true })[1]).toMatch(/^The recovery weeks move too/);
    expect(restartWords({ hardGo: 0, hardStay: 2, own: 1 }).slice(1)).toEqual(['The 2 hard rides ahead stay, because the weeks built from your fitness today have them too.', 'One session that you added or changed yourself stays as it is.']);
  });
});

describe('through the app', () => {
  it('a week off, or two, is not a long break', async () => { for (const d of [7, 14]) expect((await away(d)).check.restart).toBeUndefined(); }, 60_000);

  it('six weeks off: the list holds the weeks built again, says so, and changes nothing by itself', async () => {
    const before = await calendar();
    const { data, check, active } = await away(42), { recommendFor } = await J();
    expect(check.restart).toBe(true);
    expect(check.summary[0]).toMatch(/points below what the plan expected/);
    expect(check.summary.join(' ')).toMatch(/These changes build the weeks ahead again from the fitness you have today\. Nothing changes until you accept it\. They take off or replace/);
    const rec = await recommendFor(data, check);
    expect(rec.changes).toEqual(check.changes);
    expect(check.later).toEqual([]);
    expect(check.changes.every((c) => c.date <= active.goalDate && !!c.why)).toBe(true);
    expect((await calendar()).map((x) => x.replace(/ \w+$/, ''))).toEqual(before.map((x) => x.replace(/ \w+$/, '')));
    // Less is asked of the weeks ahead than the plan had there.
    const sum = check.changes.reduce((t, c) => t + (c.load ?? 0), 0);
    expect(sum).toBeLessThan(0);
  }, 60_000);

  it('accepted whole: the calendar is the new weeks, checked from then on as a plan built that day is', async () => {
    const { data, check, active } = await away(42), start = await calendarOf(), { recommendFor, acceptRecommended } = await J(), { getActivePlan, replan } = await S();
    const hard = (await hardAhead(at(42))).reduce((t, w) => t + contribution(w).tss, 0);
    await acceptRecommended(data, check, await recommendFor(data, check), check.changes, active);
    const now = (await getActivePlan())!;
    expect([now.id, now.restarted, now.restartLeft, now.start]).toEqual([active.id, at(42), undefined, active.start]);
    expect((await hardAhead(at(42))).reduce((t, w) => t + contribution(w).tss, 0)).toBeLessThan(hard);
    const { findWorkout } = await import('../ui/store');
    const weeks = async () => { const out: string[][] = [];
    for (const d of [42, 43, 45, 49, 52, 56, 63]) {
      go(at(d));
      const mine = await db.workouts.toArray();
      for (const p of (await db.planned.toArray()).filter((x) => x.date >= at(42) && x.date < at(d) && x.status === 'planned')) {
        const w = findWorkout(mine, p.workoutId)!, c = contribution(w);
        await db.rides.put({ id: `r${p.id}`, date: p.date, startTime: `${p.date}T08:00:00`, name: w.name, type: w.kind === 'ride' ? 'Ride' : 'WeightTraining', sport: w.kind, seconds: c.minutes * 60, tss: Math.round(c.tss), averageHr: 135 } as never);
        await db.planned.update(p.id, { status: 'completed', activityId: `r${p.id}` });
      }
      const next = (await replan(await load()))!;
      expect([d, next.restart]).toEqual([d, undefined]);
      out.push(next.changes.map((c) => `${c.date} ${c.kind} ${c.note}`));   // not the ride: which of two like it depends on what was planned lately
    }
    return out; };
    const mine = await weeks();
    expect(mine.slice(0, 3)).toEqual([[], [], []]);
    // The same rider, with the old plan canceled and a new one built that day for the weeks that were left.
    await start(); go(at(42));
    const { applyPlan, buildPlan, cancelPlan } = await S(), left = { ...goal, weeks: 8 }, old = (await getActivePlan())!;
    await cancelPlan(await load(), old.id);
    const fresh = await load(), built = await buildPlan(fresh, left, av, false, undefined, old.goalDate, undefined, undefined, undefined, false, undefined, old.limiters);
    await applyPlan(fresh, built, left, av, false, undefined, { saveFindings: true });
    expect(await weeks()).toEqual(mine);
  }, 120_000);

  it('accepted in part: the rest is still offered, and what is turned down stays the rider’s', async () => {
    const { data, check, active } = await away(42), { recommendFor, acceptRecommended } = await J(), { getActivePlan, rejectChanges, replan } = await S();
    const first = check.changes.slice(0, 3), rest = check.changes.slice(3), key = (c: Change) => `${c.date} ${c.kind}`;
    await acceptRecommended(data, check, await recommendFor(data, check), first, active);
    const next = (await replan(await load()))!;
    expect(next.restart).toBeUndefined();
    const offered = new Set([...next.changes, ...(next.later ?? [])].map(key));
    const open = rest.filter((c) => c.kind === 'ride' && c.note === 'changed');
    expect(open.length).toBeGreaterThan(3);
    // Nearly all of them: a day's own choice can come out a little otherwise once the first three are on the calendar.
    expect(open.filter((c) => offered.has(key(c))).length / open.length).toBeGreaterThan(0.7);
    expect(first.some((c) => offered.has(key(c)))).toBe(false);
    const no = next.changes.filter((c) => c.kind === 'ride');
    await rejectChanges(no, next);
    const left = (await getActivePlan())!.restartLeft ?? [], slots = new Set(no.flatMap(changeKeys)), { findWorkout } = await import('../ui/store'), mine = await db.workouts.toArray();
    const there = (await db.planned.bulkGet(left)) as PlannedWorkout[];
    expect(there.some((p) => slots.has(`${p.date}|${findWorkout(mine, p.workoutId)!.kind}`))).toBe(false);
    const again = (await replan(await load()))!;
    expect(again.changes.filter((c) => no.some((x) => key(x) === key(c)))).toEqual([]);
  }, 120_000);

  it('turned down: nothing changes, it is not asked every day, and it is asked again after two weeks still away', async () => {
    const { check } = await away(42), { rejectChanges, replan } = await S(), before = await calendar();
    await rejectChanges(check.changes, check);
    expect(await calendar()).toEqual(before);
    go(at(43)); expect((await replan(await load()))!.restart).toBeUndefined();
    go(at(55)); expect((await replan(await load()))!.restart).toBeUndefined();
    expect((await away(56)).check.restart).toBe(true);
  }, 120_000);
});
