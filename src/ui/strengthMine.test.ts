import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Workout } from '../engine/types';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const made = (id: string, over: Partial<Workout> = {}): Workout => ({ id, name: `Mine ${id}`, kind: 'strength', family: 'recovery', purpose: 'x', phases: ['any'], bases: ['power', 'hr'], setting: 'any', blocks: [], source: 'mine', minutes: 40, exercises: [{ name: 'Goblet squat', sets: 5, reps: '3' }], ...over } as unknown as Workout);

describe('the Strength tab lists the rider\'s own sessions (23 Dec 2026)', () => {
  it('first, unchanged at every level, and never a plan\'s copy or another kind', async () => {
    const { strengthPool } = await import('./StrengthLibrary');
    const own = [made('a'), made('copy', { source: 'generated' }), made('ride', { kind: 'ride' })];
    for (const level of ['foundation', 'light'] as const) {
      const pool = strengthPool(own, ['bodyweight'], level);
      expect(pool[0]).toBe(own[0]);
      expect(pool.filter((w) => w.source !== 'library').map((w) => w.id)).toEqual(['a']);
      expect(pool.length).toBeGreaterThan(1);
    }
  });
  it('My workouts shows only them', async () => {
    const { strengthPool } = await import('./StrengthLibrary');
    const { applyFilters, NO_FILTERS } = await import('./LibraryFilters');
    expect(applyFilters(strengthPool([made('a')], ['bodyweight'], 'build'), { ...NO_FILTERS, show: 'mine' }, 'strength').map((w) => w.id)).toEqual(['a']);
  });
});
