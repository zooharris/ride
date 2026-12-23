import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from '../data/db';
import { DEVICE_CHOICE, DEVICE_VIA } from '../data/devicesync';
import { inStepNow, otherDevicesWords } from './historyWords';

(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
beforeEach(async () => { for (const t of db.tables) await t.clear(); });
const connect = () => setSetting('intervals', { athleteId: 'i1', apiKey: 'k' });

describe('what Settings, History says of the other devices (23 Dec 2026)', () => {
  it('goes by how this device is kept in step', async () => {
    expect(await inStepNow()).toBe('separate');                       // nothing set up: nothing is shared
    await connect(); expect(await inStepNow()).toBe('intervals');
    await setSetting(DEVICE_CHOICE, 'separate'); expect(await inStepNow()).toBe('separate');
    await setSetting(DEVICE_VIA, 'folder'); expect(await inStepNow()).toBe('folder');
    await setSetting(DEVICE_VIA, 'off'); expect(await inStepNow()).toBe('separate');
  });
  it('a saved copy still waiting for an answer shares nothing yet', async () => {
    await connect(); await setSetting('deviceSync', { waiting: { savedAt: '2026-12-01T00:00:00Z' } });
    expect(await inStepNow()).toBe('separate');
  });
  it('only the folder is said to carry activities', () => {
    expect(otherDevicesWords('folder').rest).toContain('goes into your Antogo folder as its original file');
    expect(otherDevicesWords('folder').rest).not.toMatch(/each of your devices|do not travel|stay on/);
    expect(otherDevicesWords('intervals').rest).toContain('do not travel this way');
    expect(otherDevicesWords('separate').rest).toContain('stay on this device');
  });
});
