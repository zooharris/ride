import { describe, expect, it } from 'vitest';
import { THRESHOLDS as T } from './thresholds';
import { chartRange, profileOf } from './routeFacts';
import { bandWords, chartBand, chartColours, distanceMarks, placeAt, readAt, rideLine } from './heightChart';
import type { RideRecord } from './recorder';

const FT = 3.28084, MI = 1609.344;

/** A ride at one sample a second, heading north-east; on an out-and-back it comes home on a road 300 m to the east. */
function ride({ metres = 20000, height = (d: number) => 100 + 0 * d, power = true, hr = true, outBack = false, v = 7 } = {}): Pick<RideRecord, 'samples'> {
  const n = Math.round(metres / v) + 1, half = metres / 2;
  const s = { t: [] as number[], lat: [] as number[], lon: [] as number[], alt: [] as number[], dist: [] as number[], spd: [] as number[], pw: [] as number[], hr: [] as number[], cad: [] as number[], mov: [] as number[] };
  for (let i = 0; i < n; i++) {
    const d = i * v, along = outBack && d > half ? 2 * half - d : d;
    s.t.push(i); s.dist.push(d); s.lat.push(39 + along / 111000); s.lon.push(-77 + (outBack && d > half ? 0.0035 : 0));
    s.alt.push(height(along)); s.spd.push(v); s.pw.push(power ? (d < half ? 150 : 250) : NaN); s.hr.push(hr ? (d < half ? 120 : 140) : NaN); s.cad.push(NaN); s.mov.push(1);
  }
  return { samples: s };
}

describe('the height chart scale (brief 2.3)', () => {
  it('a flat ride gets the least range, 150 ft, so it looks flat', () => {
    const { bottom, top } = chartRange(100, 103, true);
    expect((top - bottom) * FT).toBeCloseTo(150 * (1 + T.chartRoomUnder), 0);
    expect(bottom).toBeLessThan(100); expect(top).toBeGreaterThan(103);
    // Room under the low point, and the line low on the chart.
    expect(((100 - bottom) / (top - bottom))).toBeCloseTo(T.chartRoomUnder / (1 + T.chartRoomUnder), 5);
  });
  it('a metric rider gets the metric equivalent', () => {
    const { bottom, top } = chartRange(100, 103, false);
    expect(top - bottom).toBeCloseTo(T.chartMinRangeM * (1 + T.chartRoomUnder), 5);
  });
  it('a hilly ride fits: 1.15 times its own range, with room under the low point and over the high point', () => {
    const { bottom, top } = chartRange(100, 400, true);
    expect(top - 100).toBeCloseTo(300 * 1.15, 5);
    expect(100 - bottom).toBeCloseTo(300 * 1.15 * T.chartRoomUnder, 5);
    expect(top).toBeGreaterThan(400);
  });
  it('the two rules meet at 150 ft: just over it the ride decides', () => {
    const just = 150 / FT / 1.15;
    const a = chartRange(0, just * 0.99, true), b = chartRange(0, just * 1.1, true);
    expect((a.top - a.bottom) * FT).toBeCloseTo(150 * (1 + T.chartRoomUnder), 3);
    expect(b.top - b.bottom).toBeCloseTo(just * 1.1 * 1.15 * (1 + T.chartRoomUnder), 5);
  });
});

