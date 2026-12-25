import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { devicePeriods } from './thresholds';
import { addDays, today } from '../engine/load';
import { bandOf, formScore, READY_FORM } from '../engine/readiness';
import { reviewLastWeek } from '../engine/adapt';
import { reasonFor } from '../engine/rideReason';
import type { PlannedWorkout, Ride } from '../engine/types';
import { LIBRARY } from '../library/workouts';
import { movePlanned, putBack, replacePlanned, type ActivePlan, planIn } from '../ui/planService';
import { weekSummary } from '../ui/week';
import { setFamily } from '../engine/metrics';

/** What the rider does to a planned session, and the week's figures beside it (24 Dec 2026, the tester's faults 6, 11, 17, 21, 26, 27 and 28). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const lake = LIBRARY.find((w) => w.kind === 'ride' && w.name === 'Whiteoak Canyon')!, sully = LIBRARY.find((w) => w.kind === 'ride' && w.name === 'Sully')!;
const entry: PlannedWorkout = { id: 'p', date: addDays(T, 5), workoutId: lake.id, basis: 'power', status: 'planned', planId: 'plan', note: 'Base 1', reason: 'Sweet spot: this week asks for 37 minutes just under FTP.' };
const ride = (id: string, date: string, over: Partial<Ride> = {}): Ride => ({ id, date, startTime: date, name: id, type: 'Ride', sport: 'ride', seconds: 3600, tss: 60, ...over } as Ride);
beforeEach(async () => { await db.delete(); await db.open(); setFamily('conventional'); });

describe('a planned session', () => {
  it('replaced by the rider, it says so, and a coach’s sentence about the ride before it does not stay', async () => {
    await db.planned.put(entry);
    await replacePlanned(entry, sully, 'power');
    const p = (await db.planned.get('p'))!;
    expect(p.workoutId).toBe(sully.id); expect(reasonFor(p, sully)).toBe('You chose this ride.');
    await db.planned.put({ ...entry, reason: 'You slept badly, so this is a lighter ride.' });
    await replacePlanned((await db.planned.get('p'))!, sully, 'power');
    expect(reasonFor((await db.planned.get('p'))!, sully)).toBe('You chose this ride.');
  });
  it('moved to today there is still one of it, and Undo puts it back as it was', async () => {
    await db.planned.put(entry);
    await movePlanned(entry, T);
    expect((await db.planned.toArray()).map((p) => [p.id, p.date])).toEqual([['p', T]]);
    expect(await putBack(entry, 'moved')).toBe(true);
    const p = (await db.planned.get('p'))!;
    expect(p).toMatchObject({ date: entry.date, status: 'planned', reason: entry.reason }); expect(p.movedFrom).toBeUndefined(); expect(p.userEdited).toBeUndefined();
  });
});

describe('the figures', () => {
  it('a ride nobody planned adds to the week, and nothing to what is done of its plan', () => {
    const mon = '2026-12-21', planned = [{ ...entry, date: '2026-12-22', status: 'completed' as const, activityId: 'a' }, { ...entry, id: 'q', date: '2026-12-24' }];
    const w = weekSummary(mon, planned, [ride('a', '2026-12-22'), ride('b', '2026-12-23', { tss: 73 })], []);
    expect([w.doneTss, w.ofPlanTss, w.ofPlanMinutes, w.sessionsDone]).toEqual([133, 60, 60, 1]);
    expect(weekSummary(mon, [planned[1]], [ride('b', '2026-12-23', { tss: 73 })], []).ofPlanTss).toBe(0);
  });
  it('last week is the calendar’s last week when its first day is given', () => {
    const rs = [ride('a', '2026-12-15', { tss: 73 }), ride('b', '2026-12-18', { tss: 70 }), ride('c', '2026-12-20', { tss: 70 }), ride('d', '2026-12-22', { tss: 50 })];
    const r = reviewLastWeek([], new Map(), rs, '2026-12-21', '2026-12-14');
    expect(r.lines).toEqual(['3 unplanned activities added 213 to your training load.']);
    expect(reviewLastWeek([], new Map(), rs, '2026-12-24').unplannedTss).toBe(190);   // the seven days a re-check looks at, as before
  });
  it('a plan’s goal is read in the family that leads', () => {
    const p = { id: 'x', metrics: { family: 'effective', ratio: 0.71 }, requiredCtl: 53, projection: [], weeks: [] } as unknown as ActivePlan;
    expect(planIn(p).requiredCtl).toBe(75); setFamily('effective'); expect(planIn(p).requiredCtl).toBe(53);
  });
  it('the form said to be Ready is the lowest that scores so', () => {
    for (const f of ['conventional', 'effective'] as const) { setFamily(f); const n = READY_FORM(); expect(bandOf(Math.round(formScore(n)))).toBe('go'); expect(bandOf(Math.round(formScore(n - 1)))).toBe('ease'); }
  });
  it('a ride recorded in Antogo’s player is not a device with an FTP of its own', async () => {
    await db.rides.bulkPut([ride('mine', T, { ftpDevice: 230 }), ride('garmin', T, { ftpDevice: 244 })]);
    await db.recordings.put({ id: 'r1', activityId: 'mine', date: T } as never);
    expect((await devicePeriods()).map((p) => p.value)).toEqual([244]);
  });
});
