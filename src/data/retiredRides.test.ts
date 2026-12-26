import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, setSetting, untracked } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { asPlacedThen } from './uppervilleMove';
import { folderRound } from './folderSync';
import { availabilityOf, EQUIPMENT_SETS } from '../engine/sweep';
import { addDays, today } from '../engine/load';
import { contribution } from '../engine/contribution';
import { flattenSteps, workoutStats } from '../engine/workout';
import { middleOf } from '../engine/ranges';
import { LIBRARY, libraryById } from '../library/workouts';
import type { PlannedWorkout, Workout } from '../engine/types';

/**
 * Fort Hunt was thirty minutes of easy riding, step for step Reston, and is a ride of twenty since 24 Dec 2026, under an id
 * of its own. A calendar that holds the old one keeps its thirty minutes, whoever put it there (library/formerly).
 */
// A save starts the device sync four seconds later, by when these tests have closed or deleted the database it reads.
vi.mock('./inStep', async (original) => ({ ...(await original<typeof import('./inStep')>()), stepSoon: () => undefined }));
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const OLD = 'b1-rec-30', SAME = 'lib-spin-30', NEW = 'b1-rec-20';
const STAMP = '2026-12-01T08:00:00.000Z';
const entry = (id: string, over: Partial<PlannedWorkout> = {}): PlannedWorkout =>
  ({ id, date: addDays(today(), 3), workoutId: OLD, basis: 'power', status: 'planned', planId: 'plan', planName: 'P', note: 'Base 2', reason: 'An easy ride.', updatedAt: STAMP, ...over });
const HAND = { planId: undefined, planName: undefined, note: undefined, reason: undefined };
const job = async () => (await import('../ui/planService')).keepRetiredRides();
const all = async () => new Map((await db.planned.toArray()).map((p) => [p.id, p]));

beforeEach(async () => { await db.delete(); await db.open(); });
afterEach(() => { vi.useRealTimers(); });

/** Fort Hunt as it was: thirty minutes, one easy step. */
const asItWas = (): Workout => { const f = libraryById(NEW)!; return { ...f, id: OLD, subtitle: 'Recovery 30, very light', blocks: f.blocks.map((b) => ({ ...b, seconds: 1800 }) as typeof b) }; };

describe('the ride that stands in its place', () => {
  it('Reston has its length, its effort and its load; the new Fort Hunt is twenty minutes, under another id; the old id is no ride of its own', () => {
    const was = asItWas(), now = libraryById(SAME)!;
    expect(flattenSteps(now.blocks).map((s) => [s.seconds, middleOf(s)])).toEqual(flattenSteps(was.blocks).map((s) => [s.seconds, middleOf(s)]));
    expect(workoutStats(now.blocks)).toEqual(workoutStats(was.blocks));
    expect([now.family, now.bases, now.setting, now.tags!.outdoor]).toEqual([was.family, was.bases, was.setting, was.tags!.outdoor]);
    expect(libraryById(NEW)).toMatchObject({ name: 'Fort Hunt', family: 'recovery' });
    expect(contribution(libraryById(NEW)!).minutes).toBe(20);
    expect(LIBRARY.some((w) => w.id === OLD)).toBe(false);
    expect(libraryById(OLD)).toBe(now);
  });
});

describe('which entries change', () => {
  it('each one still to come, the plan’s and the rider’s own alike, becomes Reston, once, and nothing else about it changes', async () => {
    const change = [entry('plan'), entry('today', { date: today() }), entry('by-hand', HAND), entry('replaced', { userEdited: true, replacedAt: STAMP }), entry('coach', { note: undefined }),
      entry('sent', { status: 'sent', icuEventId: 7, sentOn: today(), sentBasis: 'hr', basis: 'hr' }), entry('moved', { userEdited: true, movedFrom: addDays(today(), 1), movedAt: STAMP })];
    await untracked(() => db.planned.bulkPut(change));
    expect(await job()).toBe(change.length);
    const after = await all();
    for (const p of change) expect(after.get(p.id), p.id).toEqual({ ...p, workoutId: SAME, updatedAt: '2026-12-01T08:00:00.001Z' });
    expect(await job()).toBe(0);
    expect(await all()).toEqual(after);
  });
  it('done and past ones are stored as they were, and the new Fort Hunt is never touched', async () => {
    const keep = [entry('done', { date: today(), status: 'completed', activityId: 'r1' }), entry('being-matched', { date: today(), activityId: 'r2', matchedByHand: true }),
      entry('past', { date: addDays(today(), -1), status: 'missed' }), entry('new', { workoutId: NEW }), entry('new-by-hand', { ...HAND, workoutId: NEW }), entry('another-ride', { workoutId: 'trail-ss-3x15' })];
    await untracked(() => db.planned.bulkPut(keep));
    const before = await all();
    expect(await job()).toBe(0);
    expect(await all()).toEqual(before);
    // Read, though, each holds the thirty minutes it was.
    expect(Object.fromEntries(asPlacedThen(keep).map((p) => [p.id, p.workoutId]))).toEqual({ done: SAME, 'being-matched': SAME, past: SAME, new: NEW, 'new-by-hand': NEW, 'another-ride': 'trail-ss-3x15' });
  });
});

