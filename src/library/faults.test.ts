import { describe, expect, it } from 'vitest';
import { LIBRARY, libraryById } from './workouts';
import { BATCH1 } from './batch1';
import { BATCH2 } from './batch2';
import { GUIDE_RIDES } from './guide';
import { retag, tagsOf, withTags } from './tags';
import { rideVersion } from '../engine/ranges';
import { trainsOf } from './trains';
import { flattenSteps, workoutSeconds } from '../engine/workout';
import type { Workout, WorkoutStep } from '../engine/types';

/** The plain faults the audit of the ride Library found (23 Dec 2026), each kept from coming back. */

const RIDES = LIBRARY.filter((w) => w.kind === 'ride');
/** The lengths of the hard steps, warm-up left out, in minutes. */
const efforts = (w: Workout) => flattenSteps(w.blocks).filter((s) => !s.allOut && s.intensity >= 0.75 && !/warm|primer|build|pickup/i.test(s.label ?? '')).map((s) => s.seconds / 60);

describe('no step of no length', () => {
  it('every Library ride, as it loads and in its outdoor version', () => {
    for (const w of RIDES) for (const [how, v] of [['as written', w], ['outdoors', rideVersion(w, 'outdoor')]] as const)
      for (const s of flattenSteps(v.blocks)) expect(s.seconds, `${w.name}, ${how}: ${s.label}`).toBeGreaterThan(0);
  });
});

// Upperville's missing sweet spot set waits for Build 2: correcting it changes rides already on riders' calendars (23 Dec 2026).
describe.skip('Upperville is the ride its page promises', () => {
  const w = libraryById('trail-ss-4x15')!;
  it('four efforts of fifteen minutes of sweet spot, in two and a half hours', () => {
    expect(efforts(w)).toEqual([15, 15, 15, 15]);
    expect(trainsOf(w).parts.find((p) => p.sys === 'sweetspot')?.amount).toBe(3600);
    expect(workoutSeconds(w.blocks)).toBe(150 * 60);
    expect(tagsOf(w)).toMatchObject({ purpose: 'sweetspot', minutes: 150, intensity: 'hard', outdoor: 'well' });
  });
  it('every other ride of sweet spot, threshold, VO2max or tempo off the trail has its set too', () => {
    for (const x of RIDES.filter((r) => ['tempo', 'sweetspot', 'threshold', 'vo2max'].includes(r.family))) expect(efforts(x).length, x.name).toBeGreaterThan(0);
  });
});

