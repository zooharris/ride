import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, setSetting, untracked } from './db';
import { DEVICE_VIA } from './devicesync';
import { MemoryFolder } from './folder/store';
import { asPlacedThen } from './uppervilleMove';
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
// A save starts the device sync four seconds later, by when these tests have closed or deleted the database it reads.
vi.mock('./inStep', async (original) => ({ ...(await original<typeof import('./inStep')>()), stepSoon: () => undefined }));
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

describe('an old Upperville already ridden', () => {
  it('counts in the week as the easy long ride it was; one the rider chose, or a plan meant for sweet spot, as what it is now', async () => {
    const { pastPlanSessions } = await import('../ui/planService');
    const done = { status: 'completed' as const, activityId: 'r' };
    const planned = [entry('easy', { ...done, date: '2026-12-28' }), entry('chosen', { ...done, date: '2026-12-29', userEdited: true, replacedAt: STAMP }), entry('meant', { ...done, date: '2026-12-30', reason: 'Sweet spot: this week asks for 55 minutes just under FTP.' })];
    const seen = pastPlanSessions({ planned: asPlacedThen(planned), mine: [] } as never, '2026-12-27', '2026-12-31');
    expect(seen.map((x) => [x.date, x.workout.id, x.type])).toEqual([['2026-12-28', SAME, 'endurance'], ['2026-12-29', OLD, 'sweetspot'], ['2026-12-30', OLD, 'sweetspot']]);
  });
});

describe('an old Upperville already ridden is compared with the ride it was', () => {
  const P = { ...DEFAULT_PROFILE, id: 'me', ftp: 200, lthr: 160, maxHr: 180 };
  const time = Array.from({ length: 9000 }, (_, i) => i);
  /** Two and a half hours held in zone 2: the old ride, ridden as asked. */
  const streams = { time, watts: time.map(() => 132), heartrate: time.map(() => 130) };
  const ride = (id: string, date: string) => ({ id, date, startTime: `${date}T08:00:00`, name: 'Upperville', type: 'Ride', sport: 'ride', seconds: 9000, movingSeconds: 9000, tss: 107, icuLoad: 107, normalizedPower: 132, averagePower: 132, averageHr: 130, intensityFactor: 0.66, effectiveFrom: 'recording', effectivePower: 132, effectiveLoad: 107 });
  const rode = (id: string, date: string, over: Partial<PlannedWorkout> = {}) => entry(id, { date, status: 'completed', activityId: `r-${id}`, ...over });
  const CHOSEN = { planId: undefined, planName: undefined, note: undefined, reason: undefined };

  it('its page, its read and the hard-session judging behind FTP all hold it to Clarke’s Gap; the stored entry is untouched', async () => {
    const { loadAppData, findWorkout } = await import('../ui/store');
    const { curveContext, curveRecord } = await import('../ui/powerCurves');
    const { buildReads, readsInput } = await import('../ui/reads');
    const { scoreRide } = await import('../engine/compliance');
    const planned = [rode('easy', '2026-12-20'), rode('later', '2026-12-28'), rode('chosen-then', '2026-12-19', CHOSEN), rode('chosen-now', '2026-12-29', CHOSEN), rode('meant', '2026-12-30', { reason: 'Sweet spot: this week asks for 55 minutes just under FTP.' })];
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T12:00:00'));
    await untracked(async () => {
      await db.profile.put(P as never);
      await db.planned.bulkPut(planned);
      await db.rides.bulkPut(planned.map((p) => ride(p.activityId!, p.date)) as never[]);
    });
    const data = await loadAppData();
    const against = Object.fromEntries(data.planned.map((p) => [p.id, p.workoutId]));
    expect(against).toEqual({ easy: SAME, later: SAME, 'chosen-then': SAME, 'chosen-now': OLD, meant: OLD });
    // The activity page and the list: time and load against the plan.
    const says = (id: string) => scoreRide(findWorkout(data.mine, against[id])!, data.rides.find((r) => r.id === `r-${id}`)!).verdict;
    expect(['easy', 'later', 'chosen-then'].map(says)).toEqual(['nailed', 'nailed', 'nailed']);
    expect(says('chosen-now')).not.toBe('nailed');
    // The hard sessions behind an FTP suggestion: this was not one.
    const ctx = curveContext(data.profile, data.planned, (id) => findWorkout(data.mine, id));
    const judged = (id: string) => curveRecord(data.rides.find((r) => r.id === `r-${id}`)!, streams, ctx).verdict?.kind;
    expect(['easy', 'later', 'chosen-then', 'chosen-now'].map(judged)).toEqual([undefined, undefined, undefined, 'short']);
    // The read kept for each activity names the ride it was; one kept from before is made again.
    await untracked(() => db.reads.put({ id: 'r-easy', planned: { workoutId: OLD, name: 'Upperville', steps: [], verdict: { kind: 'short' } } } as never));
    await buildReads(readsInput(data));
    expect((await db.reads.get('r-easy'))?.planned).toMatchObject({ workoutId: SAME });
    expect((await db.reads.get('r-easy'))?.planned?.verdict).toBeUndefined();
    expect((await db.planned.toArray()).every((p) => p.workoutId === OLD)).toBe(true);
  });

  it('a verdict kept while it was held to the corrected ride is judged again', async () => {
    const { buildPowerCurves, curveContext, curveRecord } = await import('../ui/powerCurves');
    const { loadAppData, findWorkout } = await import('../ui/store');
    const date = addDays(today(), -3), p = rode('easy', date);
    await untracked(async () => { await db.profile.put(P as never); await db.planned.put(p); await db.rides.put(ride('r-easy', date) as never); await db.streams.put({ id: 'r-easy', ...streams, at: new Date().toISOString() } as never); });
    const data = await loadAppData(), find = (id: string) => findWorkout(data.mine, id);
    const wrong = curveRecord(data.rides[0], streams, curveContext(data.profile, [p], find));
    expect(wrong.verdict?.kind).toBe('short');
    await untracked(() => db.powerCurves.put(wrong as never));
    await new Promise<void>((done) => { let stop = () => undefined as void; stop = buildPowerCurves(data.rides, (x) => { if (x.done >= x.total) { stop(); done(); } }, curveContext(data.profile, data.planned, find)); });
    expect((await db.powerCurves.get('r-easy'))?.verdict).toBeUndefined();
  });
});

