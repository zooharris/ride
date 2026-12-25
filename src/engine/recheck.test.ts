import { hm } from './assessment';
import { describe, expect, it } from 'vitest';
import { changeKeys, diffPlan, splitByHorizon, summarize, type Change, type WeekReview } from './adapt';
import { HOLD_QUALITY, generatePlan, qualityMoved, type Plan, type PlanRequest, type PlannedSession, type QualityScores } from './planner';
import { LIBRARY } from '../library/workouts';
import { generateMobility } from './sessions';
import { assess } from './assessment';
import { addDays } from './load';

import type { PlannedWorkout, Profile, Ride, Wellness, Workout } from './types';

const T = '2026-10-19';   // a Monday
const lib = (id: string) => LIBRARY.find((w) => w.id === id)!;
const LONG = lib('trail-long-180');          // Purcellville
const TEMPO = lib('in-tempo-60');            // Floris
const mob = { ...generateMobility({ focus: 'after-long-ride', minutes: 12, reason: 'r' }), id: 'mob-1' };

function planOf(sessions: Array<{ date: string; w: Workout }>): Plan {
  const ps: PlannedSession[] = sessions.map(({ date, w }) => ({ date, kind: w.kind, type: 'long', workout: w, seconds: 3600, tss: 50, reason: 'r' }));
  return { weeks: [{ index: 1, start: T, phase: 'base', label: 'Base 1', targetTss: 400, tss: 400, hours: 6, sessions: ps, note: '' }], demand: {} as Plan['demand'], projection: [], goalDate: addDays(T, 60), requiredCtl: 0, projectedCtl: 0, formOnDay: 0, longestPlanned: 3 * 3600, verdict: 'no-target', advice: '', decisions: [], limiters: ['threshold'], qualityScores: { threshold: 0, vo2max: 0, anaerobic: 0, limiterVo2: 0, limiterTopEnd: 0 } };
}
const cal = (entries: Array<{ id: string; date: string; w: Workout }>): { planned: PlannedWorkout[]; workouts: Map<string, Workout> } => ({
  planned: entries.map((e) => ({ id: e.id, date: e.date, workoutId: e.w.id, basis: 'power' as const, status: 'planned' as const, planId: 'plan' })),
  workouts: new Map(entries.map((e) => [e.w.id, e.w])),
});
const SAT = addDays(T, 5), SUN = addDays(T, 6);

describe('Batch 6 C1: a move is one row', () => {
  it('the long ride from Saturday to Sunday, with its mobility, is one change that accepts every slot', () => {
    const { planned, workouts } = cal([{ id: 'a', date: SAT, w: LONG }, { id: 'b', date: SAT, w: mob }]);
    const changes = diffPlan(planned, workouts, planOf([{ date: SUN, w: LONG }, { date: SUN, w: mob }]), T);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ note: 'moved', date: SUN, movedFrom: SAT, kind: 'ride', after: 'Purcellville' });
    expect(changeKeys(changes[0]).sort()).toEqual([`${SAT}|mobility`, `${SAT}|ride`, `${SUN}|mobility`, `${SUN}|ride`].sort());
  });

  it('a removal with nothing arriving elsewhere stays a removal; a different session elsewhere is not a move', () => {
    const { planned, workouts } = cal([{ id: 'a', date: SAT, w: LONG }]);
    expect(diffPlan(planned, workouts, planOf([]), T)).toMatchObject([{ note: 'removed', date: SAT }]);
    const other = diffPlan(planned, workouts, planOf([{ date: SUN, w: TEMPO }]), T);
    expect(other.map((c) => c.note).sort()).toEqual(['added', 'removed']);
  });

  it('the summary says of the changes shown only what they add up to, and nothing where there are none', () => {
    const review: WeekReview = { from: T, to: T, planned: 0, completed: 0, missed: 0, lines: [] }, base = { review, fitnessNow: 50, fitnessPlanned: 47, required: 0, tapers: false };
    const { planned, workouts } = cal([{ id: 'a', date: SAT, w: LONG }, { id: 'b', date: SUN, w: TEMPO }]);
    const [moved] = diffPlan(planned, workouts, planOf([{ date: addDays(T, 4), w: LONG }, { date: SUN, w: TEMPO }]), T);
    expect(summarize({ ...base, changes: [moved], longest: [10800, 10800] })).toEqual(['Your fitness is 3 points above what the plan expected by today.', `${LONG.name} moves from Saturday to Friday.`]);
    const two = diffPlan(planned, workouts, planOf([{ date: SAT, w: TEMPO }]), T), said = summarize({ ...base, changes: two, longest: [10800, 3600] }).join(' ');
    expect(two).toHaveLength(2);
    expect(two.every((c) => c.minutes! < 0)).toBe(true);
    const less = -two.reduce((t, c) => t + c.minutes!, 0);
    expect(said).toContain(`Together, the plan’s 2 changes give ${hm(less * 60)} less training, and `); expect(said).toMatch(/\d+ less training load\./);
    expect(said).toContain('The longest ride ahead goes from 3h to 1h.');
    expect(said).not.toMatch(/sooner|edge up|re-sized/);
    const none = summarize({ ...base, changes: [] }).join(' ');
    expect(none).not.toMatch(/No changes|still fits|change/);
  });
});

