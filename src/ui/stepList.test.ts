import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../cycling/player/timeline';
import type { Workout } from '../cycling/engine/types';
import { stepEntries, stepLength } from './stepList';

const profile = { ftp: 232, lthr: 162, maxHr: 182, weightKg: 75 } as never;
const step = (seconds: number, intensity: number, label?: string) => ({ kind: 'step' as const, seconds, intensity, label });
const wk = (blocks: Workout['blocks'], extra: Partial<Workout> = {}): Workout => ({ id: 'w', name: 'W', kind: 'ride', bases: ['power'], blocks, ...extra } as Workout);

describe('steps listed the way the workout is built (board 262)', () => {
  it('Crabtree Falls: warm up, one set of five steps four times, then the cool down outside the set', () => {
    const w = wk([step(720, 0.5), { kind: 'repeat', times: 4, label: 'Climb', steps: [step(180, 0.84, 'Seated climb'), step(60, 0.9, 'Standing'), step(180, 0.84, 'Seated climb'), step(60, 0.9, 'Standing'), step(180, 0.5, 'Easy')] }, step(420, 0.5, 'Cool down')]);
    const e = stepEntries(w, buildTimeline(w, profile));
    expect(e.map((x) => x.kind)).toEqual(['step', 'set', 'step']);
    const set = e[1] as Extract<typeof e[number], { kind: 'set' }>;
    expect(set.label).toBe('Climb'); expect(set.times).toBe(4); expect(set.steps.length).toBe(5); expect(set.perRound).toBe(660);
    expect((e[2] as { s: { name: string } }).s.name).toBe('Cool down');
  });
  it('two sets one after another stay two sets, and a set done once is listed as plain steps', () => {
    const w = wk([{ kind: 'repeat', times: 3, steps: [step(60, 1.2), step(60, 0.5)] }, { kind: 'repeat', times: 2, steps: [step(300, 0.95)] }, { kind: 'repeat', times: 1, steps: [step(120, 0.6), step(120, 0.7)] }]);
    const e = stepEntries(w, buildTimeline(w, profile));
    expect(e.map((x) => x.kind)).toEqual(['set', 'set', 'step', 'step']);
    expect((e[0] as { times: number }).times).toBe(3); expect((e[1] as { times: number }).times).toBe(2);
  });
  it('every step of the timeline is accounted for, once', () => {
    const w = wk([step(600, 0.55), { kind: 'repeat', times: 5, steps: [step(30, 1.3), step(30, 0.4)] }, step(300, 0.6), { kind: 'repeat', times: 2, steps: [step(480, 0.9), step(240, 0.5)] }, step(600, 0.5)]);
    const tl = buildTimeline(w, profile), e = stepEntries(w, tl);
    const covered = e.reduce((n, x) => n + (x.kind === 'step' ? 1 : x.size * x.times), 0);
    expect(covered).toBe(tl.length);
  });
  it('lengths read as a rider reads them', () => {
    expect(stepLength(45)).toBe('45 s'); expect(stepLength(180)).toBe('3 min'); expect(stepLength(150)).toBe('2:30 min'); expect(stepLength(3900)).toBe('1 h 05');
  });
});

import { LIBRARY } from '../cycling/library/workouts';
describe('every ride in the Library', () => {
  it('lists every step once, follows its own sets, and never falls back to a plain list (the ramp test aside)', () => {
    let rides = 0;
    for (const w of LIBRARY.filter((x) => x.kind === 'ride')) {
      const tl = buildTimeline(w, profile), e = stepEntries(w, tl);
      expect(e.reduce((n, x) => n + (x.kind === 'step' ? 1 : x.size * x.times), 0)).toBe(tl.length);
      const sets = w.blocks.filter((b) => b.kind === 'repeat' && b.times > 1).length;
      if (w.test !== 'ramp') expect(e.filter((x) => x.kind === 'set').length).toBe(sets);
      rides++;
    }
    expect(rides).toBeGreaterThan(20);
  });
});