/** The app's own modules, loaded afresh after vi.resetModules. */
const start = async () => ({ ...(await import('./db')), ...(await import('../ui/store')), ...(await import('../ui/planService')) });

describe('no session moves', () => {
  it.each([
    { hours: 8, days: 3, until: 61, eventType: 'century' as const, mornings: [0, 1, 2, 5, 7, 9, 10] },
    { hours: 10, days: 5, until: 117, eventType: 'gran-fondo' as const, mornings: [1, 3, 5, 7, 9, 10] },
  ])('a plan placed with the old Upperville is offered nothing by the re-check that it would not have been without it ($hours hours over $days days)', async ({ hours, days, until, eventType, mornings }) => {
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
    const goal = { kind: 'event' as const, date: addDays(START, until), name: 'The event', eventType, priority: 'A' as const };
    const av = availabilityOf(hours, days, EQUIPMENT_SETS['full gym'], { walk: false, run: false });
    // Placed while Upperville was as it was. The app keeps what each Library ride gives a week, so the corrected Library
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
        out.push(...[...check!.changes, ...(check!.later ?? [])].map((c) => `${today()}: ${c.date} ${c.before ?? '-'} → ${c.after ?? '-'}`.replace(/Upperville/g, 'Clarke’s Gap')));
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
      LIBRARY[LIBRARY.findIndex((w) => w.id === OLD)] = asItWas();
      const was = await start();
      const data = await was.loadAppData();
      await was.applyPlan(data, await was.buildPlan(data, goal, av, true), goal, av, true);
      before = await offered(was);
      was.db.close();
    }
    vi.resetModules();
    const app = await start(), { db: now, keepEasyDaysEasy } = app;
    const placed = await now.planned.orderBy('date').toArray();
    const his = placed.filter((p) => p.workoutId === OLD);
    expect(his.length).toBeGreaterThan(0);
    const plans = await now.plans.toArray();
    // The case the planner has to allow for: it never picks a ride twice in a week, and here the calendar has one twice.
    const week = (d: string) => addDays(d, -((new Date(`${d}T00:00:00`).getDay() + 6) % 7));
    expect(his.some((u) => placed.some((p) => p.workoutId === SAME && week(p.date) === week(u.date)))).toBe(true);
    expect(await keepEasyDaysEasy()).toBe(his.length);
    // Same days, same order, same everything but the ride's name; the plan's own record is untouched.
    const seen = (p: PlannedWorkout) => ({ ...p, updatedAt: '' });
    expect((await now.planned.orderBy('date').toArray()).map(seen)).toEqual(placed.map((p) => seen(p.workoutId === OLD ? { ...p, workoutId: SAME } : p)));
    expect(await now.plans.toArray()).toEqual(plans);
    expect((await offered(app)).filter((x) => !before.includes(x))).toEqual([]);
    now.close();
  }, 120_000);
});
