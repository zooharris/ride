import { describe, expect, it } from 'vitest';
import { breathAcross, breathAcrossHr, suggestTops } from './breathAcross';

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

describe('zones as the breathing thresholds would set them', () => {
  it('the thresholds fix the tops of zones 2 and 4; the others keep their place in proportion', () => {
    const s = suggestTops([113, 134, 146, 157], 139, 153)!;
    expect(s.tops).toEqual([117, 139, 146, 153]);
    expect(s.why).toEqual(['scaled', 'vt1', 'same', 'vt2']);
  });
  it('a threshold within 2% of its boundary agrees, and the boundary stays', () => {
    const s = suggestTops([128, 174, 209, 244, 278], 176, 232)!;
    expect(s.agrees).toEqual({ vt1: true, vt2: false });
    expect(s.tops[1]).toBe(174); expect(s.tops[3]).toBe(232); expect(s.tops[4]).toBe(264);
  });
  it('nothing is suggested when the zones would not rise one to the next, or no threshold is placed', () => {
    expect(suggestTops([113, 134, 146, 157], 160, 150)).toBeUndefined();
    expect(suggestTops([113, 134, 146, 157], undefined, undefined)).toBeUndefined();
  });
  it('breathing against heart rate is joined across the rides of the period', () => {
    const r = (date: string) => ({ date, breathAtHr: [{ lo: 120, hi: 125, seconds: 300, ve: 30 }, { lo: 125, hi: 130, seconds: 300, ve: 34 }, { lo: 130, hi: 135, seconds: 100, ve: 40 }] });
    const a = breathAcrossHr([r('2026-10-01'), r('2026-10-08'), r('2025-01-01')], '2026-09-01', '2026-11-30');
    expect(a.rides).toBe(2);
    expect(a.points.map((p) => p.hr)).toEqual([122.5, 127.5]);
  });
});
