import { describe, expect, it } from 'vitest';
import { FAMILIES, FIXED, fixedNumbers, inFamily, metricNames, midSentence, onScale, plannedLoad, rideWattsWord, scaleNow } from './metrics';
import { effectivePower, loadOf, powerOfSeconds, weightedPower } from './ridePower';
import { flattenSteps, plannedPower, stepIntensity, workoutStats } from './workout';
import { contribution } from './contribution';
import { LIBRARY, libraryById } from '../library/workouts';
import { tagsOf } from '../library/tags';
import { scoreRide } from './compliance';
import type { Ride, WorkoutBlock, WorkoutStep } from './types';

/** Planned rides scored as if ridden exactly as written, in each family (Build 1, Stage 2). */
const step = (seconds: number, intensity: number, o: Partial<WorkoutStep> = {}): WorkoutStep => ({ kind: 'step', seconds, intensity, ...o });
const set = (times: number, ...steps: WorkoutStep[]): WorkoutBlock => ({ kind: 'repeat', times, steps });

describe('a planned ride, ridden second by second', () => {
  it('a steady ride is its target in both families, from the first second and at any length', () => {
    for (const s of [60, 300, 3600, 3 * 3600]) for (const f of FAMILIES) {
      expect(plannedPower([step(s, 0.7)])[f]).toBeCloseTo(0.7, 9);
      const st = workoutStats([step(s, 0.7)], f);
      expect(st.intensityFactor).toBe(0.7); expect(st.tss).toBe(Math.round((s * 0.49) / 36));
    }
    // The middle of a range.
    expect(workoutStats([step(3600, 0.6, { intensityHigh: 0.8 })], 'effective').intensityFactor).toBe(0.7);
  });
  it('VO2max 5 x 3 is what the shared calculation gives a rider who rides it to the watt', () => {
    const w = libraryById('lib-vo2-5x3')!, ftp = 1000, watts = flattenSteps(w.blocks).flatMap((s) => Array(s.seconds).fill(stepIntensity(s) * ftp) as number[]);
    const sums = powerOfSeconds(watts), of = { conventional: weightedPower(sums)!, effective: effectivePower(sums)! };
    for (const f of FAMILIES) {
      const st = workoutStats(w.blocks, f);
      expect(st.intensityFactor).toBe(Math.round((of[f] / ftp) * 100) / 100);
      expect(Math.abs(st.tss - loadOf(watts.length, of[f], ftp)!)).toBeLessThan(0.6);
    }
    expect(workoutStats(w.blocks, 'conventional').tss).toBeGreaterThan(workoutStats(w.blocks, 'effective').tss);
  });
  it('ridden as planned, a ride matches its plan in either family', () => {
    const w = libraryById('lib-vo2-5x3')!, ftp = 250, sums = powerOfSeconds(flattenSteps(w.blocks).flatMap((s) => Array(s.seconds).fill(Math.round(stepIntensity(s) * ftp)) as number[]));
    const n = sums.n, wp = Math.round(weightedPower(sums)!), ep = Math.round(effectivePower(sums)!);
    const ride = { sport: 'ride', seconds: n, tss: Math.round(loadOf(n, wp, ftp)!), effectiveLoad: Math.round(loadOf(n, ep, ftp)!), effectivePower: ep, normalizedPower: wp } as Ride;
    for (const f of FAMILIES) { const c = inFamily(f, () => scoreRide(w, ride)); expect(c.verdict).toBe('nailed'); expect(c.loadRatio).toBeCloseTo(1, 1); }
  });
  it('repeats are ridden in their order, and the order counts', () => {
    const on = step(180, 1.15), off = step(180, 0.5);
    const repeated = plannedPower([set(5, on, off)]), written = plannedPower(Array.from({ length: 5 }, () => [on, off]).flat());
    expect(repeated).toEqual(written);
    const grouped = plannedPower([set(5, on), set(5, off)]);             // the same work with no rests between
    expect(grouped.effective).toBeGreaterThan(repeated.effective); expect(grouped.conventional).toBeGreaterThan(repeated.conventional);
  });
  it('is worked out once for the same steps, and again when a step changes', () => {
    const blocks = [step(600, 0.6), step(600, 0.9)];
    const first = plannedPower(blocks);
    expect(plannedPower([step(600, 0.6), step(600, 0.9)])).toBe(first);
    blocks[1].intensity = 1;                                              // edited where it stands
    expect(plannedPower(blocks)).not.toBe(first); expect(plannedPower(blocks).effective).toBeGreaterThan(first.effective);
    expect(workoutStats([])).toMatchObject({ seconds: 0, tss: 0, intensityFactor: 0 });
  });
  it('sessions off the bike keep their one load', () => {
    const walk = { kind: 'walk' as const, blocks: [], estimatedTss: 21 };
    for (const f of FAMILIES) expect(inFamily(f, () => plannedLoad(walk))).toBe(21);
  });
});

