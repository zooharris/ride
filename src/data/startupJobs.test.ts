import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, deviceMade, justAfter, setSetting, untracked } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';
import { addDays, today } from '../engine/load';
import { generateWalk } from '../engine/sessions';
import { generateSession } from '../engine/generate';
import type { Exercise, PlannedWorkout, Workout } from '../engine/types';

/**
 * The app's one-time jobs at its start are not the rider's changes (10 Dec 2026). Naming a plan's sessions, filling
 * their reasons, converting walks and runs, moving the planner's strength onto the Library, and the like, saved what
 * they changed with a stamp of the moment: a device that opened late, before a change the rider made on another
 * device had reached it, did its job on its old copy, and that copy then won everywhere, as the missed mark did
 * before 9 Dec. Acted out as two devices sharing one folder, each "device" being the whole of the app's store.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
type Dump = Record<string, unknown[]>;
const NAMES = ['profile', 'settings', 'workouts', 'planned', 'dayNotes', 'plans', 'activityEdits', 'tombstones', 'rides'];
const devices = new Map<string, Dump>();
let on = '';
async function at(name: string): Promise<void> {
  if (on) { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
  await db.delete(); await db.open();
  const d = devices.get(name);
  if (d) await untracked(async () => { for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]); });
  else { await setSetting('deviceId', `${name}-aaaa`); await setSetting(DEVICE_VIA, 'folder'); }
  on = name;
}
const wait = (ms = 6) => new Promise((r) => setTimeout(r, ms));
let folder: MemoryFolder;
beforeEach(async () => { devices.clear(); on = ''; folder = new MemoryFolder(); });

/** The Mac with what is given, in step with the iPhone. */
async function inStep(fill: () => Promise<void>): Promise<void> {
  await at('Mac');
  await fill();
  await folderRound(folder);
  await at('iPhone'); await folderRound(folder, { join: true });
  await at('Mac'); await folderRound(folder);
  await at('iPhone'); await folderRound(folder);
}
const move = async (id: string, to: string) => { const { movePlanned } = await import('../ui/planService'); await movePlanned((await db.planned.get(id))!, to); };

describe('a change made by the device itself', () => {
  beforeEach(async () => { await db.delete(); await db.open(); });

  it('is stamped just after the record\'s last change, never as a change made now; nothing else written meanwhile is', async () => {
    await untracked(() => db.planned.bulkPut([
      { id: 'a', date: '2026-12-20', workoutId: 'w', basis: 'power', status: 'planned', updatedAt: '2026-12-01T08:00:00.000Z' },
      { id: 'b', date: '2026-12-21', workoutId: 'w', basis: 'power', status: 'planned', updatedAt: '2026-12-01T08:00:00.000Z' },
    ]));
    await deviceMade('planned', ['a'], async () => { await db.planned.update('a', { reason: 'r' }); await db.planned.update('b', { note: 'the rider' }); });
    expect((await db.planned.get('a'))!.updatedAt).toBe('2026-12-01T08:00:00.001Z');
    expect(Date.parse((await db.planned.get('b'))!.updatedAt!)).toBeGreaterThan(Date.parse('2026-12-02'));
    // A whole record put back over itself (as a job's put() does) is stamped the same way.
    const a = (await db.planned.get('a'))!;
    await deviceMade('planned', ['a'], () => db.planned.put({ ...a, reason: 'r2' }));
    expect((await db.planned.get('a'))!.updatedAt).toBe('2026-12-01T08:00:00.002Z');
    // After the job, the rider's own change is stamped as usual.
    await db.planned.update('a', { note: 'mine' });
    expect(Date.parse((await db.planned.get('a'))!.updatedAt!)).toBeGreaterThan(Date.parse('2026-12-02'));
  });

  it('a record it makes is stamped as no change at all; one it removes leaves no marker for the other devices', async () => {
    await deviceMade('settings', ['coachProvider'], () => setSetting('coachProvider', 'anthropic'));
    expect((await db.settings.get('coachProvider'))!.updatedAt).toBe(justAfter());
    await db.workouts.put({ id: 'gen-x', name: 'x', kind: 'ride', source: 'generated' } as never);
    await deviceMade('workouts', ['gen-x'], () => db.workouts.delete('gen-x'));
    expect(await db.tombstones.get('workouts:gen-x')).toBeUndefined();
    await db.workouts.put({ id: 'gen-y', name: 'y', kind: 'ride', source: 'generated' } as never);
    await db.workouts.delete('gen-y');
    expect(await db.tombstones.get('workouts:gen-y')).toBeTruthy();
  });
});

