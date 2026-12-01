import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Intervals.icu answers with nothing; what matters here is which span is asked for.
const asked: Array<[string, string]> = [];
vi.mock('./intervals', async (orig) => ({
  ...(await orig<typeof import('./intervals')>()),
  fetchRides: vi.fn(async (_c: unknown, from: string, to: string) => { asked.push([from, to]); return []; }),
  fetchWellness: vi.fn(async () => []),
}));
vi.mock('../data/devicesync', async (orig) => ({ ...(await orig<typeof import('../data/devicesync')>()), schedulePush: vi.fn() }));

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };

const { db, getSetting, setSetting } = await import('../data/db');
const { loadHistory, matchHistory } = await import('./syncService');
const { localDoc } = await import('../data/devicesync');
const { addDays, today } = await import('../engine/load');

const ride = (id: string, date: string) => ({ id, date, type: 'Ride', sport: 'ride' as const, name: 'Ride', seconds: 3600, tss: 50 });

beforeEach(async () => {
  asked.length = 0;
  await db.delete();
  await db.open();
  await setSetting('intervals', { athleteId: 'i1', apiKey: 'k' });
});

describe('every device holds the same history', () => {
  it('a device that has loaded further back moves the shared date back', async () => {
    const back = addDays(today(), -400);
    await loadHistory(back, () => {});
    expect(await getSetting('historyFrom', null)).toBe(back);
    expect(await getSetting('historyLoadedFrom', null)).toBe(back);
    // The shared date travels in the note; this device's own date does not.
    const keys = (await localDoc()).settings.map((s) => s.key);
    expect(keys).toContain('historyFrom');
    expect(keys).not.toContain('historyLoadedFrom');
  });

  it('a device with less history loads back to the shared date by itself', async () => {
    await setSetting('historyLoadedFrom', addDays(today(), -120));
    const shared = addDays(today(), -730);
    await setSetting('historyFrom', shared);   // as merged from the note
    const r = await matchHistory();
    expect(r?.from).toBe(shared);
    expect(asked[0][0]).toBe(shared);
    expect(await getSetting('historyLoadedFrom', null)).toBe(shared);
    asked.length = 0;
    expect(await matchHistory()).toBeNull();   // level now: nothing more to load
    expect(asked).toHaveLength(0);
  });

  it('a device from before the shared date was kept is judged by the activities it holds, and asks once for the whole span', async () => {
    const held = addDays(today(), -500);
    await db.rides.put(ride('r1', held) as never);
    // Once on every device (29 Nov 2026) the whole span it believes it holds is asked for again, to fill what is missing.
    const first = await matchHistory();
    expect(first).toMatchObject({ from: held });
    expect(await getSetting('historyFrom', null)).toBe(held);
    const askedOnce = asked.length;
    expect(askedOnce).toBeGreaterThan(0);
    // After that it is level, and asks for nothing more.
    expect(await matchHistory()).toBeNull();
    expect(asked).toHaveLength(askedOnce);
  });

  it('a device that has never synced loads nothing', async () => {
    await setSetting('historyFrom', addDays(today(), -365));
    expect(await matchHistory()).toBeNull();
    expect(asked).toHaveLength(0);
  });
});

describe('scattered mornings from long before the record are passed over, never deleted (1 Dec 2026)', () => {
  const strays = ['2015-01-02', '2015-01-03', '2015-01-04', '2015-01-05', '2015-01-07', '2015-01-08', '2024-01-17', '2024-01-18', '2024-01-19'];
  it('they are counted apart in Settings, wellness is said from where the record begins, and a sync and a load of history leave them be', async () => {
    const { addDays: add } = await import('../engine/load');
    const { historyCoverage } = await import('./syncService');
    await db.wellness.bulkPut([...strays.map((date) => ({ date, steps: 4000 })), ...Array.from({ length: 200 }, (_, i) => ({ date: add('2024-04-29', i), restingHr: 50 }))] as never);
    await db.rides.put(ride('r1', '2024-05-03') as never);
    await loadHistory('2015-01-01', () => {});
    expect(await db.wellness.count()).toBe(209);
    expect(await historyCoverage()).toMatchObject({ wellnessFrom: '2024-04-29', strayWellness: 9, activities: 1 });
  });
});
