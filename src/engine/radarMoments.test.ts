import { describe, expect, it } from 'vitest';
import { RADAR, countdown, fuseShare, startMoments, stepMoments, type Moment, type RadarVehicle } from './radarMoments';

/** Feed one picture of the road a second and keep each moment entered. */
function run(frames: RadarVehicle[][], from = 0): Moment[] {
  let st = startMoments();
  const out: Moment[] = [];
  frames.forEach((v, i) => { const r = stepMoments(st, v, from + i * 1000); st = r.state; if (r.entered) out.push(r.entered); });
  return out;
}

describe('the four moments', () => {
  it('a car comes up from far back, closes, passes, and the road clears', () => {
    const car = (eta: number): RadarVehicle[] => [{ id: 1, dist: eta * 10, closing: 10, eta }];
    const frames = [[], car(15), car(12), car(9), car(7), car(4), car(2), car(1), [], [], [], [], []];
    expect(run(frames)).toEqual(['spotted', 'closing', 'passing', 'clear', 'none']);
  });

  it('a car that turns off far back is not said to have passed', () => {
    const frames = [[{ id: 1, dist: 140, eta: 14 }], [{ id: 1, dist: 130, eta: 13 }], [], [], [], []];
    expect(run(frames)).toEqual(['spotted', 'clear', 'none']);
  });

  it('says "Now" two seconds before the car reaches the rider, not when the radar loses it', () => {
    let st = startMoments();
    const at = (eta: number, t: number) => { const r = stepMoments(st, [{ id: 1, dist: eta * 10, closing: 10, eta }], t); st = r.state; return r.entered; };
    expect(at(5, 0)).toBe('closing');
    expect(at(2.4, 2600)).toBeUndefined();
    expect(at(1.9, 3100)).toBe('passing');
    // Once, however long the car is still in view.
    expect(at(0.5, 4500)).toBeUndefined();
    expect(st.moment).toBe('passing');
    expect(stepMoments(st, [], 5100).entered).toBe('clear');
  });

  it('counts 3, 2, 1 to "Now", evenly spaced, with no long wait after it', () => {
    const shown = [5, 4.5, 4, 3.5, 3, 2.5, 2.01, 2, 1].map(countdown);
    expect(shown).toEqual([3, 3, 2, 2, 1, 1, 1, undefined, undefined]);
    expect(RADAR.nowLeadS).toBe(2);
  });

  it('never says "Now" for a car that turns off or drops back before then', () => {
    const frames: RadarVehicle[][] = [[{ id: 1, dist: 40, closing: 10, eta: 4 }], [{ id: 1, dist: 30, closing: 10, eta: 3 }], [], [], [], []];
    expect(run(frames)).toEqual(['closing', 'clear', 'none']);
    expect(run([[{ id: 1, dist: 60, closing: 10, eta: 6 }], [{ id: 1, dist: 70, closing: -2 }], []])).toEqual(['closing', 'spotted', 'clear']);
  });

  it('passing gives way at once to a second car close behind', () => {
    const frames: RadarVehicle[][] = [
      [{ id: 1, dist: 20, eta: 2 }, { id: 2, dist: 50, eta: 5 }],
      [{ id: 2, dist: 40, eta: 4 }],
      [{ id: 2, dist: 30, eta: 3 }],
    ];
    expect(run(frames)).toEqual(['passing', 'closing']);
  });

  it('the pulse of passing holds for its time when nothing else is close', () => {
    let st = startMoments();
    st = stepMoments(st, [{ id: 1, dist: 10, eta: 1 }], 0).state;
    st = stepMoments(st, [], 1000).state;
    expect(st.moment).toBe('passing');
    st = stepMoments(st, [], RADAR.passingMs - 100).state;
    expect(st.moment).toBe('passing');
    st = stepMoments(st, [], RADAR.passingMs + 100).state;
    expect(st.moment).toBe('clear');
  });

  it('places the first car on the fuse, burnt down at "Now"', () => {
    expect(fuseShare(RADAR.nowLeadS)).toBe(0);
    expect(fuseShare(0)).toBe(0);
    expect(fuseShare(RADAR.nowLeadS + RADAR.scaleS / 2)).toBe(0.5);
    expect(fuseShare(99)).toBe(1);
    expect(fuseShare(undefined)).toBe(1);
  });
});
