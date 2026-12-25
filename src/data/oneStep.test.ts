import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, getSetting, setSetting, untracked } from './db';
import { localDoc, mergeRemote, type SyncDoc } from './devicesync';
import type { PlannedWorkout, Workout } from '../engine/types';
import type { ActivePlan } from '../ui/planService';

/**
 * A change to the calendar is made whole or not at all (26 Dec 2026). Each way the app replaces sessions is run again and
 * again, the app "closing" one write later each time: nothing after that write is made. What is found at the next start
 * must be the calendar as it was, or as the rider wanted it. The same for what a round with the other devices would send
 * at each write.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
vi.mock('../ui/ask', () => ({ ask: async () => true }));

const NAMES = ['profile', 'settings', 'workouts', 'planned', 'plans', 'rides', 'tombstones'] as const;
type Dump = Record<string, unknown[]>;
const dump = async (): Promise<Dump> => { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); return d; };
const load = (d: Dump) => untracked(() => db.transaction('rw', NAMES.map((n) => db.table(n)), async () => { for (const n of NAMES) { await db.table(n).clear(); await db.table(n).bulkPut(d[n] as never[]); } }));

/** What the rider would find, with the ids and times that differ from one run to the next left out. */
type Holding = { planned: PlannedWorkout[]; workouts: Workout[]; plans: ActivePlan[]; tombstones: Array<{ id: string }> };
function found(d: Holding): string {
  const name = new Map(d.workouts.map((w) => [w.id, w.name]));
  const gone = new Set(d.tombstones.map((t) => t.id));
  // A session both on the calendar and marked as removed is taken away by the next round with another device.
  const day = (p: PlannedWorkout) => [p.date, p.workoutId.startsWith('gen-') ? `copy of ${name.get(p.workoutId) ?? 'NOTHING'}` : p.workoutId, p.status, p.planName ?? '', p.reason ?? '', !!p.icuEventId, gone.has(`planned:${p.id}`) ? 'REMOVED' : ''].join('|');
  return JSON.stringify({ days: d.planned.map(day).sort(), plans: d.plans.map((p) => [p.name, p.goalDate, p.availability.hours, p.start, p.weeks, gone.has(`plans:${p.id}`)]) });
}
const now = async () => found((await dump()) as never);

const WATCHED = ['planned', 'workouts', 'plans', 'settings', 'tombstones'];
let onWrite: (() => void) | null = null;
beforeAll(() => {
  for (const n of WATCHED) for (const h of ['creating', 'updating', 'deleting'] as const) (db.table(n).hook as (e: string, f: () => void) => void)(h, () => { onWrite?.(); });
});
afterEach(() => { onWrite = null; vi.unstubAllGlobals(); });

/** Runs the change with the app closing after 0, 1, 2… writes, until it gets through; then once more, reading what would be sent at each write. */
async function everyMoment(change: () => Promise<unknown>): Promise<{ was: string; is: string; writes: number }> {
  const start = await dump(), was = await now();
  let writes = 0;
  onWrite = () => { writes++; };
  await change();
  onWrite = null;
  const is = await now(), end = await dump(), total = writes;
  expect(is).not.toBe(was);
  const wrong: string[] = [];
  for (let n = 0; n < total; n += Math.max(1, Math.floor(total / 40))) {
    await load(start);
    let left = n;
    onWrite = () => { if (left-- <= 0) throw new Error('closed'); };
    await change().catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    onWrite = null;
    const got = await now();
    if (got !== was && got !== is) wrong.push(`closed after ${n} of ${total} writes`);
  }
  expect(wrong).toEqual([]);
  // Another device reads this one's document at any moment.
  await load(start);
  const docs: Array<Promise<SyncDoc>> = [];
  let at = 0;
  onWrite = () => { if (at++ % Math.max(1, Math.floor(total / 12)) === 0) Dexie.ignoreTransaction(() => { docs.push(localDoc()); }); };
  await change();
  onWrite = null;
  const sent = await Promise.all(docs);
  expect(sent.map((d) => found(d as never)).filter((x) => x !== was && x !== is)).toEqual([]);
  // And holds the calendar as it was, or as the rider wanted it, once it has combined it with its own.
  for (const d of [sent[0], sent[sent.length - 1]]) {
    await load(start);
    await mergeRemote(d);
    const there = JSON.parse(await now()) as { days: string[] };
    expect([JSON.parse(was).days, JSON.parse(is).days]).toContainEqual(there.days);
  }
  await load(end);
  return { was, is, writes: total };
}

