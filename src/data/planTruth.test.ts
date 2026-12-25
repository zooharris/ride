import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE } from './db';
import { addDays } from '../engine/load';
import type { Availability } from '../engine/planner';
import type { Goal } from '../engine/goals';
import type { PlannedWorkout, Ride, SessionKind } from '../engine/types';
import type { ActivePlan } from '../ui/planService';

/** The second tester's faults in the plan's edits, its re-check and its review (24 Dec 2026), through the app. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });
const T = '2026-12-24';
const at = (d: string) => vi.setSystemTime(new Date(`${d}T07:00:00`));
const dow = (d: string) => new Date(d + 'T00:00:00').getDay();
const AV: Availability = { hours: [3, 0, 1, 1, 1.5, 0, 3], outdoor: [true, false, false, false, false, false, true], noBike: Array(7).fill(false), equipment: ['bodyweight', 'dumbbells', 'bench', 'trainer'], pins: [], may: { strength: true, mobility: true, walk: false, run: false } };
const CENTURY: Goal = { kind: 'event', date: '2027-04-10', name: 'Shenandoah Century', eventType: 'century', distanceKm: 161, priority: 'A' };
const ride = (id: string, date: string, hours: number, tss: number, more: Partial<Ride> = {}): Ride => ({ id, date, startTime: `${date}T08:00:00`, name: 'Morning ride', type: 'Ride', sport: 'ride', seconds: Math.round(hours * 3600), averagePower: 170, normalizedPower: 178, intensityFactor: 0.7, tss, distanceM: 30000, source: 'file', ...more });

const store = () => import('../ui/store'), service = () => import('../ui/planService');
const load = async () => (await store()).loadAppData();
async function place(goal: Goal = CENTURY, av = AV): Promise<ActivePlan> {
  const { buildPlan, applyPlan, getActivePlan } = await service(), data = await load();
  await applyPlan(data, await buildPlan(data, goal, av, true), goal, av, true, undefined, { name: 'Plan', saveFindings: true });
  return (await getActivePlan())!;
}
/** Every session of the plan before `day` done as planned, those of `not` left. */
async function doUntil(day: string, not: (p: PlannedWorkout) => boolean = () => false): Promise<void> {
  const { findWorkout } = await store(), { contribution } = await import('../engine/contribution'), mine = await db.workouts.toArray();
  for (const p of await db.planned.toArray()) {
    if (p.date >= day || p.status === 'completed' || not(p)) continue;
    const w = findWorkout(mine, p.workoutId)!, c = contribution(w), id = `did-${p.id}`;
    await db.rides.put(ride(id, p.date, c.minutes / 60, Math.round(c.tss), { sport: w.kind as SessionKind }));
    await db.planned.update(p.id, { status: 'completed', activityId: id });
  }
}
const said = (r: { recent?: Array<{ text: string }> } | null) => (r?.recent ?? []).map((l) => l.text).join(' ');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); at(T);
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', name: 'Sam Example', ftp: 255, lthr: 165, basis: 'power', masters: true } as never);
  for (let i = 110; i >= 1; i--) { const d = addDays(T, -i), h = ({ 6: 2.4, 0: 2.75, 2: 1, 4: 1.25 } as Record<number, number>)[dow(d)]; if (h) await db.rides.put(ride(`h${d}`, d, h, Math.round(h * 50))); }
  for (const r of await db.rides.toArray()) await db.powerCurves.put({ id: r.id, date: r.date, v: 2, w: [700, 560, 480, 420, 400, 350, 320, 290, 265, 250, 180, 170, 0] });
});

