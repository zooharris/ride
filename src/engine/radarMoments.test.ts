import { describe, expect, it } from 'vitest';
import { RADAR, fuseShare, startMoments, stepMoments, type Moment, type RadarVehicle } from './radarMoments';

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

  it('passing interrupts, and a second car close behind takes over at once', () => {
    const frames: RadarVehicle[][] = [
      [{ id: 1, dist: 20, eta: 2 }, { id: 2, dist: 50, eta: 5 }],
      [{ id: 2, dist: 40, eta: 4 }],
      [{ id: 2, dist: 30, eta: 3 }],
    ];
    expect(run(frames)).toEqual(['closing', 'passing', 'closing']);
  });

  it('the pulse of passing holds for its time when nothing else is close', () => {
    let st = startMoments();
    st = stepMoments(st, [{ id: 1, dist: 10, eta: 1 }], 0).state;
    st = stepMoments(st, [], 1000).state;
    expect(st.moment).toBe('passing');
    st = stepMoments(st, [], 1000 + RADAR.passingMs - 100).state;
    expect(st.moment).toBe('passing');
    st = stepMoments(st, [], 1000 + RADAR.passingMs + 100).state;
    expect(st.moment).toBe('clear');
  });

  it('places the first car on the fuse', () => {
    expect(fuseShare(0)).toBe(0);
    expect(fuseShare(RADAR.scaleS / 2)).toBe(0.5);
    expect(fuseShare(99)).toBe(1);
    expect(fuseShare(undefined)).toBe(1);
  });
});