describe('one already ridden, and a star', () => {
  it('thirty minutes ridden as asked is judged as thirty minutes', async () => {
    const { loadAppData, findWorkout } = await import('../ui/store');
    const { scoreRide } = await import('../engine/compliance');
    const date = addDays(today(), -2);
    await untracked(async () => {
      await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 200, lthr: 160, maxHr: 180 } as never);
      await db.planned.put(entry('done', { ...HAND, date, status: 'completed', activityId: 'r' }));
      await db.rides.put({ id: 'r', date, startTime: `${date}T08:00:00`, name: 'Fort Hunt', type: 'Ride', sport: 'ride', seconds: 1800, movingSeconds: 1800, tss: 13, icuLoad: 13, normalizedPower: 100, averagePower: 100, averageHr: 105, intensityFactor: 0.5, effectiveFrom: 'recording', effectivePower: 100, effectiveLoad: 13 } as never);
    });
    const data = await loadAppData(), w = findWorkout(data.mine, data.planned[0].workoutId)!;
    expect(w.id).toBe(SAME);
    expect(scoreRide(w, data.rides[0]).verdict).toBe('nailed');
    expect(findWorkout([], OLD)!.id).toBe(SAME);     // and by the id a recording or a plan’s own record kept
    expect((await db.planned.get('done'))!.workoutId).toBe(OLD);
  });
});

describe('across the rider’s devices', () => {
  type Dump = Record<string, unknown[]>;
  const NAMES = ['profile', 'settings', 'workouts', 'planned', 'plans', 'tombstones'];
  const devices = new Map<string, Dump>();
  let on = '';
  const at = async (name: string) => {
    if (on) { const d: Dump = {}; for (const n of NAMES) d[n] = await db.table(n).toArray(); devices.set(on, d); }
    await db.delete(); await db.open();
    const d = devices.get(name);
    if (d) await untracked(async () => { for (const n of NAMES) await db.table(n).bulkPut(d[n] as never[]); });
    else { await setSetting('deviceId', `${name}-aaaa`); await setSetting(DEVICE_VIA, 'folder'); }
    on = name;
  };

  it('two devices doing it agree; a move made meanwhile on a device on the older version stands, and is changed on top of', async () => {
    const folder = new MemoryFolder();
    await at('Mac');
    await untracked(() => db.planned.bulkPut([entry('a'), entry('b')]));
    await folderRound(folder);
    await at('iPhone'); await folderRound(folder, { join: true });
    // The iPhone, still on the older version, moves one. The Mac does its job before it hears of it.
    const { movePlanned } = await import('../ui/planService');
    await movePlanned((await db.planned.get('b'))!, addDays(today(), 5));
    await folderRound(folder);
    await at('Mac');
    expect(await job()).toBe(2);
    await folderRound(folder);
    expect(await db.planned.get('b')).toMatchObject({ workoutId: OLD, date: addDays(today(), 5) });
    expect(await job()).toBe(1);
    await folderRound(folder);
    // The iPhone hears of both, keeps the move, and has nothing left to do once it is updated.
    await at('iPhone'); await folderRound(folder);
    const phone = await all();
    expect(phone.get('a')).toMatchObject({ workoutId: SAME, date: addDays(today(), 3) });
    expect(phone.get('b')).toMatchObject({ workoutId: SAME, date: addDays(today(), 5), userEdited: true });
    expect(await job()).toBe(0);
    await at('Mac'); await folderRound(folder);
    expect(await all()).toEqual(phone);
  });
});

/** The app's own modules, loaded afresh after vi.resetModules. */
const start = async () => ({ ...(await import('./db')), ...(await import('../ui/store')), ...(await import('../ui/planService')) });

