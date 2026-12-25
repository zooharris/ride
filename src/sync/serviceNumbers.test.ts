import 'fake-indexeddb/auto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AthleteNumbers } from './intervals';

/** Antogo always asks before changing a rider's number (24 Dec 2026): no outside source writes one by itself. */
let there: AthleteNumbers = { name: 'Sam' };
vi.mock('./intervals', async (orig) => ({
  ...(await orig<typeof import('./intervals')>()),
  testConnection: vi.fn(async () => structuredClone(there)), fetchRides: vi.fn(async () => []), fetchWellness: vi.fn(async () => [{ date: '2026-12-20', weightKg: 91, restingHr: 71 }]), fetchPowerCurve: vi.fn(async () => []),
}));
vi.mock('../data/devicesync', async (orig) => ({ ...(await orig<typeof import('../data/devicesync')>()), schedulePush: vi.fn(), syncDevices: vi.fn(async () => {}) }));
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };

const { db, riderProfile, saveProfile, setSetting } = await import('../data/db');
const { refreshThresholds, readHistory } = await import('../data/thresholds');
const { FTP_HISTORY } = await import('../engine/thresholdCtx');
const { matchHistory, syncAll } = await import('./syncService');
const { numberDiffs, numbersMissing, takeNumbers } = await import('./serviceNumbers');
const { numbersToPush } = await import('./intervals');
const { knownFtp } = await import('../engine/known');
const { numbersQuestion, offerServiceNumbers } = await import('../ui/serviceNumbers');

const mine = { id: 'me', name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6, powerZoneMode: 'pct', powerZonePcts: [55, 75, 90, 105, 120, 150], vt1Ve: 60, vt2Ve: 95 };
const numbers = async () => { const p = (await riderProfile())!; return { ftp: p.ftp, lthr: p.lthr, maxHr: p.maxHr, restingHr: p.restingHr, weightKg: p.weightKg, pcts: p.powerZonePcts, tops: p.hrZoneTops, vt1Ve: p.vt1Ve, vt2Ve: p.vt2Ve }; };
const theirs: AthleteNumbers = { name: 'Sam', ftp: 262, lthr: 166, maxHr: 191, restingHr: 58, weight: 81, powerZonePcts: [50, 70, 85, 100, 115, 140], hrZoneTops: [130, 145, 150, 166, 170, 176], footLthr: 172 };

beforeEach(async () => {
  await matchHistory();
  await db.delete(); await db.open();
  await setSetting('intervals', { athleteId: 'i1', apiKey: 'k' }); await setSetting('historyLevelV1', true);
  await db.profile.put(mine as never);
  await db.settings.put({ key: FTP_HISTORY, value: { entries: [{ from: '2026-01-01', value: 250, source: 'start', at: '2026-01-01T00:00:00Z' }] } });
  await refreshThresholds();
  there = structuredClone(theirs);
});

