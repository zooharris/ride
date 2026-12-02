import { describe, expect, it } from 'vitest';
import { placeWords, zoneEfforts, type SteadyEffort } from './zoneEffort';
import { steadyStretches, steadyTrace, STEADY_TRACE } from './rideDetail';

// A heart that climbs to its level over about a minute.
const trace = (from: number, to: number) => Array.from({ length: STEADY_TRACE.seconds / STEADY_TRACE.step }, (_, i) => Math.round(to - (to - from) * Math.exp(-((i + 0.5) * STEADY_TRACE.step) / 45)));
const effort = (watts: number, hr: number, at = 600): SteadyEffort => ({ watts, hr, at, len: 600, trace: trace(hr - 20, hr) });
const powerTops = [140, 190, 230, 255, 300], hrTops = [122, 140, 152, 166], ftp = 255;

describe('the average steady effort in each power zone', () => {
  it('sorts efforts into zones up to threshold, and leaves riding above it and late in a ride out', () => {
    const all = [...Array.from({ length: 6 }, () => effort(130, 117)), ...Array.from({ length: 6 }, () => effort(170, 128)), effort(280, 172), ...Array.from({ length: 6 }, () => effort(170, 150, 6000))];
    const z = zoneEfforts(all, powerTops, hrTops, ftp);
    expect(z.map((x) => x.zone)).toEqual([1, 2, 3, 4]);
    expect(z.map((x) => x.efforts.length)).toEqual([6, 6, 0, 0]);
    expect(z[1].settles).toBe(128);
  });
  it('reads a zone as a match, close or off by how far the heart settles outside the heart zone of the same number', () => {
    const six = (w: number, hr: number) => Array.from({ length: 6 }, () => effort(w, hr));
    const z = zoneEfforts([...six(130, 117), ...six(170, 128), ...six(210, 134), ...six(245, 149)], powerTops, hrTops, ftp);
    expect(z.map((x) => x.reading)).toEqual(['match', 'match', 'off', 'close']);
    expect(z[2].outside).toBe(-6); expect(z[2].hrZone).toBe(2);
    expect(z[3].outside).toBe(-3);
  });
  it('judges a zone on what there is, marked tentative; only a zone with nothing is left unread', () => {
    const z = zoneEfforts([effort(170, 128), effort(175, 129)], powerTops, hrTops, ftp);
    expect(z[1].reading).not.toBe('few'); expect(z[1].sure).toBe('tentative'); expect(z[1].settles).toBe(128.5); expect(z[1].watts).toBe(172.5);
    expect(z[0].reading).toBe('few'); expect(z[0].sure).toBeUndefined();
  });
  it('averages the climb, and says how long the heart took to settle', () => {
    const z = zoneEfforts(Array.from({ length: 8 }, (_, i) => effort(170, 126 + i)), powerTops, hrTops, ftp)[1];
    expect(z.curve.length).toBe(24);
    expect(z.curve[0].hr).toBeLessThan(z.curve[23].hr - 10);
    expect(z.curve[23].low).toBeLessThan(z.curve[23].high);
    expect(z.settleSeconds).toBeGreaterThan(60); expect(z.settleSeconds).toBeLessThan(240);
  });
  it('says which third of the power zone the efforts sat in', () => {
    const z = zoneEfforts(Array.from({ length: 6 }, () => effort(180, 130)), powerTops, hrTops, ftp);
    expect(placeWords(z[1])).toBe('in the upper third of this power zone');
    expect(placeWords(z[0])).toBe('');
  });
});

describe("one stretch's heart rate from its start", () => {
  it('is averaged in steps and stops where the stretch does', () => {
    const hr = Array.from({ length: 1000 }, (_, i) => (i < 100 ? 0 : 120 + Math.floor((i - 100) / 20)));
    const t = steadyTrace(hr, 100, 300);
    expect(t.length).toBe(15); expect(t[0]).toBe(120); expect(t[14]).toBe(134);
    expect(steadyTrace(hr, 0, 300)[0]).toBe(0);   // no heart rate there
  });
});

describe('a steady effort is power that stays in one power zone', () => {
  const zones = { tops: [140, 190, 230, 255], edge: 0.03 * 255 };
  // Road riding: power that rolls 12% either side of 165 W, which the 5% rule never accepts.
  const road = Array.from({ length: 1200 }, (_, i) => 165 + 20 * Math.sin(i / 40) + 8 * Math.sin(i / 7));
  const hr = road.map(() => 130);
  it('accepts rolling power that stays inside the zone, where the 5% rule finds nothing', () => {
    expect(steadyStretches(road, hr)).toEqual([]);
    const st = steadyStretches(road, hr, zones);
    expect(st.length).toBe(1);
    expect(st[0][0]).toBeGreaterThan(155); expect(st[0][0]).toBeLessThan(175);
    expect(st[0][3]).toBeGreaterThan(1000);
  });
  it('lets a short lapse pass, and ends at a long one', () => {
    const w = road.map((v, i) => (i >= 500 && i < 506 ? 320 : v));          // a 6-second kick
    expect(steadyStretches(w, hr, zones).length).toBe(1);
    const w2 = road.map((v, i) => (i >= 500 && i < 620 ? 300 : v));         // two minutes hard
    const st = steadyStretches(w2, hr, zones);
    expect(st.length).toBe(2);
    expect(st[0][2] + st[0][3]).toBeLessThan(520);
  });
  it('still wants four minutes, and pedaling', () => {
    expect(steadyStretches(road.slice(0, 200), hr.slice(0, 200), zones)).toEqual([]);
    expect(steadyStretches(road.map(() => 20), hr, zones)).toEqual([]);
  });
});
