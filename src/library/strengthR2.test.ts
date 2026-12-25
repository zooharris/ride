import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Equipment } from '../engine/types';
import { ALL_EQUIPMENT, GYM_EQUIPMENT, HOME_EQUIPMENT } from './equipment';
import { MOBILITY } from './mobility';
import { readyMadeSessions } from './sessions';
import { EXERCISES } from './strength';
import { EXERCISES_R2, MOBILITY_R2, ROUND2_EQUIPMENT, ROUND2_ON, STRENGTH_R2 } from './strengthR2';
import { STRENGTH_SESSIONS } from './strengthSessions';

const OLD: Equipment[] = ['bodyweight', 'dumbbells', 'kettlebell', 'bench', 'band', 'barbell', 'pullup-bar', 'dip-bars', 'stability-ball', 'suspension-straps', 'cable', 'leg-press', 'leg-curl', 'leg-extension', 'smith', 'roman-bench', 'lat-pulldown', 'seated-row'];
/** The Library with the switch on, read afresh. */
async function on() {
  vi.stubEnv('VITE_STRENGTH2', '1'); vi.resetModules();
  const [s, e, q, x, m] = await Promise.all([import('./sessions'), import('./strength'), import('./equipment'), import('./strengthSessions'), import('./mobility')]);
  return { ...s, ...e, ...q, ...x, ...m };
}
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe('strength round 2 while its switch is off', () => {
  it('is off, and reaches no list', () => {
    expect(ROUND2_ON).toBe(false);
    const listed = [...HOME_EQUIPMENT, ...GYM_EQUIPMENT].map(([q]) => q);
    for (const q of ROUND2_EQUIPMENT) { expect(listed).not.toContain(q); expect(ALL_EQUIPMENT).not.toContain(q); }
    for (const e of EXERCISES_R2) expect(EXERCISES.some((x) => x.id === e.id)).toBe(false);
    for (const m of MOBILITY_R2) expect(MOBILITY.some((x) => x.id === m.id)).toBe(false);
    for (const s of STRENGTH_R2) expect(STRENGTH_SESSIONS.some((x) => x.id === s.id)).toBe(false);
  });
});

describe('strength round 2 as proposed', () => {
  it('has 11 kinds of equipment, 29 exercises, 29 sessions, and no name or id used twice', async () => {
    const L = await on();
    expect(ROUND2_EQUIPMENT).toHaveLength(11); expect(EXERCISES_R2).toHaveLength(29); expect(STRENGTH_R2).toHaveLength(29);
    for (const list of [L.EXERCISES, L.STRENGTH_SESSIONS]) { expect(new Set(list.map((x) => x.id)).size).toBe(list.length); expect(new Set(list.map((x) => x.name)).size).toBe(list.length); }
    expect(new Set(L.STRENGTH_SESSIONS.map((s) => [...s.ids].sort().join())).size).toBe(L.STRENGTH_SESSIONS.length);
    for (const s of STRENGTH_R2) expect(s.name.length, s.name).toBeLessThanOrEqual(56);
  });
  it('tells the rider where to start, what to feel, the common mistake and what makes it easier', () => {
    for (const e of EXERCISES_R2) {
      const words = e.cue.split(/\s+/).length;
      expect(words, `${e.name}: ${words} words`).toBeGreaterThan(55); expect(words, `${e.name}: ${words} words`).toBeLessThan(100);
      expect(e.cue, e.name).toMatch(/common mistake/); expect(e.qualities.length, e.name).toBeGreaterThan(0);
    }
  });
  it('every session needs what its exercises need, and one of the new kinds', async () => {
    const L = await on();
    for (const s of STRENGTH_R2) {
      expect(s.needs.some((q) => ROUND2_EQUIPMENT.includes(q)), s.name).toBe(true);
      const have: Equipment[] = ['bodyweight', ...s.needs];
      for (const id of s.ids) { const e = L.EXERCISES.find((x) => x.id === id); expect(e, id).toBeTruthy(); expect(L.canDo(e!, have), `${s.name}: ${id}`).toBe(true); }
      for (const q of s.needs) expect(s.ids.some((id) => { const e = L.EXERCISES.find((x) => x.id === id)!; return e.equipment.includes(q) || e.also?.includes(q); }), `${s.name} says it needs ${q}`).toBe(true);
      expect(/short/.test(s.name)).toBe(s.ids.length === 4);
    }
  });
  it('keeps free-weight or bodyweight leg work, balance, and the order of a good session', async () => {
    const L = await on(), pat = (id: string) => L.EXERCISES.find((x) => x.id === id)!;
    for (const s of STRENGTH_R2) {
      const p = s.ids.map((id) => pat(id).pattern);
      if (s.focus !== 'upper') expect(s.ids.some((id) => ['squat', 'hinge', 'single-leg'].includes(pat(id).pattern) && !EXERCISES_R2.some((x) => x.id === id)), s.name).toBe(true);
      if (s.focus !== 'legs') { expect(p, s.name).toContain('push'); expect(p, s.name).toContain('pull'); }
      expect(p.filter((x) => x === 'arms').length, s.name).toBeLessThanOrEqual(2);
      expect(p.some((x) => ['trunk', 'rotate', 'carry'].includes(x)), s.name).toBe(true);
      // Slow trunk work comes after the last main lift; arms may follow it.
      const w = L.readyMadeSessions(['bodyweight', ...s.needs]).find((x) => x.id === `lib-sq-${s.id}`)!, order = w.exercises!.map((e) => L.EXERCISES.find((x) => x.name === e.name)!);
      const lastMain = order.map((e) => ['squat', 'hinge', 'single-leg', 'push', 'pull'].includes(e.pattern)).lastIndexOf(true), slow = order.findIndex((e) => e.pattern === 'trunk' && !e.first);
      if (slow >= 0) expect(slow, s.name).toBeGreaterThan(lastMain);
      for (const e of w.exercises!) if (/fast/.test(e.reps ?? '')) expect(e.load, `${s.name}: ${e.name}`).not.toMatch(/; slow and controlled$/);
    }
  });
  it('changes nothing for a rider who has none of it', async () => {
    const mixes: Equipment[][] = [['bodyweight'], ['dumbbells', 'bench', 'bodyweight'], ['band', 'kettlebell', 'bodyweight'], ['barbell', 'bench', 'pullup-bar', 'bodyweight'], OLD];
    const before = mixes.map((eq) => JSON.stringify(readyMadeSessions(eq)));
    const L = await on();
    mixes.forEach((eq, i) => expect(JSON.stringify(L.readyMadeSessions(eq))).toBe(before[i]));
  });
  it('the foam-roller routines are offered with a roller only', async () => {
    const L = await on(), ids = (eq: Equipment[]) => L.readyMadeSessions(eq).filter((w) => w.id.startsWith('lib-mob-roller')).map((w) => `${w.name}: ${w.minutes}`);
    expect(ids(['bodyweight'])).toEqual([]);
    expect(ids(['bodyweight', 'foam-roller'])).toHaveLength(2);
    console.log(ids(['bodyweight', 'foam-roller']));
  });
});
