import { describe, expect, it } from 'vitest';
import { build } from './route';
import { gradeAt, isLoop, profileOf, usualPace } from './routeFacts';

const line = (n: number, rise: (i: number) => number, back = false) => {
  const pts = Array.from({ length: n }, (_, i) => ({ lat: 39 + i * 0.0009, lon: -77, ele: rise(i) }));
  return back ? [...pts, ...pts.slice(0, -1).reverse()] : pts;
};

describe('a route page', () => {
  it('usual pace is the middle of recent rides of some length', () => {
    const r = (start: number, dist: number, movSecs: number) => ({ start, summary: { dist, movSecs } as never });
    expect(usualPace([r(1, 20000, 3600), r(2, 30000, 3600), r(3, 25000, 3600), r(4, 1000, 100)])).toBeCloseTo(25000 / 3600);
    expect(usualPace([])).toBeUndefined();
  });
  it('knows a loop from a ride somewhere', () => {
    expect(isLoop(build('a', line(40, () => 100, true), []))).toBe(true);
    expect(isLoop(build('b', line(40, () => 100), []))).toBe(false);
  });
  it('keeps a gentle route looking gentle and says so', () => {
    const r = build('g', line(100, (i) => 100 + 10 * Math.sin(i / 10)), []);
    const p = profileOf(r, false);
    expect(p.top - p.bottom).toBeGreaterThanOrEqual(45);
    expect(p.bottom).toBeLessThanOrEqual(p.lo); expect(p.top).toBeGreaterThanOrEqual(p.hi);
    expect(p.words).toBe('Mostly flat');
  });
  it('a steep road is hilly, and its grade is read', () => {
    const r = build('h', line(60, (i) => 100 + i * 8), []);
    expect(profileOf(r, true).words).toBe('Hilly');
    expect(gradeAt(r, r.length / 2)).toBeGreaterThan(6);
  });
});
