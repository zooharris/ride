import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../data/db';
import { today } from '../engine/load';
import type { Profile } from '../engine/types';
import { LIBRARY } from '../library/workouts';
import { stepStats, timeInZone } from './summary';
import { buildTimeline, hasTarget, hrZoneOf, targetBand } from './timeline';
import type { Recording } from './types';
import { uploadRide } from './rides';

/** A ride whose number is not known is ridden by feel (the third tester's faults 2, 3 and 18, 25 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const none = { name: '', ftp: 0, lthr: 0, maxHr: 0, restingHr: 0, weightKg: 75, basis: 'hr', unsure: { ftp: {}, lthr: {}, maxHr: {} }, masters: false, units: 'metric', rideDays: [], hoursPerWeek: 5 } as unknown as Profile;
const known = { ...none, ftp: 250, lthr: 160, maxHr: 180, unsure: undefined } as Profile;
const ride = LIBRARY.find((w) => w.id === 'lib-lthr-30')!, sweet = LIBRARY.find((w) => w.id === 'lib-ss-3x15')!;

describe('a ride by feel', () => {
  it('no step is in a zone worked out from a threshold nobody knows: a gentle warm-up is never zone 7', () => {
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && x.bases.includes('hr'))) for (const s of buildTimeline(w, none)) expect(hrZoneOf(s, none), `${w.name}, ${s.name}`).toBe(s.zone);
    expect(hrZoneOf(buildTimeline(ride, none)[0], none)).toBeLessThanOrEqual(2);
  });
  it('has no target, so no time on one, by either number', () => {
    const tl = buildTimeline(sweet, none), samples = tl.flatMap((s) => Array.from({ length: 60 }, (_, i) => ({ t: s.start + i, p: s.start + i, s: s.index, hr: 130, w: 150, d: 0 })));
    for (const b of ['hr', 'power'] as const) {
      expect(tl.some((s) => hasTarget(s, b, none))).toBe(false);
      const band = (s: (typeof tl)[number]) => (hasTarget(s, b, none) ? targetBand(s, b, none) : undefined);
      expect(stepStats(samples, tl, band, b).every((x) => x.onTarget === undefined)).toBe(true);
      expect(timeInZone(samples, tl, band).share).toBeUndefined();
    }
  });
  it('a rider with the numbers has every target as before', () => {
    const tl = buildTimeline(sweet, known);
    for (const s of tl) for (const b of ['hr', 'power'] as const) expect(hasTarget(s, b, known)).toBe(hasTarget(s, b));
  });
});

describe('a ride with nothing connected', () => {
  beforeEach(async () => { await db.delete(); await db.open(); await db.profile.put({ ...none, id: 'me' } as never); });
  it('is saved with its time, completes its session, and has no figure it could not know', async () => {
    const t0 = new Date(`${today()}T07:00:00`), iso = `${today()}T07:00:00`, n = buildTimeline(sweet, none).reduce((a, s) => a + s.seconds, 0);
    await db.planned.add({ id: 'p1', date: today(), workoutId: sweet.id, basis: 'hr', status: 'planned' });
    await db.recordings.put({ id: 'r1', status: 'finished', startedAt: iso, startMs: t0.getTime(), date: today(), name: sweet.name, basis: 'hr', ftp: 0, lthr: 0, samples: Array.from({ length: n }, (_, t) => ({ t, p: t, s: 0, d: 0 })), laps: [], events: [], timerSeconds: n, distanceM: 0, savedMs: 0, workoutId: sweet.id, plannedId: 'p1' } as Recording);
    const r = await uploadRide('r1');
    expect(r.ok, r.text).toBe(true);
    const [a] = await db.rides.toArray();
    expect(Math.abs(a.seconds - n)).toBeLessThanOrEqual(2);
    expect([a.averageHr, a.averagePower, a.normalizedPower]).toEqual([undefined, undefined, undefined]);
    expect(a.tssBasis).toBe('estimate');
    expect((await db.planned.get('p1'))!).toMatchObject({ status: 'completed', activityId: a.id });
  });
});
