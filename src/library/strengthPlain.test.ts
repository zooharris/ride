import { describe, expect, it } from 'vitest';
import type { Equipment } from '../engine/types';
import { ALL_EQUIPMENT, canDo } from './equipment';
import { readyMadeSessions } from './sessions';
import { EXERCISES, isHold, lightLoad } from './strength';
import { STRENGTH_SESSIONS, strengthWorkout } from './strengthSessions';
import { redose } from './strengthSessions';

const strength = readyMadeSessions(ALL_EQUIPMENT).filter((w) => w.kind === 'strength');
const by = (id: string) => EXERCISES.find((e) => e.id === id)!;
const mixes: Equipment[][] = [['bodyweight'], ['dumbbells'], ['bench'], ['dumbbells', 'bodyweight'], ['dumbbells', 'bench', 'bodyweight'], ['barbell', 'bodyweight'], ['kettlebell'], ['band', 'bodyweight'], ALL_EQUIPMENT];

// The review of 24 Dec 2026: faults that every rider could read, kept from coming back.
describe('strength sessions say what they mean', () => {
  it('says "per side" once, and only for an exercise done one side at a time', () => {
    for (const eq of mixes) for (const w of readyMadeSessions(eq).filter((x) => x.kind === 'strength')) for (const e of w.exercises!) {
      const d = EXERCISES.find((x) => x.name === e.name)!;
      expect(e.reps ?? '', `${w.id}: ${e.name}`).not.toMatch(/each side/);
      expect((e.reps ?? '').match(/per side/g)?.length ?? 0, `${w.id}: ${e.name}`).toBe(e.reps && d.unilateral ? 1 : 0);
    }
  });
  it('offers an exercise only with what it needs', () => {
    for (const id of ['db-bench', 'hip-thrust', 'db-pullover']) { expect(canDo(by(id), ['dumbbells'])).toBe(false); expect(canDo(by(id), ['bench'])).toBe(false); expect(canDo(by(id), ['bench', 'dumbbells'])).toBe(true); }
    expect(canDo(by('bb-hip-thrust'), ['barbell'])).toBe(false);
    expect(canDo(by('one-arm-row'), ['bench'])).toBe(false);
    for (const eq of mixes) for (const w of readyMadeSessions(eq).filter((x) => x.id.startsWith('lib-str-'))) for (const e of w.exercises!) if (w.id !== 'lib-str-anywhere' && w.id !== 'lib-str-hotel-15' && !eq.includes('bodyweight')) {
      const d = EXERCISES.find((x) => x.name === e.name)!; expect(canDo(d, eq), `${eq}: ${w.id}: ${e.name}`).toBe(true);
    }
  });
  it('gives a load that fits the exercise', () => {
    expect(lightLoad(by('reverse-fly'))).toBe('Light dumbbells; slow and controlled');
    for (const w of strength) for (const e of w.exercises!) {
      if (/fast/.test(e.reps ?? '')) expect(e.load, `${w.id}: ${e.name}`).not.toMatch(/; slow and controlled$/);
      if (/good morning/i.test(e.name)) expect(e.load).toMatch(/^Light/);
      if (/halo|get-up/.test(e.name)) expect(e.reps, `${w.id}: ${e.name}`).not.toMatch(/fast/);
    }
  });
  it('holds the Copenhagen side plank for no longer than its instruction says', () => {
    for (const d of STRENGTH_SESSIONS) if (d.ids.includes('copenhagen-plank')) for (const dose of ['foundation', 'build', 'maintain', 'light'] as const) {
      expect(redose(strengthWorkout(d, 'build', () => 1), dose, () => 1).exercises!.find((e) => /Copenhagen/.test(e.name))!.holdSeconds).toBeLessThanOrEqual(30);
    }
  });
  it('keeps the single-leg session to one leg at a time', () => {
    for (const eq of mixes) { const w = readyMadeSessions(eq).find((x) => x.id === 'lib-str-single-leg'); if (w) for (const e of w.exercises!) if (EXERCISES.find((x) => x.name === e.name)!.pattern === 'hinge') expect(eq.includes('dumbbells') || eq.includes('kettlebell') || eq.includes('bodyweight') ? e.name : 'Single-leg', `${eq}`).toMatch(/[Ss]ingle-leg/); }
  });
  it('knows what is done for time', () => { expect(isHold(by('plank'))).toBe(true); expect(isHold(by('farmer-carry'))).toBe(true); expect(isHold(by('pushup'))).toBe(false); });
});