describe('no session moves', () => {
  it.each([
    { hours: 12, days: 4, until: 61, eventType: 'time-trial' as const, mornings: [0, 1, 2, 5, 7, 9, 10] },
    { hours: 12, days: 6, until: 103, eventType: 'time-trial' as const, mornings: [1, 3, 5, 7, 9, 10] },
  ])('a plan placed with the old Fort Hunt is offered nothing by the re-check that it would not have been without it ($hours hours over $days days)', async ({ hours, days, until, eventType, mornings }) => {
    const START = '2026-11-02';   // a Monday
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${START}T12:00:00`));
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 230, lthr: 158, maxHr: 178, masters: false } as never);
    for (let i = 84; i >= 1; i--) {
      const date = addDays(START, -i), day = new Date(`${date}T00:00:00`).getDay();
      const [h, share] = { 6: [1.25, 0.66], 3: [0.75, 0.65] }[day] ?? [0, 0];
      if (h) await db.rides.put({ id: `h${date}`, date, startTime: `${date}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: h * 3600, tss: Math.round(h * 100 * share * share), normalizedPower: share * 230, averageHr: 135, intensityFactor: share } as never);
      await db.wellness.put({ date, hrv: 50, restingHr: 52, sleepSeconds: 25200 } as never);
    }
    const goal = { kind: 'event' as const, date: addDays(START, until), name: 'The event', eventType, priority: 'A' as const };
    const av = availabilityOf(hours, days, EQUIPMENT_SETS['full gym'], { walk: false, run: false });
    // Placed while Fort Hunt was as it was. The app keeps what each Library ride gives a week, so the corrected Library
    // is a fresh start of the app, as it is for the rider.
    /** What the re-check offers on each morning, everything before it ridden as planned; the calendar is put back after. */
    const offered = async (m: Awaited<ReturnType<typeof start>>) => {
      const had = await m.db.planned.toArray(), out: string[] = [];
      for (const n of mornings) {
        vi.setSystemTime(new Date(`${addDays(START, n)}T07:00:00`));
        for (const p of had.filter((x) => x.date < today())) {
          const w = libraryById(p.workoutId === OLD ? SAME : p.workoutId), s = w?.kind === 'ride' ? workoutStats(w.blocks, 'conventional') : undefined;
          if (s) await m.db.rides.put({ id: `rode-${p.id}`, date: p.date, startTime: `${p.date}T08:00:00`, name: w!.name, type: 'Ride', sport: 'ride', seconds: s.seconds, tss: s.tss } as never);
          await m.db.planned.update(p.id, { status: 'completed', ...(s ? { activityId: `rode-${p.id}` } : {}) });
        }
        const check = await m.replan(await m.loadAppData());
        out.push(...[...check!.changes, ...(check!.later ?? [])].map((c) => `${today()}: ${c.date} ${c.before ?? '-'} → ${c.after ?? '-'}`.replace(/Fort Hunt/g, 'Reston')));
      }
      vi.setSystemTime(new Date(`${START}T12:00:00`));
      await m.db.rides.bulkDelete(had.map((p) => `rode-${p.id}`)); await m.db.planned.clear(); await m.untracked(() => m.db.planned.bulkPut(had));
      return out;
    };
    db.close();
    vi.resetModules();
    let before: string[];
    {
      const { LIBRARY } = await import('../library/workouts');
      LIBRARY[LIBRARY.findIndex((w) => w.id === NEW)] = asItWas();
      const elden = LIBRARY.findIndex((w) => w.id === 'in-recovery-30'); LIBRARY[elden] = { ...LIBRARY[elden], setting: 'indoor' };
      delete (await import('../library/formerly')).RETIRED_RIDES[OLD];
      const was = await start();
      const data = await was.loadAppData();
      await was.applyPlan(data, await was.buildPlan(data, goal, av, true), goal, av, true);
      before = await offered(was);
      was.db.close();
    }
    vi.resetModules();
    const app = await start(), { db: now, keepRetiredRides } = app;
    const placed = await now.planned.orderBy('date').toArray();
    const his = placed.filter((p) => p.workoutId === OLD);
    expect(his.length).toBeGreaterThan(0);
    const plans = await now.plans.toArray();
    expect(await keepRetiredRides()).toBe(his.length);
    // Same days, same order, same everything but the ride's name; the plan's own record is untouched.
    const seen = (p: PlannedWorkout) => ({ ...p, updatedAt: '' });
    expect((await now.planned.orderBy('date').toArray()).map(seen)).toEqual(placed.map((p) => seen(p.workoutId === OLD ? { ...p, workoutId: SAME } : p)));
    expect(await now.plans.toArray()).toEqual(plans);
    expect((await offered(app)).filter((x) => !before.includes(x))).toEqual([]);
    now.close();
  }, 120_000);
});
