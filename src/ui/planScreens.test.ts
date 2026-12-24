import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Goal } from '../engine/goals';
import { assess } from '../engine/assessment';
import { demand, usualKm } from '../engine/goals';
import { event as eventAnswer, type InsightFacts } from '../engine/insights';
import { addDays, carryForward } from '../engine/load';
import { FAMILIES, metricNames, setFamily } from '../engine/metrics';
import { generatePlan } from '../engine/planner';
import type { PlannedWorkout, Profile, Ride } from '../engine/types';
import { LIBRARY } from '../library/workouts';
import { fitnessFromRides } from './derived';
import { indoorDays, inStep, startingWeek, withTrainer, withType } from './PlanForm';
import { eventOn, restBefore, type ActivePlan } from './planService';
import { doneWords } from './screens/Today';
import { shown } from '../player/shown';
import { loadUnknownOn, projectFitness, weekSummary } from './week';

/** The plan on its screens (24 Dec 2026): one projection, a week's target that extra rides leave alone, the event's day, the form. */
const MON = '2026-12-21', TODAY = '2026-12-23';
const profile: Profile = { name: 'C', ftp: 200, lthr: 160, maxHr: 180, restingHr: 50, weightKg: 70, basis: 'power', masters: false, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 6, hasPower: true };
const goal: Goal = { kind: 'event', date: '2027-03-18', name: 'Century', eventType: 'century', distanceKm: 161, priority: 'A' };
const rides: Ride[] = [3, 5, 8, 10, 15, 20, 30].map((d) => ({ id: `r${d}`, date: addDays(TODAY, -d), startTime: addDays(TODAY, -d), name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600, tss: 60, effectiveLoad: 50, effectivePower: 150, normalizedPower: 155 } as Ride));
afterEach(() => { setFamily('conventional'); vi.useRealTimers(); });

function place() {
  const assessment = assess({ today: TODAY, profile, rides, wellness: [], planned: [] });
  const plan = generatePlan({ start: MON, notBefore: TODAY, goal, availability: { ...startingWeek(profile, [2, 0.25, 0.75, 0.25, 0.75, 0, 2]) }, basis: 'power', masters: false, profile, assessment });
  const sessions = plan.weeks.flatMap((w) => w.sessions);
  const mine = sessions.map((s, i) => ({ ...s.workout, id: s.kind === 'ride' ? s.workout.id : `g${i}` }));
  const planned: PlannedWorkout[] = sessions.map((s, i) => ({ id: `p${i}`, date: s.date, workoutId: mine[i].id, basis: 'power', status: 'planned', planId: 'plan', note: 'Base 1' }));
  return { plan, planned, mine };
}

describe('one projection', () => {
  it('the plan before it is placed, the calendar and Insights give the same fitness on every day, in either family', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
    for (const f of FAMILIES) {
      setFamily(f);
      const { plan, planned, mine } = place(), series = fitnessFromRides(rides), line = projectFitness(series[series.length - 1], planned, mine, plan.goalDate, profile);
      expect(line[0].date).toBe(addDays(TODAY, 1)); expect(line[line.length - 1].date).toBe(plan.goalDate);
      for (const p of line) expect(Math.abs(p.ctl - plan.projection.find((x) => x.date === p.date)!.ctl), `${f} ${p.date}`).toBeLessThanOrEqual(0.35);   // the plan’s own sum counts the Ramp Test as the Library writes it, 5 of load more than its card says for this rider
      const taperStart = plan.weeks.find((w) => w.phase === 'taper')!.start, at = line.find((x) => x.date === taperStart)!;
      const facts = { today: TODAY, rides, wellness: [], series, assessment: assess({ today: TODAY, profile, rides, wellness: [], planned: [] }), curves: [], tests: [], ftpHistory: [], planned: [],
        plan: { goal, start: TODAY, goalDate: plan.goalDate, requiredCtl: plan.requiredCtl, projection: plan.projection.map((x) => ({ ...x, ctl: x.ctl * 0.72 })), taperStart, forecast: line } } as unknown as InsightFacts;
      const said = eventAnswer(facts)!, needed = [...said.supporting, ...said.contra].find((x) => x.id === 'needed')!;
      expect(needed.figure!.value).toBe(`${Math.round(at.ctl)}`); expect(needed.figure!.value).toBe(`${plan.projectedCtl}`);
      expect(needed.text).toContain('when the taper starts');
    }
  });
  it('today’s session still to do is in the line from tomorrow; one already done is not added again', () => {
    const w = LIBRARY.find((x) => x.id === 'in-tempo-60')!, now = { date: TODAY, ctl: 10, atl: 10, tsb: 0 };
    const entry = (status: PlannedWorkout['status']): PlannedWorkout => ({ id: 'a', date: TODAY, workoutId: w.id, basis: 'power', status });
    const [todo] = projectFitness(now, [entry('planned')], [], addDays(TODAY, 1), profile), [done] = projectFitness(now, [entry('completed')], [], addDays(TODAY, 1), profile);
    expect(todo.ctl).toBeGreaterThan(done.ctl + 0.8);
    expect(done.ctl).toBe(carryForward(now, [], addDays(TODAY, 1))[1].ctl);
  });
});

