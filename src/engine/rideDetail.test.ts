import { describe, expect, it } from 'vitest';
import { BIN_N, CAD0, CAD_N, CAD_STEP, PW_STEP, rideDetail, sumBins, sumCp } from './rideDetail';

const t = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('a ride read second by second', () => {
  it('counts the seconds at every 10 watts', () => {
    const d = rideDetail(t(100), [...Array(60).fill(205), ...Array(40).fill(1200)], undefined, undefined, 250);
    expect(d.bins![20]).toBe(60);
    expect(d.bins![BIN_N - 1]).toBe(40);
    expect(d.bins!.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it('leaves a pause out, and fills short gaps between readings', () => {
    const d = rideDetail([0, 1, 2, 5, 600, 601], [100, 100, 100, 100, 100, 100], undefined, undefined, 250);
    expect(d.bins![10]).toBe(1 + 1 + 3 + 1 + 1 + 1);
  });
  it('pairs cadence with power, only while pedaling', () => {
    const d = rideDetail(t(30), Array(30).fill(210), undefined, [...Array(20).fill(91), ...Array(10).fill(0)], 250);
    const cell = Math.floor(210 / PW_STEP) * CAD_N + Math.floor((91 - CAD0) / CAD_STEP);
    expect(d.cp).toEqual([[cell, 20]]);
    expect(sumCp([d.cp, d.cp])[cell]).toBe(40);
  });
  it('says nothing about cadence or power when the ride has neither', () => {
    const d = rideDetail(t(30), undefined, Array(30).fill(140), undefined, 250);
    expect(d.bins).toBeUndefined();
    expect(d.cp).toBeUndefined();
    expect(d.hrc![0]).toBe(140);
  });
  it('reads how far heart rate falls in the minute after a hard effort, once for each effort', () => {
    const w = [...Array(200).fill(120), ...Array(180).fill(260), ...Array(200).fill(100), ...Array(180).fill(260), ...Array(200).fill(100)];
    const hr = [...Array(200).fill(120), ...Array(180).fill(170), ...Array(60).fill(0).map((_, i) => 170 - i * 0.5), ...Array(140).fill(140),
      ...Array(180).fill(172), ...Array(60).fill(0).map((_, i) => 172 - i * 0.4), ...Array(140).fill(148)];
    const d = rideDetail(t(w.length), w, hr, undefined, 250);
    expect(d.hrDrop!.n).toBe(2);
    expect(d.hrDrop!.drop).toBeGreaterThanOrEqual(24);
    expect(d.hrDrop!.drop).toBeLessThanOrEqual(30);
  });
  it('reads no drop from a steady ride', () => {
    expect(rideDetail(t(3600), Array(3600).fill(180), Array(3600).fill(135), undefined, 250).hrDrop).toBeUndefined();
  });
  it('adds rides up', () => {
    expect(sumBins([[1, 2], undefined, [3]]).slice(0, 2)).toEqual([4, 2]);
  });
});

import { PH_HR_N, PH_PW_N, hrAtPower, sumPh, zoneMatrix } from './rideDetail';

describe('power against heart rate, and the longest stretch in a zone (28 Nov 2026)', () => {
  const time = Array.from({ length: 1200 }, (_, i) => i);
  // Ten minutes at 150 W and 130 bpm, then ten at 250 W and 160 bpm.
  const watts = time.map((t) => (t < 600 ? 150 : 250)), hr = time.map((t) => (t < 600 ? 130 : 160));
  const d = rideDetail(time, watts, hr, undefined, 250, [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]);
  it('pairs every second of power with its heart rate', () => {
    const grid = sumPh([d.ph]);
    expect(grid.length).toBe(PH_PW_N * PH_HR_N);
    expect(grid.reduce((a, b) => a + b, 0)).toBe(1200);
    expect(Math.round(hrAtPower(grid, 140, 160)!)).toBe(133);   // the middle of the 130 to 135 step
    expect(hrAtPower(grid, 400, 500)).toBeUndefined();
  });
  it('sorts the pairs into power zones against heart-rate zones', () => {
    const m = zoneMatrix(sumPh([d.ph]), [138, 188, 225, 263, 300, 375], [110, 135, 150, 165]);
    expect(m[1][1]).toBe(600);   // 150 W in power zone 2, 130 bpm in heart-rate zone 2
    expect(m[3][3]).toBe(600);   // 250 W in power zone 4, 160 bpm in heart-rate zone 4
  });
  it('finds the longest unbroken stretch in each zone, on power averaged over 30 seconds', () => {
    expect(d.zrun![1]).toBeGreaterThan(560);
    expect(d.zrun![3]).toBeGreaterThan(560);
    expect(d.zrun![0]).toBe(0);
    expect(d.zt).toEqual([0.55, 0.75, 0.9, 1.05, 1.2, 1.5]);
  });
});
