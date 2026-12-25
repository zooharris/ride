import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { rideFromParsed } from '../import/importer';
import { scoreActivity } from './syncService';
import type { Profile, Ride } from '../engine/types';

/** A load by heart rate for a session with its timer stopped part of the way (24 Dec 2026). */
const P = { ftp: 200, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 75, basis: 'power' } as unknown as Profile;
const parsed = (type: string, movingS?: number) => ({ startUnix: 1_766_000_000, startLocal: '2026-12-20T09:00:00', type, elapsedS: 5400, movingS, format: 'fit' }) as never;
const scored = (r: Ride): Ride => { const x = { ...r, averageHr: 110 }; scoreActivity(x, P); return x; };

describe('a load by heart rate', () => {
  it('of a walk, a strength session and a mobility routine is over the time the timer ran, as its average heart rate is', () => {
    for (const type of ['Walk', 'WeightTraining', 'Yoga']) {
      const paused = scored(rideFromParsed(parsed(type, 3600))), whole = scored(rideFromParsed(parsed(type)));
      expect(paused.seconds).toBe(5400);                      // its length is still the whole session's
      expect(paused.tssBasis).toBe('heart-rate');
      expect(Math.abs(paused.tss! - whole.tss! * 3600 / 5400), type).toBeLessThanOrEqual(1);
    }
  });
  it('of one already here, or from a data service, whose moving time is a guess, stays what it was', () => {
    const { timerSeconds: _t, ...old } = rideFromParsed(parsed('Walk', 3600));
    expect(scored(old as Ride).tss).toBe(scored(rideFromParsed(parsed('Walk'))).tss);
  });
  it('of a ride is as it always was', () => {
    const r = rideFromParsed(parsed('Ride', 3600)); expect(r.seconds).toBe(3600);
    const { timerSeconds: _t, ...old } = r; expect(scored(r).tss).toBe(scored(old as Ride).tss);
  });
});
