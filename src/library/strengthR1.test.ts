import { describe, expect, it } from 'vitest';
import type { Equipment } from '../engine/types';
import list from '../art/exercises.json';
import { ALL_EQUIPMENT, GYM_EQUIPMENT, HOME_EQUIPMENT, ROUND1_EQUIPMENT, canDo, hasFullGym, toggleFullGym } from './equipment';
import { EXERCISES, exercisesFor, lightLoad } from './strength';
import { EXERCISES_R1 } from './strengthR1Exercises';
import { STRENGTH_R1 } from './strengthR1';
import { STRENGTH_SESSIONS, redose } from './strengthSessions';
import { readyMadeSessions, strengthTss } from './sessions';
import { generatePlan } from '../engine/planner';
import { availabilityOf, riderAssessment } from '../engine/sweep';
import { applyFilters, NO_FILTERS, sessionIncludes } from '../ui/LibraryFilters';
import { equipmentText } from '../ui/ExerciseAdd';

/** Strength round 1 (24 Dec 2026): Todd's list of 22 Nov. */
const OLD: Equipment[] = ['dumbbells', 'kettlebell', 'bench', 'band', 'barbell', 'pullup-bar', 'dip-bars'];
const subsets = Array.from({ length: 1 << OLD.length }, (_, m) => OLD.filter((_x, i) => m & (1 << i)));
const byId = new Map(EXERCISES.map((e) => [e.id, e]));
const newIds = new Set(EXERCISES_R1.map((e) => e.id));
const machines: Equipment[] = ['cable', 'leg-press', 'leg-curl', 'leg-extension', 'smith', 'roman-bench', 'lat-pulldown', 'seated-row'];
const strength = (eq: Equipment[]) => readyMadeSessions(eq).filter((w) => w.kind === 'strength');

describe('the exercises', () => {
  it('are the 45 on the list, by group and by equipment', () => {
    expect(EXERCISES_R1).toHaveLength(45);
    expect(EXERCISES).toHaveLength(84 + 45);
    const n = (k: (e: (typeof EXERCISES_R1)[number]) => string) => EXERCISES_R1.reduce<Record<string, number>>((m, e) => ({ ...m, [k(e)]: (m[k(e)] ?? 0) + 1 }), {});
    expect(n((e) => e.equipment[0])).toEqual({ cable: 11, 'leg-press': 3, 'leg-curl': 2, 'leg-extension': 2, smith: 5, 'roman-bench': 3, 'lat-pulldown': 2, 'seated-row': 1, 'stability-ball': 4, 'suspension-straps': 6, dumbbells: 3, band: 2, bodyweight: 1 });
    expect(n((e) => e.pattern)).toEqual({ pull: 9, rotate: 2, hinge: 8, hip: 4, push: 2, arms: 8, squat: 5, 'single-leg': 3, trunk: 4 });
  });
  it('each has every field, an instruction in full sentences, and advice on what to feel and what goes wrong', () => {
    for (const e of EXERCISES_R1) {
      expect(e.name.length, e.name).toBeLessThanOrEqual(40);   // a watch shows no more
      expect(e.why!.length, e.name).toBeGreaterThan(20);
      expect(e.why, e.name).toMatch(/\.$/);
      expect(e.cue.split(/\s+/).length, e.name).toBeGreaterThan(45);
      expect(e.cue.split(/\s+/).length, e.name).toBeLessThan(95);
      expect(e.cue, e.name).toMatch(/common mistake/);
      expect(e.cue, e.name).toMatch(/easier|harder|less weight|lighter|less deep|stop if|Stop if/);
      expect(e.qualities.length, e.name).toBeGreaterThan(0);
      expect(e.qualities.length, e.name).toBeLessThanOrEqual(2);
      expect(e.loadable || !!e.light, e.name).toBe(true);
      expect(e.unilateral && /side$/.test(e.reps ?? ''), e.name).toBe(false);   // the app adds "per side" itself
    }
    for (const e of EXERCISES_R1.filter((x) => x.equipment[0] === 'suspension-straps')) expect(e.cue, e.name).toMatch(/cannot move/);
    expect(new Set(EXERCISES.map((e) => e.name.toLowerCase())).size).toBe(EXERCISES.length);
  });
  it('those that load a knee or the back say when to stop', () => {
    for (const id of ['leg-press', 'leg-press-single', 'leg-extension', 'leg-extension-single-slow', 'smith-squat', 'smith-split-squat', 'smith-hip-thrust', 'back-extension', 'back-extension-single', 'roman-side-bend', 'cable-pull-through', 'cable-woodchop', 'ball-wall-squat', 'strap-single-leg-squat', 'stir-the-pot']) expect(byId.get(id)!.cue, id).toMatch(/stop if|Stop if/);
  });
  it('the Smith machine hip thrust needs a bench as well, and says so', () => {
    const e = byId.get('smith-hip-thrust')!;
    expect(canDo(e, ['smith'])).toBe(false);
    expect(canDo(e, ['bench'])).toBe(false);
    expect(canDo(e, ['smith', 'bench'])).toBe(true);
    expect(exercisesFor('hinge', ['smith']).map((x) => x.id)).not.toContain('smith-hip-thrust');
    expect(equipmentText(e.equipment, e.also)).toBe('A Smith machine and a bench or sturdy chair');
  });
  it('waits for its pictures without asking for one that is not there', () => {
    const waiting = EXERCISES.filter((e) => !(list as Record<string, string[]>)[e.id]).map((e) => e.id);
    for (const id of waiting) expect(newIds.has(id), id).toBe(true);
  });
});

