import { describe, expect, it } from 'vitest';
import { fromBlocks, toBlocks } from './screens/Builder';
import type { WorkoutStep } from '../engine/types';

/** Opening a ride in the builder and saving it changes nothing about its targets (Build 2, 23 Dec 2026). */
describe('a copy made in the builder keeps its targets', () => {
  const step = (o: Partial<WorkoutStep>): WorkoutStep => ({ kind: 'step', seconds: 300, intensity: 0.5, ...o });
  const again = (s: WorkoutStep) => toBlocks(fromBlocks([s]))[0] as WorkoutStep;
  it('an easy step keeps the effort it is ridden at', () => expect(again(step({ intensityHigh: 0.55, mid: 0.5, noFloor: true }))).toMatchObject({ intensity: 0.5, intensityHigh: 0.55, mid: 0.5, noFloor: true }));
  it('a sprint stays all out, and half percents stay', () => {
    expect(again(step({ seconds: 12, intensity: 1.8, allOut: true }))).toMatchObject({ intensity: 1.8, allOut: true });
    expect(again(step({ intensity: 0.915, intensityHigh: 0.955 }))).toMatchObject({ intensity: 0.915, intensityHigh: 0.955 });
  });
  it('a single number stays a single number', () => expect(again(step({ intensity: 1 })).intensityHigh).toBeUndefined());
  it('a percentage that is changed is what is stored', () => {
    const [r] = fromBlocks([step({ seconds: 12, intensity: 1.8, allOut: true })]);
    const s = toBlocks([{ ...r, pct: 150 } as typeof r])[0] as WorkoutStep;
    expect(s.intensity).toBe(1.5); expect(s.allOut).toBeUndefined();
  });
});
