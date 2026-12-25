import { describe, expect, it } from 'vitest';
import { medianSlope, type Pt } from './pairSlope';

let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const cloud = (n: number): Pt[] => Array.from({ length: n }, () => { const x = Math.round(100 + rnd() * 200); return { x, y: Math.round((90 + 0.25 * x + (rnd() - 0.5) * 20) * 10) / 10 }; });
/** The plain way: every pair listed and sorted. */
const plain = (sets: Pt[][], apart: number) => {
  const all: number[] = [];
  for (const ps of sets) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const d = ps[j].x - ps[i].x; if (Math.abs(d) >= apart) all.push((ps[j].y - ps[i].y) / d); }
  all.sort((a, b) => a - b); const m = all.length >> 1;
  return { n: all.length, slope: all.length ? (all.length % 2 ? all[m] : (all[m - 1] + all[m]) / 2) : undefined };
};

describe('the middle slope between every two points', () => {
  it('is what listing and sorting every pair gives', () => {
    for (const [a, b] of [[0, 0], [1, 1], [2, 0], [3, 2], [5, 9], [40, 61], [150, 90], [333, 410]]) {
      const sets = [cloud(a), cloud(b)], got = medianSlope(sets, 10), want = plain(sets, 10);
      expect(got.n).toBe(want.n);
      if (want.slope == null) expect(got.slope).toBeUndefined(); else expect(got.slope).toBeCloseTo(want.slope, 8);
    }
  });
  it('is right when every pair has one slope', () => { expect(medianSlope([[0, 20, 40, 60].map((x) => ({ x, y: x / 2 }))], 10)).toEqual({ n: 6, slope: 0.5 }); });
});
