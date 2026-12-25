import { describe, expect, it } from 'vitest';
import { readyMadeSessions } from '../library/sessions';
import { STRENGTH_SESSIONS } from '../library/strengthSessions';
import { redose } from '../library/strengthSessions';
import { chosen, toggled } from './PlanForm';
import { weekShape } from './screens/Plan';

describe('the plan form (25 Dec 2026)', () => {
  it('fault 23: the days add up to the hours given in setup', () => {
    for (let h = 2; h <= 20; h += 0.25) {
      const week = weekShape(h);
      expect(week.reduce((a, b) => a + b, 0), `${h} h`).toBe(h);
      expect(week.every((d) => d >= 0 && d % 0.25 === 0)).toBe(true); expect(week[5]).toBe(0);
    }
    expect(weekShape(9)).toEqual([3, 0.5, 1, 0.5, 1, 0, 3]);
  });
  it('fault 51: "Bodyweight only" is chosen while nothing to lift with is, and pressing it clears what is', () => {
    expect(chosen(['bodyweight', 'trainer'], 'bodyweight')).toBe(true);
    expect(chosen(['bodyweight', 'dumbbells'], 'bodyweight')).toBe(false);
    expect(toggled(['bodyweight', 'dumbbells', 'bench', 'trainer'], 'bodyweight')).toEqual(['bodyweight', 'trainer']);
    expect(toggled(['bodyweight'], 'bench')).toEqual(['bodyweight', 'bench']);
    expect(toggled(['dumbbells'], 'dumbbells')).toEqual(['bodyweight']);   // a plan saved without it has it again
  });
});

it('fault 21: a session that needs no equipment asks for none, at any level', () => {
  const bare = new Set(STRENGTH_SESSIONS.filter((d) => !d.needs.length).map((d) => `lib-sq-${d.id}`));
  const sessions = readyMadeSessions(['bodyweight']).filter((w) => bare.has(w.id));
  expect(sessions.length).toBeGreaterThan(30);
  for (const s of sessions) for (const dose of ['foundation', 'build', 'maintain', 'light'] as const) {
    const w = redose(s, dose, () => 20);
    for (const e of w.exercises!) expect(`${e.cue} ${e.load ?? ''}`, `${w.name}, ${e.name}`).not.toMatch(/\bbench\b|dumbbell|barbell|kettlebell|Build weights|weight(s)? go up|Add weight/i);
    expect(w.physiology).not.toMatch(/^Heavy, low-rep/);
  }
});

it('fault 12: a plan moved to other dates has them in the name the app gave it, and a name the rider typed stays', async () => {
  const { datedPlanName, redatedName } = await import('./planService');
  const goal = { kind: 'event' as const, date: '2027-03-20', name: 'Club Century', eventType: 'century' as const, priority: 'A' as const };
  const name = datedPlanName(goal, '2026-12-26', '2027-03-20');
  expect(name).toBe('Club Century, Dec 26 to Mar 20');
  expect(redatedName({ name, goal, goalDate: '2027-03-20' }, { ...goal, date: '2027-04-03' }, '2027-04-03')).toBe('Club Century, Dec 26 to Apr 3');
  expect(redatedName({ name, goal, goalDate: '2027-03-20' }, goal, '2027-03-20')).toBeUndefined();
  expect(redatedName({ name: 'My spring', goal, goalDate: '2027-03-20' }, goal, '2027-04-03')).toBeUndefined();
});