const AV = { hours: [3, 0, 1, 1, 1, 0, 3], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['dumbbells', 'bodyweight'] as never, pins: [], may: { strength: true, mobility: true, walk: false, run: false } };
const goal = { kind: 'general' as const, weeks: 6 };

let placed: Dump;
beforeAll(async () => {
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 220 } as never);
  await setSetting('deviceId', 'Mac-aaaa');
  const { loadAppData } = await import('../ui/store');
  const { applyPlan, buildPlan } = await import('../ui/planService');
  const data = await loadAppData();
  await applyPlan(data, await buildPlan(data, goal, AV, false), goal, AV, false, undefined, { name: 'Winter' });
  placed = await dump();
}, 60_000);
beforeEach(() => load(placed));

describe('closing the app at any write leaves the calendar as it was, or as the rider wanted it', () => {
  it('placing a plan', async () => {
    const { loadAppData } = await import('../ui/store');
    const { applyPlan, buildPlan } = await import('../ui/planService');
    await untracked(async () => { await db.planned.clear(); await db.plans.clear(); await db.workouts.clear(); });
    const data = await loadAppData(), plan = await buildPlan(data, goal, AV, false);
    await everyMoment(() => applyPlan(data, plan, goal, AV, false, undefined, { name: 'Spring' }));
  }, 120_000);

  it('a plan built again with other days, with its new settings and its new name', async () => {
    const { loadAppData } = await import('../ui/store');
    const { applyPlan, getPlans, giveName, putPlan, rebuildPlan } = await import('../ui/planService');
    const { changeKeys } = await import('../engine/adapt');
    const data = await loadAppData(), plan = (await getPlans())[0], av = { ...AV, hours: [3, 1, 0, 0, 1, 0, 2] };
    const { built, changes } = await rebuildPlan(data, plan, { goal, availability: av, masters: false, away: [], startDate: plan.start, endDate: plan.goalDate });
    expect(changes.length).toBeGreaterThan(3);
    const r = await everyMoment(() => applyPlan(data, built, goal, av, false, new Set(changes.flatMap(changeKeys)), { planId: plan.id, saveFindings: true, also: async (saved) => { await putPlan({ ...saved, availability: av }); await giveName(plan.id, 'Winter, other days'); } }));
    expect(r.is).toContain('Winter, other days');
  }, 120_000);

  it('the daily check’s changes, the coach’s among them', async () => {
    const { loadAppData } = await import('../ui/store');
    const { buildPlan, getPlans, changeSig } = await import('../ui/planService');
    const { acceptRecommended } = await import('../ui/judgeService');
    const { diffPlan } = await import('../engine/adapt');
    const data = await loadAppData(), active = (await getPlans())[0];
    const plan = await buildPlan(data, goal, { ...AV, hours: [2, 1, 0, 1, 0, 1, 2] }, false);
    const { findWorkout } = await import('../ui/store');
    const workouts = new Map(data.planned.map((p) => [p.workoutId, findWorkout(data.mine, p.workoutId)!]));
    const changes = diffPlan(data.planned, workouts, plan, data.planned[0].date), own = changes.slice(0, 6);
    const p = data.planned.filter((x) => !own.some((c) => c.date === x.date)).at(-1)!;
    const coach = { date: p.date, kind: 'ride', before: 'x', after: undefined, note: 'removed' } as never;
    await everyMoment(() => acceptRecommended(data, { plan } as never, { judged: new Map([[changeSig(coach), { action: 'remove', plannedId: p.id, date: p.date, why: 'Rest.' }]]) } as never, [coach, ...own], active));
  }, 120_000);

  it('Replace, Move, Remove and each taken back', async () => {
    const { loadAppData } = await import('../ui/store');
    const { movePlanned, putBack, removePlanned, replacePlanned, undoRemoval } = await import('../ui/planService');
    const { readyMade } = await import('../ui/store');
    const p = (await db.planned.toArray()).find((x) => x.workoutId.startsWith('gen-'))!, w = readyMade().find((x) => x.kind === 'strength' && x.name !== undefined && x.id !== p.workoutId)!;
    const data = await loadAppData(), copy = data.mine.find((x) => x.id === p.workoutId);
    await everyMoment(() => replacePlanned(p, w, 'power', { undoable: true }));
    await everyMoment(() => putBack(p, 'replaced'));
    await everyMoment(() => movePlanned(p, '2030-01-02'));
    await everyMoment(() => putBack(p, 'moved'));
    await everyMoment(() => removePlanned(p.id, data.mine));
    const { pruneOrphanWorkouts } = await import('../ui/planService');
    await pruneOrphanWorkouts();
    await everyMoment(() => undoRemoval(p, copy));
  }, 120_000);

  it('canceling a plan, taking that back, renaming it, and putting a workout on a day', async () => {
    const { loadAppData, readyMade, scheduleWorkout } = await import('../ui/store');
    const { cancelPlan, getPlans, renamePlan } = await import('../ui/planService');
    const data = await loadAppData(), id = (await getPlans())[0].id;
    await everyMoment(() => renamePlan(id, 'Another name'));
    await everyMoment(() => scheduleWorkout(readyMade().find((x) => x.kind === 'mobility')!, '2030-01-02', 'power'));
    let undo: () => Promise<boolean> = async () => false;
    await everyMoment(async () => { undo = (await cancelPlan(data, id)).undo; });
    await everyMoment(() => undo());
  }, 120_000);
});

