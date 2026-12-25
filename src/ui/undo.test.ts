import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../data/db';
import { LIBRARY } from '../library/workouts';
import { movePlanned, pruneOrphanWorkouts, putBack, removePlanned, replacePlanned, undoable, undoRemoval } from './planService';
import { localDoc, mergeRemote } from '../data/devicesync';
import type { PlannedWorkout } from '../engine/types';

/** Undo after a move or a replacement (fault 53, 24 Dec 2026): the session is exactly as it was, or Undo is not offered. */
const today = new Date().toISOString().slice(0, 10);
const [a, b] = LIBRARY.filter((w) => w.kind === 'ride' && !w.test);
const entry = (o: Partial<PlannedWorkout> = {}) => ({ id: 's1', date: today, workoutId: a.id, basis: 'power', status: 'planned', planId: 'plan1', note: 'Base 1', reason: 'Because', ...o } as PlannedWorkout);
const bare = (p?: PlannedWorkout) => { const { updatedAt: _u, movedAt: _m, replacedAt: _r, ...x } = (p ?? {}) as PlannedWorkout & { updatedAt?: string }; return JSON.parse(JSON.stringify(x)); };
beforeEach(async () => { for (const t of db.tables) await t.clear(); });

describe('Undo on the calendar', () => {
  it('a move is taken back, and the change back is the newer one for the other devices', async () => {
    await db.planned.put(entry());
    const before = (await db.planned.get('s1'))!;
    await movePlanned(before, '2099-01-02');
    const moved = (await db.planned.get('s1'))!;
    expect(await putBack(before, 'moved')).toBe(true);
    const back = (await db.planned.get('s1'))!;
    expect(bare(back)).toEqual(bare(before));
    expect(back.movedAt! >= moved.movedAt!).toBe(true);
    expect((back as { updatedAt?: string }).updatedAt! >= (moved as { updatedAt?: string }).updatedAt!).toBe(true);
  });
  it('a move of a session that had been sent is taken back, and it waits to be sent again', async () => {
    const before = entry({ status: 'sent', icuEventId: 5 as never });
    await db.planned.put(before); expect(undoable(before, 'moved')).toBe(true);
    await movePlanned(before, '2099-01-02');
    expect(await putBack(before, 'moved')).toBe(true);
    const back = (await db.planned.get('s1'))!;
    expect([back.date, back.status, back.icuEventId]).toEqual([today, 'planned', undefined]);
  });
  it('a replacement is taken back with the workout the plan had made', async () => {
    await db.workouts.put({ ...b, id: 'gen-1', source: 'generated' });
    await db.planned.put(entry({ workoutId: 'gen-1' }));
    const before = (await db.planned.get('s1'))!;
    expect(await replacePlanned(before, a, 'power', { undoable: true })).toBe('replaced');
    expect(await db.workouts.get('gen-1')).toBeTruthy();
    expect(await putBack(before, 'replaced')).toBe(true);
    expect(bare(await db.planned.get('s1'))).toEqual(bare(before));
    expect(await db.workouts.get('gen-1')).toBeTruthy();
  });
  it('is not offered for replacing a session that was sent, or for one that is done, and does nothing once the session has changed again', async () => {
    expect(undoable(entry(), 'replaced')).toBe(true);
    expect(undoable(entry({ status: 'sent', icuEventId: 5 as never }), 'replaced')).toBe(false);
    for (const changed of ['moved', 'replaced'] as const) expect(undoable(entry({ status: 'completed' }), changed)).toBe(false);
    await db.planned.put(entry());
    const before = (await db.planned.get('s1'))!;
    await movePlanned(before, '2099-01-02');
    await db.planned.update('s1', { status: 'completed' });
    expect(await putBack(before, 'moved')).toBe(false);
    expect((await db.planned.get('s1'))?.date).toBe('2099-01-02');
  });
  it('a removal is taken back with the workout the plan had made, and stays back when another device heard of the deletion', async () => {
    const w = { ...b, id: 'gen-1', source: 'generated' as const };
    await db.workouts.put(w);
    await db.planned.put(entry({ workoutId: 'gen-1' }));
    const before = (await db.planned.get('s1'))!;
    expect(await removePlanned('s1', [w])).toBe(true);
    await new Promise((d) => setTimeout(d, 20));
    expect(await db.planned.get('s1')).toBeUndefined();
    const heard = await localDoc();
    expect(heard.tombstones.map((t) => t.id)).toContain('planned:s1');
    await pruneOrphanWorkouts();
    expect(await undoRemoval(before, w)).toBe(true);
    const back = (await db.planned.get('s1')) as PlannedWorkout & { restoredAt?: string };
    expect(bare({ ...back, restoredAt: undefined } as PlannedWorkout)).toEqual(bare(before));
    expect(await db.workouts.get('gen-1')).toBeTruthy();
    await mergeRemote(heard);
    expect(await db.planned.get('s1')).toBeTruthy();
    expect(await db.workouts.get('gen-1')).toBeTruthy();
    expect(await undoRemoval(before, w)).toBe(false);
  });
  it('a removal of a session that had been sent is taken back, and it waits to be sent again; a done one is done again', async () => {
    for (const [o, status] of [[{ status: 'sent', icuEventId: 5 }, 'planned'], [{ status: 'completed', activityId: 'r1' }, 'completed']] as const) {
      const before = entry(o as never);
      await db.planned.put(before); await removePlanned('s1', []); await new Promise((d) => setTimeout(d, 20));
      expect(await undoRemoval(before)).toBe(true);
      const back = (await db.planned.get('s1'))!;
      expect([back.status, back.icuEventId, back.activityId]).toEqual([status, undefined, (o as never as { activityId?: string }).activityId]);
      await db.planned.clear();
    }
  });
});