describe('fault 3: a plan edited', () => {
  const NOW = '2027-01-13';   // a Wednesday
  const edit = async (plan: ActivePlan, change: Partial<import('../ui/planService').PlanEdit>) => {
    const { rebuildPlan, applyPlan, putPlan, getPlans } = await service(), { changeKeys } = await import('../engine/adapt');
    const e = { goal: plan.goal, availability: plan.availability, masters: plan.masters, away: plan.away ?? [], startDate: plan.start, endDate: plan.goalDate, ...change };
    const data = await load(), r = await rebuildPlan(data, plan, e);
    await applyPlan(data, r.built, e.goal, e.availability, e.masters, new Set(r.changes.filter((c) => !c.userEdited).flatMap(changeKeys)), { planId: plan.id, away: e.away, saveFindings: true });
    const saved = (await getPlans()).find((p) => p.id === plan.id)!;
    await putPlan({ ...saved, goal: e.goal, availability: e.availability, masters: e.masters, away: e.away, goalDate: r.built.goalDate, projection: r.built.projection, requiredCtl: r.built.requiredCtl });
    return r;
  };
  const RESTED: Availability = { ...AV, hours: [4, 0, 1, 0, 1.5, 0, 3], pins: [{ dow: 3, kind: 'rest' }] };

  it('a day set to rest is empty from then on, the list says what goes, and the re-check has nothing to add', async () => {
    const plan = await place(); at(NOW); await doUntil(NOW);
    const before = (await db.planned.toArray()).filter((p) => dow(p.date) === 3 && p.date >= NOW);
    expect(before.length).toBeGreaterThan(8);
    const { changes } = await edit(plan, { availability: RESTED });
    expect(changes.some((c) => c.note === 'removed' && dow(c.date) === 3)).toBe(true);
    expect(changes.filter((c) => c.note === 'added').length).toBeLessThan(changes.length / 2);
    const left = (await db.planned.toArray()).filter((p) => p.date >= NOW);
    expect(left.filter((p) => dow(p.date) === 3)).toEqual([]);
    expect((await db.planned.toArray()).filter((p) => p.date < NOW).every((p) => p.status === 'completed')).toBe(true);
    // Never more than the time given, but for the short mobility session a day may have after its ride.
    const { findWorkout } = await store(), { contribution } = await import('../engine/contribution'), mine = await db.workouts.toArray(), byDay = new Map<string, number>();
    for (const p of left) { const w = findWorkout(mine, p.workoutId)!; if (w.kind !== 'mobility') byDay.set(p.date, (byDay.get(p.date) ?? 0) + contribution(w).minutes); }
    for (const [d, m] of byDay) expect(m, d).toBeLessThanOrEqual(RESTED.hours[dow(d)] * 60 + 5);
    const check = await (await service()).replan(await load());
    expect([...check!.changes, ...(check!.later ?? [])]).toEqual([]);
  });

  it('while only the week changes, the weeks keep their phases: a recovery week under way stays one', async () => {
    const plan = await place(), rest = plan.weeks!.filter((w) => w.phase === 'recovery')[1], day = addDays(rest.start, 2);
    at(day); await doUntil(day);
    await edit(plan, { availability: RESTED });
    const after = (await (await service()).getActivePlan())!;
    expect(after.weeks!.map((w) => [w.start, w.phase])).toEqual(plan.weeks!.map((w) => [w.start, w.phase]));
    expect(after.weeks!.find((w) => w.start === rest.start)!.budget!).toBeLessThan(plan.weeks!.find((w) => w.start === addDays(rest.start, -7))!.budget! * 0.8);
  });

  it('other edits, too, leave the re-check with nothing to say: another goal, another end, time away', async () => {
    for (const change of [{ goal: { ...CENTURY, date: '2027-04-24' } as Goal }, { goal: { kind: 'ftp', weeks: 10, targetWatts: 270 } as Goal, endDate: '2027-03-21' }, { away: [{ from: '2027-01-25', to: '2027-01-31' }] }, { masters: false }]) {
      at(T); await db.planned.clear(); await db.plans.clear();
      const plan = await place(); at(NOW); await doUntil(NOW);
      await edit(plan, change);
      const check = await (await service()).replan(await load());
      expect([...check!.changes, ...(check!.later ?? [])].map((c) => `${Object.keys(change)}: ${c.date} ${c.kind} ${c.before} > ${c.after}`)).toEqual([]);
    }
  });

  it('what the rider put there themselves stays, and that is said', async () => {
    const plan = await place(); at(NOW); await doUntil(NOW);
    const wed = addDays(NOW, 7), own = (await db.planned.toArray()).find((p) => p.date === wed)!;
    await db.planned.update(own.id, { userEdited: true });
    await db.planned.put({ id: 'byhand', date: addDays(NOW, 14), workoutId: 'lib-ramp', basis: 'power', status: 'planned' });
    const { stay } = await edit(plan, { availability: RESTED });
    expect(stay.map((p) => p.id).sort()).toEqual(['byhand', own.id].sort());
    expect((await db.planned.toArray()).filter((p) => dow(p.date) === 3 && p.date >= NOW).map((p) => p.id).sort()).toEqual(['byhand', own.id].sort());
    expect((await service()).stayWords(stay)).toMatch(/^2 sessions that you added or changed yourself stay on days now set to rest: Wednesday, January 20; Wednesday, January 27\. Remove them/);
  });
});

