import { describe, expect, it } from 'vitest';
import { lapShare, withAverages } from './laps';

/** 24 Dec 2026: every lap of a ride from the player showed no power, no heart rate and "0%". */
const time = Array.from({ length: 600 }, (_, t) => t);
const laps = [{ start: 0, end: 300 }, { start: 300, end: 599 }];
describe('a lap’s averages, from the recording', () => {
  it('power and heart rate of each lap, when the lap came without them', () => {
    const got = withAverages(laps, { time, watts: time.map((t) => (t < 300 ? 100 : 250)), heartrate: time.map((t) => (t < 300 ? 120 : 160)) });
    expect(got.map((l) => Math.round(l.avgWatts!))).toEqual([100, 250]);
    expect(got.map((l) => Math.round(l.avgHr!))).toEqual([120, 160]);
  });
  it('heart rate alone, with no power recorded; missing readings are not counted as nothing', () => {
    const got = withAverages(laps, { time, heartrate: time.map((t) => (t % 2 ? NaN : 140)) });
    expect(got[0].avgWatts).toBeUndefined(); expect(got[0].avgHr).toBe(140);
  });
  it('a lap with no reading in it stays without one, and has no share', () => {
    const got = withAverages(laps, { time, heartrate: time.map((t) => (t < 300 ? NaN : 150)) });
    expect(got[0].avgHr).toBeUndefined(); expect(got[1].avgHr).toBe(150);
    expect(lapShare(got[0].avgHr, 160)).toBeUndefined();
    expect(lapShare(got[1].avgHr, 0)).toBeUndefined();
    expect(lapShare(120, 160)).toBe(0.75);
  });
  it('an average that came with the lap is kept; stopped time is left out', () => {
    expect(withAverages([{ start: 0, end: 300, avgWatts: 111, avgHr: 99 }], { time, watts: time.map(() => 200), heartrate: time.map(() => 150) })[0]).toMatchObject({ avgWatts: 111, avgHr: 99 });
    const t2 = [...time.slice(0, 200), ...time.slice(200).map((t) => t + 100)];
    const got = withAverages([{ start: 0, end: 399 }], { time: t2, watts: t2.map(() => 200), heartrate: t2.map(() => 150), pauses: [[200, 300]] });
    expect(Math.round(got[0].avgWatts!)).toBe(200); expect(got[0].avgHr).toBe(150);
  });
});
