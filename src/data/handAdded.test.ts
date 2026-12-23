import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_PROFILE } from './db';
import { addDays, today } from '../engine/load';
import type { SessionKind, Workout } from '../engine/types';

/**
 * A session the rider added by hand stays when a plan is placed (23 Dec 2026): a strength session put on today from the
 * Library was gone once a first plan was on the calendar, because its copy looks like one a plan made. A ride stayed.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const av = { hours: [1, 1, 1, 1, 1, 2, 2], outdoor: [false, false, false, false, false, false, false], noBike: [false, false, false, false, false, false, false], equipment: ['dumbbells', 'bench', 'bodyweight'] as never, pins: [], may: { strength: true, mobility: true, walk: false, run: false } };
const goal = { kind: 'general' as const, weeks: 6 };
const KINDS: SessionKind[] = ['ride', 'strength', 'mobility', 'walk', 'run'];

beforeEach(async () => { for (const t of db.tables) await t.clear(); await db.profile.put({ ...DEFAULT_PROFILE, id: 'me' } as never); });

async function addOfEachKind(): Promise<string[]> {
  const { allWorkouts, scheduleWorkout } = await import('../ui/store');
  for (const k of KINDS) {
    const w = allWorkouts([]).find((x) => x.kind === k)!;
    expect(w, k).toBeTruthy();
    expect(await scheduleWorkout(w, today(), 'power')).toBe('added');
  }
  // And one the rider made.
  const own = { id: 'mine-1', name: 'Tuesday legs', kind: 'strength', family: 'recovery', purpose: 'x', phases: ['any'], bases: ['power', 'hr'], setting: 'any', blocks: [], source: 'mine', minutes: 40, exercises: [] } as unknown as Workout;
  await db.workouts.put(own);
  await scheduleWorkout(own, today(), 'power');
  return (await db.planned.toArray()).map((p) => p.id);
}

describe('sessions added by hand', () => {
  it('every kind stays, with its workout, when a first plan is placed', async () => {
    const { loadAppData, findWorkout } = await import('../ui/store');
    const { applyPlan, buildPlan } = await import('../ui/planService');
    const hand = await addOfEachKind();
    expect(hand).toHaveLength(KINDS.length + 1);
    const data = await loadAppData();
    const r = await applyPlan(data, await buildPlan(data, goal, av, true), goal, av, true);
    expect(r.removed).toBe(0); expect(r.added).toBeGreaterThan(0);
    const after = await loadAppData();
    for (const id of hand) {
      const p = after.planned.find((x) => x.id === id);
      expect(p, id).toBeTruthy(); expect(p!.planId).toBeUndefined();
      expect(findWorkout(after.mine, p!.workoutId), id).toBeTruthy();
    }
  });
  it('they stay when the calendar is cleared of a plan that has no record', async () => {
    const { loadAppData } = await import('../ui/store');
    const { cancelPlan } = await import('../ui/planService');
    const hand = await addOfEachKind();
    expect((await cancelPlan(await loadAppData())).removed).toBe(0);
    expect((await db.planned.toArray()).map((p) => p.id).sort()).toEqual([...hand].sort());
  });
  it('a session from before plans had ids, which carries its week as its note, is still replaced', async () => {
    const { loadAppData } = await import('../ui/store');
    const { applyPlan, buildPlan } = await import('../ui/planService');
    await db.workouts.put({ id: 'old', name: 'Strength A', kind: 'strength', family: 'recovery', purpose: 'x', phases: ['any'], bases: ['power'], setting: 'any', blocks: [], source: 'generated' } as unknown as Workout);
    await db.planned.put({ id: 'p-old', date: addDays(today(), 1), workoutId: 'old', basis: 'power', status: 'planned', note: 'Base 1' });
    const data = await loadAppData();
    await applyPlan(data, await buildPlan(data, goal, av, true), goal, av, true);
    expect(await db.planned.get('p-old')).toBeUndefined();
  });
});