describe('the equipment list', () => {
  it('"A full gym" ticks exactly the gym items, leaves the home ones alone, and takes the gym items off again', () => {
    const gym = GYM_EQUIPMENT.map(([q]) => q);
    expect(gym).toEqual(['barbell', 'pullup-bar', 'dip-bars', 'cable', 'leg-press', 'leg-curl', 'leg-extension', 'smith', 'roman-bench', 'lat-pulldown', 'seated-row']);
    const mine: Equipment[] = ['bodyweight', 'dumbbells', 'barbell', 'trainer'];
    const on = toggleFullGym(mine);
    expect(on.slice(0, 4)).toEqual(mine);
    expect([...on].sort()).toEqual([...new Set([...mine, ...gym])].sort());
    expect(on.length).toBe(new Set(on).size);
    expect(hasFullGym(mine)).toBe(false);
    expect(hasFullGym(on)).toBe(true);
    expect(toggleFullGym(on)).toEqual(['bodyweight', 'dumbbells', 'trainer']);
    expect(hasFullGym(on.filter((q) => q !== 'cable'))).toBe(false);
  });
  it('every kind of strength equipment is in one group only, and in "Everything, gym included"', () => {
    const all = [...HOME_EQUIPMENT, ...GYM_EQUIPMENT].map(([q]) => q);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...OLD, ...ROUND1_EQUIPMENT].sort());
    for (const q of all) expect(ALL_EQUIPMENT).toContain(q);
  });
});

