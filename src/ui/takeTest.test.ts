import 'fake-indexeddb/auto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, riderProfile, saveProfile } from '../data/db';
import { backgroundEnded } from '../data/background';
import { readHistory, readStc, writeHistory } from '../data/thresholds';
import { today } from '../engine/load';
import { knownFtp, knownLthr } from '../engine/known';
import { FTP_HISTORY, LTHR_HISTORY } from '../engine/thresholdCtx';
import { entryOn, FROM_PRACTICE, sourceWords, withEntry } from '../engine/thresholdHistory';
import { mergeProfile } from '../engine/profileMerge';
import type { Profile } from '../engine/types';
import type { TestResult } from '../player/tests';
import { putBack, putBackAsk, takeFromTest, type Take } from './takeTest';

const rider: Profile = { name: 'T', ftp: 230, lthr: 0, maxHr: 182, restingHr: 0, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6, unsure: { lthr: {} } };
const T = today();
const twenty: TestResult = { kind: '20min', simulated: true, testWatts: 230, ftpEstimate: 218, lthrEstimate: 161 };
let asked: string[] = [], yes = true;

beforeEach(async () => {
  await backgroundEnded();   // what the test before set going is done before its records are cleared
  await Promise.all(db.tables.map((t) => t.clear()));
  asked = []; yes = true;
  vi.stubGlobal('confirm', (t: string) => { asked.push(t); return yes; });
  await db.profile.put({ ...rider, id: 'me' });
  await writeHistory(LTHR_HISTORY, { entries: [] });   // both exist from the first start on (data/thresholds, ensureHistories)
  await writeHistory(FTP_HISTORY, withEntry(undefined, { from: T, value: 230, source: 'start' }));
});

const stc = { kind: 'stc' as const, stc: { outcome: 'ok' as const, practice: true, watts: 250, easy: 100, share: 1.1, rampFtp: 230, rampDate: T, ftp: 220, ftpLo: 215, ftpHi: 225, stc: 13000, stcLo: 12000, stcHi: 14000 }, ftpEstimate: 220 };
const CASES: Array<[string, TestResult, Take]> = [
  ['20-minute test, FTP', twenty, { what: 'ftp' }], ['20-minute test, threshold heart rate', twenty, { what: 'lthr', bpm: 161 }],
  ['ramp, FTP', { ...twenty, kind: 'ramp' }, { what: 'ftp' }], ['ramp, zones', { ...twenty, kind: 'ramp' }, { what: 'zones', power: [100, 150, 180, 220, 260, 320] }],
  ['ramp, second breathing threshold', { ...twenty, kind: 'ramp' }, { what: 'vt2', vt2Ve: 90 }], ['STC test', stc, { what: 'stc' }],
  ['threshold heart-rate test', { kind: 'lthr', simulated: true, lthrEstimate: 161 }, { what: 'lthr', bpm: 161 }],
];

