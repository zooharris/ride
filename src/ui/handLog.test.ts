import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../data/db';
import { assess } from '../engine/assessment';
import { reviewLastWeek } from '../engine/adapt';
import { addDays, today } from '../engine/load';
import { inFamily, setFamily } from '../engine/metrics';
import { recordLines } from '../engine/recordBoard';
import type { PlannedWorkout, Profile, Ride, Workout } from '../engine/types';
import { shownLoad } from '../player/shown';
import { LIBRARY } from '../library/workouts';
import { undoHandLog } from '../sync/records';
import { fitnessFromRides, weekStart } from './derived';
import { isLogId, withLogs } from './handLog';
import { loadAppData, sessionHref } from './store';
import { weekSummary } from './week';

/** Sessions logged by hand (the third tester's faults 1 and 9, 25 Dec 2026): they count everywhere, at what was logged. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const outing = LIBRARY.find((w) => w.kind === 'ride' && w.id === 'b2-ss-hr-1x40')!;
const lift = { id: 'lift', name: 'Legs', kind: 'strength', family: 'endurance', purpose: '', phases: ['any'], bases: ['hr'], setting: 'any', blocks: [], exercises: [], minutes: 40, effort: 6, estimatedTss: 25, source: 'generated' } as unknown as Workout;
const run = { ...lift, id: 'run', name: 'Easy run 30 min', kind: 'run', minutes: 30, run: { steps: [{ seconds: 1800, band: 'easy' }] } } as unknown as Workout;
const long = Math.round(outing.blocks.reduce((n, b) => n + (b.kind === 'repeat' ? b.times * b.steps.reduce((m, s) => m + s.seconds, 0) : b.seconds), 0));
const entry = (o: Partial<PlannedWorkout>): PlannedWorkout => ({ id: 'p', date: T, workoutId: outing.id, basis: 'hr', status: 'completed', planId: 'plan', ...o });
beforeEach(async () => { await db.delete(); await db.open(); setFamily('conventional'); await db.profile.put({ id: 'me', name: '', ftp: 200, lthr: 155, maxHr: 175, restingHr: 0, weightKg: 75, basis: 'hr', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 5, unsure: { ftp: {}, lthr: {} } } as unknown as Profile & { id: 'me' }); await db.workouts.bulkPut([lift, run]); });

describe('a session logged by hand', () => {
  it('counts in fitness, among the activities, in the week, the plan’s review and its reasons', async () => {
    await db.planned.bulkPut(Array.from({ length: 14 }, (_, i) => entry({ id: `p${i}`, date: addDays(T, -i - 1), loggedSeconds: long })));
    const d = await loadAppData();
    expect(d.rides).toHaveLength(14); expect(d.ridesAll).toHaveLength(14);
    expect(fitnessFromRides(d.rides).pop()!.ctl).toBeGreaterThan(5);
    const review = reviewLastWeek(d.planned, new Map([[outing.id, outing]]), d.rides);
    expect([review.planned, review.completed, review.unplannedTss]).toEqual([7, 7, 0]);
    expect(assess({ today: T, profile: d.profile!, rides: d.rides, wellness: [], planned: d.planned }).weeklyHours.note).not.toMatch(/No rides/);
    const ws = weekStart(addDays(T, -7)), wk = weekSummary(ws, d.planned, d.rides, d.mine, d.profile);
    expect(wk.sessionsDone).toBe(7); expect(wk.doneTss).toBe(wk.ofPlanTss); expect(wk.doneTss).toBe(wk.plannedTss);
    expect(wk.days.flatMap((x) => x.sessions).some((s) => s.status === 'unscheduled')).toBe(false);
  });
  it('a ride counts its planned load in proportion to the time logged, in both families', async () => {
    await db.planned.bulkPut([entry({ id: 'whole', loggedSeconds: long }), entry({ id: 'half', loggedSeconds: long / 2, rpe: 10 })]);
    const by = Object.fromEntries((await loadAppData()).rides.map((r) => [r.id, r]));
    for (const f of ['conventional', 'effective'] as const) inFamily(f, () => {
      const [a, b] = ['hand-whole', 'hand-half'].map((k) => (f === 'effective' ? by[k].effectiveLoad! : by[k].tss!));
      expect(Math.abs(b - a / 2)).toBeLessThanOrEqual(1); expect(a).toBeGreaterThan(0);
    });
    expect(by['hand-whole'].tss).toBe(inFamily('conventional', () => shownLoad(outing, null, entry({}))));
    expect(by['hand-whole']).not.toHaveProperty('averagePower');
  });
  it('a strength session counts by its effort and time, and a run keeps the distance typed', async () => {
    await db.planned.bulkPut([entry({ id: 'a', workoutId: 'lift', loggedSeconds: 2400, rpe: 7 }), entry({ id: 'b', workoutId: 'lift', loggedSeconds: 2400, rpe: 10 }), entry({ id: 'c', workoutId: 'run', loggedSeconds: 1800, loggedDistanceM: 5000 })]);
    const by = Object.fromEntries((await loadAppData()).rides.map((r) => [r.id, r]));
    expect([by['hand-a'].tss, by['hand-b'].tss]).toEqual([33, 68]);
    expect(by['hand-c']).toMatchObject({ sport: 'run', distanceM: 5000, tss: 28 });
  });
  it('is never a record, never stored, opens the session’s own page, and goes when it is undone', async () => {
    await db.planned.put(entry({ loggedSeconds: long }));
    const d = await loadAppData(), p = d.planned[0];
    expect(isLogId(p.activityId)).toBe(true);
    expect(recordLines(d.rides, [], weekStart)).toEqual([]);
    expect(sessionHref(p, outing.id, 'today', T, d.rides)).toMatch(/^#\/workout\//);
    await db.planned.put({ ...p, note: 'x' });
    expect((await db.planned.get('p'))!.activityId).toBeUndefined();
    await db.planned.update('p', { activityId: p.activityId }); expect((await db.planned.get('p'))!.activityId).toBeUndefined();
    await db.planned.put({ ...p, id: 'new' }); expect((await db.planned.get('new'))!.activityId).toBeUndefined();
    expect(await db.rides.count()).toBe(0);
    await db.planned.delete('new'); await undoHandLog((await db.planned.get('p'))!);
    expect((await loadAppData()).rides).toEqual([]);
  });
  it('gives way to a recording, and to its own activity at Intervals.icu', () => {
    const find = (id: string) => (id === outing.id ? outing : undefined);
    const rec = { id: 'i1', date: T, startTime: T, name: 'x', type: 'Ride', sport: 'ride', seconds: long, tss: 50, tssBasis: 'power', averagePower: 150 } as Ride;
    expect(withLogs([entry({ loggedSeconds: long, activityId: 'i1' })], [rec], find, null).rides).toEqual([rec]);
    expect(withLogs([entry({ loggedSeconds: long, activityId: 'gone' })], [], find, null).rides).toEqual([]);
    const tss = withLogs([entry({ loggedSeconds: long })], [], find, null).rides[0];
    const own = { ...rec, averagePower: undefined, tssBasis: 'intervals', tss: tss.tss, icuLoad: tss.tss } as Ride;
    const r = withLogs([entry({ loggedSeconds: long, manualActivityId: 'i1' })], [own], find, null).rides;
    expect(r).toHaveLength(1); expect(r[0].effectiveLoad).toBe(tss.effectiveLoad);
    const older = { ...own, tss: 10 }; expect(withLogs([entry({ loggedSeconds: long, manualActivityId: 'i1' })], [older], find, null).rides[0]).toBe(older);
  });
  it('changes nothing for a rider whose sessions were all recorded', () => {
    const planned = [entry({ activityId: 'i1' }), entry({ id: 'q', status: 'planned' }), entry({ id: 'm', status: 'missed' })], rides: Ride[] = [];
    const out = withLogs(planned, rides, () => outing, null);
    expect(out.planned).toBe(planned); expect(out.rides).toBe(rides);
  });
});
