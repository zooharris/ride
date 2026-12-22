import { describe, expect, it } from 'vitest';
import type { Profile, Workout } from '../cycling/engine/types';
import { powerOfSeconds, weightedPower } from '../cycling/engine/ridePower';
import type { MetricFamily } from './figures';
import { THRESHOLDS } from './thresholds';
import { WorkoutRun, toneOf, type WorkoutNow } from './workoutRun';

const band = { low: 230, high: 245, mid: 237.5, text: '230–245 W' };
describe('the workout tile', () => {
  it('is judged in five tones, outside the edge as a share of the target', () => {
    expect(toneOf(238, band)).toBe('inside');
    expect(toneOf(249, band)).toBe('close');      // 4 W over: 1.7%
    expect(toneOf(256, band)).toBe('drifting');   // 11 W over: 4.6%
    expect(toneOf(266, band)).toBe('off');        // 21 W over: 8.8%
    expect(toneOf(275, band)).toBe('wellOff');    // 30 W over: 12.6%
    expect(toneOf(222, band)).toBe('drifting');   // 8 W under: 3.4%
  });
  const steps = [{ kind: 'step', seconds: 120, intensity: 0.5 }, { kind: 'step', seconds: 300, intensity: 1 }];
  const workout = { id: 'w', name: 'Made up', kind: 'ride', family: 'threshold', source: 'mine', bases: ['power'], phases: ['any'], setting: 'any', purpose: '', blocks: steps } as unknown as Workout;
  const profile = { name: 'T', ftp: 240, lthr: 160, maxHr: 180, restingHr: 55, weightKg: 77, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as unknown as Profile;
  /** Ride the two steps, telling the workout each second as the hub does; `see` is asked after each second of the second step. */
  function follow(family: MetricFamily, watts: (t: number) => number, see: (n: WorkoutNow, into: number) => void, o: { asleep?: [number, number]; upTo?: number } = {}) {
    const run = new WorkoutRun(workout, profile, 'power'), s = { t: [] as number[], pw: [] as number[], mov: [] as number[] };
    run.family = family;
    run.tick(0, 0, s);
    for (let t = 1; t <= (o.upTo ?? 419); t++) {
      s.t.push(t); s.pw.push(watts(t)); s.mov.push(1);
      if (o.asleep && t > o.asleep[0] && t < o.asleep[1]) continue;
      run.tick(t, watts(t), s);
      if (t > 120) see(run.at(t, watts(t))!, t - 120);
    }
    return run;
  }
  const uneven = (t: number) => (t <= 120 ? 120 : Math.floor(t / 30) % 2 ? 300 : 150);
  const secondsOf = (watts: (t: number) => number, into: number) => Array.from({ length: into }, (_, i) => watts(121 + i));

  it('under conventional metrics, weighs a step by the fourth-power mean of its 30-second average, from its 30th second, as before', () => {
    follow('conventional', uneven, (n, into) => {
      if (into < 30) { expect(n.soFarKind).toBe('average'); return; }
      expect(n.soFarKind).toBe('weighted');
      expect(n.soFar!).toBeCloseTo(weightedPower(powerOfSeconds(secondsOf(uneven, into)))!, 6);
    });
  });
  it('under Antogo\'s metrics, the step\'s plain average for 30 seconds, then its own Effective Power with the delay started at that average', () => {
    follow('effective', uneven, (n, into) => {
      const xs = secondsOf(uneven, into), mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
      expect(n.soFarKind).toBe(into < 30 ? 'average' : 'effective');
      if (into < 30) { expect(n.soFar!).toBeCloseTo(mean(xs), 6); return; }
      // Worked out here by hand: from the first 30 seconds' average, each second closes 1 − e^(−1/60) of the gap.
      let delayed = mean(xs.slice(0, 30)), squares = 0;
      for (const w of xs) { delayed += (w - delayed) * (1 - Math.exp(-1 / 60)); squares += delayed ** 2; }
      expect(n.soFar!).toBeCloseTo(Math.sqrt(squares / xs.length), 6);
    });
  });
  it('a rider holding exactly 240 W after easy riding is on target from the first second, and stays there', () => {
    const asked: number[] = [];
    follow('effective', (t) => (t <= 120 ? 120 : 240), (n, into) => { expect(n.soFar!).toBeCloseTo(240, 6); expect(n.tone).toBe('inside'); asked.push(into); });
    expect(asked).toHaveLength(299);
    follow('conventional', (t) => (t <= 120 ? 120 : 240), (n, into) => { if (into >= 30) expect(n.tone).toBe('inside'); });
  });
  it('a rider who takes 4 seconds to come up to the target reads on it or just under; with the delay from the first reading they would not', () => {
    const climbs = (t: number) => (t <= 120 ? 120 : Math.min(240, 120 + 30 * (t - 120)));
    const read = () => { const out: Record<number, [number, string]> = {}; follow('effective', climbs, (n, into) => { if ([29, 31, 60, 180, 299].includes(into)) out[into] = [Math.round(n.soFar!), n.tone!]; }); return out; };
    const ruled = THRESHOLDS.stepDelayStartS;
    expect(ruled).toBe(30);
    const now = read();
    expect(now[31][0]).toBe(233); expect(now[180][0]).toBe(237);
    for (const k of [31, 60, 180, 299]) expect(['inside', 'close']).toContain(now[k][1]);
    // No jump where the average gives way to Effective Power.
    expect(Math.abs(now[31][0] - now[29][0])).toBeLessThanOrEqual(2);
    // The evidence for the ruling: the rule as first given, the delay from the first reading. The rider has held the target exactly since the 4th second.
    try {
      (THRESHOLDS as { stepDelayStartS: number }).stepDelayStartS = 1;
      const first = read();
      expect(first[31]).toEqual([168, 'wellOff']); expect(first[180]).toEqual([212, 'off']);
    } finally { (THRESHOLDS as { stepDelayStartS: number }).stepDelayStartS = ruled; }
  });
  it('a phone asleep across the end of a step puts each second in the step it was ridden in', () => {
    const whole: number[] = [], slept: number[] = [];
    follow('effective', uneven, (n, into) => { if (into >= 100) whole.push(n.soFar!); });
    follow('effective', uneven, (n, into) => { if (into >= 100) slept.push(n.soFar!); }, { asleep: [80, 200] });
    expect(slept).toEqual(whole);
  });
});
