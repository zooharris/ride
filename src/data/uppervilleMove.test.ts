import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, setSetting, untracked } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { folderRound } from './folderSync';
import { availabilityOf, EQUIPMENT_SETS } from '../engine/sweep';
import { addDays, today } from '../engine/load';
import { onScale, plannedLoad, type PlanScale } from '../engine/metrics';
import { workoutStats } from '../engine/workout';
import { libraryById } from '../library/workouts';
import type { PlannedWorkout, Workout } from '../engine/types';

/**
 * Upperville was missing its set, and was step for step the steady ride Clarke's Gap (23 Dec 2026). Corrected, it holds
 * an hour of sweet spot, so each easy day still to come that a plan gave it is pointed at Clarke's Gap instead.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const OLD = 'trail-ss-4x15', SAME = 'trail-long-150';
const SECOND = 'The second long day of the week: this week asks for 2½ hours. Steady zone 2, fuel from the first half hour.';
const STAMP = '2026-12-01T08:00:00.000Z';
const entry = (id: string, over: Partial<PlannedWorkout> = {}): PlannedWorkout =>
  ({ id, date: addDays(today(), 3), workoutId: OLD, basis: 'power', status: 'planned', planId: 'plan', planName: 'P', note: 'Base 2', reason: SECOND, updatedAt: STAMP, ...over });
const job = async () => (await import('../ui/planService')).keepEasyDaysEasy();
const all = async () => new Map((await db.planned.toArray()).map((p) => [p.id, p]));

beforeEach(async () => { await db.delete(); await db.open(); });
afterEach(() => { vi.useRealTimers(); });

describe('which entries change', () => {
  it('each easy day still to come that a plan gave Upperville becomes Clarke’s Gap, and nothing else about it changes', async () => {
    const change = [
      entry('second'),
      entry('today', { date: today() }),
      entry('long', { reason: 'The long ride: this week asks for 2½ hours, building toward 3¼ hours before the taper.' }),
      entry('no-reason', { reason: undefined }),
      entry('sent', { status: 'sent', icuEventId: 7, sentOn: today(), sentBasis: 'hr', basis: 'hr' }),
      entry('moved', { userEdited: true, movedFrom: addDays(today(), 1), movedAt: STAMP }),
      entry('moved-by-coach', { userEdited: true, movedFrom: addDays(today(), 1), movedAt: STAMP, reason: 'Moved so your legs are fresh.' }),
    ];
    await untracked(() => db.planned.bulkPut(change));
    expect(await job()).toBe(change.length);
    const after = await all();
    for (const p of change) expect(after.get(p.id), p.id).toEqual({ ...p, workoutId: SAME, updatedAt: '2026-12-01T08:00:00.001Z' });
    // Once: a second run changes nothing.
    expect(await job()).toBe(0);
    expect(await all()).toEqual(after);
  });

  it('entries the rider chose, done ones, past ones, and days a plan means for sweet spot are left exactly as they are', async () => {
    const keep = [
      entry('by-hand', { planId: undefined, planName: undefined, note: undefined, reason: undefined }),
      entry('replaced', { userEdited: true, replacedAt: STAMP }),
      entry('replaced-then-moved', { userEdited: true, replacedAt: STAMP, movedFrom: addDays(today(), 1), movedAt: STAMP }),
      entry('replaced-before-10-dec', { userEdited: true }),
      entry('added-by-coach', { note: undefined, reason: 'An hour of sweet spot suits you this week.' }),
      entry('done', { date: today(), status: 'completed', activityId: 'r1', done: { minutes: 150 } as never }),
      entry('done-by-hand', { date: today(), status: 'completed', loggedSeconds: 9000 }),
      entry('being-matched', { date: today(), activityId: 'r2', matchedByHand: true }),
      entry('past', { date: addDays(today(), -1), status: 'missed' }),
      entry('sweet-spot-day', { reason: 'Sweet spot: this week asks for 55 minutes just under FTP.' }),
      entry('long-with-tempo', { reason: 'The long ride, with tempo late: this week asks for 2½ hours. Steady zone 2, fuel from the first half hour.' }),
      entry('another-ride', { workoutId: 'trail-ss-3x15' }),
    ];
    const ride = { id: 'r1', date: today(), startTime: `${today()}T08:00:00`, name: 'Upperville', type: 'Ride', sport: 'ride', seconds: 9000, tss: 107 };
    await untracked(async () => { await db.planned.bulkPut(keep); await db.rides.put(ride as never); });
    const before = await all();
    expect(await job()).toBe(0);
    expect(await all()).toEqual(before);
    expect(await db.rides.get('r1')).toEqual(ride);
  });
});

/** Upperville as it was: Clarke's Gap's steps under its own name, and filed as sweet spot. */
const asItWas = (): Workout => { const u = libraryById(OLD)!; return { ...libraryById(SAME)!, id: OLD, name: u.name, subtitle: u.subtitle, family: u.family, phases: u.phases, purpose: u.purpose, physiology: u.physiology }; };