describe('a rider\'s change on one device is not undone by another device running a startup job afterwards', () => {
  it('filling a plan\'s reasons: a session moved on the iPhone stays moved after the Mac, opened late, fills its reason', async () => {
    const { fillPlanReasons, putPlan } = await import('../ui/planService');
    const t = today();
    await inStep(async () => {
      await putPlan({ id: 'plan', name: 'P', goal: { kind: 'general', weeks: 8 }, availability: { hours: [3, 1, 1, 1, 1, 0, 3], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight'], pins: [] }, masters: true, start: t, goalDate: addDays(t, 55), requiredCtl: 0, projection: [], appliedAt: new Date().toISOString() } as never);
      await db.planned.bulkPut([
        { id: 'a', date: addDays(t, 1), workoutId: 'lib-thr-2x20', basis: 'power', status: 'planned', planId: 'plan' },
        { id: 'z', date: addDays(t, 2), workoutId: 'lib-z2-60', basis: 'power', status: 'planned', planId: 'plan' },
      ]);
    });
    await wait();
    // On the iPhone the rider moves a session.
    await move('a', addDays(t, 4));
    await folderRound(folder);
    await wait();
    // The Mac opens later and does its one-time job before the folder has handed it the move.
    await at('Mac');
    expect(await fillPlanReasons()).toBeGreaterThanOrEqual(1);
    await folderRound(folder);
    expect((await db.planned.get('a'))!.date).toBe(addDays(t, 4));
    await at('iPhone'); await folderRound(folder);
    expect((await db.planned.get('a'))!.date).toBe(addDays(t, 4));
    // The session the rider did not touch takes the reason the Mac filled in: the job's result still travels.
    expect((await db.planned.get('z'))!.reason).toBeTruthy();
  });

  it('converting walks: a walk the rider renamed on the iPhone keeps its name, and is converted on top of it', async () => {
    const { retargetFootSessions } = await import('../ui/planService');
    const t = today();
    const oldWalk: Workout = { ...generateWalk({ minutes: 30, where: 'outdoor', reason: 'r' }), id: 'g1', name: 'Zone 2 walk 30 min', walk: { minutes: 30, hrLow: 0.6, hrHigh: 0.7 } };
    await inStep(async () => {
      await db.profile.put({ id: 'me', ftp: 200, lthr: 154, maxHr: 186, footLthr: 158, basis: 'hr' } as never);
      await db.workouts.put(oldWalk);
      await db.planned.put({ id: 'p1', date: addDays(t, 1), workoutId: 'g1', basis: 'hr', status: 'planned', planId: 'plan' });
    });
    await wait();
    await db.workouts.put({ ...(await db.workouts.get('g1'))!, name: 'Dog walk' });
    await folderRound(folder);
    await wait();
    await at('Mac');
    expect((await retargetFootSessions(null)).walks).toBe(1);
    await folderRound(folder);
    expect((await db.workouts.get('g1'))!.name).toBe('Dog walk');
    // At its next start the Mac converts the rider's version, and that reaches the iPhone with the name kept.
    expect((await retargetFootSessions(null)).walks).toBe(1);
    await folderRound(folder);
    await at('iPhone'); await folderRound(folder);
    expect(await db.workouts.get('g1')).toMatchObject({ name: 'Dog walk', walk: { minutes: 30, zoneLow: 0, zoneHigh: 3 } });
  });

  it('the planner\'s strength moved onto the Library: a session moved on the iPhone stays moved, with its workout on both', async () => {
    const { moveSessionsToLibrary } = await import('../ui/planService');
    const t = today();
    await inStep(async () => {
      await db.workouts.put(oldStrength('gen-a'));
      await db.planned.put({ id: 'p1', date: addDays(t, 1), workoutId: 'gen-a', basis: 'power', status: 'planned', planId: 'plan' });
    });
    await wait();
    await move('p1', addDays(t, 3));
    await folderRound(folder);
    await wait();
    await at('Mac');
    expect((await moveSessionsToLibrary()).moves).toHaveLength(1);
    // What the job stopped using is let go here only, with no marker sent to the iPhone, whose session still uses it.
    expect(await db.tombstones.get('workouts:gen-a')).toBeUndefined();
    await folderRound(folder);
    const p = (await db.planned.get('p1'))!;
    expect(p.date).toBe(addDays(t, 3));
    expect(await db.workouts.get(p.workoutId)).toBeTruthy();
    await at('iPhone'); await folderRound(folder);
    expect((await db.planned.get('p1'))!.date).toBe(addDays(t, 3));
    expect(await db.workouts.get((await db.planned.get('p1'))!.workoutId)).toBeTruthy();
  });

  it('naming a plan\'s sessions from the Library: a walk moved on the iPhone stays moved, with its workout on both; the ride\'s new name travels', async () => {
    const { nameRideSessions } = await import('../ui/planService');
    const t = today();
    const long = { ...generateSession({ type: 'long', minutes: 180, progression: 0.5, outdoor: true, reason: 'r' }), id: 'gen-long' };
    const walk = { ...generateWalk({ minutes: 45, packKg: 6.8, where: 'outdoor', reason: 'r' }), id: 'gen-walk' };
    await inStep(async () => {
      await db.workouts.bulkPut([long, walk]);
      await db.planned.bulkPut([
        { id: 'pr', date: addDays(t, 1), workoutId: 'gen-long', basis: 'power', status: 'planned', planId: 'plan' },
        { id: 'pw', date: addDays(t, 2), workoutId: 'gen-walk', basis: 'hr', status: 'planned', planId: 'plan' },
      ]);
    });
    await wait();
    await move('pw', addDays(t, 5));
    await folderRound(folder);
    await wait();
    await at('Mac');
    expect(await nameRideSessions()).toBe(2);
    expect((await db.planned.get('pw'))!.workoutId).toBe('gen-named-pw');
    expect(await db.tombstones.get('workouts:gen-walk')).toBeUndefined();
    await folderRound(folder);
    const pw = (await db.planned.get('pw'))!;
    expect(pw.date).toBe(addDays(t, 5));
    expect(await db.workouts.get(pw.workoutId)).toBeTruthy();
    const pr = (await db.planned.get('pr'))!.workoutId;
    expect(pr).not.toBe('gen-long');
    await at('iPhone'); await folderRound(folder);
    expect((await db.planned.get('pw'))!.date).toBe(addDays(t, 5));
    expect(await db.workouts.get((await db.planned.get('pw'))!.workoutId)).toBeTruthy();
    expect((await db.planned.get('pr'))!.workoutId).toBe(pr);
  });

  it('retiring the workouts a plan briefly made: the old one goes from this device only', async () => {
    const { retireCreatedWorkouts } = await import('../ui/planService');
    const t = today();
    await at('Mac');
    await db.workouts.put({ ...generateSession({ type: 'long', minutes: 180, progression: 0.5, outdoor: true, reason: 'r' }), id: 'lib-gen-1', source: 'mine' });
    await untracked(() => db.planned.put({ id: 'p1', date: addDays(t, 1), workoutId: 'lib-gen-1', basis: 'power', status: 'planned', planId: 'plan', updatedAt: '2026-12-01T08:00:00.000Z' }));
    expect(await retireCreatedWorkouts()).toBe(1);
    expect((await db.planned.get('p1'))!.updatedAt).toBe('2026-12-01T08:00:00.001Z');
    expect(await db.workouts.get('lib-gen-1')).toBeUndefined();
    expect(await db.tombstones.get('workouts:lib-gen-1')).toBeUndefined();
  });

  it('two devices doing the same job reach the same session, and settle', async () => {
    const { moveSessionsToLibrary } = await import('../ui/planService');
    const t = today();
    await inStep(async () => {
      await db.workouts.put(oldStrength('gen-a'));
      await db.planned.put({ id: 'p1', date: addDays(t, 1), workoutId: 'gen-a', basis: 'power', status: 'planned', planId: 'plan' });
    });
    await moveSessionsToLibrary();
    await at('Mac'); await moveSessionsToLibrary();
    for (const d of ['Mac', 'iPhone', 'Mac', 'iPhone']) { await at(d); await folderRound(folder); }
    const strip = (p: PlannedWorkout) => JSON.stringify(p);
    const onIphone = strip((await db.planned.get('p1'))!);
    await at('Mac');
    expect(strip((await db.planned.get('p1'))!)).toBe(onIphone);
    expect((await db.planned.get('p1'))!.workoutId).toBe('gen-library-p1');
    expect(await db.workouts.get('gen-library-p1')).toBeTruthy();
    // Settled: nothing more to write.
    folder.writes = [];
    await folderRound(folder);
    expect(folder.writes).toEqual([]);
  });

  it('a done session moved to its recording\'s day by the device does not undo the rider\'s own change to it elsewhere', async () => {
    const { moveDoneToTheirDay } = await import('../sync/syncService');
    const t = today();
    await inStep(async () => {
      await db.rides.put({ id: 'r1', date: addDays(t, -2), name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600 } as never);
      await db.planned.put({ id: 'd1', date: addDays(t, -3), workoutId: 'w', basis: 'power', status: 'completed', activityId: 'r1' });
    });
    await wait();
    // The rider, on the iPhone, rates the session.
    await db.planned.update('d1', { rpe: 7 });
    await folderRound(folder);
    await wait();
    // The Mac (which holds the recording) moves its old copy to the recording's day before it hears of that.
    await at('Mac');
    expect(await moveDoneToTheirDay()).toBe(1);
    await folderRound(folder);
    expect((await db.planned.get('d1'))!.rpe).toBe(7);
  });
});

/** A strength session as the planner built it before 30 Oct 2026. */
function oldStrength(id: string): Workout {
  const ex = (name: string): Exercise => ({ name, sets: 4, reps: '6–8', cue: 'c', equipment: ['dumbbells'] });
  return { id, name: 'Strength A: legs and trunk', kind: 'strength', family: 'recovery', purpose: 'old reason', phases: ['any'], bases: ['power', 'hr'], setting: 'indoor', blocks: [],
    exercises: [ex('Goblet squat'), ex('Dumbbell Romanian deadlift'), ex('Plank')], minutes: 40, estimatedTss: 30, source: 'generated' };
}
