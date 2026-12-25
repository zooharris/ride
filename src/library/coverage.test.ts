import { describe, expect, it } from 'vitest';
import { gaps, LEAST_CHOICE, PAIRS, planNeedsOf, RIDERS, riderOf } from './coverage';
import { BATCH3, ADDED_FOR_STC } from './batch3';
import { NOT_PROPOSED } from './batch4';
import { LIBRARY } from './workouts';
import { flattenStepsWithSets, workoutSeconds } from '../engine/workout';
import { rideVersion } from '../engine/ranges';
import { trainsOf } from './trains';
import { withinStc } from '../engine/stcRule';

/**
 * The Library holds enough for every rider (Build 2, Stage C, 24 Dec 2026): for each kind of day a plan can ask for, at
 * least three rides that use no more than three quarters of the rider's STC. When this fails it prints what is missing:
 * a ride taken out, or made harder, may have been one of the few a rider with a small STC could be given.
 */
describe('the Library holds enough rides for every rider', () => {
  // Counted without the rides the app does not propose yet: a plan cannot give them.
  const needs = planNeedsOf(LIBRARY.filter((w) => !NOT_PROPOSED.has(w.id)));
  it('looks at riders across the real spread, leaving out only pairs of FTP and STC no rider has', () => {
    expect(PAIRS.filter((p) => !p.real).map((p) => `${p.ftp}/${p.kj}`)).toEqual(['120/20', '120/25', '120/32', '160/25', '160/32', '200/32', '250/5', '300/5', '350/5']);
    expect(RIDERS).toHaveLength(33 * 4);
    expect(needs).toHaveLength(164);
  });
  it('three or more for every kind of day, every rider', () => {
    const missing = gaps(needs, RIDERS);
    const byNeed = new Map<string, string[]>();
    for (const g of missing) byNeed.set(g.need, [...(byNeed.get(g.need) ?? []), `${g.rider}: ${g.has}`]);
    const said = [...byNeed].map(([need, who]) => `${need}: fewer than ${LEAST_CHOICE} for ${who.length} riders (${who.slice(0, 6).join('; ')}${who.length > 6 ? '; …' : ''})`);
    expect(said, said.join('\n')).toEqual([]);
  }, 60_000);
  it('the test can fail: without the rides written for it, many are short', () => {
    const before = gaps(planNeedsOf(LIBRARY.filter((w) => !ADDED_FOR_STC.has(w.id) && !NOT_PROPOSED.has(w.id))), [riderOf(200, 7, 0.45)]);
    expect(before.length).toBeGreaterThan(20);
    expect(before.some((g) => g.need.startsWith('vo2, 45 min') && g.has === 0)).toBe(true);
  });
});

describe('the rides written for it', () => {
  const rides = BATCH3.map((b) => LIBRARY.find((w) => w.id === b.id)!);
  it('are 24, each a ride of its own: a new id and name, a subtitle that fits a phone row', () => {
    expect(rides).toHaveLength(24);
    expect(new Set(LIBRARY.map((w) => w.name.toLowerCase())).size).toBe(LIBRARY.length);
    expect(new Set(LIBRARY.map((w) => w.id)).size).toBe(LIBRARY.length);
    for (const w of rides) expect(w.subtitle!.length, w.subtitle).toBeLessThanOrEqual(40);
    expect(new Set(rides.map((w) => JSON.stringify(w.blocks.map((b) => (b.kind === 'step' ? [b.seconds, b.intensity] : [b.times, ...b.steps.map((s) => [s.seconds, s.intensity])]))))).size).toBe(24);
  });
  it('every step speaks, in 110 characters at most, and the ride ends on a whole minute', () => {
    for (const w of rides) {
      const steps = flattenStepsWithSets(w.blocks).map((x) => x.step);
      expect(steps.every((s) => s.cues?.length), w.name).toBe(true);
      for (const s of steps) for (const c of s.cues!) { expect(c.text.length, `${w.name}: ${c.text}`).toBeLessThanOrEqual(110); expect(c.text).not.toMatch(/\bwatts?\b|\bW\b|TSS|\bNP\b|\bIF\b/); }
      expect(workoutSeconds(w.blocks) % 60, w.name).toBe(0);
    }
  });
  it('a ride that works by heart rate asks it to follow nothing shorter than two minutes; a sprint has no target to follow', () => {
    for (const w of rides.filter((x) => x.bases.includes('hr'))) for (const { step: s } of flattenStepsWithSets(w.blocks)) if (s.intensity >= 0.88 && !s.allOut && !/^warm/i.test(s.label ?? '')) expect(s.seconds, w.name).toBeGreaterThanOrEqual(120);
  });
  it('the road has the same steps as the trainer', () => {
    for (const w of rides) expect(flattenStepsWithSets(rideVersion(w, 'outdoor').blocks).map((x) => x.step.seconds), w.name).toEqual(flattenStepsWithSets(w.blocks).map((x) => x.step.seconds));
  });
  it('each VO2max ride trains it: at least five minutes, by the Library\'s own measure', () => {
    for (const w of rides.filter((x) => x.family === 'vo2max')) expect(trainsOf(w).counted[0], w.name).toBe('vo2');
  });
  it('the hard ones are within reach of a rider with 7 kJ at 200 W, for whom most of the Library\'s are not', () => {
    const small = riderOf(200, 7, 0.45), hard = LIBRARY.filter((w) => w.family === 'vo2max' && !ADDED_FOR_STC.has(w.id) && !NOT_PROPOSED.has(w.id));
    expect(rides.every((w) => withinStc(w, small))).toBe(true);
    expect(hard.filter((w) => withinStc(w, small)).length).toBeLessThan(hard.length / 4);
  });
});
