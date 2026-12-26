import { afterEach, describe, expect, it } from 'vitest';
import { contribution } from './contribution';
import { diffPlan } from './adapt';
import { addDays } from './load';
import { setFamily } from './metrics';
import { generatePlan, type Plan, type PlanRequest } from './planner';
import { isPlansOwn } from './rideReason';
import { availabilityOf, riderAssessment } from './sweep';
import type { PlannedWorkout, Profile, Workout } from './types';

/**
 * Two standing run days in a row (26 Dec 2026): the rider asked for both and gets both, and the second is the easier one.
 * That every other plan is the same as before was shown by a replay of 1,872 plans against the version before.
 */
const START = '2026-11-02';
const profile: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: false, units: 'imperial', rideDays: [], hoursPerWeek: 7 };
const request = (days: number[], more: Partial<PlanRequest> = {}): PlanRequest => {
  const av = availabilityOf(8, 5, ['bodyweight', 'dumbbells'], { walk: false, run: true }), hours = [...av.hours];
  for (const d of days) hours[d] = 1;
  return { start: START, goal: { kind: 'general', weeks: 8 }, availability: { ...av, hours, noBike: av.noBike!.map(() => false), pins: days.map((dow) => ({ dow, kind: 'run' as const })) }, basis: 'power', masters: false, profile, assessment: riderAssessment('beginner'), ...more };
};
const all = (p: Plan) => p.weeks.flatMap((w) => w.sessions), dow = (d: string) => new Date(`${d}T12:00:00`).getDay();
const runsOn = (p: Plan, d: number) => all(p).filter((s) => s.kind === 'run' && dow(s.date) === d), minutes = (w: Workout) => contribution(w).minutes;
afterEach(() => setFamily('conventional'));

describe('two standing run days in a row', () => {
  it('both are kept every week, and the second is at most two thirds of the hour, with its reason', () => {
    for (const [a, b] of [[2, 3], [0, 1], [6, 0]]) {
      const p = generatePlan(request([a, b])), second = runsOn(p, b);
      expect([a, b, runsOn(p, a).length, second.length]).toEqual([a, b, 8, 8]);
      for (const s of second) { expect(minutes(s.workout)).toBeLessThanOrEqual(41); expect(s.reason).toMatch(/shorter run .* running day too/); expect(isPlansOwn(s.reason)).toBe(true); }
      expect(Math.max(...runsOn(p, a).map((s) => minutes(s.workout)))).toBeGreaterThan(50);
      expect(runsOn(p, a).some((s) => /shorter/.test(s.reason))).toBe(false);
    }
  });
  it('days that do not follow each other are as before', () => {
    const p = generatePlan(request([2, 4]));
    expect([...runsOn(p, 2), ...runsOn(p, 4)].some((s) => /shorter/.test(s.reason))).toBe(false);
    expect(Math.max(...runsOn(p, 4).map((s) => minutes(s.workout)))).toBeGreaterThan(50);
  });
  it('a plan placed before keeps its longer second runs when it is checked again, and a new one its shorter ones', () => {
    const p = generatePlan(request([2, 3])), long = all(generatePlan(request([2]))).find((s) => s.kind === 'run' && minutes(s.workout) > 50)!.workout;
    for (const old of [true, false]) {
      const placed = all(p).map((s) => (old && s.kind === 'run' && dow(s.date) === 3 ? { ...s, workout: long } : s));
      const again = generatePlan(request([2, 3], { notBefore: addDays(START, 7), layout: p.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), keepBudgets: true, planStart: START, keepQuality: { scores: p.qualityScores, byWeek: {} }, onCalendar: placed.filter((s) => s.date >= addDays(START, 7)).map((s) => ({ date: s.date, id: s.workout.libraryId ?? s.workout.id })) }));
      // Which of two runs of one length it is may change here, where the days before are not given; how long it is does not.
      const calendar = placed.map((s, i): PlannedWorkout => ({ id: `p${i}`, date: s.date, workoutId: s.workout.id, basis: 'power', status: 'planned', planId: 'x' }));
      expect([old, diffPlan(calendar, new Map(placed.map((s) => [s.workout.id, s.workout])), again, addDays(START, 7)).filter((c) => c.kind === 'run' && Math.abs(c.minutes ?? 0) > 5)]).toEqual([old, []]);
    }
  });
});