describe('faults 2, 14, 15 and 16: the morning after', () => {
  it('a ride far beyond its plan, one cut short, a missed one and one done on another day are each said for what they were', async () => {
    await place(); const { replan } = await service(), { findWorkout } = await store();
    const mine = await db.workouts.toArray(), rides = (await db.planned.toArray()).filter((p) => findWorkout(mine, p.workoutId)?.kind === 'ride').sort((a, b) => a.date.localeCompare(b.date));
    const sun = rides.find((p) => dow(p.date) === 0 && p.date > addDays(T, 7))!, next = addDays(sun.date, 1);
    const { contribution } = await import('../engine/contribution'), c = contribution(findWorkout(mine, sun.workoutId)!), name = findWorkout(mine, sun.workoutId)!.name;
    await doUntil(sun.date);
    const how = async (time: number, tss: number) => { await db.rides.put(ride('big', sun.date, c.minutes / 60 * time, Math.round(c.tss * tss))); await db.planned.update(sun.id, { status: 'completed', activityId: 'big' }); at(next); return (await replan(await load()))!; };
    let r = await how(1.73, 2.54);
    expect(said(r)).toMatch(new RegExp(`${name} on Sunday was much longer and much harder than planned: \\d+h\\d+ ridden and \\d+h\\d* planned, with 25\\d% of the planned load\\.`));
    expect(r.recent!.find((l) => l.rideId === 'big')!.notable).toBe(true);
    r = await how(0.4, 0.4);
    expect(said(r)).toMatch(new RegExp(`${name} on Sunday was much shorter than planned`));
    const { weekSummary } = await import('../ui/week'), { weekStart } = await import('../ui/derived'), data = await load();
    expect(weekSummary(weekStart(sun.date), data.planned, data.rides, data.mine, data.profile).sessionsShort).toBe(1);
    r = await how(1, 1);
    expect(r.recent!.find((l) => l.rideId === 'big')!.notable).toBe(false);
    // Not ridden that day.
    await db.rides.delete('big'); await db.planned.update(sun.id, { status: 'missed', activityId: undefined });
    r = (await replan(await load()))!;
    expect(said(r)).toContain(`${name} on Sunday was missed.`);
    // Ridden the day after: pointed to, not matched unasked.
    await db.rides.put(ride('late', next, c.minutes / 60, Math.round(c.tss)));
    r = (await replan(await load()))!;
    expect(said(r)).toMatch(new RegExp(`${name} on Sunday is marked missed, but your ride of .* on Monday is close to it\\. If that was this session`));
    expect((await db.planned.get(sun.id))!.status).toBe('missed');
    await db.planned.update(sun.id, { notActivityIds: ['late'] });
    expect(said(await replan(await load()))).toContain(`${name} on Sunday was missed.`);
  });

  it('a missed test is spoken of until it is ridden, its number is confirmed or two weeks are up', async () => {
    for (const x of await db.powerCurves.toArray()) await db.powerCurves.update(x.id, { w: x.w.map((v) => Math.min(v, 200)) });   // nothing near the FTP: a test is planned
    await place(); const { replan } = await service(), { findWorkout } = await store(), mine = await db.workouts.toArray();
    const test = (await db.planned.toArray()).find((p) => findWorkout(mine, p.workoutId)?.family === 'test')!;
    expect(test).toBeTruthy();
    const on = async (back: number) => { const d = addDays(test.date, back); at(d); await doUntil(d, (p) => p.id === test.id); await db.planned.update(test.id, { status: 'missed' }); return said(await replan(await load())); };
    for (const n of [1, 2, 6, 14]) expect(await on(n), `${n} days on`).toMatch(/, planned for .*, was not ridden, and the number it finds is still to be confirmed\. To ride it, open it and move it to another day\./);
    expect(await on(15)).not.toMatch(/was not ridden/);
    await db.powerCurves.put({ id: `did-x`, date: addDays(test.date, 5), w: Array(13).fill(280) }); await db.rides.put(ride('did-x', addDays(test.date, 5), 1, 60));
    expect(await on(6)).not.toMatch(/was not ridden/);
  });

  it.each([['A', 'at the start of the taper'], ['B', 'when the plan begins to ease']] as const)('the re-check of a plan for a %s event says when its fitness is judged: %s', async (priority, when) => {
    await place({ ...CENTURY, priority } as Goal); at(addDays(T, 1)); await doUntil(addDays(T, 1));
    const { replan } = await service(), words = (await replan(await load()))!.summary.join(' ');
    expect(words).toContain(`is expected to be about`); expect(words).toContain(when);
    if (priority === 'B') expect(words).not.toMatch(/taper/);
  });
  /** A year ridden without an all-out effort, as many riders do: every length reads as weak. */
  const steady = [1.6, 1.4, 1.2, 1.0, 0.95, 0.93, 0.9, 0.87, 0.85, 0.82, 0.78, 0.74, 0.72];
  const proposals = async (days: number[]) => {
    const out: string[] = [], { replan } = await service();
    for (const n of days) { at(addDays(T, n)); await doUntil(addDays(T, n)); const r = (await replan(await load()))!; out.push(...[...r.changes, ...(r.later ?? [])].map((c) => `${n}: ${c.date} ${c.kind} ${c.before ?? '-'} → ${c.after ?? '-'}`)); }
    return out;
  };
  it.each(['a plan from before', 'a plan built now'])('%s is checked again by the weak point it was built with, not by what Antogo has read since', async (which) => {
    const { getPlans, putPlan } = await service(), curves = await db.powerCurves.toArray(), ftp = (await db.profile.toCollection().first())!.ftp;
    const run = async (after: typeof curves) => {
      for (const x of await db.plans.toArray()) await db.plans.delete(x.id); await db.planned.clear(); await db.workouts.clear(); await db.rides.where('id').startsWith('did').delete();
      at(T); await db.powerCurves.clear(); await place();
      const { limiters, ...before } = (await getPlans())[0]; expect(limiters!.length).toBeGreaterThan(0);
      if (which === 'a plan from before') await putPlan(before);
      await db.powerCurves.bulkPut(after);
      return proposals([1, 9, 17, 30]);
    };
    const unread = await run([]), read = await run(curves.map((c) => ({ ...c, w: steady.map((k) => Math.round(k * ftp)) })));
    expect(read).toEqual(unread);
    expect((await getPlans())[0].limiters === undefined).toBe(which === 'a plan from before');
  }, 120_000);
});

