import { describe, expect, it } from 'vitest';
import { readAsTest, shapedLikeTest } from './tests';
import { RAMP_4NOV_CSV } from '../engine/fixtures/ramp4Nov';
import { rampBlocks, rampExpectedSteps } from './timeline';
import { LIBRARY } from '../library/workouts';
import { flattenSteps } from '../engine/workout';

/** 24 Dec 2026: an ordinary ride matched to a test by mistake is not read as one, so no FTP is offered from it. */
const noisy = (w: number, i: number) => Math.round(w + 6 * Math.sin(i / 7) + 4 * Math.sin(i / 2.3));
const fromSteps = (steps: Array<{ seconds: number; intensity: number; intensityHigh?: number }>, ftp: number) => {
  const out: number[] = [];
  for (const s of steps) for (let i = 0; i < s.seconds; i++) out.push(noisy(ftp * (s.intensity + ((s.intensityHigh ?? s.intensity) - s.intensity) / 2), out.length));
  return out;
};

describe('the shape of a ramp test', () => {
  it('a real one has it', () => {
    const rows = RAMP_4NOV_CSV.trim().split('\n').slice(1).map((l) => l.split(',').map(Number));
    expect(shapedLikeTest('ramp', rows.map((r) => r[1]), rows.map((r) => r[0]))).toBe(true);
  });
  it('the player\'s ramp has it at every step size, for riders of every FTP', () => {
    for (const ftp of [120, 200, 255, 340]) for (const step of [10, 15, 20, 25]) expect(shapedLikeTest('ramp', fromSteps(rampBlocks(ftp, step, rampExpectedSteps(ftp, step)) as never, ftp || 200)), `${ftp} W, ${step} W steps`).toBe(true);
  });
  it('no ordinary ride in the Library has it, ridden as written, whole or cut at half', () => {
    const wrong: string[] = [];
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && x.family !== 'test')) {
      const watts = fromSteps(flattenSteps(w.blocks) as never, 255);
      for (const share of [0.5, 1]) if (shapedLikeTest('ramp', watts.slice(0, Math.round(watts.length * share)))) wrong.push(`${w.name} ${share}`);
    }
    expect(wrong).toEqual([]);
  });
  it('a 20-minute test: even and well above the rest', () => {
    const t = fromSteps(flattenSteps(LIBRARY.find((w) => w.id === 'lib-20min')!.blocks) as never, 255);
    expect(shapedLikeTest('20min', t)).toBe(true);
    expect(shapedLikeTest('20min', fromSteps([{ seconds: 5400, intensity: 0.65 }], 255))).toBe(false);
  });
});

describe('what is read as a test', () => {
  const easy = fromSteps([{ seconds: 1200, intensity: 0.65 }], 255);
  const o = { name: 'Cub Run', testName: 'Ramp Test', watts: easy };
  it('not a ride the player recorded as another session, whatever it is matched to', () => {
    expect(readAsTest('ramp', { ...o, rec: { workoutId: 'b1-z2-seated-85' } })).toBe(false);
    expect(readAsTest('ramp', { ...o, name: 'Ramp Test', rec: { workoutId: 'b1-z2-seated-85' } })).toBe(false);
  });
  it('not an ordinary ride from elsewhere', () => { expect(readAsTest('ramp', o)).toBe(false); expect(readAsTest('20min', o)).toBe(false); });
  it('the test ridden in the player, one under its own name, and one with its shape', () => {
    expect(readAsTest('ramp', { ...o, rec: { workoutId: 'lib-ramp', test: { kind: 'ramp' } } })).toBe(true);
    expect(readAsTest('ramp', { ...o, rec: { workoutId: 'lib-ramp' }, recIs: 'ramp' })).toBe(true);
    expect(readAsTest('ramp', { ...o, name: 'Ramp Test' })).toBe(true);
    expect(readAsTest('ramp', { ...o, watts: fromSteps(rampBlocks(255, 20, 15) as never, 255) })).toBe(true);
  });
});
