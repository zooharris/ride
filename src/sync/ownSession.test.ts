import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A ride belongs to the session it was ridden for (24 Dec 2026). An endurance ride ridden in the player was also
 * credited to a ramp test planned the next day, and an FTP of 156 W was offered in place of 255. The whole path is run
 * here, the real sync included: the player saves the ride, sends it, and the data service hands its own copy back.
 */
const svc = vi.hoisted(() => ({ connected: true, fail: false, late: false, n: 0, shift: 0, served: [] as Array<Record<string, unknown>>, ready: [] as Array<Record<string, unknown>> }));
vi.mock('./intervals', async (orig) => {
  const real = await orig<typeof import('./intervals')>();
  return {
    ...real,
    testConnection: async () => ({}), fetchWellness: async () => [], fetchPowerCurve: async () => [],
    fetchRides: async () => structuredClone(svc.served).map((a) => real.toRide(a as never)),
    uploadActivityFile: async (_c: unknown, _f: unknown, o: { name: string }) => {
      if (svc.fail) throw new Error('Intervals.icu could not be reached.');
      const id = `i${++svc.n}`, start = local(t0 + svc.shift);
      (svc.late ? svc.ready : svc.served).push({ id, name: o.name, type: 'VirtualRide', start_date_local: start, moving_time: 3600, elapsed_time: 3600, icu_average_watts: 160 });
      return id;
    },
    deleteActivity: async () => {}, updateActivityEffort: async () => {}, updateActivityDescription: async () => {}, updateActivityType: async () => {},
  };
});
vi.mock('../data/devicesync', async (orig) => ({ ...(await orig<typeof import('../data/devicesync')>()), schedulePush: vi.fn(), syncDevices: vi.fn(async () => {}) }));

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const { db, setSetting } = await import('../data/db');
const { addDays, today } = await import('../engine/load');
const { LIBRARY } = await import('../library/workouts');
const { matchHistory, pairRecordings, recheckMatches, syncAll } = await import('./syncService');
const { sendWaitingRides, uploadRide } = await import('../player/rides');
type Planned = import('../engine/types').PlannedWorkout;
type Ride = import('../engine/types').Ride;