describe('every recommended change says why, in full sentences (24 Dec 2026)', () => {
  const { planned, workouts } = cal([{ id: 'a', date: SAT, w: LONG }, { id: 'b', date: SUN, w: TEMPO }]);
  const all = (plan: Plan, opts = {}) => diffPlan(planned, workouts, plan, T, opts);
  it('added, taken away, replaced and moved', () => {
    const fri = addDays(T, 4), cases = [...all(planOf([{ date: SAT, w: LONG }, { date: SUN, w: TEMPO }, { date: fri, w: TEMPO }])), ...all(planOf([{ date: SAT, w: LONG }])), ...all(planOf([{ date: SAT, w: TEMPO }, { date: SUN, w: TEMPO }])), ...all(planOf([{ date: fri, w: LONG }, { date: SUN, w: TEMPO }]))];
    expect(cases.map((c) => c.note)).toEqual(['added', 'removed', 'changed', 'moved']);
    for (const c of cases) expect(c.why, c.note).toMatch(/^[A-Z].*\.( r)?$/);
    expect(cases[1].why).toBe('The plan no longer needs this ride, and keeps the day free for rest.');
    expect(cases[2].why).toMatch(/^It is 1[12]\d minutes shorter than the ride it replaces\./);
    expect(cases[3].why).toMatch(/^The plan now keeps Saturday free for rest, and this fits better on Friday\./);
  });
  it('fitness off the plan’s line is given as the reason only where the change goes that way', () => {
    const shorter = planOf([{ date: SAT, w: TEMPO }, { date: SUN, w: TEMPO }]);
    expect(all(shorter, { offLine: -1 })[0].why).toMatch(/^Your fitness is below what the plan expected by now/);
    expect(all(shorter, { offLine: 1 })[0].why).not.toMatch(/fitness/);
  });
  it('a plan that ends short says what would change that, and points nowhere', () => {
    const review: WeekReview = { from: T, to: T, planned: 0, completed: 0, missed: 0, lines: [] };
    const at = (projected: number) => summarize({ review, changes: [], fitnessNow: 50, projected, required: 60, tapers: true, fix: 'FIX.' }).join(' '), said = at(52.4);
    expect(said).toBe('If you do every session on your calendar, your fitness is expected to be about 52 at the start of the taper, and the goal needs about 60. FIX.');
    expect(at(60)).not.toContain('FIX');
    expect(said).not.toMatch(/plan page/);
  });
});

