import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, saveProfile } from './db';
import { makeBackup, restoreBackup } from './backup';
import { mergeProfile } from '../engine/profileMerge';

/**
 * A save of the profile at the instant a restore lands (2 Dec 2026). A new device sets itself up, and its first sync
 * may save the profile (a weight from the rider's service) while the rider restores an old backup. Read before the
 * restore and written after it, that save once put the new device's own numbers back, each marked as changed at
 * setup: later than anything on the rider's other devices, so joining them the old number won. Now the stored copy
 * is read and written as one step, and a save that arrives during a restore is let go.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const P = (hoursPerWeek: number, weightKg = 80) => ({ units: 'metric', ftp: 200, hoursPerWeek, weightKg }) as never;
const stored = async () => (await db.profile.get('me')) as unknown as { hoursPerWeek: number; weightKg: number; changed: Record<string, string>; updatedAt?: string };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('a profile save at the instant of a restore', () => {
  let oldFile = '', other: Awaited<ReturnType<typeof stored>>;
  beforeEach(async () => {
    // The first device: an old backup at 6.5 hours, then 9 hours set later (what the other devices now hold).
    await db.delete(); await db.open();
    await saveProfile(P(6.5));
    oldFile = JSON.stringify(await makeBackup());
    await wait(5);
    await saveProfile(P(9));
    other = await stored();
    // A new device, set up afresh, later still.
    await db.delete(); await db.open();
    await wait(5);
    await saveProfile(P(6.5));
  });

  it('a save racing the restore never leaves the new device\'s own times on the restored numbers', async () => {
    for (let i = 0; i < 12; i++) {
      await db.profile.clear();
      await saveProfile(P(6.5));
      // The sync's save (a new weight) and the restore, started together in either order.
      const both = i % 2 ? [restoreBackup(oldFile, 'device'), saveProfile(P(6.5, 81))] : [saveProfile(P(6.5, 81)), restoreBackup(oldFile, 'device')];
      await Promise.all(both);
      const here = await stored();
      expect(here.hoursPerWeek).toBe(6.5);
      // Joined to the other devices, the hours set later there win.
      expect((mergeProfile(here as never, other as never).merged as unknown as { hoursPerWeek: number }).hoursPerWeek).toBe(9);
    }
  });

  it('a save after the restore marks only the number it changed', async () => {
    await restoreBackup(oldFile, 'device');
    await saveProfile(P(6.5, 82));
    const here = await stored();
    expect(here.weightKg).toBe(82);
    const merged = mergeProfile(here as never, other as never).merged as unknown as { hoursPerWeek: number; weightKg: number };
    expect(merged.hoursPerWeek).toBe(9);
    expect(merged.weightKg).toBe(82);
  });

  it('a save made from a copy read earlier writes only what it changed, onto what is stored now', async () => {
    // The sync reads the profile, asks the rider's service (time passes), then saves a new weight.
    const read = (await db.profile.get('me')) as never as { weightKg: number };
    // Meanwhile the newer hours arrive from another device.
    await saveProfile(P(9));
    await saveProfile({ ...read, weightKg: 83 } as never, {}, read as never);
    const here = await stored();
    expect(here.hoursPerWeek).toBe(9);
    expect(here.weightKg).toBe(83);
  });
});
