import { afterEach, describe, expect, it } from 'vitest';
import { generatePlan, type Plan, type PlannedSession, type PlanRequest } from './planner';
import { availabilityOf, EQUIPMENT_SETS, riderAssessment } from './sweep';
import { addDays } from './load';
import { onScale, setFamily, type MetricFamily } from './metrics';
import { KEEP_HARD_WITHIN } from './shop';
import type { Goal } from './goals';
import type { Profile } from './types';

/**
 * A re-check keeps a hard ride that is nearly as good as the best one, and the week's strength sessions on their days
 * (24 Dec 2026, the owner), and still makes the changes there is a reason for. Fitness here is off the plan's line, where
 * every week is worked out afresh; on the line the calendar's hard rides stayed already.
 */
const START = '2026-11-02', HARD = ['sweetspot', 'tempo', 'threshold', 'vo2max', 'anaerobic'];
interface Rider { family: MetricFamily; goal: Goal; hours: number; days: number; masters: boolean; outdoor: 'weekend' | 'never' }
const request = (r: Rider): PlanRequest => {
  const av = availabilityOf(r.hours, r.days, EQUIPMENT_SETS['dumbbells+bench'], { walk: false, run: false });
  if (r.outdoor === 'never') av.outdoor = av.outdoor.map(() => false);
  const profile: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
  return { start: START, goal: r.goal, availability: av, basis: 'power', masters: r.masters, profile, assessment: riderAssessment(r.masters ? 'masters' : 'beginner') };
};
const run = (r: Rider, more: Partial<PlanRequest> = {}): Plan => { setFamily(r.family); return onScale({ family: r.family, scoring: 'simulated', numbers: 2, shortDays: true }, () => generatePlan({ ...request(r), ...more })); };
const all = (p: Plan) => p.weeks.flatMap((w) => w.sessions), id = (s: PlannedSession) => s.workout.libraryId ?? s.workout.id;
function recheck(r: Rider, plan: Plan, day: number, off: number, hours?: number[]): Plan {
  const t = addDays(START, day), ss = all(plan), a = request(r).assessment, av = request(r).availability, byWeek: Record<string, never[]> = {};
  for (const w of plan.weeks) for (const s of w.sessions) if (s.date >= t && s.kind === 'ride' && HARD.includes(s.workout.family)) (byWeek[w.start] ??= []).push(s.workout.family as never);
  return run(r, { availability: hours ? { ...av, hours } : av, assessment: { ...a, fitness: { ...a.fitness, ctl: a.fitness.ctl + off, atl: a.fitness.atl + off } }, layout: plan.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), notBefore: t, planStart: ss[0].date, keepBudgets: !off,
    keepQuality: { scores: plan.qualityScores, byWeek }, onCalendar: ss.filter((s) => s.date >= t).map((s) => ({ date: s.date, id: id(s) })), recentPicks: ss.filter((s) => s.date < t).map((s) => ({ date: s.date, id: id(s) })), pastSessions: ss.filter((s) => s.date < t) });
}
const on = (p: Plan, date: string, kind: string) => all(p).find((s) => s.date === date && s.kind === kind)?.workout.name;
const TT: Rider = { family: 'conventional', goal: { kind: 'event', date: addDays(START, 14 * 7 + 5), name: 'tt', eventType: 'time-trial', priority: 'A' }, hours: 8, days: 4, masters: true, outdoor: 'weekend' };
const FTP: Rider = { family: 'effective', goal: { kind: 'ftp', weeks: 14, targetWatts: 270 }, hours: 8, days: 4, masters: false, outdoor: 'never' };
afterEach(() => setFamily('conventional'));

describe('a re-check with fitness off the plan\'s line', () => {
  it('keeps a hard ride another of its kind barely beats', () => {
    expect(KEEP_HARD_WITHIN).toBe(4);
    for (const [r, day, date] of [[TT, 18, '2027-01-21'], [FTP, 2, '2027-01-28']] as const) {
      const plan = run(r), again = recheck(r, plan, day, -9);
      expect(HARD).toContain(all(plan).find((s) => s.date === date && s.kind === 'ride')!.workout.family);
      expect(on(again, date, 'ride'), date).toBe(on(plan, date, 'ride'));
    }
  }, 60_000);
  it('still fits every week to the fitness the rider has now, and changes a ride that no longer fits its day', () => {
    for (const r of [TT, FTP]) {
      const plan = run(r), low = recheck(r, plan, 2, -9);
      // Every week is worked out again for the fitness the rider has, and its sessions follow: nearer to what it now asks than the calendar is.
      const weeks = low.weeks.slice(1).map((w) => ({ now: w.tss, was: plan.weeks.find((x) => x.start === w.start)!, want: w.targetTss }));
      expect(weeks.some((w) => w.want !== w.was.targetTss)).toBe(true);
      const miss = (f: (w: (typeof weeks)[number]) => number) => weeks.reduce((t, w) => t + Math.abs(f(w) - w.want), 0);
      expect(miss((w) => w.now)).toBeLessThan(miss((w) => w.was.tss));
      const hours = request(r).availability.hours.map((h) => (h > 1 ? h - 0.5 : h)), less = recheck(r, plan, 2, 0, hours);
      for (const s of all(less)) if (s.kind === 'ride' && s.date >= addDays(START, 2)) expect(s.seconds / 60).toBeLessThanOrEqual(hours[new Date(s.date + 'T00:00:00').getDay()] * 60 + 2);
      expect(all(less).filter((s) => s.kind === 'ride').some((s) => on(plan, s.date, 'ride') !== s.workout.name)).toBe(true);
    }
  }, 60_000);
});