describe('a plan built before is checked again as it was built', () => {
  it('its rides are scored by their steps, the same in both families, and hard work costs what it did', () => {
    const w = libraryById('lib-vo2-5x3')!;
    for (const family of FAMILIES) onScale({ family, scoring: 'steps' }, () => {
      // 49 until 24 Dec 2026, when its warm-up was given a firm minute.
      expect(workoutStats(w.blocks).tss).toBe(51); expect(contribution(w).tss).toBe(51);
      expect(fixedNumbers().load).toMatchObject({ hardMinute: 1.25, hardDay: 20 }); expect(fixedNumbers().load.budgetHour).toBe({ conventional: 55, effective: 40 }[family]);   // and the first set of numbers
    });
    expect(scaleNow()).toMatchObject({ family: 'conventional', scoring: 'simulated', numbers: 2 });
    expect(contribution(w).tss).toBe(workoutStats(w.blocks).tss);         // nothing kept from one scale shows on the other
    expect(workoutStats(w.blocks).tss).not.toBe(51);
    expect(() => onScale({ family: 'effective', scoring: 'steps' }, () => { throw new Error('x'); })).toThrow();
    expect(scaleNow()).toMatchObject({ family: 'conventional', scoring: 'simulated', numbers: 2 });
  });
});

describe('from the Library itself', () => {
  it('a ride\'s difficulty label is the same whichever metrics lead', () => {
    for (const w of LIBRARY) expect(inFamily('effective', () => tagsOf(w).intensity), w.name).toBe(tagsOf(w).intensity);
  });
  it('hard work is assumed to cost what the Library\'s hard rides do, against how they were scored before', () => {
    const hard = LIBRARY.filter((w) => ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].includes(w.family)), sum = (f: (w: typeof hard[number]) => number) => hard.reduce((a, w) => a + f(w), 0);
    const before = onScale({ family: 'conventional', scoring: 'steps' }, () => sum((w) => workoutStats(w.blocks).tss));
    for (const f of FAMILIES) {
      const share = sum((w) => workoutStats(w.blocks, f).tss) / before;
      expect(FIXED[f].load.hardMinute / 1.25).toBeCloseTo(share, 1); expect(FIXED[f].load.hardDay / 20).toBeCloseTo(share, 1);
    }
  });
});

describe('the words for each setting', () => {
  it('names the family that leads', () => {
    expect(inFamily('effective', metricNames)).toMatchObject({ power: 'Effective Power', intensity: 'Effective Intensity', load: 'Effective Load', powerShort: 'Eff. Power', intensityShort: 'Eff. Intensity' });
    expect(inFamily('conventional', metricNames)).toMatchObject({ power: 'Weighted power', intensity: 'Intensity', load: 'Training load' });
    expect(['Effective Power', 'Weighted power', 'FTP'].map(midSentence)).toEqual(['Effective Power', 'weighted power', 'FTP']);
  });
  it('the word after a ride\'s watts is the figure\'s own', () => {
    const both = { normalizedPower: 200, effectivePower: 180 } as Ride, one = { normalizedPower: 200 } as Ride;
    expect(inFamily('effective', () => rideWattsWord(both))).toBe('effective'); expect(inFamily('effective', () => rideWattsWord(one))).toBe('weighted'); expect(rideWattsWord(both)).toBe('weighted');
  });
});