describe('a ride as the chart reads it', () => {
  it('a ride with power and heart rate reads all three', () => {
    const r = ride(), l = rideLine(r)!;
    expect(l.has).toEqual({ spd: true, pw: true, hr: true });
    const x = readAt(r, l, 5000);
    expect(x.spd).toBeCloseTo(7); expect(x.pw).toBe(150); expect(x.hr).toBe(120);
  });
  it('a ride with no power reads speed and heart rate only', () => {
    const r = ride({ power: false }), l = rideLine(r)!, x = readAt(r, l, 5000);
    expect(l.has.pw).toBe(false); expect(x.pw).toBeUndefined(); expect(x.hr).toBe(120);
  });
  it('a ride with no heart rate reads speed and power only', () => {
    const r = ride({ hr: false }), l = rideLine(r)!, x = readAt(r, l, 5000);
    expect(l.has.hr).toBe(false); expect(x.hr).toBeUndefined(); expect(x.pw).toBe(150);
  });
  it('a ride with neither reads speed alone', () => {
    const r = ride({ hr: false, power: false }), x = readAt(r, rideLine(r)!, 5000);
    expect(x).toEqual({ spd: 7, pw: undefined, hr: undefined });
  });
  it('a ride with no heights, or too short, has no chart', () => {
    const r = ride(); r.samples.alt = r.samples.alt.map(() => NaN);
    expect(rideLine(r)).toBeUndefined();
    expect(rideLine(ride({ metres: 100 }))).toBeUndefined();
  });
  it('a flat ride is mostly flat, on a flat-looking scale', () => {
    const l = rideLine(ride({ height: (d) => 100 + 0.5 * Math.sin(d / 500) }))!, p = profileOf(l, true);
    expect(p.words).toBe('Mostly flat');
    expect((p.top - p.bottom) * FT).toBeCloseTo(150 * (1 + T.chartRoomUnder), 0);
    // The line takes only the bottom of the chart.
    expect((p.hi - p.bottom) / (p.top - p.bottom)).toBeLessThan(0.25);
  });
  it('a hilly ride is hilly, its range fitted, and its steep parts in the steep bands', () => {
    const l = rideLine(ride({ metres: 30000, height: (d) => 150 + 120 * Math.sin(d / 1500) }))!, p = profileOf(l, true);
    expect(p.words).toBe('Hilly');
    expect(p.top - p.lo).toBeCloseTo((p.hi - p.lo) * 1.15, 0);
    expect(p.steepest).toBeGreaterThan(6);
    expect(chartBand(p.steepest)).toBeGreaterThanOrEqual(2);
  });
  it('the ride line counts climbing as a route does, once a rise passes two metres', () => {
    const l = rideLine(ride({ metres: 10000, height: (d) => (d < 5000 ? 100 + d / 50 : 200) }))!;
    expect(l.ascent).toBeGreaterThan(90); expect(l.ascent).toBeLessThan(105);
  });
  it('an indoor ride (heights, no positions) still gets its chart, and no map dot', () => {
    const r = ride({ metres: 10000, height: (d) => 100 + d / 100 });
    r.samples.lat = r.samples.lat.map(() => NaN); r.samples.lon = r.samples.lon.map(() => NaN);
    const l = rideLine(r)!;
    expect(l).toBeDefined();
    expect(l.length).toBeGreaterThan(9900);
    expect(l.ascent).toBeGreaterThan(90);
    expect(placeAt(l, 5000)).toBeUndefined();
    expect(readAt(r, l, 2500).pw).toBe(150);
  });
  it('a ride whose GPS drops out keeps every point on the chart, with a dot only where it had a position', () => {
    const r = ride({ metres: 10000 });
    for (let i = 0; i < r.samples.t.length; i++) if (r.samples.dist[i] > 4000 && r.samples.dist[i] < 6000) { r.samples.lat[i] = NaN; r.samples.lon[i] = NaN; }
    const l = rideLine(r)!;
    expect(l.length).toBeGreaterThan(9900);
    expect(placeAt(l, 5000)).toBeUndefined();
    expect(placeAt(l, 2000)![0]).toBeCloseTo(39 + 2000 / 111000, 4);
  });
  it('a dropout reads nothing, never 0; a real 0 W while coasting still reads 0 W', () => {
    const r = ride({ metres: 10000 });
    for (let i = 0; i < r.samples.t.length; i++) {
      const d = r.samples.dist[i];
      // Around 3 km: power, heart rate and speed all drop out. Around 7 km: the rider coasts, 0 W recorded.
      if (d > 2900 && d < 3100) { r.samples.pw[i] = NaN; r.samples.hr[i] = NaN; r.samples.spd[i] = NaN; }
      if (d > 6900 && d < 7100) r.samples.pw[i] = 0;
    }
    const l = rideLine(r)!;
    expect(readAt(r, l, 3000)).toEqual({ spd: undefined, pw: undefined, hr: undefined });
    const coast = readAt(r, l, 7000);
    expect(coast.pw).toBe(0); expect(coast.spd).toBeCloseTo(7); expect(coast.hr).toBe(140);
  });
  it('on an out-and-back, a point is found on the right leg', () => {
    const r = ride({ metres: 20000, outBack: true }), l = rideLine(r)!;
    const out = placeAt(l, 5000)!, back = placeAt(l, 15000)!;
    // Both are 5 km from the start along the road, at the same latitude, on the two roads.
    expect(out[0]).toBeCloseTo(back[0], 3);
    expect(out[1]).toBeCloseTo(-77, 6); expect(back[1]).toBeCloseTo(-77 + 0.0035, 6);
    expect(readAt(r, l, 5000).pw).toBe(150); expect(readAt(r, l, 15000).pw).toBe(250);
  });
});

describe('distance marks and colors', () => {
  it('a short ride (under 2 miles) is marked in tenths or fifths of a mile, at most five steps', () => {
    const m = distanceMarks(1.6 * MI, true);
    expect(m[0]).toBe(0); expect(m.length - 1).toBeLessThanOrEqual(T.routeChartTicksMax); expect(m[1]).toBeLessThanOrEqual(0.5);
    expect(m[m.length - 1]).toBeLessThanOrEqual(1.6);
  });
  it('a long ride (over 60 miles) is marked in round steps', () => {
    const m = distanceMarks(72 * MI, true);
    expect(m).toEqual([0, 20, 40, 60]);
    expect(distanceMarks(110000, false)).toEqual([0, 50, 100]);
  });
  it('a 17-mile ride is marked every 5 miles', () => {
    expect(distanceMarks(17.2 * MI, true)).toEqual([0, 5, 10, 15]);
  });
  it('four bands, level and downhill in the lowest, and their words', () => {
    expect([-8, 0, 2.9, 3, 6, 9, 15].map(chartBand)).toEqual([0, 0, 0, 1, 2, 3, 3]);
    expect([0, 1, 2, 3].map(bandWords)).toEqual(['under 3%', '3–6%', '6–9%', '9%+']);
    for (const t of ['night', 'day', 'black', 'red']) expect(chartColours(t)).toHaveLength(4);
  });
});
