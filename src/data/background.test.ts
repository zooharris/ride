import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { backgroundEnded, inBackground, later, resumeBackground, stopBackground } from './background';
import { db, setSetting } from './db';
import { stepSoon } from './inStep';

/** Work nothing waits for ends before the database closes (24 Dec 2026: "Database has been closed", seen in tests on 22 and 24 Dec). */
afterEach(() => { resumeBackground(); });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('work in the background', () => {
  it('is waited for before the database closes: what had begun is written, what was waiting never begins', async () => {
    await db.open();
    const failed: unknown[] = [], late = vi.fn();
    const seen = (e: unknown) => { failed.push(e); };
    process.on('unhandledRejection', seen);
    inBackground(async () => { await wait(20); await setSetting('begun', 1); inBackground(late); });
    later(async () => { late(); await setSetting('late', 1); }, 30);
    stepSoon(async () => { late(); return null; }, 30);
    await backgroundEnded();
    const kept = (await db.settings.toArray()).map((s) => s.key);
    db.close();
    await wait(60);
    process.off('unhandledRejection', seen);
    expect(kept).toContain('begun'); expect(kept).not.toContain('late');
    expect(late).not.toHaveBeenCalled(); expect(failed).toEqual([]);
  });
  it('a failure is never left unhandled, and does not hold up the close', async () => {
    const failed: unknown[] = [], seen = (e: unknown) => { failed.push(e); };
    process.on('unhandledRejection', seen);
    inBackground(async () => { throw new Error('no'); }); inBackground(() => { throw new Error('at once'); });
    await backgroundEnded(); await wait(5);
    process.off('unhandledRejection', seen);
    expect(failed).toEqual([]);
  });
  it('begins again when the page comes back, and one canceled never does', async () => {
    const f = vi.fn(), g = vi.fn();
    stopBackground(); inBackground(f); later(f, 0); resumeBackground();
    later(g, 5).cancel(); inBackground(g);
    await wait(15);
    expect(f).not.toHaveBeenCalled(); expect(g).toHaveBeenCalledTimes(1);
  });
  it('is how the rounds with other devices and the work after a sync are started', () => {
    for (const f of ['data/inStep', 'data/devicesync']) expect(readFileSync(`src/${f}.ts`, 'utf8'), f).not.toMatch(/setTimeout\(/);
    expect(readFileSync('src/sync/syncService.ts', 'utf8')).not.toMatch(/void (startChangeOver|ensureHistories|matchHistory|mergeFileCopies|backfill\w+|keepHistory)\(/);
  });
});