describe('the sessions', () => {
  it('are 66, each built on the new equipment, each with one or two of its exercises', () => {
    expect(STRENGTH_R1).toHaveLength(66);
    for (const s of STRENGTH_R1) {
      expect(s.needs.some((q) => ROUND1_EQUIPMENT.includes(q)), s.name).toBe(true);
      for (const q of s.needs.filter((x) => ROUND1_EQUIPMENT.includes(x))) expect(s.ids.some((id) => byId.get(id)!.equipment.includes(q)), `${s.name}: ${q}`).toBe(true);
      expect(new Set(s.ids).size, s.name).toBe(s.ids.length);
      expect([4, 5, 6, 8], s.name).toContain(s.ids.length);
      expect(/, short$/.test(s.name), s.name).toBe(s.ids.length === 4);
      expect(/, long$/.test(s.name), s.name).toBe(s.ids.length === 8);
      for (const f of s.fast ?? []) expect(s.ids, `${s.name}: ${f}`).toContain(f);
    }
    const names = STRENGTH_SESSIONS.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    const sets = STRENGTH_SESSIONS.map((s) => [...s.ids].sort().join());
    expect(new Set(sets).size).toBe(sets.length);
  });
  it('need exactly what their exercises need: every exercise can be done with what the session says, and nothing is asked for that goes unused', () => {
    for (const s of STRENGTH_R1) {
      const have: Equipment[] = ['bodyweight', ...s.needs];
      for (const id of s.ids) expect(canDo(byId.get(id)!, have), `${s.name}: ${id}`).toBe(true);
      for (const q of s.needs) expect(s.ids.some((id) => [...byId.get(id)!.equipment, ...(byId.get(id)!.also ?? [])].includes(q)), `${s.name}: ${q} not needed`).toBe(true);
    }
  });
  it('are balanced: upper body has a push and a pull, legs a hinge and a squat or single-leg exercise, whole body all of them, and every session has trunk work', () => {
    for (const s of STRENGTH_R1) {
      const has = (...p: string[]) => s.ids.some((id) => p.includes(byId.get(id)!.pattern));
      expect(has('trunk'), `${s.name}: trunk`).toBe(true);
      if (s.focus !== 'legs') expect(has('push') && has('pull'), `${s.name}: push and pull`).toBe(true);
      if (s.focus !== 'upper') expect(has('hinge') && has('squat', 'single-leg'), `${s.name}: hinge and squat`).toBe(true);
    }
  });
  it('a machine does not replace free-weight work: every leg session on one also has a squat, a hinge or a single-leg exercise done without it', () => {
    for (const s of STRENGTH_R1.filter((x) => x.focus !== 'upper' && x.needs.some((q) => machines.includes(q)))) {
      expect(s.ids.some((id) => { const e = byId.get(id)!; return ['squat', 'hinge', 'single-leg'].includes(e.pattern) && !e.equipment.some((q) => machines.includes(q)); }), s.name).toBe(true);
    }
  });
  it('arm work is one or two exercises, last, in upper-body sessions only, and every arm exercise is in one', () => {
    for (const s of STRENGTH_SESSIONS) {
      const arms = s.ids.map((id) => byId.get(id)!.pattern === 'arms');
      const n = arms.filter(Boolean).length;
      if (!n) continue;
      expect(s.focus, s.name).toBe('upper');
      expect(n, s.name).toBeLessThanOrEqual(2);
      expect(arms.slice(-n).every(Boolean), s.name).toBe(true);
    }
    const used = new Set(STRENGTH_R1.flatMap((s) => s.ids));
    for (const e of EXERCISES_R1) expect(used.has(e.id), e.name).toBe(true);
  });
  it('each kind of equipment, alone, brings sessions of at least two qualities', () => {
    for (const q of ROUND1_EQUIPMENT) {
      const alone = STRENGTH_R1.filter((s) => s.needs.length === 1 && s.needs[0] === q);
      expect(new Set(alone.map((s) => s.quality)).size, q).toBeGreaterThanOrEqual(2);
    }
  });
  it('short ones fit half an hour at every level', () => {
    for (const w of strength(ALL_EQUIPMENT).filter((x) => / short$/.test(x.name))) for (const dose of ['foundation', 'build', 'maintain', 'light'] as const) expect(redose(w, dose, strengthTss).minutes!, w.name).toBeLessThanOrEqual(30);
  });
  it('one side is written once, and the load advice fits the exercise', () => {
    for (const w of strength(ALL_EQUIPMENT).filter((x) => STRENGTH_R1.some((s) => x.id === `lib-sq-${s.id}`))) for (const e of w.exercises!) {
      const d = EXERCISES.find((x) => x.name === e.name)!;
      if (!newIds.has(d.id)) continue;
      expect(e.reps ?? 'per side', `${w.name}: ${e.name}`).not.toMatch(/side.*side/);
      if (d.light) expect(e.load, e.name).toBe(lightLoad(d, /, fast$/.test(e.reps ?? '') || (/^lib-sq-r1-power/.test(w.id) && e.holdSeconds === undefined && d.qualities[0] === 'power')));
    }
  });
});

