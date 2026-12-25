import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/workouts';
import { heartMove, runs, skippedSpans, stepCaption, wasSkipped } from './ridden';
import { buildTimeline, endRamp } from './timeline';
import type { Profile } from '../engine/types';

const profile = { ftp: 250, lthr: 165, maxHr: 185, basis: 'power' } as Profile;
const ramp = LIBRARY.find((w) => w.test === 'ramp')!, ride = LIBRARY.find((w) => w.kind === 'ride' && !w.test)!;
const at = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ p: from + i }));

describe('a part of the workout that was skipped (24 Dec 2026: a skipped warm-up was drawn as if it had been ridden)', () => {
  it('is found from the seconds ridden, and no line crosses it', () => {
    const ss = [...at(0, 20), ...at(300, 400)];
    expect(skippedSpans(ss)).toEqual([{ from: 20, to: 300 }]);
    expect(runs(ss).map((r) => r.length)).toEqual([20, 100]);
    expect(wasSkipped({ start: 0, end: 300 }, skippedSpans(ss))).toBe(true);
    expect(wasSkipped({ start: 300, end: 360 }, skippedSpans(ss))).toBe(false);
  });
  it('a step skipped this moment is skipped at once; an ordinary ride has nothing skipped', () => {
    expect(skippedSpans(at(0, 10), 300)).toEqual([{ from: 10, to: 300 }]);
    expect(skippedSpans(at(0, 600), 600)).toEqual([]);
    expect(runs(at(0, 600))).toHaveLength(1);
  });
});
describe('how a step is counted', () => {
  it('a ramp test has no number of steps until it ends; then it has the steps ridden', () => {
    const tl = buildTimeline(ramp, profile);
    expect(tl.length).toBe(62);
    expect(stepCaption(tl[0], tl)).toBe('Before the ramp');
    expect(stepCaption(tl[3], tl)).toBe('Ramp step 3');
    const ended = endRamp(tl, tl[4].start + 30);
    expect(stepCaption(ended[ended.length - 1], ended)).toBe('Step 6 of 6');
  });
  it('any other workout counts the steps its list shows', () => {
    const tl = buildTimeline(ride, profile);
    expect(stepCaption(tl[0], tl)).toMatch(new RegExp(`^Step 1 of ${tl.length}`));
  });
});
describe('how heart rate has moved', () => {
  const hr = (f: (t: number) => number | undefined, n: number) => Array.from({ length: n }, (_, t) => ({ hr: f(t) }));
  it('is over the whole time it names: a rise with a drop at its end is still a rise', () => {
    // 120 to 180 over nine minutes, then two minutes down to 150.
    const m = heartMove(hr((t) => (t < 540 ? 120 + t / 9 : 180 - (t - 540) / 2), 600))!;
    expect(m.minutes).toBe(10); expect(m.change).toBeGreaterThan(25);
    expect(m.words).toMatch(/^\d+ bpm higher than 10 minutes ago$/);
  });
  it('steady, falling, a first minute, too little, and gaps', () => {
    expect(heartMove(hr(() => 140, 300))!.words).toBe('About the same as 5 minutes ago');
    expect(heartMove(hr((t) => 160 - t / 10, 200))!.words).toMatch(/bpm lower than 3 minutes ago/);
    expect(heartMove(hr((t) => 100 + t, 70))!.words).toBe('55 bpm higher than a minute ago');
    expect(heartMove(hr(() => 140, 30))).toBeUndefined();
    expect(heartMove(hr((t) => (t < 100 ? undefined : 140), 300))).toBeUndefined();
  });
});
