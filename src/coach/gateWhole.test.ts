import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The coach's gate for Apple Health, held over everything the coach is ever sent (24 Dec 2026): the day's judgment, the
 * daily note and answers, the Progress page's and the Lab's text, a chart, a part of an activity, the ride's cues and
 * the threshold evidence. With "no": a rider whose only data came from Apple Health has none of it sent; a rider with
 * both is sent exactly what they would be if Apple Health had never been read, and the words that say so.
 */
import { db, setSetting, DEFAULT_PROFILE } from '../data/db';
import { healthSource, takeReadings } from '../data/sources';
import { addDays, today } from '../engine/load';
import type { Profile, Ride } from '../engine/types';
import { answerHealth, coachView, earlierAllowed, forCoach, gateNote, WITHHELD_LINE, WITHHELD_NOTE } from './gate';
import { buildPacket } from './packet';
import { notePrompt, questionSystem } from './claude';
import { cuePrompt } from './rideCues';
import { scoreActivity } from '../sync/syncService';
import { markOldFills, HEALTH_PROGRESS, HEALTH_READ, readHealth, type HealthPort } from '../health';
import { withoutFill } from '../data/healthFill';
import { judgeInputs } from '../ui/judgeService';
import { coachContext } from '../ui/coachContext';
import { chartFacts, coachPage, pageFacts } from '../ui/screens/Progress';
import { sentFacts } from '../ui/ProgressCoach';
import { rideHistory } from '../ui/screens/Player';
import { loadEvidence } from '../ui/thresholdService';
import { fitnessFromRides } from '../ui/derived';
import { applyPlan, buildPlan, getActivePlan, replan } from '../ui/planService';
import { loadAppData } from '../ui/store';
import { LIBRARY } from '../library/workouts';
import { partAllowed } from '../ui/partCoach';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const back = (n: number) => addDays(T, -n);

const watchRide = (n: number, o: Partial<Ride> = {}): Ride => ({ id: `h${n}`, date: back(n), startTime: `${back(n)}T06:11:00`, name: `Zebra ${n}`, type: 'Ride', sport: 'ride', seconds: 7861, tss: 177, tssBasis: 'heart-rate', averageHr: 171, maxHr: 191, health: 'Apple Watch', source: 'file', ...o });
const ownRide = (n: number): Ride => ({ id: `o${n}`, date: back(n), startTime: `${back(n)}T17:00:00`, name: 'Evening ride', type: 'Ride', sport: 'ride', seconds: 3600, tss: 50, tssBasis: 'power', normalizedPower: 177, averagePower: 170, ftpAtRide: 250, averageHr: 135, maxHr: 160 });
/** A ride with neither power nor heart rate of its own. */
const bareRide = (n: number): Ride => { const r: Ride = { id: 'bare', date: back(n), startTime: `${back(n)}T12:00:00`, name: 'Lunch loop', type: 'Ride', sport: 'ride', seconds: 5400 }; scoreActivity(r, null); return r; };

