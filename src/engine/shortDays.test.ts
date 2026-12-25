import { afterEach, describe, expect, it } from 'vitest';
import { generatePlan, type Plan, type PlannedSession, type PlanRequest } from './planner';
import { availabilityOf, EQUIPMENT_SETS, GOAL_KINDS, riderAssessment, type GoalKey } from './sweep';
import { addDays } from './load';
import { contribution } from './contribution';
import { onScale, scaleNow, setFamily, type MetricFamily } from './metrics';
import { doesJob } from './shop';
import { SHORT_DAYS } from '../library/batch3';
import type { Goal } from './goals';
import type { Basis, Profile } from './types';

/**
 * The rides for short days in every rider's plan (24 Dec 2026, approved by the owner). A plan built since may give a
 * 45-minute day one of them, and nothing else in it moves; a plan built before is checked again without them.
 */
const START = '2026-11-02';
const goal = (k: GoalKey): Goal => (k === 'ftp' ? { kind: k, weeks: 10, targetWatts: 270 } : k === 'endurance' ? { kind: k, weeks: 10, targetHours: 4 } : ['vo2max', 'weight', 'general'].includes(k) ? { kind: k, weeks: 10 } as Goal
  : { kind: 'event', date: addDays(START, 75), name: k, eventType: k as never, priority: 'A' });
interface Case { family: MetricFamily; req: PlanRequest }
const cases: Case[] = (['conventional', 'effective'] as const).flatMap((family) => GOAL_KINDS.flatMap((g) => (['power', 'hr'] as Basis[]).map((basis): Case => {
  const out = basis === 'power';
  const av = availabilityOf(8, 6, EQUIPMENT_SETS.bodyweight, { walk: false, run: false });
  av.hours = [1.5, 0.75, 0.75, 0.75, 1, 0.5, 2.5]; av.pins = [{ dow: 5, kind: 'ride' }]; av.outdoor = av.outdoor.map(() => out);
  const profile: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis, masters: false, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 8 };
  return { family, req: { start: START, goal: goal(g), availability: av, basis, masters: false, profile, assessment: riderAssessment('beginner') } };
})));
const build = (c: Case, shortDays: boolean, more: Partial<PlanRequest> = {}): Plan => { setFamily(c.family); return onScale({ ...scaleNow(), shortDays }, () => generatePlan({ ...c.req, ...more })); };
const all = (p: Plan): PlannedSession[] => p.weeks.flatMap((w) => w.sessions);
const id = (s: PlannedSession) => s.workout.libraryId ?? s.workout.id;
afterEach(() => setFamily('conventional'));

describe('the rides for short days', () => {
  it('take the place of a ride on a short day, no further from its time, and nothing else in the plan moves', () => {
    let swaps = 0; const used = new Set<string>();
    for (const c of cases) {
      const a = build(c, false), b = build(c, true), x = all(a), y = all(b);
      expect(x.some((s) => SHORT_DAYS.has(id(s)))).toBe(false);
      expect(a.shortDays).toBeUndefined(); expect(b.shortDays).toBe(true);
      expect(y.map((s) => [s.date, s.kind])).toEqual(x.map((s) => [s.date, s.kind]));
      x.forEach((s, i) => {
        if (id(s) === id(y[i])) { expect([y[i].seconds, y[i].tss, y[i].type]).toEqual([s.seconds, s.tss, s.type]); return; }
        swaps++; used.add(id(y[i]));
        const day = c.req.availability.hours[new Date(s.date + 'T00:00:00').getDay()] * 60, off = (z: PlannedSession) => Math.abs(day - contribution(z.workout).minutes);
        expect(SHORT_DAYS.has(id(y[i])), `${s.workout.name} → ${y[i].workout.name}`).toBe(true);
        expect(off(y[i])).toBeLessThanOrEqual(off(s)); expect(off(y[i])).toBeLessThanOrEqual(10);
        // The same kind of day, or the kind the day asked for where the ride chosen before was of another.
        const easy = ['endurance', 'recovery'];
        if (easy.includes(s.workout.family)) expect(easy).toContain(y[i].workout.family);
        else if (y[i].workout.family !== s.workout.family) expect((['tempo', 'sweetspot', 'threshold'] as const).some((k) => doesJob(y[i].workout, k) && !doesJob(s.workout, k))).toBe(true);
      });
      // Each week as near its budget as before, or within the 5% the planner aims for.
      b.weeks.forEach((w, i) => { expect(w.targetTss).toBe(a.weeks[i].targetTss); expect(w.tss).toBe(w.sessions.reduce((t, s) => t + s.tss, 0));
        expect(Math.abs(w.tss - w.targetTss)).toBeLessThanOrEqual(Math.max(w.targetTss * 0.05, Math.abs(a.weeks[i].tss - w.targetTss)) + 1); });
    }
    expect(swaps).toBeGreaterThan(100);
    expect([...used].sort()).toEqual([...SHORT_DAYS].sort());
  }, 120_000);
});
