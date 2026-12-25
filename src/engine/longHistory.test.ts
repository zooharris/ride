import { describe, expect, it } from 'vitest';
import { improved } from './improved';
import { pointsRead } from './pairSlope';
import { repeatGroups } from './compareRides';
import { boardRow, recordLines } from './recordBoard';
import { durability, HARD_LATE, LATE_LENGTHS, lateAt } from './progressMore';
import { CURVE_SECONDS } from './progress';
import { addDays } from './load';
import type { PowerCurve } from '../data/db';
import type { Ride } from './types';

/**
 * Five years of riding, made up (24 Dec 2026, fault 5): "Have I improved?" over all of it stopped the page for the best
 * part of a minute, because it listed and sorted some twenty million pairs. The work is counted here, not only timed: a
 * busy machine is slow at everything.
 */
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const DAYS = 1826, first = '2021-12-27';
const rides: Ride[] = [], curves: PowerCurve[] = [];
for (let d = 0; d < DAYS; d++) {
  if (rnd() > 0.83) continue;
  const date = addDays(first, d), id = `r${d}`, seconds = 2700 + Math.round(rnd() * 9000), avg = 130 + Math.round(rnd() * 80);
  rides.push({ id, date, startTime: `${date}T08:00:00`, name: 'Morning ride', type: rnd() > 0.5 ? 'Ride' : 'VirtualRide', sport: 'ride', seconds, averagePower: avg, normalizedPower: avg + 12, effectivePower: avg + 8, averageHr: 120 + Math.round(rnd() * 30), distanceM: seconds * 8, elevationM: 100 + rnd() * 600, ftpAtRide: 240 } as Ride);
  curves.push({ id, date, w: CURVE_SECONDS.map((s) => (s <= seconds ? Math.round(avg + 500 / Math.sqrt(s)) : 0)),
    steady: Array.from({ length: 8 }, (_, i) => { const w = Math.round(110 + rnd() * 150); return [w, Math.round((92 + 0.3 * w - d * 0.002 + rnd() * 8) * 10) / 10, i * 300, 200]; }),
    late: { v: 2, at: 864, b20: Math.round(150 + rnd() * 80), a20: Math.round(150 + rnd() * 80) } } as PowerCurve);
}
const last = addDays(first, DAYS - 1), mid = addDays(first, DAYS / 2);

describe('the heaviest pages of the Lab on five years of rides', () => {
  it('“Have I improved?” over all of it goes through each steady effort a set number of times, not each pair', () => {
    const points = curves.reduce((n, c) => n + c.steady!.length, 0);
    expect(rides.length).toBeGreaterThan(1450); expect(points).toBeGreaterThan(11_000);
    const t = performance.now(), got = improved(rides, curves, new Map(), mid, last, first), ms = performance.now() - t;
    expect(got.lines.find((l) => l.key === 'cost')!.reading).toBe('up');
    expect(got.lines.find((l) => l.key === 'cost')!.slope!).toBeGreaterThan(0.27);
    expect(pointsRead).toBeGreaterThan(points);
    expect(pointsRead).toBeLessThan(points * 100);      // every pair would be some 2,000 times each point
    expect(ms).toBeLessThan(8000);                      // about 0.3 s on an idle machine; it was 50 s
  });
  it('the rest of them read each ride a few times, not each ride against every other', () => {
    let reads = 0;
    const seen = new Set<Ride>();
    const counted = rides.map((r) => new Proxy(r, { get: (o, k) => { if (k === 'type') { reads++; seen.add(o); } return Reflect.get(o, k); } }));
    repeatGroups(counted, new Map());
    expect(seen.size).toBe(rides.length);
    expect(reads).toBeLessThan(rides.length * 200);     // against every other would be 1,500 each
    const lines = recordLines(rides, curves, (d) => d.slice(0, 7)).map((l) => boardRow(l, mid, last, first));
    expect(lines.length).toBeGreaterThan(10);
  });
});

describe('durability counts what it says it counts (fault 29)', () => {
  const late = (b20: number, a20: number, ftp = 255) => ({ v: 2, at: Math.round(ftp * 3.6), b20, a20 });
  it('an easy ride, whose second half was a little quicker, is not "111% held"', () => {
    expect(lateAt(late(173, 192), 1200)).toEqual([undefined, undefined]);          // 68% of FTP, then 75%
    expect(lateAt(late(240, 215), 1200)).toEqual([240, 215]);
    expect(durability([{ id: 'a', date: '2026-12-20', late: late(173, 192) }], '2026-12-01', '2026-12-31', 1200).rides).toEqual([]);
  });
  it('the mark is a share of the FTP the ride was read with, so it is the same rule for any rider', () => {
    for (const len of LATE_LENGTHS) { const w = Math.ceil(150 * HARD_LATE[len]) + 1, at = 540; expect(lateAt({ v: 2, at, b1: w, a1: w, b5: w, a5: w, b10: w, a10: w, b20: w, a20: w }, len)).toEqual([w, w]); }
  });
});
