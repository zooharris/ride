import { describe, expect, it } from 'vitest';
import { rampSeries, valueAt, whenBreathing, whenReached } from './rampChart';

// A ramp: 100 W for five minutes, then 20 W more each minute; breathing rises gently, then steeply from 200 W.
const N = 900, time = Array.from({ length: N }, (_, i) => i);
const watts = time.map((t) => (t < 300 ? 100 : 100 + 20 * (1 + Math.floor((t - 300) / 60))));
const ve = time.map((t, i) => { const w = watts[i]; return (w < 200 ? 20 + (w - 100) * 0.1 : 30 + (w - 200) * 0.3) + 4 * Math.sin(t * 2.1); });
const hr = time.map((t) => 100 + t / 12);

describe('a ramp test drawn', () => {
  const s = rampSeries({ time, watts, heartrate: hr, ve, br: time.map(() => 25), tv: ve.map((v) => v / 25) });
  it('is read in quarter-minutes, the breathing smoothed to a line', () => {
    expect(s.points.length).toBe(60);
    expect(s.hasBreath).toBe(true); expect(s.hasHr).toBe(true);
    const rough = Math.max(...s.points.slice(1).map((p, k) => Math.abs(p.line! - s.points[k].line!)));
    expect(rough).toBeLessThan(3);
  });
  it('finds when a power, a heart rate and a rate of air were reached', () => {
    const t = whenReached(s.points, 200, 'watts')!;
    expect(t).toBeGreaterThan(520); expect(t).toBeLessThan(560);
    expect(Math.round(valueAt(s.points, t, 'hr')!)).toBeGreaterThan(140);
    const b = whenBreathing(s.points, 30)!;
    expect(b).toBeGreaterThan(480); expect(b).toBeLessThan(600);
    expect(whenBreathing(s.points, 500)).toBeUndefined();
    expect(whenReached(s.points, 900, 'watts')).toBeUndefined();
  });
  it('a recording with no breathing says so', () => {
    expect(rampSeries({ time, watts }).hasBreath).toBe(false);
  });
});
