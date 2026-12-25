import 'fake-indexeddb/auto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from '../data/db';
import { localDoc } from '../data/devicesync';
import { sameActivity } from '../import/same';
import { COACH_RECEIVES, internetWords, keyWords, MATCHED, NOTE_HOLDS } from './dataWords';

/** What Antogo says it does with the rider's data, held against what the code does (24 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pages = walk('src').filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => f.replace(/\\/g, '/'));
const text = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

describe('what Antogo says about data', () => {
  beforeEach(async () => { await db.delete(); await db.open(); });

  it('the note in Intervals.icu holds what the sentence names, and none of what it leaves out', async () => {
    await db.profile.put({ id: 'me', name: 'Sam', birthYear: 1980, weightKg: 70, ftp: 250, lthr: 160 } as never);
    await db.dayNotes.put({ date: '2026-12-01', text: 'my knee' } as never);
    await setSetting('coachJudgment', { note: 'the coach wrote this' });
    await setSetting('ridesRemoved', [{ k: 'x', at: 'y', name: 'gone ride', date: '2026-12-01' }]);
    await setSetting('intervals', { athleteId: 'i1', apiKey: 'secret' }); await setSetting('coachKey', 'secret');
    await db.rides.put({ id: 'r', date: '2026-12-01', startTime: 'x', name: 'kept ride', type: 'Ride', sport: 'ride', seconds: 1 });
    await db.wellness.put({ date: '2026-12-01', hrv: 61 });
    const note = JSON.stringify(await localDoc({ note: true }));
    for (const x of ['Sam', '1980', 'my knee', 'the coach wrote this', 'gone ride', '"deviceName"']) expect(note, x).toContain(x);
    for (const x of ['secret', 'kept ride', '"hrv"']) expect(note, x).not.toContain(x);
    for (const x of ['name', 'birth year', 'weight', 'day notes', 'coach has written', 'activity you deleted', 'names of your devices']) expect(NOTE_HOLDS).toContain(x);
  });

  it('the matching rule is the one it says', () => {
    const a = { sport: 'ride' as const, startTime: '2026-12-01T07:00:00', seconds: 3600 };
    expect(MATCHED).toContain('the same kind, started within two minutes of it, and lasting within a tenth');
    expect(sameActivity(a, { ...a, startTime: '2026-12-01T07:02:00', seconds: 3300 })).toBe(true);
    expect(sameActivity(a, { ...a, startTime: '2026-12-01T07:02:30' })).toBe(false);
    expect(sameActivity(a, { ...a, seconds: 3000 })).toBe(false);
    expect(sameActivity(a, { ...a, sport: 'run' })).toBe(false);
  });

  it('counts the uses of the internet for the app it is in', () => {
    expect(internetWords('mac')).toMatch(/in four cases[\s\S]*cloud storage[\s\S]*OpenFreeMap[\s\S]*we publish on GitHub/);
    expect(internetWords(null)).toMatch(/in four cases/);
    expect(internetWords('ios')).toMatch(/in three cases/); expect(internetWords('ios')).not.toContain('GitHub');
    // The iPhone and iPad app asks nobody.
    expect(readFileSync('src/ui/update.ts', 'utf8')).toMatch(/if \(appKind\(\) === 'ios'\) return undefined;/);
  });

  it('no request to an AI provider sets anything about use or keeping', () => {
    expect(text('src/coach/llm.ts')).not.toMatch(/\b(store|retention|training|metadata|zdr)\b\s*:/i);
    expect(COACH_RECEIVES.join(' ')).toMatch(/your name[\s\S]*your age[\s\S]*HRV[\s\S]*day notes, word for word/);
  });

  it('every page where a key is entered says where it is kept', () => {
    const entered = pages.filter((f) => /type="password"/.test(text(f)) && /key/i.test(text(f).match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? ''));
    expect(entered.sort()).toEqual(['src/ui/connect/CoachPage.tsx', 'src/ui/connect/IntervalsPage.tsx', 'src/ui/screens/GarminKey.tsx', 'src/ui/screens/Onboarding.tsx']);
    for (const f of entered) expect(text(f), f).toMatch(/keyWords\(/);
    expect(keyWords('X')).toContain('A backup file made with Back up everything contains it, in plain text');
  });

  it('the wider sentences do not come back', () => {
    const wide = /three cases\. When|never added twice|key (stays|is stored) on (this|that) device|only the plan, calendar and settings|never puts older data over newer|Adding a file is always safe|to the provider and nowhere else/;
    expect(pages.filter((f) => wide.test(text(f)))).toEqual([]);
  });
});
