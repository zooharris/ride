import { describe, expect, it } from 'vitest';
import { breathAcross } from './breathAcross';

const band = (lo: number, ve: number, hr: number) => ({ lo, hi: lo + 0.05, seconds: 600, ve, hr });
const ride = (date: string) => ({ date, ftpAtBuild: 200, breathAtPower: [band(0.5, 20, 100), band(0.6, 24, 110), band(0.7, 30, 120), band(0.8, 38, 130), band(0.9, 50, 142), band(1.0, 66, 152)] });

describe('breathing across power', () => {
  it('joins the rides in the period and places each threshold where the air line reaches it', () => {
    const r = breathAcross([ride('2026-10-01'), ride('2026-10-08'), ride('2025-01-01')], 200, '2026-09-01', '2026-11-30', { vt1Ve: 34, vt2Ve: 58 });
    expect(r.rides).toBe(2);
    expect(r.points.map((p) => p.watts)).toEqual([105, 125, 145, 165, 185, 205]);
    const [v1, v2] = r.marks;
    expect(v1.watts).toBe(155); expect(v1.hr).toBe(125);   // halfway from 30 to 38 L/min, 145 to 165 W
    expect(v2.watts).toBe(195); expect(v2.hr).toBe(147);
  });
  it('a threshold the line never reaches has no place', () => {
    const r = breathAcross([ride('2026-10-01')], 200, '2026-09-01', '2026-11-30', { vt1Ve: 34, vt2Ve: 90 });
    expect(r.marks[1]).toEqual({ which: 'vt2', ve: 90 });
  });
  it('nothing without rides or an FTP', () => {
    expect(breathAcross([], 200, '2026-09-01', '2026-11-30', {}).points).toEqual([]);
    expect(breathAcross([ride('2026-10-01')], 0, '2026-09-01', '2026-11-30', {}).points).toEqual([]);
  });
});