describe('copies of changed sessions at the service', () => {
  it('are deleted after the calendar has changed, and at the next start when the app closed or was offline', async () => {
    const { movePlanned } = await import('../ui/planService');
    const { finishLeaving, LEAVING } = await import('../sync/leaving');
    const c = { athleteId: 'i1', apiKey: 'made-up' };
    await untracked(() => setSetting('intervals', c));
    const [a, b] = await db.planned.toArray();
    await db.planned.update(a.id, { status: 'sent', icuEventId: 41 }); await db.planned.update(b.id, { status: 'sent', icuEventId: 42 });
    const gone: string[] = [];
    let online = false, day = '';
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method !== 'DELETE') return new Response('[]');
      if (!online) throw new TypeError('offline');
      day ||= (await db.planned.get(a.id))!.date; gone.push(String(url).split('/').pop()!);
      return new Response('');
    });
    await movePlanned((await db.planned.get(a.id))!, '2030-01-02');
    expect((await db.planned.get(a.id))!.date).toBe('2030-01-02');
    expect(await getSetting(LEAVING, [])).toEqual([{ athlete: 'i1', id: 41 }]);
    // One a session still holds (a backup brought it back) stays there.
    await setSetting(LEAVING, [{ athlete: 'i1', id: 41 }, { athlete: 'i1', id: 42 }, { athlete: 'another', id: 7 }]);
    online = true;
    await finishLeaving(c);
    expect(gone).toEqual(['41']);
    expect(day).toBe('2030-01-02');
    expect(await getSetting(LEAVING, [])).toEqual([{ athlete: 'another', id: 7 }]);
    expect((await localDoc()).settings.some((s) => s.key === LEAVING)).toBe(false);
  });
});
