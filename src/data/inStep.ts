import { getSetting, setSetting } from './db';
import { DEVICE_CHOICE, DEVICE_VIA, MOVED, deviceId, deviceName, deviceVia, syncDevices, tellDeviceSync, type DeviceVia, type Moved } from './devicesync';
import { forgetFolder, heldFolder } from './folder/hold';
import type { FolderStore } from './folder/store';
import { folderRound, leaveFolder, type FolderState } from './folderSync';
import { forgetRides, ridesProgress, ridesPump } from './folderRides';
import { wellnessPass } from './folderWellness';
import { healthPass } from './folderHealth';
import { inBackground, later, type Later } from './background';
import type { IntervalsCredentials } from '../sync/intervals';

/**
 * Keeping this device in step with the rider's others, whichever way it is set (2 Dec 2026): through a folder,
 * through the note in Intervals.icu, or not at all. Everything that used to call the note's round calls this, so a
 * rider with no Intervals.icu connection is kept in step through a folder all the same.
 */
/**
 * Work done just before this device writes its file in the folder (5 Dec 2026: the day's read). Handed over at the
 * app's start, since what it needs lives above this file.
 */
let beforeRound: () => Promise<void> = async () => undefined;
export function setBeforeRound(fn: () => Promise<void>): void { beforeRound = fn; }

export async function keepInStep(c: IntervalsCredentials | null | undefined): Promise<void> {
  const via = await deviceVia();
  if (via === 'folder') {
    const store = await heldFolder();
    if (store) { await beforeRound().catch(() => undefined); const s = await folderRound(store); afterRound(store, s); }
    return;
  }
  if (via === 'note' && c) { await syncDevices(c); const { applyHealthRemoval } = await import('../health'); if (await applyHealthRemoval().catch(() => undefined)) tellDeviceSync(); }
}

/**
 * After a round that left this device in step: wellness days and activities follow through the same folder, in the
 * background (stage two, 2 Dec 2026). Not while a choice is waiting or the folder is at fault.
 */
export function afterRound(store: FolderStore, s: FolderState | undefined): void {
  if (!s?.joined || s.fault || s.waiting || s.held) return;
  inBackground(async () => {
    let arrived = false;
    // A removal of Apple Health's readings heard of in this round comes before any are taken in or written (24 Dec 2026).
    try { const { applyHealthRemoval } = await import('../health'); if (await applyHealthRemoval()) { arrived = true; tellDeviceSync(); } } catch { return; /* tried again at the next round */ }
    try { const w = await wellnessPass(store); if (w.filled) { arrived = true; tellDeviceSync(); } } catch { /* tried again at the next round */ }
    // Activities read from Apple Health travel apart from rides/ (11 Dec 2026, data/folderHealth).
    try { const h = await healthPass(store); if (h.taken) { arrived = true; tellDeviceSync(); } } catch { /* tried again at the next round */ }
    try { await ridesPump(store, tellDeviceSync); } catch { /* tried again at the next round */ }
    // Rides or wellness days that arrived change how the day is judged: the read is worked out again and written.
    if (arrived || ridesProgress().taken > 0) {
      try { await beforeRound(); await folderRound(store); } catch { /* written at the next round */ }
    }
  });
}

/** A round a few seconds after the last change here, so edits reach the other devices without a press. */
let timer: Later | undefined;
export function stepSoon(getCredentials: () => Promise<IntervalsCredentials | null>, delayMs = 4000): void {
  timer?.cancel();
  timer = later(async () => keepInStep(await getCredentials()), delayMs);   // one that fails is tried again at the next change or round
}

/**
 * The rider's choice of way, on this device. One at a time: choosing one switches the others off here.
 *
 * To the folder from the note: first a mark is left in the note saying this rider has moved, in one last round, so
 * every device still on the note hears of it, says so and stops writing the note. The note itself is left as it is.
 * Back to the note: the mark is cleared. Off: this device stands alone with everything it holds.
 */
export async function chooseWay(via: DeviceVia, o: { store?: FolderStore | null; credentials?: IntervalsCredentials | null; join?: boolean } = {}): Promise<FolderState | undefined> {
  const was = await deviceVia();
  if (via === 'folder') {
    const store = o.store ?? await heldFolder();
    if (!store) throw new Error('You have not chosen your Antogo folder on this device yet.');
    if (was === 'note' && o.credentials) {
      const moved: Moved = { at: new Date().toISOString(), device: await deviceId(), name: await deviceName() };
      await setSetting(MOVED, moved);
      await syncDevices(o.credentials).catch(() => undefined);
    }
    await setSetting(DEVICE_VIA, 'folder');
    // A folder newly chosen: what this device had dealt with belonged to the folder before it, if any.
    if (o.store) { await forgetRides(); await setSetting('folderWellnessWrote', null); }
    const s = await folderRound(store, { join: o.join });
    afterRound(store, s);
    return s;
  }
  await leaveFolder();
  await forgetFolder();
  await forgetRides();
  await setSetting('folderWellnessWrote', null);
  if (via === 'note') {
    if (await getSetting<Moved | null>(MOVED, null)) await setSetting(MOVED, null);
    await setSetting(DEVICE_VIA, 'note');
    await setSetting(DEVICE_CHOICE, 'sync');
    if (o.credentials) await syncDevices(o.credentials);
  } else {
    await setSetting(DEVICE_VIA, 'off');
    await setSetting(DEVICE_CHOICE, 'separate');
  }
  tellDeviceSync();
  return undefined;
}