describe('the planned figures stay true', () => {
  it('Clarke’s Gap has the length and the loads the old Upperville had, in both families of metrics', () => {
    const w = libraryById(SAME)!;
    expect(workoutStats(w.blocks).seconds).toBe(9000);
    const load = (s: PlanScale) => onScale(s, () => plannedLoad(w));
    expect([load({ family: 'conventional', scoring: 'steps' }), load({ family: 'conventional', scoring: 'simulated' }), load({ family: 'effective', scoring: 'simulated' })]).toEqual([106, 108, 106]);   // 107.2 then, 107.6 since the Library's rewrite: the same ride to within half a point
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
  it('a plan placed with the old Upperville is offered nothing by the re-check after the change', async () => {
    const START = '2026-11-02';   // a Monday
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${START}T12:00:00`));
    await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', ftp: 230, lthr: 158, maxHr: 178, masters: true } as never);
    for (let i = 84; i >= 1; i--) {
      const date = addDays(START, -i), day = new Date(`${date}T00:00:00`).getDay();
      const [h, share] = { 6: [2, 0.8], 0: [3, 0.68], 3: [1.25, 0.75], 2: [1, 0.85] }[day] ?? [0, 0];
      if (h) await db.rides.put({ id: `h${date}`, date, startTime: `${date}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: h * 3600, tss: Math.round(h * 100 * share * share), normalizedPower: share * 230, averageHr: 135, intensityFactor: share } as never);
      await db.wellness.put({ date, hrv: 50, restingHr: 52, sleepSeconds: 25200 } as never);
    }
    const goal = { kind: 'event' as const, date: addDays(START, 61), name: 'Century', eventType: 'century' as const, priority: 'A' as const };
    const av = availabilityOf(8, 3, EQUIPMENT_SETS['full gym'], { walk: false, run: false });
    // Placed while Upperville was as it was. The app keeps what each Library ride gives a week, so the corrected Library
    // is a fresh start of the app, as it is for the rider.
    db.close();
    vi.resetModules();
    {
      const { LIBRARY } = await import('../library/workouts');
      LIBRARY[LIBRARY.findIndex((w) => w.id === OLD)] = asItWas();
      const was = await start();
      const data = await was.loadAppData();
      await was.applyPlan(data, await was.buildPlan(data, goal, av, true), goal, av, true);
      was.db.close();
    }
    vi.resetModules();
    const { db: now, loadAppData, replan, keepEasyDaysEasy } = await start();
    const placed = await now.planned.orderBy('date').toArray();
    const his = placed.filter((p) => p.workoutId === OLD);
    expect(his.length).toBeGreaterThan(0);
    const plans = await now.plans.toArray();
    expect(await keepEasyDaysEasy()).toBe(his.length);
    // Same days, same order, same everything but the ride's name; the plan's own record is untouched.
    const seen = (p: PlannedWorkout) => ({ ...p, updatedAt: '' });
    expect((await now.planned.orderBy('date').toArray()).map(seen)).toEqual(placed.map((p) => seen(p.workoutId === OLD ? { ...p, workoutId: SAME } : p)));
    expect(await now.plans.toArray()).toEqual(plans);
    for (const n of [0, 1, 2, 5, 7]) {
      vi.setSystemTime(new Date(`${addDays(START, n)}T07:00:00`));
      for (const p of placed.filter((x) => x.date < today())) await now.planned.update(p.id, { status: 'completed' });
      const check = await replan(await loadAppData());
      expect([...check!.changes, ...(check!.later ?? [])].map((c) => `${today()}: ${c.date} ${c.before ?? '-'} → ${c.after ?? '-'}`)).toEqual([]);
    }
  }, 60_000);
});
