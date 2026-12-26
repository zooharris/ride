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
  it('a run on the calendar no longer says how many days are around it (26 Dec 2026)', async () => {
    const { readyMadeSessions } = await import('../library/sessions');
    const run = (id: string, purpose: string) => ({ id, name: id, kind: 'run', family: 'endurance', purpose, phases: ['any'], bases: ['hr'], setting: 'any', source: 'generated', blocks: [] }) as unknown as Workout;
    await untracked(() => db.workouts.bulkPut([run('a', 'Thirty easy minutes on foot: aerobic work with the impact cycling lacks, at a heart rate low enough to run again in two days.'), run('b', 'An hour at an easy heart rate, two or more days clear of the long ride: time on feet without adding much fatigue.'), run('c', 'Fifty-five minutes at an easy heart rate, two or more days clear of the long ride.'), run('d', 'Mine: two or more days clear of the long ride.')]));
    expect(await correctSavedWords()).toBe(3);
    const now = readyMadeSessions(['bodyweight']).filter((w) => w.kind === 'run').map((w) => w.purpose);
    for (const id of ['a', 'b', 'c']) expect(now, id).toContain((await db.workouts.get(id))!.purpose);
    expect((await db.workouts.get('d'))!.purpose).toBe('Mine: two or more days clear of the long ride.');
    expect(now.filter((p) => /days clear|in two days|run again/.test(p))).toEqual([]);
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
