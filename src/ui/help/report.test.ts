import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The help report keeps its promise (Help, Get help): never a key, an account name, or a training or health number. */
let answer: () => unknown = () => ({ name: 'Zephyrina Quill' });
vi.mock('../../sync/intervals', async (orig) => ({ ...(await orig<typeof import('../../sync/intervals')>()), testConnection: async () => answer() }));
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800, window: globalThis });
// The report gives the time it is made and the time the app was built. Both are fixed here: on 25 Dec 2026 GitHub built it at 9:47,
// and 47 is also this rider's resting heart rate, which the report must never hold.
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:20:30') });
vi.mock('../update', async (orig) => ({ ...(await orig<typeof import('../update')>()), buildTime: () => 'Fri, Dec 25, 10:15 AM' }));
vi.mock('../../safeSides', () => ({ sideReport: () => 'ordinary' }));
const { db, setSetting } = await import('../../data/db');
const { checkSetup, diagnosticReport } = await import('./setup');

beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ id: 'me', name: 'Zeph Q', birthYear: 1971, ftp: 287, lthr: 163, maxHr: 189, restingHr: 47, weightKg: 73.4, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 9 } as never);
  await setSetting('intervals', { athleteId: 'i987654', apiKey: 'icu-secret-key' });
  await setSetting('coachKey', 'sk-secret-coach'); await setSetting('deviceName', 'Zeph Q phone');
  await db.wellness.put({ date: '2026-12-20', hrv: 61, restingHr: 47, weightKg: 73.4 });
  await db.dayNotes.put({ date: '2026-12-20', text: 'knee hurts' } as never);
});
const never = /Zeph|Quill|i987654|secret|1971|\b287\b|\b163\b|\b189\b|\b47\b|73\.4|\b61\b|knee/;

describe('the help report', () => {
  it('leaves out the name on the Intervals.icu account, which the page itself shows', async () => {
    const lines = await checkSetup();
    expect(lines.find((l) => l.what === 'Intervals.icu')!.words).toContain('Zephyrina Quill');
    const text = await diagnosticReport(lines);
    expect(text).toContain('Intervals.icu: fine. Connected, and it answered just now.');
    expect(text).toMatch(/report, 12\/25\/2026, 10:20:30/); expect(text).toContain('built Fri, Dec 25, 10:15 AM');
    expect(text).not.toMatch(never);
  });
  it('leaves names and account numbers out of a service’s own error too', async () => {
    answer = () => { throw new Error('Intervals.icu answered 404: athlete i987654 (Zeph Q) not found for icu-secret-key'); };
    await db.sync.put({ key: 'intervals', lastErrorAt: '2026-12-24T01:00:00Z', lastError: 'No access to athlete i987654' } as never);
    const text = await diagnosticReport();
    expect(text).toContain('PROBLEM');
    expect(text).not.toMatch(never);
  });
});
