import { describe, expect, it } from 'vitest';
import { arrivedEmpty, emptyArrivals } from './emptyArrivals';
import type { Ride } from './types';

const ride = (o: Partial<Ride>): Ride => ({ id: 'i1', date: '2026-11-28', startTime: '2026-11-28T08:00:00', name: 'Activity', type: 'Ride', sport: 'ride', seconds: 0, ...o } as Ride);

describe('activities that arrive without their detail', () => {
  it('is an entry from the data service with no length of time at all', () => {
    expect(arrivedEmpty(ride({}))).toBe(true);
    expect(arrivedEmpty(ride({ seconds: 3600 }))).toBe(false);
    expect(arrivedEmpty(ride({ elapsedSeconds: 3700 }))).toBe(false);
  });
  it('is never one brought from a file or recorded here', () => {
    expect(arrivedEmpty(ride({ source: 'file' }))).toBe(false);
    expect(arrivedEmpty(ride({ id: 'local-7' }))).toBe(false);
  });
  it('lists the recent ones only, newest first', () => {
    const got = emptyArrivals([ride({ id: 'a', date: '2026-11-20' }), ride({ id: 'b', date: '2026-11-29' }), ride({ id: 'c', date: '2026-10-01' }), ride({ id: 'd', date: '2026-11-25', seconds: 60 })], '2026-11-30');
    expect(got.map((r) => r.id)).toEqual(['b', 'a']);
  });
});