describe('who is offered what', () => {
  it('no session a rider is offered needs something they lack, whatever they have', () => {
    const sets: Equipment[][] = [...ROUND1_EQUIPMENT.map((q): Equipment[] => ['bodyweight', q]), ...ROUND1_EQUIPMENT.map((q): Equipment[] => ['bodyweight', 'dumbbells', 'bench', q]), toggleFullGym(['bodyweight']), toggleFullGym(['bodyweight', 'dumbbells', 'bench']), toggleFullGym([]), ALL_EQUIPMENT];
    for (const eq of sets) for (const w of strength(eq)) {
      for (const q of w.strength?.needs ?? []) expect(eq, w.name).toContain(q);
      // Sessions the Library has always made for bodyweight work are offered to everyone.
      for (const e of w.exercises!) expect(canDo(EXERCISES.find((x) => x.name === e.name)!, [...eq, 'bodyweight']), `${eq.join()}: ${w.name}: ${e.name}`).toBe(true);
    }
  });
  it('a rider who ticks nothing new sees no new session and no new exercise in one: all 128 mixes of the equipment there was', () => {
    for (const eq of subsets) for (const w of strength(['bodyweight', ...eq])) {
      expect(w.id.startsWith('lib-sq-r1-'), w.name).toBe(false);
      for (const e of w.exercises!) expect(newIds.has(EXERCISES.find((x) => x.name === e.name)!.id), `${w.name}: ${e.name}`).toBe(false);
    }
  });
  it('new equipment only adds: every session offered before is still offered, the same', () => {
    for (const eq of [['bodyweight'], ['bodyweight', 'dumbbells', 'bench'], ['bodyweight', ...OLD]] as Equipment[][]) {
      const now = new Map(strength([...eq, ...ROUND1_EQUIPMENT]).map((w) => [w.id, JSON.stringify(w)]));
      for (const w of strength(eq)) expect(now.get(w.id), w.name).toBe(JSON.stringify(w));
    }
  });
  it('the counts, before and after "A full gym", for a rider with dumbbells, a kettlebell, a bench and bands at home', () => {
    const count = (eq: Equipment[]) => { const l = strength(eq).filter((w) => w.strength); return Object.fromEntries((['heavy', 'power', 'endurance', 'stability'] as const).map((q) => [q, l.filter((w) => w.strength!.quality === q).length])); };
    const before: Equipment[] = ['bodyweight', ...OLD];
    expect(count(before)).toMatchInlineSnapshot(`
      {
        "endurance": 28,
        "heavy": 37,
        "power": 41,
        "stability": 23,
      }
    `);
    expect(count(toggleFullGym(before.filter((q) => !['barbell', 'pullup-bar', 'dip-bars'].includes(q))))).toMatchInlineSnapshot(`
      {
        "endurance": 39,
        "heavy": 58,
        "power": 49,
        "stability": 33,
      }
    `);
    expect(count(ALL_EQUIPMENT)).toMatchInlineSnapshot(`
      {
        "endurance": 46,
        "heavy": 60,
        "power": 51,
        "stability": 38,
      }
    `);
  });
  it('a plan for a rider with a full gym uses the machines and still gives free-weight squats, deadlifts and single-leg work', () => {
    const eq = toggleFullGym(['bodyweight', 'dumbbells', 'bench']);
    const plan = generatePlan({ start: '2026-11-02', goal: { kind: 'ftp', weeks: 16, targetWatts: 270 }, availability: availabilityOf(8, 5, eq, { walk: false, run: false }), basis: 'power', masters: true, profile: { ftp: 230, lthr: 160, maxHr: 178, weightKg: 75, basis: 'power', hasPower: true } as Parameters<typeof generatePlan>[0]['profile'], assessment: riderAssessment('masters') });
    const done = plan.weeks.flatMap((w) => w.sessions).filter((s) => s.kind === 'strength');
    const ids = done.flatMap((s) => (s.workout.exercises ?? []).map((e) => EXERCISES.find((x) => x.name === e.name)!));
    expect(ids.some((e) => e.equipment.some((q) => machines.includes(q)))).toBe(true);
    for (const p of ['squat', 'hinge', 'single-leg']) expect(ids.some((e) => e.pattern === p && e.equipment.some((q) => q === 'barbell' || q === 'dumbbells')), p).toBe(true);
    for (const s of done.filter((x) => x.workout.strength!.focus === 'legs')) expect((s.workout.exercises ?? []).some((e) => { const d = EXERCISES.find((x) => x.name === e.name)!; return ['squat', 'hinge', 'single-leg'].includes(d.pattern) && !d.equipment.some((q) => machines.includes(q)); }), s.workout.name).toBe(true);
  });
});

describe('the Arms filter', () => {
  it('finds the sessions with arm work, and nothing for a rider without the new equipment', () => {
    const f = { ...NO_FILTERS, includes: ['arms' as const] };
    const found = applyFilters(strength(ALL_EQUIPMENT), f, 'strength');
    expect(found.length).toBe(STRENGTH_R1.filter((s) => s.ids.some((id) => byId.get(id)!.pattern === 'arms')).length);
    expect(found.every((w) => sessionIncludes(w, 'arms') && w.strength!.focus === 'upper')).toBe(true);
    expect(applyFilters(strength(['bodyweight', ...OLD]), f, 'strength')).toEqual([]);
  });
});
