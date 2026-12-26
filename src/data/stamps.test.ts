import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting, untracked } from './db';

/** Jobs of the app's own that write without a time (a round with the other devices, the histories' first filling-in), and what the rider changes meanwhile (26 Dec 2026). */
const stamp = async (key: string) => (await db.settings.get(key) as { updatedAt?: string } | undefined)?.updatedAt;
beforeEach(async () => { await db.open(); await db.settings.clear(); await db.dayNotes.clear(); await db.tombstones.clear(); });

describe('the time on what the rider changes', () => {
  it('is there after two of the app’s own jobs have overlapped', async () => {
    const first = untracked(async () => { await db.settings.put({ key: 'job1', value: 1 }); });
    const second = untracked(async () => { for (let i = 0; i < 20; i++) await db.settings.put({ key: 'job2', value: i }); });
    await Promise.all([first, second]);
    await setSetting('mine', 'kept');
    expect(await stamp('mine')).toMatch(/^20/);
    expect(await stamp('job1')).toBeUndefined();
    expect(await stamp('job2')).toBeUndefined();
  });
  it('is there on a change made while a job is running, and a removal then leaves its marker', async () => {
    await db.dayNotes.put({ id: 'n1', date: '2026-12-26', text: 'x' } as never);
    const job = untracked(async () => { for (let i = 0; i < 20; i++) await db.settings.put({ key: 'job', value: i }); });
    await Promise.all([job, setSetting('mine', 'kept'), db.dayNotes.delete('n1')]);
    expect(await stamp('mine')).toMatch(/^20/);
    expect(await stamp('job')).toBeUndefined();
    await expect.poll(() => db.tombstones.get('dayNotes:n1')).toBeTruthy();
  });
  it('is left off everything a job writes inside a transaction it opened, and on what follows there', async () => {
    await db.transaction('rw', [db.settings, db.tombstones], async () => {
      await untracked(async () => { await db.settings.put({ key: 'a', value: 1 }); await db.transaction('rw', [db.settings], async () => { await db.settings.put({ key: 'b', value: 1 }); }); });
      await db.settings.put({ key: 'c', value: 1 });
    });
    expect([await stamp('a'), await stamp('b')]).toEqual([undefined, undefined]);
    expect(await stamp('c')).toMatch(/^20/);
  });
});
