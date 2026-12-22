import { describe, expect, it } from 'vitest';
import type { Profile, Workout } from '../cycling/engine/types';
import { PowerRun, add, effectivePower, noPower, powerOfSeconds, weightedPower } from '../cycling/engine/ridePower';
import { WorkoutRun, toneOf } from './workoutRun';

const band = { low: 230, high: 245, mid: 237.5, text: '230–245 W' };
describe('the workout tile', () => {
  it('is judged in five tones, outside the edge as a share of the target', () => {
    expect(toneOf(238, band)).toBe('inside');
    expect(toneOf(249, band)).toBe('close');      // 4 W over: 1.7%
    expect(toneOf(256, band)).toBe('drifting');   // 11 W over: 4.6%
    expect(toneOf(266, band)).toBe('off');        // 21 W over: 8.8%
    expect(toneOf(275, band)).toBe('wellOff');    // 30 W over: 12.6%
    expect(toneOf(222, band)).toBe('drifting');   // 8 W under: 3.4%
  });
  it('weighs a step by the fourth-power mean of its 30-second average, from its 30th second, as before the shared calculation', () => {
    const steps = [{ kind: 'step', seconds: 120, intensity: 0.5 }, { kind: 'step', seconds: 300, intensity: 1 }];
    const workout = { id: 'w', name: 'Made up', kind: 'ride', family: 'threshold', source: 'mine', bases: ['power'], phases: ['any'], setting: 'any', purpose: '', blocks: steps } as unknown as Workout;
    const profile = { name: 'T', ftp: 240, lthr: 160, maxHr: 180, restingHr: 55, weightKg: 77, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as unknown as Profile;
    const run = new WorkoutRun(workout, profile, 'power'), ride = noPower(), power = new PowerRun();
    const watts = (t: number) => (t <= 120 ? 120 : Math.floor(t / 30) % 2 ? 300 : 150);
    const step: number[] = [];
    run.tick(0, 0, { ...ride });
    for (let t = 1; t <= 300; t++) {
      add(ride, power.second(t, watts(t))!.sums);
      run.tick(t, watts(t), { ...ride });
      const n = run.at(t, watts(t))!;
      if (n.step.index !== 1) continue;
      step.push(watts(t));
      if (n.into < 30) { expect(n.soFarKind).toBe('average'); continue; }
      expect(n.soFarKind).toBe('weighted');
      expect(n.soFar!).toBeCloseTo(weightedPower(powerOfSeconds(step))!, 4);
    }
    // Uneven riding weighs more than its average.
    expect(run.at(300)!.soFar!).toBeGreaterThan(step.reduce((a, b) => a + b, 0) / step.length);
  });
  it('a step held to its target after an easy one shows on target, though by the shared rule the easy riding comes in with it', () => {
    const steps = [{ kind: 'step', seconds: 120, intensity: 0.5 }, { kind: 'step', seconds: 300, intensity: 1 }];
    const workout = { id: 'w', name: 'Made up', kind: 'ride', family: 'threshold', source: 'mine', bases: ['power'], phases: ['any'], setting: 'any', purpose: '', blocks: steps } as unknown as Workout;
    const profile = { name: 'T', ftp: 240, lthr: 160, maxHr: 180, restingHr: 55, weightKg: 77, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as unknown as Profile;
    const run = new WorkoutRun(workout, profile, 'power'), ride = noPower(), power = new PowerRun();
    run.tick(0, 0, { ...ride });
    const carried: Record<number, number[]> = {};
    for (let t = 1; t <= 419; t++) {
      const w = t <= 120 ? 120 : 240;
      add(ride, power.second(t, w)!.sums);
      run.tick(t, w, { ...ride });
      if (t > 155) expect(run.at(t, w)!.tone).toBe('inside');
      if ([180, 240, 300, 419].includes(t)) carried[t - 120] = [weightedPower(run.stepPower(1))!, effectivePower(run.stepPower(1))!].map(Math.round);
    }
    expect(carried[60][0]).toBeLessThan(230);
    expect(carried[60][1]).toBeLessThan(210);
    if (process.env.SAY) console.log('carried in, seconds into the step: [weighted, effective] of 240 W', JSON.stringify(carried));
  });
});
