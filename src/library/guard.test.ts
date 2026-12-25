import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guardRide, realChange } from './guard';
import { LIBRARY } from './workouts';
import { rideVersion, withWatts, middleOf, setWatts, widthOf, kindOf, LEAST_WATTS } from '../engine/ranges';
import { flattenSteps, workoutStats } from '../engine/workout';
import type { Workout, WorkoutBlock, WorkoutStep } from '../engine/types';

const RIDES = LIBRARY.filter((w) => w.kind === 'ride' && w.family !== 'test');
const s = (seconds: number, lo: number, hi?: number, o: Partial<WorkoutStep> = {}): WorkoutStep => ({ kind: 'step', seconds, intensity: lo, ...(hi != null ? { intensityHigh: hi } : {}), ...o });
const easy = (seconds: number): WorkoutStep => s(seconds, 0.5, 0.55, { noFloor: true, mid: 0.5, label: 'Easy' });
const ride = (blocks: WorkoutBlock[], o: Partial<Workout> = {}): Workout => ({ id: 't', name: 'T', kind: 'ride', family: 'endurance', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', source: 'library', blocks, ...o });
const rules = (w: Workout, version = 'trainer') => guardRide(w).problems.filter((p) => p.version === version).map((p) => p.rule);

describe('the guard itself', () => {
  it('passes a ride written as it should be, in both versions', () => {
    const w = ride([s(600, 0.5, 0.64, { label: 'Warm up' }), { kind: 'repeat', times: 3, steps: [s(600, 0.88, 0.94, { label: 'Sweet spot' }), easy(300)] }, s(300, 0.5, 0.55, { noFloor: true, mid: 0.5, label: 'Cool down' })]);
    expect(guardRide(w).problems).toEqual([]);
  });
  it('names each fault', () => {
    expect(rules(ride([s(600, 0.9)]))).toContain('single number');
    expect(rules(ride([s(600, 0.5)]))).toContain('single number');
    expect(rules(ride([s(600, 0.89, 0.93)]))).toContain('too narrow');
    expect(rules(ride([s(600, 0.84, 0.98)]))).toContain('too wide');
    expect(rules(ride([s(600, 0.45, 0.6)]))).toContain('easy step with a floor');
    expect(rules(ride([s(600, 0.6, 0.7, { noFloor: true, mid: 0.6 })]))).toContain('"up to" not 55%');
    expect(rules(ride([s(20, 1.8, undefined, { allOut: true })]))).toContain('all out too long');
    expect(rules(ride([s(15, 1.8, undefined, { allOut: true })]))).toEqual([]);
    expect(rules(ride([s(0, 0.88, 0.94)]))).toContain('no length');
    expect(rules(ride([s(600, 0.88, 0.94)], { road: [s(540, 0.86, 0.96)] }), 'outdoor')).toEqual(['versions differ in length']);
  });
  it('a cue does not make a change of step; a kind of effort, a cadence or ten points do', () => {
    const cue = { cues: [{ at: 0, text: 'Lift it a notch.' }] };
    expect(realChange(s(600, 0.56, 0.68), s(600, 0.6, 0.72, cue))).toBe(false);
    expect(realChange(s(600, 0.56, 0.68), s(600, 0.72, 0.84))).toBe(true);                           // endurance, then tempo
    expect(realChange(s(600, 0.62, 0.74), s(600, 0.62, 0.74, { cadence: 100 }))).toBe(true);
    expect(realChange(s(600, 0.62, 0.74, { cadence: 92 }), s(600, 0.62, 0.74, { cadence: 100 }))).toBe(false);
    expect(realChange(s(600, 0.62, 0.74), s(600, 0.62, 0.74, { cadence: 85 }))).toBe(false);         // about what a rider turns anyway
    expect(realChange(s(180, 1.05, 1.11), s(180, 1.13, 1.19))).toBe(false);                          // eight points, the same kind
    expect(rules(ride([s(600, 0.8, 0.88, { label: 'Tempo' }), s(600, 0.86, 0.94, { label: 'Sweet spot' })]))).toContain('ranges overlap');
  });
});

/** Every ride as it is written, in both versions (the 259 rewritten in the new form in Build 2, Stage B, the 24 written in Stage C, 24 Dec 2026, and the 61 of batch 4). */
describe('every Library ride keeps the rules', () => {
  const report: string[] = [];
  let notes = 0;
  for (const w of RIDES) {
    const g = guardRide(w);
    it(w.name, () => expect(g.problems).toEqual([]));
    notes += g.notes.length;
    if (g.problems.length || g.notes.length) report.push(`${w.name}${w.subtitle ? ` (${w.subtitle})` : ''} [${w.id}]: ${g.problems.length}`,
      ...g.problems.map((p) => `    ${p.version === 'outdoor' ? 'road' : 'trainer'}: ${p.rule}: ${p.what}`), ...(g.notes.length ? [`    note, easy joins that change nothing: ${[...new Set(g.notes)].join('; ')}`] : []), '');
  }
  it('is all 344 of them, tests left out', () => {
    const to = process.env.GUARD_REPORT;
    if (to) writeFileSync(to, [`The Library's guard, ${RIDES.length} rides (tests are left out). ${RIDES.filter((w) => guardRide(w).problems.length).length} break a rule. ${notes} joins between easy parts change nothing (not a failure).`, '', ...report].join('\n'));
    expect(RIDES.length).toBe(344);
  });
});

/** What riders see, whatever form a ride is stored in (a rider's own can be in an older one): the parts of the rules that showing a ride as ranges settles by itself. */
describe('every Library ride, as shown', () => {
  it('has no single number, no range under its width and no planned load moved, in either version', () => {
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && !setWatts(x))) for (const where of ['trainer', 'outdoor'] as const) {
      const v = rideVersion(w, where, 250);
      for (const st of flattenSteps(v.blocks)) {
        if (st.allOut) continue;
        expect(st.watts, `${w.name} ${st.label}`).toBeDefined();
        expect(st.noFloor || st.intensityHigh! > st.intensity, `${w.name} ${st.label}`).toBe(true);
        if (!st.noFloor && !st.guide) expect(st.intensityHigh! - st.intensity, `${w.name} ${st.label}`).toBeGreaterThanOrEqual(widthOf(kindOf(middleOf(st)), st.seconds, where) - 0.0015);
      }
      if (where === 'trainer') for (const f of ['conventional', 'effective'] as const) expect(workoutStats(v.blocks, f).tss, w.name).toBe(workoutStats(w.blocks, f).tss);
      expect(guardRide(w).problems.filter((p) => p.rule === 'watts'), w.name).toEqual([]);
    }
  }, 60_000);
});

