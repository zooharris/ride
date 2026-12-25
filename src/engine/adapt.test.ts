import { describe, expect, it } from 'vitest';
import { diffPlan, sameSession } from './adapt';
import type { Plan } from './planner';
import type { PlannedWorkout, Workout } from './types';

const ride = (name: string, minutes: number, intensity = 0.65, family = 'endurance'): Workout => ({
  id: name, name, kind: 'ride', family, phases: ['any'], bases: ['power', 'hr'], setting: 'any', purpose: '', source: 'generated',
  blocks: [{ kind: 'step', seconds: minutes * 60, intensity }],
} as unknown as Workout);

describe('the re-check offers only changes that matter', () => {
  it('treats a ride a few minutes longer or shorter as the same session', () => {
    expect(sameSession(ride('Long Endurance 2:23', 143), ride('Long Endurance 2:20', 140))).toBe(true);
    expect(sameSession(ride('Endurance 47', 47), ride('Endurance 46', 46))).toBe(true);
    expect(sameSession(ride('Endurance 1:17', 77), ride('Endurance 1:11', 71))).toBe(true);
  });
  it('offers a real change in length, a different ride, or a different intensity', () => {
    expect(sameSession(ride('Long Endurance 2:23', 143), ride('Long Endurance 3', 180))).toBe(false);
    expect(sameSession(ride('Endurance 1:00', 60), ride('Endurance 1:15', 75))).toBe(false);
    expect(sameSession(ride('Endurance 1:00', 60), ride('Sweet Spot 1:00', 60, 0.9, 'sweetspot'))).toBe(false);
    expect(sameSession(ride('Endurance 1:30', 90, 0.6), ride('Endurance 1:30', 90, 0.6))).toBe(true);
  });
  it('always offers a different strength or mobility session', () => {
    const s = (name: string) => ({ ...ride(name, 40), kind: 'strength', blocks: [], minutes: 40 } as unknown as Workout);
    expect(sameSession(s('Strength A: legs and trunk'), s('Strength B: upper body and posterior chain'))).toBe(false);
  });
});

describe('rides that only change places within a week (25 Dec 2026)', () => {
  const knob = ride('Signal Knob, level 1', 60, 0.9, 'anaerobic'), dran = ride('Dranesville', 60, 0.95, 'vo2max'), tempo = ride('Cedar Lane', 60, 0.85, 'tempo'), easy = ride('Purcellville', 90), spin = ride('Reston', 30, 0.5, 'recovery');
  const TUE = '2027-02-02', THU = '2027-02-04', SAT = '2027-02-06', NEXT = '2027-02-09';
  const check = (on: Array<[string, Workout]>, to: Array<[string, Workout]>, includeEdited = false) => {
    const planned = on.map(([date, w], i): PlannedWorkout => ({ id: `p${i}`, date, workoutId: w.id, basis: 'power', status: 'planned', planId: 'plan' }));
    const sessions = to.map(([date, w]) => ({ date, kind: 'ride', workout: w, reason: '' }));
    const plan = { weeks: ['2027-02-01', '2027-02-08'].map((start, i) => ({ start, sessions: sessions.filter((s) => (s.date < '2027-02-08') === (i === 0)) })) } as unknown as Plan;
    return diffPlan(planned, new Map([knob, dran, tempo, easy, spin].map((w) => [w.id, w])), plan, '2027-01-30', { includeEdited }).map((c) => `${c.date} ${c.before} > ${c.after}`);
  };
  it('two hard rides, or two easy ones, are not offered in each other’s place', () => {
    expect(check([[TUE, knob], [THU, dran]], [[TUE, dran], [THU, knob]])).toEqual([]);
    expect(check([[TUE, spin], [SAT, easy]], [[TUE, easy], [SAT, spin]])).toEqual([]);
  });
  it('nor three in a round, and what else changes is still offered', () => {
    expect(check([[TUE, knob], [THU, dran], [SAT, tempo], [NEXT, tempo]], [[TUE, dran], [THU, tempo], [SAT, knob], [NEXT, dran]])).toEqual([`${NEXT} Cedar Lane > Dranesville`]);
  });
  it('a change that is not a round, a hard day that moves, and rides of two weeks are offered as before', () => {
    expect(check([[TUE, knob], [THU, dran]], [[TUE, dran], [THU, tempo]])).toHaveLength(2);
    expect(check([[TUE, knob], [THU, easy]], [[TUE, easy], [THU, knob]])).toHaveLength(2);
    expect(check([[TUE, knob], [NEXT, dran]], [[TUE, dran], [NEXT, knob]])).toHaveLength(2);
  });
  it('an edit to the plan lists it as before', () => {
    expect(check([[TUE, knob], [THU, dran]], [[TUE, dran], [THU, knob]], true)).toHaveLength(2);
  });
});
