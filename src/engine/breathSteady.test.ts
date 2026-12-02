import { describe, expect, it } from 'vitest';
import { breathAtHr, breathAtPower } from './breathOffset';
import { lateAt, lateEfforts } from './progressMore';

// A road ride: power wanders 30 W either side second by second around a level that changes every ten minutes.
const N = 4200, FTP = 240;
const time = Array.from({ length: N }, (_, i) => i);
const level = (i: number) => [130, 150, 170, 190, 150, 210, 130][Math.floor(i / 600)];
const watts = time.map((i) => level(i) + 30 * Math.sin(i * 1.7) + 18 * Math.sin(i * 0.37));
const hr = time.map((i) => 95 + (level(i) - 130) * 0.55 + 1.2 * Math.sin(i / 40));
const ve = time.map((i) => 25 + (level(i) - 130) * 0.3 + Math.sin(i / 9));
const br = time.map(() => 24), tv = ve.map((v) => v / 24);

describe('breathing in steady riding (1 Dec 2026)', () => {
  it('power on the road, never inside one 5% band for 30 seconds, still gives its bands', () => {
    const b = breathAtPower(time, watts, ve, br, tv, hr, FTP);
    expect(b.length).toBeGreaterThanOrEqual(3);
    const at150 = b.find((x) => 150 / FTP >= x.lo && 150 / FTP < x.hi)!;
    expect(at150.seconds).toBeGreaterThan(300);
    expect(at150.ve).toBeGreaterThan(29); expect(at150.ve).toBeLessThan(33);
  });
  it('a surge is not steady: the half-minute after a jump is left out', () => {
    const jump = time.map((i) => (i < 900 ? 120 : 220)), flat = time.map(() => 40);
    const b = breathAtPower(time, jump, flat, br, flat.map((v) => v / 24), hr, FTP);
    const total = b.reduce((t, x) => t + x.seconds, 0);
    expect(total).toBeLessThan(N - 600 - 25);          // the first ten minutes, and the half-minute across the jump
    expect(b.every((x) => x.lo < 0.55 || x.lo >= 0.9)).toBe(true);
  });
  it('against heart rate: 5-beat slices, with no power needed', () => {
    const b = breathAtHr(time, hr, ve, br, tv);
    expect(b.length).toBeGreaterThanOrEqual(3);
    expect(b.every((x) => x.hi - x.lo === 5 && x.seconds >= 120)).toBe(true);
    expect(b[0].ve).toBeLessThan(b[b.length - 1].ve);
    expect(breathAtHr(time, undefined, ve, br, tv)).toEqual([]);
  });
});

describe('late efforts at four lengths', () => {
  it('reads 1, 5, 10 and 20 minutes before and after the late point', () => {
    const t = Array.from({ length: 3 * 3600 }, (_, i) => i), w = t.map((i) => (i < 5400 ? 220 : 200));
    const l = lateEfforts(t, w, 240);
    for (const len of [60, 300, 600, 1200] as const) { const [b, a] = lateAt(l, len); expect(b).toBe(220); expect(a).toBeLessThanOrEqual(220); expect(a).toBeGreaterThanOrEqual(200); }
    expect(l.v).toBe(2);
  });
});
