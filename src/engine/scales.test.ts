import { beforeEach, describe, expect, it } from 'vitest';
import { bestOf, keepRideBests, noteRide, resetRideScale, scaleTop, tidyAbove, tidyUp } from './scales';

const day = 86400000;
describe('instrument scales', () => {
  beforeEach(() => resetRideScale());

  it('rounds up to tidy numbers', () => {
    expect(tidyUp(661, 'pw')).toBe(700);
    expect(tidyUp(1040, 'pw')).toBe(1100);
    expect(tidyUp(183, 'hr')).toBe(190);
    expect(tidyUp(33.2, 'spd')).toBe(35);
    expect(tidyAbove(750, 'pw')).toBe(800);
    expect(tidyAbove(742, 'pw')).toBe(750);
  });

  it('starts from the rider when there is no ride yet', () => {
    // FTP 264: 2.5 x 264 = 660, plus a tenth = 726, rounded up to 750.
    expect(scaleTop('pw', { ftp: 264, maxHr: 182 })).toBe(750);
    // Heart rate: the rider's maximum, plus a tenth, to the next ten.
    expect(scaleTop('hr', { ftp: 264, maxHr: 182 })).toBe(210);
  });

  it('follows the best of recent rides, and forgets old ones', () => {
    const now = Date.now();
    const rides = [{ at: now - 2 * day, pw: 712 }, { at: now - 200 * day, pw: 1100 }];
    expect(bestOf(rides, 'pw', now)).toBe(712);
    expect(scaleTop('pw', { rides, ftp: 264, maxHr: 182 })).toBe(800);
  });

  it('steps up at once past the top, and stays up for the ride', () => {
    const o = { ftp: 200, maxHr: 180 };
    expect(scaleTop('pw', o)).toBe(550);
    noteRide('pw', 980);
    expect(scaleTop('pw', o)).toBe(1000);
    noteRide('pw', 300);
    expect(scaleTop('pw', o)).toBe(1000);
    expect(scaleTop('pw', { ...o, now: 1012 })).toBe(1100);
  });

  it('never ends below a gentle reading: every scale starts at zero, so 40 W shows', () => {
    expect(scaleTop('pw', { ftp: 264, maxHr: 182, now: 40 })).toBeGreaterThan(40);
  });

  it('converts speed into the rider\'s units before rounding', () => {
    const mph = (v: number) => v * 2.236936;
    // 13.4 m/s is 30 mph; a tenth more is 33; tidy is 35.
    expect(scaleTop('spd', { ftp: 264, maxHr: 182, toShown: mph })).toBe(35);
  });

  it('keeps recent rides, newest first', () => {
    const now = Date.now();
    const kept = keepRideBests([{ at: now - 100 * day, pw: 900 }, { at: now - day, pw: 600 }], { at: now, pw: 650 });
    expect(kept.map((r) => r.pw)).toEqual([650, 600]);
  });
});
