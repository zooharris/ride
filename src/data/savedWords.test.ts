import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, untracked } from './db';
import { correctSavedWords } from './savedWords';
import { applyLoadEdits } from '../sync/syncService';
import type { ActivityEdit, Ride, Workout } from '../engine/types';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
beforeEach(async () => { await db.delete(); await db.open(); });

describe('text saved with old words', () => {
  it('only Antogo\'s own sentence is corrected, once, never as the rider\'s change', async () => {
    const w = (id: string, purpose: string) => ({ id, name: id, kind: 'ride', family: 'tempo', purpose, phases: ['any'], bases: ['power'], setting: 'any', source: 'mine', blocks: [], updatedAt: '2026-12-01T08:00:00.000Z' }) as unknown as Workout;
    await untracked(() => db.workouts.bulkPut([w('a', 'Built in the app: 1:00:00, 60 TSS.'), w('b', 'Built in the app: 45:00, 38 TSS.'), w('c', 'My own: aim for 60 TSS.'), w('d', 'Built in the app: 1:00:00, 60 TSS. Legs only.')]));
    expect(await correctSavedWords()).toBe(2);
    const by = Object.fromEntries((await db.workouts.toArray()).map((x) => [x.id, x.purpose]));
    expect(by).toEqual({ a: 'Built in the app: 1:00:00.', b: 'Built in the app: 45:00.', c: 'My own: aim for 60 TSS.', d: 'Built in the app: 1:00:00, 60 TSS. Legs only.' });
    expect(((await db.workouts.get('a')) as { updatedAt?: string }).updatedAt).toBe('2026-12-01T08:00:00.001Z');
    expect(await correctSavedWords()).toBe(0);
  });
});

describe('an activity left out of training load', () => {
  it('still says what it would have counted after the start-up check has looked at it again', () => {
    const r = { id: 'a', sport: 'ride', seconds: 3600, tss: 77, effectiveLoad: 58 } as Ride, edits = [{ id: 'a', excluded: true }] as ActivityEdit[];
    for (let opened = 0; opened < 3; opened++) { applyLoadEdits([r], edits, []); expect(r).toMatchObject({ tss: 0, effectiveLoad: 0, uncountedTss: 77, uncountedEffective: 58 }); }
    r.tss = 80; r.effectiveLoad = 60;                                         // scored again
    applyLoadEdits([r], edits, []);
    expect(r).toMatchObject({ tss: 0, uncountedTss: 80, uncountedEffective: 60 });
  });
});