describe('faults 7, 8 and 9: every sentence over the changes is about the changes shown', () => {
  it('fewer changes shown, other sums; none shown, none spoken of', async () => {
    await place(); const { replan } = await service();
    const day = addDays(T, 40); at(day);   // nothing ridden for 40 days: well below the plan's line
    const r = (await replan(await load()))!, all = [...r.changes, ...(r.later ?? [])];
    expect(all.length).toBeGreaterThan(1);
    expect(r.summary.join(' ')).toMatch(/points below what the plan expected by today/);
    const { hm } = await import('../engine/assessment');
    for (let n = 0; n <= Math.min(5, all.length); n++) {
      const shown = all.slice(0, n), text = r.explain!(shown).join(' '), own = shown.filter((c) => c.note !== 'moved'), m = own.reduce((t, c) => t + c.minutes!, 0);
      expect(text).not.toMatch(/No changes|still fits|sooner|edge up|quality session|undefined|NaN/);
      if (own.length < 2) expect(text).not.toContain('Together');
      else if (Math.abs(m) >= 5) expect(text).toContain(`changes give ${hm(Math.abs(m) * 60)} ${m > 0 ? 'more' : 'less'} training`);
      if (!shown.some((c) => c.kind === 'ride')) expect(text).not.toContain('longest ride ahead');
    }
  });
});

