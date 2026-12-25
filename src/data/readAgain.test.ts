import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_PROFILE, setSetting } from './db';
import { READY_KEY, refreshMetrics } from './metrics';
import { family, setFamily } from '../engine/metrics';
import { addDays } from '../engine/load';
import { setThresholdCtx } from '../engine/thresholdCtx';
import { encodeFitActivity } from '../export/activityFiles';
import type { Ride } from '../engine/types';
import { startChangeOver } from '../sync/syncService';
import { fitnessFromRides } from '../ui/derived';
import { loadAppData } from '../ui/store';
import { applyPlan, buildPlan, getPlans, replan } from '../ui/planService';

/** The past rides read once more on 23 Dec 2026 (where Effective Power's delay starts), with a plan under way. A made-up rider. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T0 = '2026-10-30';
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${T0}T12:00:00`));
  setThresholdCtx(undefined); setFamily('conventional');
  await db.delete(); await db.open();
  await db.profile.put({ ...DEFAULT_PROFILE, ftp: 250, lthr: 160, id: 'me' } as never);
});
afterEach(() => { vi.useRealTimers(); setFamily('conventional'); });

/** Effective Power as it was until then: the delay from the ride's first reading. */
const before = (w: number[]) => { let d = w[0], e = 0; for (const x of w) { d += (x - d) * (1 - Math.exp(-1 / 60)); e += d * d; } return Math.round(Math.sqrt(e / w.length)); };
const load = (seconds: number, power: number) => Math.round((seconds * (power / 250) ** 2) / 36);

describe('past rides read once more, with a plan under way', () => {
  it('their Effective figures change together, fitness follows, and no session of the plan moves', async () => {
    const old = new Map<string, number>();
    for (let i = 84; i >= 1; i--) {
      const date = addDays(T0, -i), dw = new Date(`${date}T12:00:00`).getDay(), minutes = dw === 6 ? 90 : dw === 0 ? 120 : dw === 3 ? 60 : dw === 1 ? 50 : 0;
      if (!minutes) continue;
      // Two starts in three are a hard push-off, the third a roll away from a standstill.
      const n = minutes * 60, w = Array.from({ length: n }, (_, t) => (t < 4 ? (i % 3 ? 520 : 0) : t % 300 < 60 ? 255 : t % 300 < 90 ? 60 : 165)), time = w.map((_, t) => t), ep = before(w), id = `h${date}`;
      old.set(id, ep);
      const r: Ride = { id, date, startTime: `${date}T08:00:00`, name: 'Ride', type: 'Ride', sport: 'ride', seconds: n, movingSeconds: n, elapsedSeconds: n, ftpAtRide: 250 };
      const bytes = encodeFitActivity(r, { time, watts: w });
      await db.rides.put(r); await db.files.put({ id, date, status: 'kept', bytes, size: bytes.byteLength, at: 'x' });
    }
    await startChangeOver();
    const fresh = await db.rides.toArray();
    // As version 6 had left them.
    await db.rides.bulkPut(fresh.map((r) => ({ ...r, effectivePower: old.get(r.id)!, effectiveIntensity: Math.round((old.get(r.id)! / 250) * 100) / 100, effectiveLoad: load(r.seconds, old.get(r.id)!) })));
    await db.own.bulkPut((await db.own.toArray()).map((o) => ({ ...o, v: 6, nums: { ...o.nums, effectivePower: old.get(o.id)!, effectiveIntensity: Math.round((old.get(o.id)! / 250) * 100) / 100 } })));
    await setSetting(READY_KEY, true); await refreshMetrics(); expect(family()).toBe('effective');
    const av = { hours: [2.5, 1, 1.5, 1, 1.5, 0, 2.5], outdoor: [true, false, false, false, false, false, true], noBike: Array(7).fill(false) as boolean[], equipment: ['bodyweight'] as never, pins: [], may: { strength: false, walk: false, mobility: false, run: false } };
    const goal = { kind: 'event' as const, date: '2027-01-22', name: 'Century', eventType: 'century' as const, distanceKm: 161, climbingM: 900, priority: 'A' as const };
    const data = await loadAppData();
    await applyPlan(data, await buildPlan(data, goal, av, true), goal, av, true);
    const calendar = async () => (await db.planned.toArray()).map((p) => `${p.date} ${p.workoutId} ${p.status}`).sort();
    const cal = await calendar(), [plan] = await getPlans(), was = fitnessFromRides((await loadAppData()).rides).pop()!;

    expect(await startChangeOver()).toBe(old.size);
    const now = await db.rides.toArray(), after = fitnessFromRides((await loadAppData()).rides).pop()!;
    expect(now).toEqual(fresh);                                                                    // every ride, all its figures together
    expect(now.filter((r) => r.effectiveLoad !== load(r.seconds, old.get(r.id)!)).length).toBeGreaterThan(old.size / 3);
    // Fitness, fatigue and form are worked out from the rides each time, so they follow: here by under a point.
    expect(after.ctl).not.toBe(was.ctl); expect(Math.abs(after.ctl - was.ctl)).toBeLessThan(1.5); expect(after.ctl).toBe(fitnessFromRides(now).pop()!.ctl);
    expect(await calendar()).toEqual(cal);
    expect((await getPlans())[0]).toEqual(plan);
    const check = (await replan(await loadAppData()))!;
    expect(check.changes).toEqual([]);
    expect(await startChangeOver()).toBe(0);
  }, 60_000);
});
