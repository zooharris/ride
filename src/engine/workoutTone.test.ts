import { describe, expect, it } from 'vitest';
import { toneOf, weighted } from './workoutRun';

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
  it('weighs a step by the fourth-power mean of its 30-second average', () => {
    expect(weighted(Array(29).fill(200))).toBeUndefined();
    expect(weighted(Array(60).fill(200))).toBeCloseTo(200, 5);
    // Uneven riding weighs more than its average.
    const surges = Array.from({ length: 120 }, (_, i) => (Math.floor(i / 30) % 2 ? 300 : 150));
    expect(weighted(surges)!).toBeGreaterThan(225);
  });
});
