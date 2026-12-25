import { afterEach, describe, expect, it } from 'vitest';
import { generatePlan, type Plan, type PlannedSession, type PlanRequest } from './planner';
import { availabilityOf, EQUIPMENT_SETS, riderAssessment } from './sweep';
import { addDays } from './load';
import { onScale, setFamily, type MetricFamily } from './metrics';
import { KEEP_HARD_WITHIN } from './shop';
import { contribution } from './contribution';
import { fastShare } from './stc';
import { libraryById } from '../library/workouts';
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

/** What a ride is counted as, or filed under, can change (24 Dec 2026). That alone is no reason to move a plan already on the calendar. */
describe('on the plan\'s line, the hard rides a week was placed with all stay', () => {
  const rides = (p: Plan) => all(p).filter((s) => s.kind === 'ride');
  /** The plan as if each hard ride of one kind had been another, chosen when rides were counted differently. */
  const placedWith = (plan: Plan, to: string): { plan: Plan; dates: string[] } => {
    const ride = libraryById(to)!, minutes = contribution(ride).minutes, dates: string[] = [];
    const weeks = plan.weeks.map((w) => ({ ...w, sessions: w.sessions.map((s) => {
      if (s.kind !== 'ride' || s.type === 'long' || !HARD.includes(s.workout.family) || Math.abs(s.seconds / 60 - minutes) > 20 || s.seconds / 60 < minutes) return s;
      dates.push(s.date);
      return { ...s, workout: ride, seconds: minutes * 60, tss: Math.round(contribution(ride).tss) };
    }) }));
    return { plan: { ...plan, weeks }, dates };
  };
  it('whatever the ride counts for now: over-unders, on-off sets, and one written for riders with a small STC', () => {
    let looked = 0;
    for (const r of [TT, FTP]) for (const to of ['g-goshen-pass-1', 'b2-tabata', 'c-vo2-10x1', 'c-vo2-30-30']) {
      const { plan, dates } = placedWith(run(r), to), again = recheck(r, plan, 2, 0);
      for (const d of dates.filter((x) => x >= addDays(START, 2))) { looked++; expect(on(again, d, 'ride'), `${d}, ${to}`).toBe(on(plan, d, 'ride')); }
      // And no easy day has become a hard one for it.
      for (const s of rides(plan)) if (s.date >= addDays(START, 2) && !HARD.includes(s.workout.family)) expect(HARD, s.date).not.toContain(rides(again).find((x) => x.date === s.date)?.workout.family);
    }
    expect(looked).toBeGreaterThan(20);
  }, 60_000);
  it('for a rider with a small measured STC, a plan re-checked the next day keeps every hard ride', () => {
    const stc = { joules: 7000, fast: fastShare(0.45, 115, 230) };
    for (const r of [TT, FTP]) {
      const plan = run(r, { stc }), t = addDays(START, 1), ss = all(plan), byWeek: Record<string, never[]> = {};
      for (const w of plan.weeks) for (const s of w.sessions) if (s.date >= t && s.kind === 'ride' && HARD.includes(s.workout.family)) (byWeek[w.start] ??= []).push(s.workout.family as never);
      const again = run(r, { stc, layout: plan.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), notBefore: t, planStart: ss[0].date, keepBudgets: true, keepQuality: { scores: plan.qualityScores, byWeek }, onCalendar: ss.filter((s) => s.date >= t).map((s) => ({ date: s.date, id: id(s) })), pastSessions: ss.filter((s) => s.date < t) });
      const hard = (p: Plan) => rides(p).filter((s) => HARD.includes(s.workout.family) && s.date >= t).map((s) => `${s.date} ${s.workout.name}`);
      expect(hard(plan).length).toBeGreaterThan(10);
      expect(hard(again)).toEqual(hard(plan));
    }
  }, 60_000);
});