describe('a sync with Intervals.icu', () => {
  it('changes no number of the rider’s, whatever Intervals.icu holds', async () => {
    const before = await numbers();
    await syncAll();
    expect(await numbers()).toEqual(before);
    expect((await readHistory(FTP_HISTORY))!.entries).toHaveLength(1);
  });

  it('asks, naming each number on both sides; a yes takes them, with the FTP in its history', async () => {
    await syncAll();
    let asked = '';
    expect(await offerServiceNumbers(async (t) => { asked = t; return true; })).toBe(true);
    expect(asked).toContain('FTP: 250 W in Antogo, 262 W in Intervals.icu.');
    expect(asked).toContain('Weight: 75 kg in Antogo, 81 kg in Intervals.icu.');
    expect(asked).toContain('Tops of power zones 1 to 6: 55, 75, 90, 105, 120, 150% of FTP in Antogo, 50, 70, 85, 100, 115, 140% of FTP in Intervals.icu.');
    expect(await numbers()).toMatchObject({ ftp: 262, lthr: 166, maxHr: 191, restingHr: 58, weightKg: 81, pcts: theirs.powerZonePcts, tops: theirs.hrZoneTops, vt1Ve: 60, vt2Ve: 95 });
    expect((await readHistory(FTP_HISTORY))!.entries.at(-1)).toMatchObject({ value: 262, source: 'service' });
    // The same on both sides now: nothing more to ask.
    await syncAll();
    expect(await offerServiceNumbers(async () => { throw new Error('asked again'); })).toBe(false);
  });

  it('the rider’s own zones, as they are sent with no top past the max heart rate, are not offered back as different', async () => {
    const p = { ...mine, lthr: 178, hrZoneMode: 'abs', hrZoneTops: [140, 155, 165, 178, 184, 190] } as never, sent = numbersToPush(p);
    expect(sent.hrZoneTops).not.toEqual([140, 155, 165, 178, 184, 190]);
    expect(numberDiffs(p, { name: 'Sam', ftp: 250, lthr: 178, maxHr: 185, hrZoneTops: sent.hrZoneTops })).toEqual([]);
  });
  it('a number the rider had emptied: the figure it had is not offered back, a new one is asked about, and a yes makes it theirs', async () => {
    there = { name: 'Sam', ftp: 250 }; await syncAll();
    const p = (await riderProfile())!;
    await saveProfile({ ...p, ftp: 0, unsure: { ftp: {} } }, { removes: ['ftp'] }, p);
    await syncAll();
    expect(await offerServiceNumbers(async () => { throw new Error('the old figure was offered'); })).toBe(false);
    there = { name: 'Sam', ftp: 262 }; await syncAll();
    expect(knownFtp((await riderProfile())!)).toBeUndefined();
    expect(await offerServiceNumbers(async () => true)).toBe(true);
    expect(knownFtp((await riderProfile())!)).toBe(262);
  });
  it('a no keeps the rider’s, and the same figures are not offered again; a new one is', async () => {
    await syncAll();
    const before = await numbers();
    let n = 0;
    expect(await offerServiceNumbers(async () => { n++; return false; })).toBe(false);
    await syncAll();
    await offerServiceNumbers(async () => { n++; return false; });
    expect(n).toBe(1);
    expect(await numbers()).toEqual(before);
    there.ftp = 270; await syncAll();
    let asked = '';
    await offerServiceNumbers(async (t) => { asked = t; return false; });
    expect(asked).toContain('270 W'); expect(asked).not.toContain('166 bpm');
  });

  it('a number the rider changes here is not answered with the old one, sent on or not', async () => {
    there = { name: 'Sam', ftp: 250, lthr: 160 };
    await syncAll();
    const p = (await riderProfile())!;
    await saveProfile({ ...p, ftp: 265 }, {}, p);
    const never = async () => { throw new Error('asked'); };
    expect(await offerServiceNumbers(never)).toBe(false);
    await syncAll();
    expect(await offerServiceNumbers(never)).toBe(false);
    expect((await numbers()).ftp).toBe(265);
  });
  it('leaves the small daily movement of weight and resting heart rate alone', () => {
    expect(numberDiffs(mine as never, { name: 'Sam', weight: 75.6, restingHr: 52 })).toEqual([]);
  });
  it('a table that only follows another threshold is not asked about as well', () => {
    const tops = [131, 141, 150, 160, 169, 176];
    expect(numberDiffs({ ...mine, hrZoneMode: 'abs', hrZoneTops: tops } as never, { name: 'Sam', ftp: 262, powerZonePcts: mine.powerZonePcts, hrZoneTops: tops }).map((d) => d.key)).toEqual(['ftp']);
  });
  it('connecting fills in only what the rider has none of', () => {
    const p = { ...mine, ftp: 0, unsure: { ftp: {} } } as never;
    const keys = numbersMissing(p, theirs);
    expect(keys).toEqual(['ftp', 'footLthr']);
    expect(takeNumbers(p, theirs, keys)).toMatchObject({ ftp: 262, lthr: 160, maxHr: 185, weightKg: 75 });
    expect(numbersQuestion(numberDiffs(p, { name: 'S', ftp: 262 }))).toContain('FTP: not set in Antogo, 262 W in Intervals.icu.');
  });
});

describe('every place that writes the rider’s numbers', () => {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  it('is known: a new one fails here until it is shown to be the rider’s own act or to ask first', () => {
    const writers = walk('src').filter((f) => /\.tsx?$/.test(f) && !/\.test\.|cockpit/.test(f) && /\bsaveProfile\(|db\.profile\.(put|update|bulkPut)\(/.test(readFileSync(f, 'utf8').replace(/export async function saveProfile\(/, ''))).map((f) => f.replace(/\\/g, '/')).sort();
    expect(writers).toEqual([
      'src/data/backup.ts',            // a restore the rider asked for
      'src/data/db.ts',                // saveProfile itself
      'src/data/devicesync.ts',        // the rider's other devices, by the combining rule
      'src/sync/records.ts',           // the rider edits a history
      'src/ui/BreathHistoryPanel.tsx', // "Put back"
      'src/ui/connect/IntervalsPage.tsx', // connecting: only what the rider has none of
      'src/ui/screens/Onboarding.tsx', // first run
      'src/ui/screens/Settings.tsx',   // Save
      'src/ui/serviceNumbers.ts',      // asks first
      'src/ui/takeTest.ts',            // putting back what a discarded test gave, once asked
      'src/ui/testService.ts',         // a button on a test's result or an offer
    ]);
  });
});