const pad = (n: number) => String(n).padStart(2, '0');
function local(ms: number) { const x = new Date(ms); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}:${pad(x.getSeconds())}`; }
const d = today(), t0 = new Date(`${d}T18:00:00`).getTime();
const ridden = LIBRARY.find((w) => w.id === 'b1-z2-seated-85')!, other = LIBRARY.find((w) => w.id === 'lib-z2-105')!;
const plan = (id: string, workoutId: string, date = d): Planned => ({ id, date, workoutId, basis: 'power', status: 'planned' });
const recording = () => ({ id: 'rec1', status: 'finished' as const, startedAt: local(t0), startMs: t0, date: d, name: ridden.name, basis: 'power' as const, ftp: 255, lthr: 160,
  samples: Array.from({ length: 3600 }, (_, t) => ({ t, w: 160, hr: 130, rpm: 88 })), laps: [], events: [], timerSeconds: 3600, distanceM: 0, savedMs: 0, workoutId: ridden.id, plannedId: 'mine' });
const commute = { id: 'i900', name: 'Morning Ride', type: 'Ride', start_date_local: `${d}T07:00:00`, moving_time: 5400, elapsed_time: 5500, icu_average_watts: 170 };
const get = (id: string) => db.planned.get(id);
const holding = async (rideId: string) => (await db.planned.toArray()).filter((p) => p.activityId === rideId).map((p) => p.id);

beforeEach(async () => {
  await matchHistory().catch(() => undefined);
  Object.assign(svc, { fail: false, late: false, n: 0, shift: 0, served: [], ready: [] });
  await db.delete(); await db.open();
  await setSetting('intervals', { athleteId: 'i1', apiKey: 'k' });
  await setSetting('historyLevelV1', true);
  await db.profile.put({ id: 'me', name: 'T', ftp: 255, lthr: 160, maxHr: 185, basis: 'power' } as never);
  await db.recordings.put(recording() as never);
});

describe('a ride and a test planned: the ride ridden in the player', () => {
  const HOURS = 3600_000;
  for (const [what, testOn, shift] of [['the same day', d, 0], ['the next day, the service dating its copy the next day', addDays(d, 1), 10 * HOURS], ['the day before, the service dating its copy the day before', addDays(d, -1), -19 * HOURS]] as const) {
    it(`a ramp test ${what}: the ride is its own session's, the test stays undone`, async () => {
      svc.shift = shift;
      await db.planned.bulkPut([plan('mine', ridden.id), plan('atest', 'lib-ramp', testOn)]);
      const r = await uploadRide('rec1');
      expect(await holding(r.activityId!)).toEqual(['mine']);
      await syncAll(); await recheckMatches();
      expect(await holding('i1')).toEqual(['mine']);
      expect((await get('atest'))!.status).not.toBe('completed');
      expect(await db.rides.count()).toBe(1);
    });
  }
  it('an ordinary ride planned the next day is not completed by it either', async () => {
    svc.shift = 10 * HOURS;
    await db.planned.bulkPut([plan('mine', ridden.id), plan('another', other.id, addDays(d, 1))]);
    await uploadRide('rec1');
    expect(await holding('i1')).toEqual(['mine']);
    expect((await get('another'))!.status).toBe('planned');
  });
  it('the send fails, another ride of that day comes in, and the send goes through later: each step leaves the ride with its session', async () => {
    svc.fail = true;
    await db.planned.bulkPut([plan('mine', ridden.id), plan('atest', 'lib-ramp')]);
    const own = (await uploadRide('rec1')).activityId!;
    svc.served = [commute];
    await syncAll();
    expect(await get('mine')).toMatchObject({ status: 'completed', activityId: own });
    svc.fail = false;
    await sendWaitingRides(); await syncAll(); await recheckMatches();
    expect(await holding('i1')).toEqual(['mine']);
    expect(await holding('i900')).toEqual([]);
    expect((await get('atest'))!.status).toBe('planned');
  });
  it('the service has the ride but does not list it yet, with another ride of that day already there', async () => {
    svc.late = true; svc.served = [];
    await db.planned.bulkPut([plan('mine', ridden.id), plan('atest', 'lib-ramp')]);
    const own = (await uploadRide('rec1')).activityId!;
    svc.served = [commute];
    await syncAll();
    expect(await get('mine')).toMatchObject({ activityId: own });
    svc.served.push(...svc.ready);
    await syncAll();
    expect(await holding('i1')).toEqual(['mine']);
    expect((await get('atest'))!.status).toBe('planned');
  });
});

describe('a fitness test is not completed by whatever ride was on its day', () => {
  const of = (id: string) => LIBRARY.find((w) => w.id === id);
  const ride = (name: string, o: Partial<Ride> = {}): Ride => ({ id: 'x', name, date: d, startTime: `${d}T09:00:00`, type: 'Ride', sport: 'ride', seconds: 3600, ...o });
  it('a ride from a bike computer or a file, under any other name, leaves every kind of test undone', () => {
    for (const id of ['lib-ramp', 'lib-20min', 'lib-stc', 'lib-lthr-30']) {
      expect(pairRecordings([plan('t', id)], [ride('Herndon Road Cycling')], of).size).toBe(0);
      expect(pairRecordings([plan('t', id)], [ride(ridden.name)], of).size).toBe(0);
    }
  });
  it('the test itself still completes it: by its name, by a name that says so, and by Intervals.icu\'s pairing', () => {
    expect(pairRecordings([plan('t', 'lib-ramp')], [ride('Ramp Test')], of).size).toBe(1);
    expect(pairRecordings([plan('t', 'lib-ramp')], [ride('Zwift - Ramp Test Lite')], of).size).toBe(1);
    expect(pairRecordings([{ ...plan('t', 'lib-20min'), icuEventId: 7 }], [ride('Indoor Cycling', { pairedEventId: 7 })], of).size).toBe(1);
  });
  it('one completed before the rule keeps its recording', () => {
    expect(pairRecordings([{ ...plan('t', 'lib-ramp'), status: 'completed', activityId: 'x' }], [ride('Herndon Road Cycling')], of).get('t')?.id).toBe('x');
  });
  it('with a ride planned too, the ride takes the recording and the test does not', () => {
    const m = pairRecordings([plan('t', 'lib-ramp'), plan('r', other.id)], [ride('Herndon Road Cycling')], of);
    expect([...m.keys()]).toEqual(['r']);
  });
});