describe('the Ramp Test before an FTP is known (24 Dec 2026)', () => {
  const ramp = LIBRARY.find((x) => x.id === 'lib-ramp')!, now = { date: TODAY, ctl: 10, atl: 10, tsb: 0 };
  const entry: PlannedWorkout = { id: 'a', date: addDays(TODAY, 1), workoutId: ramp.id, basis: 'power', status: 'planned' };
  const nobody = { ...profile, ftp: 0, unsure: { ftp: {} } } as Profile, line = (p: Profile, planned = [entry]) => projectFitness(now, planned, [], addDays(TODAY, 2), p);
  it('adds nothing to projected fitness and fatigue, as its page gives no load; with an FTP it counts', () => {
    expect(shown(ramp, nobody).load).toBeUndefined(); expect(loadUnknownOn(entry.date, [entry], [], nobody)).toBe(true); expect(loadUnknownOn(TODAY, [entry], [], nobody)).toBe(false);
    expect(line(nobody)).toEqual(line(nobody, []));
    expect(loadUnknownOn(entry.date, [entry], [], profile)).toBe(false); expect(line(profile)[0].atl).toBeGreaterThan(line(profile, [])[0].atl + 2);
  });
  it('no other ride is touched by it', () => { for (const w of LIBRARY.filter((x) => x !== ramp)) expect(loadUnknownOn(entry.date, [{ ...entry, workoutId: w.id }], [], nobody), w.name).toBe(false); });
});

describe('the week’s target is the plan’s', () => {
  const ramp = LIBRARY.find((x) => x.id === 'lib-ramp')!, tempo = LIBRARY.find((x) => x.id === 'in-tempo-60')!;
  const ours: PlannedWorkout = { id: 'a', date: addDays(MON, 3), workoutId: tempo.id, basis: 'power', status: 'planned', planId: 'plan', note: 'Base 1' };
  const did = { id: 'x', date: TODAY, startTime: TODAY, name: 'Ramp Test', type: 'Ride', sport: 'ride', seconds: 651, tss: 14 } as Ride;
  const extra: PlannedWorkout = { id: 'b', date: TODAY, workoutId: ramp.id, basis: 'power', status: 'completed', activityId: 'x', matchedByHand: true };
  it('an extra ride adds to what was done, and neither to the load, the hours nor the sessions planned', () => {
    const before = weekSummary(MON, [ours], [], []);
    for (const e of [{ ...extra, extra: true }, extra]) {   // with the mark, and one from before it
      const after = weekSummary(MON, [ours, e], [did], []);
      expect([after.plannedTss, after.plannedMinutes, after.sessionsPlanned]).toEqual([before.plannedTss, before.plannedMinutes, 1]);
      expect([after.doneTss, after.doneMinutes, after.sessionsDone]).toEqual([14, 11, 0]);
      expect(after.byKind.ride.planned).toBe(before.byKind.ride.planned);
      expect(after.days[2].sessions).toHaveLength(1);
    }
  });
  it('a session the rider put on the calendar themselves is planned, and stays so when it is done', () => {
    const own: PlannedWorkout = { ...ours, id: 'c', planId: undefined, note: undefined, date: TODAY };
    expect(weekSummary(MON, [own], [], []).sessionsPlanned).toBe(1);
    expect(weekSummary(MON, [{ ...own, status: 'completed', activityId: 'x' }], [did], []).sessionsPlanned).toBe(1);
  });
  it('a done session’s line is what was done', () => {
    expect(doneWords(extra, did)).toBe(`10:51 · ${metricNames().load} 14 · done, tap for the recording`);
    expect(doneWords({ ...extra, activityId: undefined })).toBe('done, logged by hand');
  });
});

describe('the event on the Calendar', () => {
  const plans = [{ id: 'plan', name: 'Century plan', goal, start: TODAY, goalDate: goal.kind === 'event' ? goal.date : '' } as unknown as ActivePlan];
  it('is on its day, for a plan placed before its week was planned too, and the empty days before it are rest', () => {
    expect(eventOn(plans, '2027-03-18')?.id).toBe('plan'); expect(eventOn(plans, '2027-03-17')).toBeUndefined();
    expect(['2027-03-11', '2027-03-12', '2027-03-17', '2027-03-18', '2027-03-19'].map((d) => restBefore(plans, [{ date: '2027-03-17' }], d))).toEqual([false, true, false, false, false]);
  });
});

describe('the plan form says what will be used', () => {
  it('the distance is in its box, and follows the kind of event until the rider sets their own', () => {
    const g = withType({ ...goal, distanceKm: usualKm('century') }, 'time-trial');
    expect(g).toMatchObject({ eventType: 'time-trial', distanceKm: 40 });
    expect(withType({ ...goal, distanceKm: 120 }, 'climbing')).toMatchObject({ distanceKm: 120 });
    const a = assess({ today: TODAY, profile, rides, wellness: [], planned: [] });
    expect(demand(goal, profile, a)).toEqual(demand({ ...goal, distanceKm: undefined }, profile, a));   // filling it in changes no plan
  });
  it('indoor days and the trainer agree, from the start and after either is changed', () => {
    const week = startingWeek(profile, [2, 1, 1, 1, 1, 0, 2]);
    expect(week.equipment).toContain('trainer'); expect(indoorDays(week)).toEqual([1, 2, 3, 4]);
    expect(indoorDays(withTrainer(week, false))).toEqual([]);
    const outside = startingWeek({ ...profile, hasPower: false }, week.hours);
    expect(outside.equipment).not.toContain('trainer'); expect(indoorDays(outside)).toEqual([]);
    const saved = { ...week, equipment: ['bodyweight' as const] };
    expect(inStep(saved, profile).equipment).toContain('trainer'); expect(indoorDays(inStep(saved, { ...profile, hasPower: false }))).toEqual([]);
  });
});
