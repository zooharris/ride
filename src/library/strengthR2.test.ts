import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Equipment } from '../engine/types';
import { ALL_EQUIPMENT, GYM_EQUIPMENT, HOME_EQUIPMENT } from './equipment';
import { MOBILITY } from './mobility';
import { readyMadeSessions } from './sessions';
import { EXERCISES } from './strength';
import { EXERCISES_R2, MOBILITY_R2, ROUND2_EQUIPMENT, ROUND2_ON, STRENGTH_R2 } from './strengthR2';
import { STRENGTH_SESSIONS } from './strengthSessions';

const OLD: Equipment[] = ['bodyweight', 'dumbbells', 'kettlebell', 'bench', 'band', 'barbell', 'pullup-bar', 'dip-bars', 'stability-ball', 'suspension-straps', 'cable', 'leg-press', 'leg-curl', 'leg-extension', 'smith', 'lat-pulldown', 'seated-row'];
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

/** The new kinds, and round 1's Roman chair, which round 2 adds to. */
const KINDS: Equipment[] = [...ROUND2_EQUIPMENT, 'roman-bench'];

describe('strength round 2 as proposed', () => {
  it('has 13 kinds of equipment, 51 exercises, 46 sessions, and no name or id used twice', async () => {
    const L = await on();
    expect(ROUND2_EQUIPMENT).toHaveLength(13); expect(EXERCISES_R2).toHaveLength(51); expect(STRENGTH_R2).toHaveLength(46);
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
      expect(s.needs.some((q) => KINDS.includes(q)), s.name).toBe(true);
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
  it('keeps lowering work for the hamstrings small: one kind in a session, three sets at most, and it says it makes them sore', async () => {
    const L = await on(), sore = ['glute-ham-raise', 'nordic-assisted', 'nordic-full', 'nordic-lower'];
    for (const s of STRENGTH_R2) expect(s.ids.filter((id) => sore.includes(id)).length, s.name).toBeLessThanOrEqual(1);
    for (const s of STRENGTH_R2) for (const dose of ['foundation', 'build', 'maintain', 'light'] as const) {
      const w = L.redose(L.strengthWorkout(s, 'build', () => 1), dose, () => 1);
      for (const e of w.exercises!) { const d = L.EXERCISES.find((x) => x.name === e.name)!; if (d.setsUpTo) expect(e.sets!, `${s.name}: ${e.name}`).toBeLessThanOrEqual(d.setsUpTo); if (d.holdUpTo) { expect(e.holdSeconds!, e.name).toBeLessThanOrEqual(d.holdUpTo); expect(e.reps).toBeUndefined(); } }
    }
    for (const id of ['nordic-assisted', 'nordic-full']) expect(L.EXERCISES.find((e) => e.id === id)!.setsUpTo).toBe(2);
    for (const id of ['glute-ham-raise', 'nordic-assisted']) expect(L.EXERCISES.find((e) => e.id === id)!.cue).toMatch(/sore/);
  });
  it('gives a rider with only a glute-ham bench a full choice, and never asks for a part some benches lack', async () => {
    const L = await on(), mine = L.readyMadeSessions(['bodyweight', 'glute-ham-bench']).filter((w) => w.id.startsWith('lib-sq-r2-'));
    expect(mine).toHaveLength(12);
    expect(new Set(mine.map((w) => w.strength!.quality))).toEqual(new Set(['heavy', 'power', 'endurance', 'stability']));
    expect(new Set(mine.map((w) => w.strength!.focus))).toEqual(new Set(['legs', 'upper', 'full']));
    for (const s of STRENGTH_R2) expect(s.ids).not.toContain('bench-leg-extension');
  });
  it('a plan never chooses a Nordic curl or sissy squat session: the rider adds it', async () => {
    const L = await on(), { shopLibrary } = await import('../engine/planner');
    const offered = L.readyMadeSessions(['bodyweight', 'glute-ham-bench']).map((w) => w.id), shop = shopLibrary('power', ['bodyweight', 'glute-ham-bench'], []).strength;
    for (const id of ['lib-sq-r2-heavy-legs-ghb-nordic', 'lib-sq-r2-heavy-legs-ghb-nordic-full', 'lib-sq-r2-heavy-legs-ghb-front']) expect(offered).toContain(id);
    expect(shop.some((w) => w.id === 'lib-sq-r2-heavy-legs-ghb')).toBe(true);
    for (const w of shop) expect(w.exercises!.map((e) => e.name).join(), w.name).not.toMatch(/Nordic curl|Sissy/);
  });
  it('names the Roman chair and the captain’s chair as two different things', async () => {
    const L = await on(), names = [...L.HOME_EQUIPMENT, ...L.GYM_EQUIPMENT].map(([, w]) => w);
    expect(names).toContain('Roman chair (back extension)'); expect(names).toContain('Captain’s chair (leg raises and dips)'); expect(names).toContain('Glute-ham bench (multi-use)');
    expect(GYM_EQUIPMENT.map(([, w]) => w)).toContain('Roman bench (back extension)');
    for (const e of [...L.EXERCISES, ...L.STRENGTH_SESSIONS]) expect(e.name).not.toMatch(/Roman bench/);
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
