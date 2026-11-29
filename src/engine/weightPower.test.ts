import { describe, expect, it } from 'vitest';
import { climbSeconds, wkgSplit } from './weightPower';

describe('which moved watts per kilo', () => {
  it('splits a rise between FTP and weight, and the parts add up', () => {
    const s = wkgSplit(240, 80, 255, 78)!;
    expect(s.change).toBeCloseTo(255 / 78 - 3, 6);
    expect(s.fromFtp + s.fromWeight).toBeCloseTo(s.change, 9);
    expect(s.fromFtp).toBeGreaterThan(s.fromWeight);
    expect(s.fromWeight).toBeGreaterThan(0);
  });
  it('gives it all to FTP when weight did not move, and all to weight when FTP did not', () => {
    expect(wkgSplit(240, 80, 260, 80)!.fromWeight).toBeCloseTo(0, 9);
    expect(wkgSplit(240, 80, 240, 76)!.fromFtp).toBeCloseTo(0, 9);
  });
  it('shows weight gained working against an FTP gained', () => {
    const s = wkgSplit(240, 80, 250, 84)!;
    expect(s.fromFtp).toBeGreaterThan(0);
    expect(s.fromWeight).toBeLessThan(0);
  });
  it('has nothing to say without both figures', () => { expect(wkgSplit(0, 80, 250, 80)).toBeUndefined(); });
});

describe('a climb at a steady power', () => {
  it('is quicker for a lighter rider at the same power, and for more power at the same weight', () => {
    const base = climbSeconds(250, 80, 5, 6)!;
    expect(climbSeconds(250, 76, 5, 6)!).toBeLessThan(base);
    expect(climbSeconds(280, 80, 5, 6)!).toBeLessThan(base);
  });
  it('lands where the physics says: 250 W, 80 kg, 5 km at 6% is about 21 minutes', () => {
    const t = climbSeconds(250, 80, 5, 6)! / 60;
    expect(t).toBeGreaterThan(19.5);
    expect(t).toBeLessThan(22.5);
  });
  it('balances: the power the answer implies is the power given', () => {
    const t = climbSeconds(250, 80, 5, 6)!, v = 5000 / t, m = 89, a = Math.atan(0.06);
    const p = (m * 9.81 * (Math.sin(a) + 0.005 * Math.cos(a)) * v + 0.5 * 1.225 * 0.35 * v ** 3) / 0.97;
    expect(p).toBeCloseTo(250, 3);
  });
});