async function base(): Promise<void> {
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, id: 'me', name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, weightKg: 70 } as never);
  await setSetting('coachKey', 'sk-ant-test-key-0000000000000000');
  await setSetting('coachProvider', 'anthropic');
}
async function plan(): Promise<void> {
  const data = await loadAppData();
  const av = { hours: [3, 1, 1.5, 1, 1.5, 1, 3], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight'] as never, pins: [], may: { strength: true, mobility: true, walk: true, run: false } };
  const goal = { kind: 'event' as const, date: addDays(T, 80), name: 'Century', eventType: 'century' as const, distanceKm: 161, climbingM: 900, priority: 'A' as const };
  await applyPlan(data, await buildPlan(data, goal, av, true), goal, av, true);
  // The sessions' reasons may quote a morning, and are not sent while something is held back: left out of both riders here.
  for (const p of await db.planned.toArray()) await db.planned.update(p.id, { reason: undefined });
}
const mixedDays = () => Array.from({ length: 35 }, (_, i) => ({ date: back(i), hrv: 60 + (i % 5), restingHr: 50 + (i % 3) }));

/** Everything the coach can be sent, as text, by the paths the app sends it. */
async function everything(): Promise<Record<string, string>> {
  const data = await loadAppData(), shares = false, active = await getActivePlan();
  const check = active ? await replan(data) : null;
  const ctx = coachContext(data, shares, T, active);
  const packet = buildPacket((await judgeInputs(data, check)).packet);
  const from = back(90), curves = await db.powerCurves.toArray();
  const page = coachPage({ data, shares, facts: pageFacts({ data, from, to: T, range: '3m', series: fitnessFromRides(data.rides), curves, tests: [], plan: active, earliest: data.rides.at(-1)?.date ?? from }), from, to: T, range: '3m', curves, tests: [], plan: active, earliest: data.rides.at(-1)?.date ?? from });
  const cdata = await coachView(data);
  const w = LIBRARY.find((x) => x.kind === 'ride' && x.setting !== 'outdoor')!;
  return {
    judgment: packet, note: notePrompt(ctx), answer: questionSystem(ctx, [], packet), answerWithoutPacket: questionSystem(ctx),
    page: JSON.stringify({ ...sentFacts(page.data, page.facts, page.from, T), profile: undefined }),
    chart: JSON.stringify({ ...chartFacts(['fitness', 'fatigue', 'form', 'load', 'readiness', 'hrv', 'sleep', 'restinghr', 'weight', 'efficiency', 'drift'], from, T, fitnessFromRides(cdata.rides), cdata), profile: undefined }),
    cues: cuePrompt(w, rideHistory(forCoach(data, false), w)).user,
    evidence: JSON.stringify((await loadEvidence(cdata))?.lines),
  };
}

describe('a rider whose only data came from Apple Health, who said no', () => {
  beforeEach(async () => {
    await base();
    await takeReadings(healthSource('Apple Watch'), Array.from({ length: 35 }, (_, i) => ({ date: back(i), hrv: 123, restingHr: 37, sleepSeconds: 6.3 * 3600, respiration: 19.7, spO2: 91, weightKg: 81.3 })));
    for (const n of [0, 1, 3, 5, 8, 12, 20, 27]) await db.rides.put(watchRide(n));
    await answerHealth('no', 'anthropic');
  });
  it('none of it is in anything the coach is sent, and each says some was withheld', async () => {
    const all = await everything();
    for (const [what, text] of Object.entries(all)) {
      expect(text, what).not.toMatch(/Zebra|\b123\b|\b37 ?bpm|\b171\b|\b191\b|7861|\b131 min|\b177\b|19\.7|81\.3|179\.\d|6\.3|oxygen/);
      expect(text, what).not.toMatch(/Fitness [1-9]|fatigue [1-9]/);
    }
    for (const k of ['judgment', 'note', 'answer', 'answerWithoutPacket', 'page']) expect(all[k], k).toContain('without these readings');
    expect(await gateNote()).toBe(WITHHELD_NOTE);
  });
});

describe('a rider with both, who said no', () => {
  async function rider(): Promise<void> {
    await base();
    await takeReadings('garmin', mixedDays());
    for (const n of [2, 4, 7, 9, 11, 14, 16, 21, 25, 30, 33, 40]) await db.rides.put(ownRide(n));
    await db.rides.put(bareRide(3));
    await plan();
    await answerHealth('no', 'anthropic');
  }
  async function addHealth(): Promise<void> {
    await takeReadings(healthSource('Apple Watch'), Array.from({ length: 35 }, (_, i) => ({ date: back(i), sleepSeconds: 6.3 * 3600, respiration: 19.7, spO2: 91, weightKg: 81.3 })));
    await takeReadings(healthSource('Apple Watch'), Array.from({ length: 5 }, (_, i) => ({ date: back(60 + i), hrv: 123, restingHr: 37 })));
    for (const n of [1, 5, 8, 12, 20, 50]) await db.rides.put(watchRide(n));
    // The ride with no heart rate takes the watch's, is scored by it, and is read with it.
    const r = (await db.rides.get('bare'))!;
    r.averageHr = 171; r.healthFill = { averageHr: 171 };
    scoreActivity(r, (await db.profile.get('me')) as Profile);
    expect(r.tssBasis).toBe('heart-rate');
    await db.rides.put(r);
    await db.reads.put({ id: 'bare', v: 1, date: r.date, kind: 'ride', averageHr: 171, seconds: r.seconds } as never);
  }
  const plain = (s: string) => s.replace(`"${WITHHELD_LINE}",`, '').replace(`${WITHHELD_LINE}\\n`, '').replace(new RegExp(`(- )?${WITHHELD_LINE}\\n?`, 'g'), '').replace(/; the plan expected -?\d+ today/, '').replace(/\n+/g, '\n');
  it('is sent exactly what they would be if Apple Health had never been read', async () => {
    await rider();
    const without = await everything();
    await addHealth();
    const withheld = await everything();
    for (const k of Object.keys(without)) expect(plain(withheld[k]), k).toBe(plain(without[k]));
    for (const k of ['judgment', 'note', 'answer', 'page']) expect(withheld[k], k).toContain('without these readings');
  }, 60_000);

  it('a session of today that an Apple Health workout completed is not mentioned at all', async () => {
    await rider(); await addHealth();
    const w = LIBRARY.find((x) => x.kind === 'ride')!;
    await db.planned.where('date').equals(T).delete();
    await db.planned.put({ id: 'done', date: T, workoutId: w.id, basis: 'power', status: 'completed', activityId: 'h0', reason: 'HRV 123 this morning' } as never);
    await db.rides.put(watchRide(0));
    const data = await loadAppData();
    const inputs = await judgeInputs(data, await replan(data));
    expect(inputs.packet.calendar.some((s) => s.date === T)).toBe(false);
    expect(inputs.packet.appView.some((l) => l.startsWith(T))).toBe(false);
    // The app's own check of the coach's changes still knows the day is taken.
    expect(inputs.check.sessions.find((s) => s.id === 'done')).toMatchObject({ done: true });
    const ctx = coachContext(data, false, T, null);
    expect(ctx.todaySessions).toEqual([]);
    expect(notePrompt(ctx)).not.toMatch(/ALREADY DONE|Zebra|\b171\b|7861/);
    expect(coachContext(data, true, T, null).todaySessions[0].recorded?.id).toBe('h0');
  }, 60_000);
});

describe('where each figure came from is kept', () => {
  beforeEach(base);
  it('a figure filled in from a matched Apple Health workout carries its mark, and can be taken out again', async () => {
    const r = bareRide(1);
    await db.rides.put(r);
    const start = Date.parse(r.startTime);
    const port = { healthRead: async () => ({ days: [], workouts: [{ uuid: 'u', start, end: start + 5400e3, seconds: 5400, kind: 'cycling', writer: 'Apple Watch', avgHr: 171.2, energyKcal: 700 }] }) } as unknown as HealthPort;
    await setSetting(HEALTH_READ, true);
    expect((await readHealth(port)).matched).toBe(1);
    const got = (await db.rides.get('bare'))!;
    expect(got).toMatchObject({ averageHr: 171, calories: 700, healthFill: { averageHr: 171, calories: 700 } });
    expect(withoutFill(got)).toEqual(r);
    // A heart rate the activity has since had from its own recording is its own.
    expect(withoutFill({ ...got, averageHr: 150 }).averageHr).toBe(150);
  });
  it('one filled before marks were kept is given its mark, once; a device’s own heart rate is not', async () => {
    await db.rides.bulkPut([{ ...bareRide(1), averageHr: 171 }, ownRide(2)]);
    await setSetting(HEALTH_PROGRESS, { seen: ['u'], added: 0, matched: 1, last: 'x' });
    expect(await markOldFills()).toBe(1);
    expect(await markOldFills()).toBe(0);
    expect((await db.rides.get('bare'))!.healthFill).toEqual({ averageHr: 171 });
    expect((await db.rides.get('o2'))!.healthFill).toBeUndefined();
  });
  it('an activity from Apple Health cannot be asked about part by part', async () => {
    await db.rides.put(watchRide(1)); await answerHealth('no', 'anthropic');
    expect(await partAllowed('h1')).toBe(false);
  });
  it('the coach’s earlier words go back to it only if written since the no', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    try {
      await db.rides.put(watchRide(1));
      expect(await earlierAllowed(new Date().toISOString())).toBe(true);
      await answerHealth('yes', 'anthropic');
      const written = new Date().toISOString();
      expect(await earlierAllowed(written)).toBe(true);
      vi.advanceTimersByTime(60_000);
      await answerHealth('no', 'anthropic');
      expect(await earlierAllowed(written)).toBe(false);
      expect(await earlierAllowed(undefined)).toBe(false);
      vi.advanceTimersByTime(60_000);
      expect(await earlierAllowed(new Date().toISOString())).toBe(true);
      await answerHealth('yes', 'anthropic'); await setSetting('coachProvider', 'openai');
      expect(await earlierAllowed(new Date().toISOString())).toBe(false);
    } finally { vi.useRealTimers(); }
  });

});
