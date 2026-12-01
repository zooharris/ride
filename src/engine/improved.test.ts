import { describe, expect, it } from 'vitest';
import type { PowerCurve } from '../data/db';
import { CURVE_SECONDS } from './progress';
import { IMPROVED, costAt, improved, periodBefore } from './improved';
import type { Ride } from './types';

const curve = (id: string, date: string, over: Partial<PowerCurve> = {}): PowerCurve => ({ id, date, w: CURVE_SECONDS.map(() => 0), ...over });
const w = (at: Record<number, number>) => CURVE_SECONDS.map((s) => at[s] ?? 0);
const NOW: [string, string] = ['2026-09-01', '2026-11-30'];

describe('the period before', () => {
  it('is the same number of days, ending the day before', () => {
    expect(periodBefore('2026-09-01', '2026-11-30')).toEqual({ from: '2026-06-02', to: '2026-08-31' });
  });
});

describe('have I improved', () => {
  it('reads not enough to say with nothing to go on, and never guesses', () => {
    const r = improved([], [], new Map(), NOW[0], NOW[1], '2026-01-01');
    expect(r.verdict).toBe('few');
    expect(r.lines.map((l) => l.reading)).toEqual(['few', 'few', 'few', 'few']);
    expect(r.lines.every((l) => l.change === undefined)).toBe(true);
  });

  it('power: the average of the three best at each length, counted only beyond the spread or the meter', () => {
    const before = [216, 215, 214, 212, 210].map((v, i) => curve(`b${i}`, `2026-07-0${i + 1}`, { w: w({ 1200: v, 5: 800 }) }));
    const now = [226, 225, 224, 180].map((v, i) => curve(`n${i}`, `2026-10-0${i + 1}`, { w: w({ 1200: v, 5: 803 }) }));
    const p = improved([], [...before, ...now], new Map(), NOW[0], NOW[1], '2026-01-01').lines[0];
    const twenty = p.lengths!.find((l) => l.seconds === 1200)!, five = p.lengths!.find((l) => l.seconds === 5)!;
    expect(twenty.before).toBeCloseTo(215); expect(twenty.now).toBeCloseTo(225);
    expect(twenty.reading).toBe('up');
    // 3 W in 800 is inside a power meter's accuracy.
    expect(five.reading).toBe('same');
    expect(five.beyond).toBeCloseTo(800 * IMPROVED.floorPower);
    expect(p.reading).toBe('up'); expect(p.at).toBe(1200);
    // A length with fewer than three rides on a side is not judged.
    expect(p.lengths!.find((l) => l.seconds === 3600)!.reading).toBe('few');
  });

  it('cost: heart rate set to one power along a shared slope, lower counted as better', () => {
    // Heart rate = 60 + 0.4 x watts before; four beats lower now. Efforts at different powers in the two periods.
    const mk = (id: string, date: string, watts: number[], off: number) => curve(id, date, { steady: watts.map((x, i) => [x, 60 + 0.4 * x + off + (i % 2 ? 0.6 : -0.6), 600, 300] as [number, number, number, number]) });
    const c = [mk('b', '2026-07-10', [140, 160, 180, 200, 150, 170], 0), mk('n', '2026-10-10', [160, 180, 200, 220, 190, 210], -4)];
    const l = improved([], c, new Map(), NOW[0], NOW[1], '2026-01-01').lines[1];
    expect(l.slope).toBeCloseTo(0.4, 1);
    expect(l.change).toBeCloseTo(-4, 0);
    expect(l.reading).toBe('up');
    expect(costAt(l, 'now', l.at! + 20)! - costAt(l, 'now', l.at!)!).toBeCloseTo(20 * l.slope!);
  });

  it('cost: late efforts are left out, and fewer than five a side is not judged', () => {
    const c = [curve('b', '2026-07-10', { steady: [[180, 130, 600, 300], [180, 131, 6000, 300]] }), curve('n', '2026-10-10', { steady: [[180, 126, 600, 300]] })];
    const l = improved([], c, new Map(), NOW[0], NOW[1], '2026-01-01').lines[1];
    expect(l.nBefore).toBe(1); expect(l.reading).toBe('few'); expect(l.change).toBeUndefined();
  });

  it('lasting: the best 20 minutes after the work as a share of before it', () => {
    const late = (b20: number, a20: number) => ({ v: 1, at: 800, b20, a20 });
    const c = [...[90, 91, 89].map((s, i) => curve(`b${i}`, `2026-07-0${i + 1}`, { late: late(200, 2 * s) })), ...[96, 97, 95].map((s, i) => curve(`n${i}`, `2026-10-0${i + 1}`, { late: late(200, 2 * s) }))];
    const l = improved([], c, new Map(), NOW[0], NOW[1], '2026-01-01').lines[2];
    expect(l.before).toBeCloseTo(90); expect(l.now).toBeCloseTo(96); expect(l.reading).toBe('up');
  });

  it('repeats: needs three things done in both periods', () => {
    const ride = (id: string, date: string, np: number, hr: number): Ride => ({ id, date, sport: 'ride', type: 'VirtualRide', seconds: 3600, movingSeconds: 3600, normalizedPower: np, averagePower: np, averageHr: hr } as Ride);
    const rides = [ride('a1', '2026-07-01', 180, 140), ride('a2', '2026-10-01', 180, 134), ride('b1', '2026-07-05', 200, 150), ride('b2', '2026-10-05', 200, 144)];
    const links = new Map([['a1', 'A'], ['a2', 'A'], ['b1', 'B'], ['b2', 'B']]);
    const two = improved(rides, [], links, NOW[0], NOW[1], '2026-01-01').lines[3];
    expect(two.nNow).toBe(2); expect(two.reading).toBe('few');
    const more = [...rides, ride('c1', '2026-07-09', 160, 130), ride('c2', '2026-10-09', 160, 125)];
    const three = improved(more, [], new Map([...links, ['c1', 'C'], ['c2', 'C']]), NOW[0], NOW[1], '2026-01-01').lines[3];
    expect(three.reading).toBe('up'); expect(three.change).toBeGreaterThan(3);
  });

  it('says nothing when the history does not reach the period before', () => {
    const c = [226, 225, 224].map((v, i) => curve(`n${i}`, `2026-10-0${i + 1}`, { w: w({ 1200: v }) }));
    const r = improved([], c, new Map(), NOW[0], NOW[1], '2026-09-15');
    expect(r.comparable).toBe(false); expect(r.verdict).toBe('few');
  });

  it('a gain on one line and a loss on another is "in part"', () => {
    const late = (b20: number, a20: number) => ({ v: 1, at: 800, b20, a20 });
    const c = [...[215, 215, 215].map((v, i) => curve(`b${i}`, `2026-07-0${i + 1}`, { w: w({ 1200: v }), late: late(200, 192) })), ...[226, 225, 224].map((v, i) => curve(`n${i}`, `2026-10-0${i + 1}`, { w: w({ 1200: v }), late: late(200, 170) }))];
    expect(improved([], c, new Map(), NOW[0], NOW[1], '2026-01-01').verdict).toBe('part');
  });
});