describe('the least width in watts', () => {
  const watts = (blocks: WorkoutBlock[], ftp: number, where: 'trainer' | 'outdoor' = 'trainer') => flattenSteps(withWatts(blocks, ftp, where)).map((x) => x.watts);
  it('widens a range about its middle, and leaves one wide enough alone', () => {
    expect(watts([s(600, 0.88, 0.94)], 250)).toEqual([[220, 235]]);
    expect(watts([s(600, 0.88, 0.94)], 150)).toEqual([[129, 144]]);                                  // 136.5 W in the middle
    expect(watts([s(600, 0.86, 0.96)], 150, 'outdoor')).toEqual([[127, 147]]);
  });
  it('a ceiling keeps its place whatever the FTP', () => expect(watts([easy(300)], 250)).toEqual([[0, 137]]));
  it('neighbors pushed into each other are moved apart until they touch, by the same amount every time they come', () => {
    const under = s(120, 0.89, 0.95), over = s(60, 0.99, 1.05);
    expect(watts([under, over], 120)).toEqual([[102, 117], [117, 132]]);                             // 103–118 and 115–130 before
    const w = watts([{ kind: 'repeat', times: 3, steps: [under, over] }], 120);
    expect(new Set(w.map(String)).size).toBe(2);
    for (const where of ['trainer', 'outdoor'] as const) for (let ftp = 120; ftp <= 450; ftp++) {
      const [a, b, c] = watts([s(600, 0.75, 0.85), s(600, 0.85, 0.95), s(600, 0.95, 1.05)], ftp, where) as Array<[number, number]>;
      expect(a[1]).toBeLessThanOrEqual(b[0]); expect(b[1]).toBeLessThanOrEqual(c[0]);
      for (const x of [a, b, c]) expect(x[1] - x[0]).toBeGreaterThanOrEqual(LEAST_WATTS[where]);
    }
  });
  it('three efforts close together keep the middle the trainer holds inside each range', () => {
    const w = watts([s(120, 0.87, 0.93), s(120, 0.93, 0.99), s(60, 1.01, 1.07)], 120) as Array<[number, number]>;
    [0.9, 0.96, 1.04].forEach((m, i) => { expect(w[i][0]).toBeLessThanOrEqual(Math.round(m * 120)); expect(w[i][1]).toBeGreaterThanOrEqual(Math.round(m * 120)); });
    expect(w[0][1]).toBeLessThanOrEqual(w[1][0]); expect(w[1][1]).toBeLessThanOrEqual(w[2][0]);
  });
  it('beside a ceiling only the range moves', () => {
    const w = watts([easy(300), s(600, 0.56, 0.62)], 120);
    expect(w).toEqual([[0, 66], [66, 81]]);
  });
});

/** The ride design guide's rule for work well above threshold (approved 12 Nov 2026; held on every ride since 24 Dec 2026). */
describe('a hard effort never comes straight after easy riding', () => {
  it('before the first one there are ten minutes or more, with a firm minute near threshold; or half an hour of riding, or two firm minutes that lead into it', () => {
    const bad: string[] = [];
    for (const w of RIDES.filter((x) => !['endurance', 'recovery'].includes(x.family))) for (const where of ['trainer', 'outdoor'] as const) {
      const steps = flattenSteps(rideVersion(w, where).blocks), k = steps.findIndex((x) => x.allOut || middleOf(x) >= 1.09);
      if (k < 0) continue;
      const before = steps.slice(0, k), secs = before.reduce((a, x) => a + x.seconds, 0), last = before[k - 1];
      const firm = before.some((x) => x.seconds >= 60 && middleOf(x) >= 0.9), leads = last.seconds >= 100 && middleOf(last) >= 0.75;
      if (secs < 600 || !(firm || leads || secs >= 1800)) bad.push(`${w.name} (${w.id}), ${where}`);
    }
    expect(bad).toEqual([]);
  });
});