describe('Batch 6 C2: two weeks on Today, later changes only with a cause', () => {
  const quiet: WeekReview = { from: T, to: T, planned: 3, completed: 3, missed: 0, lines: [], unplannedTss: 0 };
  const near: Change = { date: addDays(T, 3), kind: 'ride', note: 'changed' };
  const far: Change = { date: addDays(T, 40), kind: 'ride', note: 'changed' };
  it('without a cause the far change waits', () => {
    expect(splitByHorizon([near, far], quiet, 50, 50, T)).toEqual({ now: [near], later: [far] });
  });
  it('fitness off the line, a missed session, or a big unplanned one brings it forward', () => {
    expect(splitByHorizon([near, far], quiet, 46, 50, T).later).toEqual([]);
    expect(splitByHorizon([near, far], { ...quiet, missed: 1 }, 50, 50, T).later).toEqual([]);
    expect(splitByHorizon([near, far], { ...quiet, unplannedTss: 150 }, 50, 50, T).later).toEqual([]);
    expect(splitByHorizon([near, far], { ...quiet, unplannedTss: 60 }, 50, 50, T).later).toEqual([far]);
  });
});

describe('Batch 6 C3: the quality type holds unless the evidence moves', () => {
  const s: QualityScores = { threshold: 1.0, vo2max: 0.4, anaerobic: 0.2, limiterVo2: 0, limiterTopEnd: 0 };
  it('holds at 0.14, flips at 0.15', () => {
    expect(HOLD_QUALITY).toBe(0.15);
    expect(qualityMoved(s, { ...s, threshold: 1.14 })).toBe(false);
    expect(qualityMoved(s, { ...s, threshold: 1.15 })).toBe(true);
    expect(qualityMoved(s, { ...s, limiterVo2: 1 })).toBe(true);   // a new limiter is a real cause
  });

  // A steady rider and a century: build weeks carry threshold or sweet spot.
  const profile: Profile = { name: 'T', ftp: 210, lthr: 154, maxHr: 180, restingHr: 50, weightKg: 90, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
  const rides: Ride[] = [], wellness: Wellness[] = [];
  for (let i = 84; i >= 1; i--) {
    const d = addDays(T, -i), dw = new Date(d + 'T00:00:00').getDay();
    const r = (h: number, IF: number): Ride => ({ id: d + h, date: d, startTime: d, name: 'r', type: 'Ride', sport: 'ride', seconds: h * 3600, tss: Math.round(h * 3600 * IF * IF / 36), normalizedPower: IF * 210, averageHr: 130, intensityFactor: IF });
    if (dw === 6) rides.push(r(1.75, 0.82)); if (dw === 0) rides.push(r(2.75, 0.68)); if (dw === 3) rides.push(r(1.25, 0.72));
    wellness.push({ date: d, hrv: 50, restingHr: 50, sleepSeconds: 7 * 3600 });
  }
  const req: PlanRequest = { start: T, goal: { kind: 'event', date: '2027-02-06', name: 'C', eventType: 'century', distanceKm: 161, climbingM: 900, priority: 'A' }, availability: { hours: [4, 0, 1.5, 1, 1.5, 0, 4], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight'], pins: [] }, basis: 'power', masters: true, profile, assessment: assess({ today: T, profile, rides, wellness, planned: [] }) };

  it('a re-check keeps the calendar’s quality type for a week when the scores have not moved, and not when they have', () => {
    const base = generatePlan(req);
    const wk = base.weeks.find((w) => w.phase === 'build')!;
    const was = wk.sessions.filter((x) => x.kind === 'ride').map((x) => x.workout.family).filter((f) => ['sweetspot', 'threshold', 'tempo', 'vo2max'].includes(f));
    // A quality type the week doesn't have, so a held one can only come from the calendar (chosen, not assumed: the
    // Library's rides shape which types a week gets).
    const other = (['threshold', 'sweetspot', 'tempo', 'vo2max'] as const).find((f) => !was.includes(f))!;
    expect(was.length).toBeGreaterThan(0);
    expect(was[0]).not.toBe(other);
    expect(was).not.toContain(other);   // so a held 'other' can only come from the calendar
    const held = generatePlan({ ...req, keepQuality: { scores: base.qualityScores, byWeek: { [wk.start]: [other as never] } } });
    expect(held.weeks.find((w) => w.start === wk.start)!.sessions.some((x) => x.workout.family === other)).toBe(true);
    const moved = generatePlan({ ...req, keepQuality: { scores: { ...base.qualityScores, threshold: base.qualityScores.threshold + 0.5 }, byWeek: { [wk.start]: [other as never] } } });
    expect(moved.weeks.find((w) => w.start === wk.start)!.sessions.filter((x) => x.kind === 'ride').map((x) => x.workout.family)).toContain(was[0]);
  });
});

describe('the Ramp Test on a re-check (24 Dec 2026)', () => {
  const profile: Profile = { name: 'T', ftp: 0, lthr: 0, maxHr: 0, restingHr: 0, weightKg: 70, basis: 'hr', masters: false, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 6, hasPower: true, hasHr: true, unsure: { ftp: {}, lthr: {} } };
  const req: PlanRequest = { start: T, notBefore: T, goal: { kind: 'general', weeks: 8 }, availability: { hours: [2, 0, 1, 0, 1, 0, 2], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight', 'trainer'], pins: [] }, basis: 'hr', masters: false, profile, assessment: { ...assess({ today: T, profile, rides: [], wellness: [], planned: [] }), asOf: T } };
  const plan = generatePlan(req), placed = plan.weeks.flatMap((w) => w.sessions);
  const again = (on: string, done: boolean, p: Profile = profile) => {
    const byWeek: Record<string, never[]> = {};
    for (const w of plan.weeks) for (const x of w.sessions) if (x.date >= on && ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].includes(x.type)) (byWeek[w.start] ??= []).push(x.type as never);
    return generatePlan({ ...req, profile: p, notBefore: on, planStart: placed[0].date, layout: plan.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), keepBudgets: true, keepQuality: { scores: plan.qualityScores, byWeek },
      onCalendar: placed.filter((x) => x.date >= on).map((x) => ({ date: x.date, id: x.workout.id })), pastSessions: placed.filter((x) => x.date < on).map((x) => ({ ...x, ...(done ? {} : { missed: true }) })) }).weeks.flatMap((w) => w.sessions);
  };
  const tests = (ss: PlannedSession[]) => ss.filter((x) => x.workout.family === 'test').map((x) => x.date);
  it('still to come, it stays on its day; done, it is not placed again; missed, it is offered on the next riding day', () => {
    const on = tests(placed)[0];
    expect(on).toBe(addDays(T, 1));
    expect(tests(again(T, true))).toEqual([on]);
    expect(tests(again(addDays(on, 1), true))).toEqual([]);
    expect(tests(again(addDays(on, 1), false))).toEqual([addDays(T, 3)]);
    expect(tests(again(addDays(on, 1), false, { ...profile, ftp: 200, unsure: { lthr: {} } }))).toEqual([]);   // found another way: no test
  });
  it('a plan placed before this, with no test on it, keeps its sessions', () => {
    const old = generatePlan({ ...req, profile: { ...profile, ftp: 200, unsure: undefined, lthr: 160 } });
    const ss = old.weeks.flatMap((w) => w.sessions), byWeek: Record<string, never[]> = {};
    for (const w of old.weeks) for (const x of w.sessions) if (['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].includes(x.type)) (byWeek[w.start] ??= []).push(x.type as never);
    const now = generatePlan({ ...req, planStart: ss[0].date, layout: old.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), keepBudgets: true, keepQuality: { scores: old.qualityScores, byWeek }, onCalendar: ss.map((x) => ({ date: x.date, id: x.workout.id })), pastSessions: [] });
    expect(now.weeks.flatMap((w) => w.sessions).filter((x) => x.kind === 'ride').map((x) => `${x.date} ${x.workout.id}`)).toEqual(ss.filter((x) => x.kind === 'ride').map((x) => `${x.date} ${x.workout.id}`));
  });
});