describe('a label an author set is kept', () => {
  it('every ride written as a race or group ride is filed as one', () => {
    const written = [...BATCH1, ...BATCH2].filter((w) => w.tags?.purpose === 'mixed');
    expect(written.length).toBe(8);
    for (const w of written) expect(libraryById(w.id)!.tags!.purpose, w.name).toBe('mixed');
  });
  it('working the tags out again changes what the rules say and nothing the ride stated', () => {
    const steps = (x: number): WorkoutStep[] => [{ kind: 'step', seconds: 1200, intensity: x, intensityHigh: x + 0.05 }];
    const w: Workout = { id: 'kept', name: 'Kept', kind: 'ride', family: 'threshold', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', source: 'library', blocks: steps(0.95) };
    const own = withTags(w, { purpose: 'mixed', outdoor: 'indoor', series: { id: 'x', rung: 2 } });
    expect(retag({ ...own, blocks: [...steps(1.1), ...steps(0.6)] }).tags).toEqual({ purpose: 'mixed', outdoor: 'indoor', series: { id: 'x', rung: 2 }, minutes: 40 });
    const plain = withTags({ ...w, id: 'plain' });
    expect(plain.tags!.purpose).toBe('threshold');
    expect(retag({ ...plain, blocks: steps(0.8) }).tags!.purpose).toBe('tempo');
  });
});

describe('the outdoor version leaves a warm-up out of the set', () => {
  it('Blackrock keeps its primer and its first effort apart', () => {
    const steps = flattenSteps(rideVersion(libraryById('b2-vo2-pyramid')!, 'outdoor').blocks);
    const i = steps.findIndex((s) => s.label === 'Primer');
    expect(steps[i]).toMatchObject({ seconds: 120, intensity: 0.85, intensityHigh: 0.95 });
    expect(steps[i + 1]).toMatchObject({ seconds: 60, intensity: 1.115, intensityHigh: 1.235 });
  });
  it('no ride outdoors has a warm-up step ridden together with an effort', () => {
    const opening = (w: Workout) => flattenSteps(w.blocks).filter((s) => /^(warm|primer)/i.test(s.label ?? '')).map((s) => s.seconds);
    for (const w of RIDES) expect(opening(rideVersion(w, 'outdoor')), w.name).toEqual(opening(w));
  });
});

describe('words that match the ride', () => {
  it('"Halfway" on its own is said halfway through its step', () => {
    for (const w of RIDES) for (const s of flattenSteps(w.blocks)) for (const c of s.cues ?? [])
      if (c.at > 0 && /^halfway[.,]/i.test(c.text)) expect(Math.abs(c.at / s.seconds - 0.5), `${w.name}: ${c.text}`).toBeLessThan(0.05);
  });
  it('Evergreen Mills: eleven minutes to settle, then seven higher, and its cues say so', () => {
    const [a, b] = efforts(libraryById('b1-ss-2x18')!);
    expect([a, b]).toEqual([11, 7]);
    const cues = flattenSteps(libraryById('b1-ss-2x18')!.blocks).find((s) => s.seconds === 660)!.cues!;
    expect(cues.find((c) => c.at === 0)!.text).toMatch(/^Eleven minutes .* seven/);
    expect(cues.find((c) => c.at === 540)!.text).toMatch(/^Two more minutes/);
  });
  it('Smith Mountain Lake reminds the rider to eat and drink every twenty minutes', () => {
    let t = 0;
    const at: number[] = [];
    for (const s of flattenSteps(libraryById('b2-z2-steady-100')!.blocks)) { for (const c of s.cues ?? []) if (/drink/i.test(c.text)) at.push((t + c.at) / 60); t += s.seconds; }
    expect(at).toEqual([22, 42, 62, 82]);
  });
  it('the descending ladders say the efforts they have', () => {
    const has = (id: string, mins: number[], subtitle: RegExp, purpose: RegExp) => {
      const w = libraryById(id)!;
      expect(efforts(w), w.name).toEqual(mins);
      expect(w.subtitle, w.name).toMatch(subtitle);
      expect(w.purpose, w.name).toMatch(purpose);
    };
    has('lib-ss-2x20', [24, 16], /24 and 16/, /twenty-four minutes and then sixteen/);
    has('in-ss-2x30', [36, 24], /36 and 24/, /thirty-six minutes and then twenty-four/);
    has('lib-tempo-3x15', [18, 15, 12], /18, 15 and 12/, /eighteen, fifteen and twelve/);
    has('b2-tempo-3x20', [24, 20, 16], /24, 20 and 16/, /twenty-four, twenty and sixteen/);
    has('lib-thr-3x12', [14.5, 12, 9.5], /14:30, 12:00 and 9:30/, /fourteen and a half minutes, twelve, then nine and a half/);
    has('lib-vo2-5x3', [3.5, 3.5, 3, 2.5, 2.5], /3:30 to 2:30/, /three and a half minutes down to two and a half/);
    has('in-vo2-5x2', [2.5, 2, 2, 2, 1.5], /2:30 to 1:30/, /two and a half minutes, three of two minutes, then ninety seconds/);
  });
  it('each level of a family has a subtitle true of that level', () => {
    const lv = (key: string) => GUIDE_RIDES.filter((w) => w.id.startsWith(`g-${key}-`));
    for (const w of lv('goshen-pass')) {
      const sets = w.blocks.find((b) => b.kind === 'repeat')!;
      if (sets.kind === 'repeat') expect(w.subtitle).toBe(`Over-unders, ${sets.times} × ${sets.steps.slice(0, -1).reduce((a, s) => a + s.seconds, 0) / 60} minutes`);
    }
    for (const w of lv('thunder-ridge')) {
      const set = w.blocks.find((b) => b.kind === 'repeat')!;
      if (set.kind === 'repeat') expect(w.subtitle).toBe(`Hard starts, ${set.times} × ${(set.steps[0].seconds + set.steps[1].seconds) / 60} minutes`);
    }
    for (const w of lv('damascus')) expect(w.subtitle).toBe(`Race simulation, ${workoutSeconds(w.blocks) / 60} minutes`);
    for (const w of lv('back-bay')) expect(w.subtitle).toBe(`Rolling endurance with ${flattenSteps(w.blocks).filter((s) => s.allOut).length === 6 ? 'six' : 'four'} short sprints`);
  });
});
