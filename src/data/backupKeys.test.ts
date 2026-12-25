import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_DOC, enterAgainWords, makeBackup, makeBackupArchive, restoreBackup, restoreBackupFile } from './backup';
import { db, getSetting, setSetting } from './db';
import { zipEntries, zipRead } from '../import/zip';
import type { RestoreMode } from './backup';

/** "Back up without keys" (24 Dec 2026): everything but the keys, and the rider is told to enter them again. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const SECRETS = /icu-secret|sk-secret|garmin-secret|i987/;
beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ id: 'me', name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 70, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 } as never);
  await setSetting('intervals', { athleteId: 'i987', apiKey: 'icu-secret' }); await setSetting('coachKey', 'sk-secret'); await setSetting('garminPersonalKey', { key: 'garmin-secret' });
  await setSetting('coachProvider', 'openai');
  await db.dayNotes.put({ date: '2026-12-01', text: 'note' } as never);
  await db.rides.put({ id: 'r', date: '2026-12-01', startTime: '2026-12-01T07:00:00', name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600 });
});

describe('a backup', () => {
  it('holds the keys as it always has, unless they are left out', async () => {
    expect(JSON.stringify(await makeBackup())).toMatch(SECRETS);
    const zip = await makeBackupArchive({ keys: false }), doc = (await zipEntries(zip)).find((e) => e.name === BACKUP_DOC)!;
    const text = new TextDecoder().decode(await zipRead(zip, doc));
    expect(text).not.toMatch(SECRETS);
    // Nothing else differs.
    const all = await makeBackup(), without = JSON.parse(text);
    const bare = (d: { settings: Array<{ key: string }> }) => d.settings.map((s) => s.key).filter((k) => !['intervals', 'coachKey', 'garminPersonalKey'].includes(k)).sort();
    expect(bare(without)).toEqual(bare(all));
    expect(without.dayNotes).toEqual(all.dayNotes); expect(without.history.rides).toHaveLength(1);
  });
  it('without keys, restored on a new device: everything else comes back, and it names the keys to enter again', async () => {
    const zip = await makeBackupArchive({ keys: false });
    await db.delete(); await db.open();
    const r = await restoreBackupFile(zip as File, 'device');
    expect(r.enterAgain).toEqual(expect.arrayContaining(['Intervals.icu', 'your coach', 'Garmin']));
    expect(enterAgainWords(r)).toMatch(/^Enter your keys again\n\nThis backup was made without your keys\./);
    expect(await getSetting('coachProvider', '')).toBe('openai');
    expect(await db.dayNotes.count()).toBe(1); expect(await db.rides.count()).toBe(1);
  });
  it.each(['device', 'add', 'everywhere'] as RestoreMode[])('without keys, restored on a device that has them (%s): they stay, and nothing is asked', async (mode) => {
    const r = await restoreBackup(JSON.stringify(await makeBackup({ keys: false })), mode);
    expect(r.enterAgain).toBeUndefined();
    expect(await getSetting('coachKey', '')).toBe('sk-secret');
    expect(await getSetting('intervals', null)).toMatchObject({ apiKey: 'icu-secret' });
  });
});
