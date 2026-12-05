import { describe, expect, it } from 'vitest';
import { build } from './route';
import { CLIMB, bandOf, climbBands, climbsAt, joinBands, routeClimbs, routeGradeAt, startFree, stepFree, stepSensorGrade, type FreeState } from './climb';

/** A straight route north with heights from a function of metres along. */
const route = (len: number, h: (d: number) => number) => build('test', Array.from({ length: Math.floor(len / 10) + 1 }, (_, i) => ({ lat: 39 + (i * 10) / 111195, lon: -77.7, ele: h(i * 10) })));
/** Heights from stretches: [length, gradient%]. */
const shape = (parts: [number, number][]) => (d: number) => { let h = 100, at = 0; for (const [len, g] of parts) { const run = Math.min(len, Math.max(0, d - at)); h += (run * g) / 100; at += len; } return h; };

describe('which climbs count', () => {
  it('joins a climb split by a short, shallow dip', () => {
    const r = route(4000, shape([[500, 0], [800, 6], [150, -2], [800, 6], [1750, 0]]));
    const cs = routeClimbs(r);
    expect(cs.length).toBe(1);
    expect(cs[0].to - cs[0].from).toBeGreaterThan(1500);
  });
  it('keeps two climbs apart when the dip between is long or deep', () => {
    const r = route(5000, shape([[500, 0], [800, 6], [600, -4], [800, 6], [2300, 0]]));
    expect(routeClimbs(r).length).toBe(2);
  });
  it('sorts climbs by size: all, medium and up, big only', () => {
    const r = route(9000, shape([[500, 0], [400, 5], [1000, 0], [1000, 6], [1000, 0], [3000, 7], [2100, 0]]));
    const cs = routeClimbs(r);
    expect(climbsAt(cs, 'all').length).toBe(3);
    expect(climbsAt(cs, 'medium').length).toBe(2);
    expect(climbsAt(cs, 'big').length).toBe(1);
  });
  it('finds the steepest stretch and where it is', () => {
    const r = route(3000, shape([[500, 0], [600, 5], [200, 11], [600, 5], [1100, 0]]));
    const [c] = routeClimbs(r);
    expect(c.steepest).toBeGreaterThan(9);
    expect(c.steepAt!).toBeGreaterThan(1000);
    expect(c.steepAt!).toBeLessThan(1350);
  });
});

describe('drawing a climb', () => {
  it('draws a few wide bands, none shorter than the least', () => {
    const r = route(3000, shape([[200, 0], [600, 4], [100, 7], [600, 8], [800, 11], [700, 0]]));
    const [c] = routeClimbs(r);
    const bands = climbBands(r, c);
    expect(bands.length).toBeLessThanOrEqual(4);
    for (const b of bands) expect(b.to - b.from).toBeGreaterThanOrEqual(CLIMB.bandMinM - 1);
  });
  it('joins neighbours in the same band', () => {
    const bands = joinBands([{ from: 0, to: 100, grade: 4 }, { from: 100, to: 200, grade: 5 }, { from: 200, to: 300, grade: 7 }, { from: 300, to: 400, grade: 8 }]);
    expect(bands.map((b) => bandOf(b.grade))).toEqual([1, 2]);
  });
  it('reads the gradient where you are from the route', () => {
    const r = route(2000, shape([[1000, 0], [1000, 6]]));
    expect(routeGradeAt(r, 500)!).toBeCloseTo(0, 0);
    expect(routeGradeAt(r, 1500)!).toBeCloseTo(6, 0);
  });
});

describe('a climb with no route', () => {
  const ride = (parts: [number, number][], spd = 5) => {
    const h = shape(parts), total = parts.reduce((a, p) => a + p[0], 0);
    let s: FreeState = startFree(); const done = [];
    for (let t = 0; t * spd <= total; t++) { const r = stepFree(s, { t, dist: t * spd, alt: h(t * spd), power: 250 }); s = r.state; if (r.done) done.push(r.done); }
    return { s, done };
  };
  it('notices a climb, and gives what it took at the top', () => {
    const { done } = ride([[300, 0], [1000, 6], [600, -3]]);
    expect(done.length).toBe(1);
    expect(done[0].gain).toBeGreaterThan(50);
    expect(done[0].grade).toBeCloseTo(6, 0);
    expect(done[0].watts).toBe(250);
  });
  it('does not take a bridge or an overpass for a climb', () => {
    const { done, s } = ride([[300, 0], [60, 6], [60, -6], [600, 0]]);
    expect(done.length).toBe(0);
    expect(s.climb).toBeUndefined();
  });
});

describe('the gradient from the phone', () => {
  it('waits for 40 metres and stays calm over a noisy reading', () => {
    let g = { ring: [] as { d: number; a: number }[] } as ReturnType<typeof stepSensorGrade>;
    for (let i = 0; i < 30; i++) g = stepSensorGrade(g, i * 5, i * 5 * 0.05 + (i % 2 ? 0.6 : -0.6), 5);
    expect(g.grade!).toBeGreaterThan(3.5);
    expect(g.grade!).toBeLessThan(6.5);
  });
});
