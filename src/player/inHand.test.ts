import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../data/db';
import { BEAT_MS, holdRide, inOtherWindow, releaseRide, STALE_AFTER_MS } from './inHand';
import { sendWaitingRides, unfinishedRides, waitingRides } from './rides';
import type { Recording } from './types';

/** 24 Dec 2026: a second tab said a ride still being ridden in the first had been cut off, and offered to discard it. */
const now = Date.now();
const rec = (id: string, o: Partial<Recording> = {}): Recording => ({ id, status: 'recording', startedAt: '2026-12-24T09:00:00', startMs: now - 600_000, date: '2026-12-24', name: 'Ramp Test', basis: 'power', ftp: 0, lthr: 0,
  samples: [{ t: 1, w: 100 }], laps: [], events: [], timerSeconds: 600, distanceM: 0, savedMs: now, ...o });

/** The browser's locks, with one held by each other window named. */
const windows = new Set<string>();
const withLocks = () => vi.stubGlobal('navigator', { userAgent: 'test', locks: {
  request: async (name: string, hold: () => Promise<void>) => { windows.add(name); await hold(); windows.delete(name); },
  query: async () => ({ held: [...windows].map((name) => ({ name })) }),
} });
beforeEach(async () => { windows.clear(); await db.delete(); await db.open(); });
afterEach(() => { releaseRide(); vi.unstubAllGlobals(); });

describe('a ride in hand in another window', () => {
  it('is named, and not offered to be saved or discarded, until that window closes', async () => {
    withLocks();
    await db.recordings.put(rec('r1', { savedMs: now - 3_600_000 }));
    windows.add('antogo-ride-r1');                                      // the first tab is recording it
    let u = await unfinishedRides();
    expect(u.elsewhere.map((r) => r.id)).toEqual(['r1']); expect(u.left).toEqual([]);
    windows.clear();                                                    // it crashed or was closed
    u = await unfinishedRides();
    expect(u.left.map((r) => r.id)).toEqual(['r1']); expect(u.elsewhere).toEqual([]);
  });
  it('a crash is offered at once, however lately the ride was written', async () => {
    withLocks();
    await db.recordings.put(rec('r1', { savedMs: Date.now() }));
    expect((await unfinishedRides()).left).toHaveLength(1);
  });
  it('one finished and still on its summary there is neither listed nor saved from here', async () => {
    withLocks();
    await db.recordings.put(rec('r1', { status: 'finished' }));
    windows.add('antogo-ride-r1');
    expect(await waitingRides()).toEqual([]);
    expect(await sendWaitingRides()).toEqual({ sent: 0, left: 0 });
    expect((await db.recordings.get('r1'))?.status).toBe('finished');
    windows.clear();
    expect(await waitingRides()).toHaveLength(1);
  });
  it('the window that has it does not take it for another’s, and lets it go when it is done with', async () => {
    withLocks();
    holdRide('r1');
    expect(windows.has('antogo-ride-r1')).toBe(true);
    expect((await inOtherWindow())(rec('r1'))).toBe(false);
    releaseRide();
    await Promise.resolve(); await Promise.resolve();
    expect(windows.size).toBe(0);
  });
  it('where the browser has no locks, the time it was last written decides', async () => {
    vi.stubGlobal('navigator', { userAgent: 'test' });
    const away = await inOtherWindow(now);
    expect(away(rec('r1', { savedMs: now - BEAT_MS }))).toBe(true);
    expect(away(rec('r1', { savedMs: now - 61_000 }))).toBe(true);      // a window in the background, run once a minute
    expect(away(rec('r1', { savedMs: now - STALE_AFTER_MS }))).toBe(false);
    expect(away(rec('r1', { status: 'finished' }))).toBe(false);
  });
});