describe('fault 20: a canceled plan', () => {
  it('comes back whole with Undo, for the rider’s other devices too', async () => {
    const plan = await place(), { cancelPlan, getPlans } = await service();
    const was = (await db.planned.toArray()).sort((a, b) => a.id.localeCompare(b.id)), copies = (await db.workouts.toArray()).length;
    const { removed, undo } = await cancelPlan(await load(), plan.id);
    expect(removed).toBe(was.length); expect(await getPlans()).toEqual([]); expect(await db.workouts.count()).toBe(0);
    expect(await undo()).toBe(true);
    const now = (await db.planned.toArray()).sort((a, b) => a.id.localeCompare(b.id)), bare = (p: PlannedWorkout) => { const { updatedAt: _u, restoredAt: _r, ...x } = p as PlannedWorkout & { updatedAt?: string; restoredAt?: string }; return x; };
    expect(now.map(bare)).toEqual(was.map(bare)); expect(await db.workouts.count()).toBe(copies);
    expect((await getPlans()).map((p) => p.id)).toEqual([plan.id]);
    expect(now.every((p) => !!(p as { restoredAt?: string }).restoredAt)).toBe(true);
  });
  it('is not brought back over another plan', async () => {
    const plan = await place(), { cancelPlan, getPlans } = await service(), { undo } = await cancelPlan(await load(), plan.id);
    const other = await place({ kind: 'general', weeks: 8 });
    expect(await undo()).toBe(false); expect((await getPlans()).map((p) => p.id)).toEqual([other.id]);
  });
});

describe('fault 8: the app’s view of a day', () => {
  it('drift is read only from a steady ride', async () => {
    const { driftMeans } = await import('../engine/reads');
    expect(driftMeans({ drift: 11.6, powerZones: [1500, 1200, 300, 2400, 0] })).toBe(false);   // 3 × 15 minutes near the FTP
    expect(driftMeans({ drift: 11.6, powerZones: [1500, 5400, 600, 0, 0] })).toBe(true);
    expect(driftMeans({ drift: 4, hrZones: [600, 4000, 300] })).toBe(true); expect(driftMeans({ powerZones: [1, 1] })).toBe(false);
  });
  it('when it calls for less than the plan the readiness line says the same, and it goes with the last change turned down', async () => {
    const { fallbackRecommendation } = await import('../ui/judgeService'), { rejectChanges, changeSig } = await service();
    await db.wellness.bulkPut(Array.from({ length: 28 }, (_, i) => ({ date: addDays(T, -1 - i), hrv: 40 + (i % 3), restingHr: 52 + (i % 2), sleepSeconds: 7 * 3600 + (i % 4) * 600 })) as never);
    await db.wellness.put({ date: T, hrv: 27, restingHr: 60, sleepSeconds: 5 * 3600 } as never);
    await db.planned.put({ id: 'p', date: T, workoutId: 'trail-vo2-4x4', basis: 'power', status: 'planned' } as never);
    const r = await fallbackRecommendation(await load(), null);
    expect(r.stance).toBeTruthy(); expect(r.stance).not.toBe('as planned'); expect(r.reason).toMatch(/^The app's view of today: /); expect(r.changes.length).toBeGreaterThan(0);
    await rejectChanges(r.changes.filter((c) => r.reasons.has(changeSig(c))));
    const after = await fallbackRecommendation(await load(), null);
    expect(after.stance).toBeUndefined(); expect(after.reason).toBeUndefined();
  });
});

describe('the four-word verdicts', () => {
  it('too much is never close to plan, and every far-off ride says how it was off', async () => {
    const { scoreRide, offPlan } = await import('../engine/compliance'), { workoutStats } = await import('../engine/workout'), { libraryById } = await import('../library/workouts');
    const w = libraryById('trail-vo2-4x4')!, p = workoutStats(w.blocks), of = (t: number, l: number) => scoreRide(w, ride('x', T, p.seconds * t / 3600, p.tss * l));
    expect(of(1.73, 2.54)).toMatchObject({ verdict: 'overcooked', label: 'Much longer and much harder than planned', brief: 'Longer, harder', reason: 'You rode 173% of the planned time, and the load was 254% of the plan’s.' });
    expect(of(0.4, 0.4)).toMatchObject({ verdict: 'partial', label: 'Much shorter than planned', brief: 'Cut short' });
    expect([of(1, 1.38).label, of(1.4, 1.4).label, of(1, 0.6).label, of(0.6, 1).label, of(1, 1).label, of(1.2, 1.2).label]).toEqual(['Harder than planned', 'Longer than planned', 'Easier than planned', 'Shorter and much harder than planned', 'As planned', 'Close to plan']);
    for (let t = 0.2; t < 3; t += 0.1) for (let l = 0.2; l < 3; l += 0.1) { const c = of(t, l); if (t > 1.3 || t < 0.7 || (t > 0.8 && t < 1.2 && (l > 1.35 || l < 0.65))) expect(offPlan(c), `${t} ${l}`).toBe(true); expect(c.label).toMatch(/^[A-Z][a-z ]+$/); }
  });
});