describe('every number from a practice test is asked about first, and marked', () => {
  for (const [name, r, t] of CASES) {
    it(`${name}: refused, nothing changes`, async () => {
      yes = false;
      const before = JSON.stringify(await db.profile.get('me'));
      expect(await takeFromTest(r, t, T)).toBeUndefined();
      expect(asked).toHaveLength(1);
      expect(asked[0]).toContain('made-up rider');
      expect(JSON.stringify(await db.profile.get('me'))).toBe(before);
    });
    it(`${name}: taken, then put back as it was`, async () => {
      const was = await riderProfile();
      const res = await takeFromTest(r, t, T);
      expect(res!.ok).toBe(true);
      expect(await putBackAsk(res!.result)).toBeTruthy();
      await putBack(res!.result);
      const now = await riderProfile();
      for (const k of ['ftp', 'lthr', 'powerZoneWatts', 'powerZoneMode', 'vt2Ve'] as const) expect(now![k] ?? 0, k).toEqual(was![k] ?? 0);
      expect(knownFtp(now!)).toBe(230);
      expect(knownLthr(now!)).toBeUndefined();
      expect(entryOn(await readHistory(FTP_HISTORY), T)).toMatchObject({ value: 230, source: 'start' });
      expect(entryOn(await readHistory(LTHR_HISTORY), T)).toBeUndefined();
      expect((await readStc())?.entries ?? []).toHaveLength(0);
      expect(await putBackAsk(res!.result), 'nothing left to put back').toBeUndefined();
    });
  }
  it('the history says "from a practice ride" for the 20-minute test too', async () => {
    let r = (await takeFromTest(twenty, { what: 'ftp' }, T))!.result;
    r = (await takeFromTest(r, { what: 'lthr', bpm: 161 }, T))!.result;
    expect(sourceWords(entryOn(await readHistory(FTP_HISTORY), T)!)).toBe(FROM_PRACTICE);
    expect(sourceWords(entryOn(await readHistory(LTHR_HISTORY), T)!)).toBe(FROM_PRACTICE);
    // Both go back together.
    expect(await putBackAsk(r)).toContain('218 W from this ride, 230 W before it');
    await putBack(r);
    expect(knownFtp((await riderProfile())!)).toBe(230);
    expect(knownLthr((await riderProfile())!)).toBeUndefined();
  });
  it('a real test is not asked about, and says which test it was', async () => {
    const r = await takeFromTest({ ...twenty, simulated: undefined }, { what: 'ftp' }, T);
    expect(asked).toHaveLength(0);
    expect(r!.ok).toBe(true);
    expect(entryOn(await readHistory(FTP_HISTORY), T)).toMatchObject({ value: 218, note: '20-minute test' });
  });
  it('a number the rider changed since is left as they made it', async () => {
    const r = (await takeFromTest(twenty, { what: 'ftp' }, T))!.result, p = (await riderProfile())!;
    await saveProfile({ ...p, ftp: 240 }, {}, p);
    expect(await putBackAsk(r)).toBeUndefined();
    await putBack(r);
    expect((await riderProfile())!.ftp).toBe(240);
  });
});

describe('no screen goes round it', () => {
  it('a test’s numbers are taken by takeFromTest and nothing else', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) ? [p] : []; });
    for (const f of files('src/ui')) {
      const s = readFileSync(f, 'utf8');
      expect(/takeStcTest/.test(s), f).toBe(false);
      if (/player\/tests'/.test(s) && !/ThresholdStatus/.test(f)) expect(/\b(takeThreshold|applyZones|applyNumbers)\(/.test(s), f).toBe(false);
      expect(/\b(twentyMinResult|stcResult)\(rec/.test(s), `${f}: results come from testFound`).toBe(false);
    }
  });
});

describe('not known again, said by the rider, on every device', () => {
  it('outlives a merge with a device that still has the number, until one is set later', async () => {
    const p = (await riderProfile())!;
    const other = { ...(await db.profile.get('me'))!, updatedAt: '2026-12-01T00:00:00.000Z', changed: { '*': '2026-12-01T00:00:00.000Z', ftp: '2026-12-01T00:00:00.000Z' } };
    await db.profile.put(other);
    await saveProfile({ ...p, ftp: 0, unsure: { ...p.unsure, ftp: {} } }, { removes: ['ftp'] }, p);
    const mine = (await db.profile.get('me'))!;
    expect(knownFtp(mine)).toBeUndefined();
    for (const m of [mergeProfile(mine, other).merged, mergeProfile(other, mine).merged]) expect(knownFtp(m as Profile), 'merged').toBeUndefined();
    const later = { ...other, ftp: 250, changed: { ...other.changed, ftp: '2099-01-01T00:00:00.000Z' } };
    expect(knownFtp(mergeProfile(mine, later).merged as Profile)).toBe(250);
  });
  it('without the rider saying so, a known number is never lost to "not known"', async () => {
    const p = (await riderProfile())!;
    await saveProfile({ ...p, ftp: 0, unsure: { ftp: {} } }, {}, p);
    expect(knownFtp((await riderProfile())!)).toBe(230);
  });
});
