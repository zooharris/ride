import { describe, expect, it } from 'vitest';
import { withoutSpikes } from './ridePower';
import { CURVE_SECONDS } from './progress';
import { curveRecord, fromOldNumbers, SPIKE_VERSION } from '../ui/powerCurves';
import type { Profile } from './types';

/** Fault 26 (24 Dec 2026): a power meter's wild second set the best 5 seconds and the top of the power curve. */
const time = Array.from({ length: 3600 }, (_, i) => i);
const steady = () => time.map(() => 170);
const five = CURVE_SECONDS.indexOf(5);
const p = { ftp: 255, lthr: 168, maxHr: 185 } as Profile;
const ride = { id: 'a', date: '2026-10-03', ftpAtRide: 255 };

describe('readings no rider made', () => {
  it('one or two seconds alone are left out, and bridged with the reading before', () => {
    const w = steady(); w[2500] = 1900; w[1500] = 1950; w[1501] = 1950;
    const got = withoutSpikes(time, w, 255);
    expect(got.left).toBe(3);
    expect(got.watts[1500]).toBe(170); expect(got.watts[1501]).toBe(170); expect(got.watts[2500]).toBe(170);
    expect(w[2500]).toBe(1900);                       // the recording is not touched
  });
  it('a real sprint stays, however short or strong, and so does a hard second in one', () => {
    const w = steady();
    [400, 900, 1250, 1300, 1200, 800, 300].forEach((v, i) => { w[1000 + i] = v; });
    [0, 0, 700, 1100, 1050, 600, 0].forEach((v, i) => { w[2000 + i] = v; });
    expect(withoutSpikes(time, w, 255).left).toBe(0);
    [900, 1400, 1900, 2100, 2050, 1800, 1500, 900].forEach((v, i) => { w[3000 + i] = v; });      // a track sprinter
    expect(withoutSpikes(time, w).left).toBe(0);
  });
  it('a dropout inside a sprint does not make its seconds stand alone', () => {
    const w = steady(); [600, 1200, 0, 1250, 1300, 1200, 900].forEach((v, i) => { w[1000 + i] = v; });
    expect(withoutSpikes(time, w, 255).left).toBe(0);
  });
  it('a light rider’s wild second is found by their own FTP, and a power nobody makes always', () => {
    const w = time.map(() => 80); w[500] = 750;
    expect(withoutSpikes(time, w, 120).left).toBe(1);
    expect(withoutSpikes(time, w).left).toBe(0);
    for (let i = 600; i < 606; i++) w[i] = 6000;
    expect(withoutSpikes(time, w).left).toBe(6);
  });
  it('a device that writes every few seconds keeps a reading that may stand for a sprint', () => {
    const t = [0, 4, 8, 12, 16], w = [200, 200, 1300, 200, 200];
    expect(withoutSpikes(t, w, 250).left).toBe(0);
  });
  it('sets no best, and does not raise the longer ones', () => {
    const w = steady(); w[2500] = 1900; w[1500] = 1950; w[1501] = 1950;
    const rec = curveRecord(ride, { time, watts: w }, { profile: p, sessionOf: () => undefined });
    expect(rec.w.filter((v) => v > 0).every((v) => v === 170)).toBe(true);
    expect(rec.w[five]).toBe(170);
    expect(rec.spikes).toBe(3); expect(rec.sv).toBe(SPIKE_VERSION);
    expect(rec.late?.b1 ?? 170).toBe(170);
  });
});

/** Fault 43: figures worked out with an FTP for the day that the rider has since corrected. */
describe('a record made with the day’s old FTP', () => {
  const rec = curveRecord(ride, { time, watts: steady() }, { profile: p, sessionOf: () => undefined });
  it('stands while nothing changed, and while only today’s FTP did', () => {
    expect(fromOldNumbers(ride, rec, p)).toBe(false);
    expect(fromOldNumbers(ride, rec, { ...p, ftp: 270 })).toBe(false);
  });
  it('is read again when the FTP of its day or the zones change, also a record from before the FTP was kept with it', () => {
    expect(fromOldNumbers({ ftpAtRide: 242 }, rec, p)).toBe(true);
    expect(fromOldNumbers({ ftpAtRide: 242 }, { ...rec, rf: undefined }, p)).toBe(true);
    expect(fromOldNumbers(ride, { ...rec, rf: undefined }, p)).toBe(false);
  });
});

it('it goes by time, not by the count of readings: a sprint of four seconds from a device that writes every 2 seconds is a sprint (25 Dec 2026)', () => {
  const time = Array.from({ length: 300 }, (_, i) => i * 2), at = (o: Record<number, number>) => time.map((_, i) => o[i] ?? 200);
  expect(withoutSpikes(time, at({ 100: 1200, 101: 1200 }), 255).left).toBe(0);
  const lone = withoutSpikes(time, at({ 100: 2400 }), 255);
  expect([lone.left, lone.watts[100]]).toEqual([2, 200]);
  // At one a second, two such readings are two seconds, and are still left out; and a stop just after one lends it no time.
  const each = Array.from({ length: 300 }, (_, i) => i);
  expect(withoutSpikes(each, each.map((i) => (i === 100 || i === 101 ? 2400 : 200)), 255).left).toBe(2);
});
