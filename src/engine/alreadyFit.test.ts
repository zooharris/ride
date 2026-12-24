import { describe, expect, it } from 'vitest';
import type { Goal } from './goals';
import { alreadyThere, generatePlan } from './planner';
import { availabilityOf, EQUIPMENT_SETS, riderAssessment } from './sweep';
import type { Profile } from './types';

/** "Fitness needs to rise from 53 toward 29" (23 Dec 2026): the plan's reasons when fitness is already what the goal needs. */
const profile: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
const START = '2026-11-02';
const goal: Goal = { kind: 'event', name: 'E', eventType: 'century', priority: 'A', date: '2027-01-23' };
function planAt(ctl: number, hours: number) {
  const a = riderAssessment('masters');
  return generatePlan({ start: START, goal, availability: availabilityOf(hours, 5, EQUIPMENT_SETS['dumbbells+bench'], { walk: false, run: false }), basis: 'power', masters: true, profile,
    assessment: { ...a, fitness: { ...a.fitness, ctl, atl: ctl } } });
}
const said = (p: ReturnType<typeof planAt>) => p.decisions.find((d) => /itness/.test(d) && d.includes(`${p.requiredCtl}`))!;

describe('a plan for a goal the rider is already fit enough for', () => {
  it('below what the event needs, says what it needs and where the plan takes it', () => {
    const p = planAt(30, 10);
    expect(p.requiredCtl).toBeGreaterThan(30);
    expect(said(p)).toContain(`Your fitness is 30 today, and the goal needs about ${p.requiredCtl}.`);
    expect(said(p)).toContain(`expected to take it to about ${p.projectedCtl} at the start of the taper`);
    expect(p.advice).toContain('fitness is expected to reach about');
  });
  it('above it, says so, and what the plan does with it, by the plan’s own line', () => {
    const need = planAt(30, 10).requiredCtl, seen = new Set<string>();
    for (const over of [1, 5, 15, 30, 50]) for (const hours of [5, 8, 12, 16]) {
      const p = planAt(need + over, hours), s = said(p), by = p.projectedCtl - (need + over);
      expect(s).toContain(`Your fitness is ${need + over}, already above the ${need} that the event needs`);
      const does = by < -2 ? 'expected to ease to about' : by <= 2 ? 'close to where it is: about' : 'expected to be about';
      expect(s).toContain(`${does} ${p.projectedCtl} at the start of the taper`); seen.add(does);
      expect(p.advice).toContain(`Your fitness is ${need + over}, already above the ${need} or so that the goal needs`);
      expect(`${p.decisions.join(' ')} ${p.advice}`).not.toMatch(/needs to rise|should reach|more weeks/);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
  it('exactly at it is not called above it', () => {
    const need = planAt(30, 10).requiredCtl;
    expect(said(planAt(need, 16))).toContain(`already at the ${need} that the event needs`);
    expect(alreadyThere('on-track', need, need, need)).toContain('already at');
    expect(alreadyThere('on-track', need - 1, need, need)).toBeUndefined();
    expect(alreadyThere('no-target', 50, 50, 0)).toBeUndefined();
  });
});
