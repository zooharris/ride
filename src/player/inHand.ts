/**
 * Which window has a ride in hand (24 Dec 2026). A ride being recorded, or finished and still on its summary, belongs to
 * the window it was started in. Another window reads the same storage, and used to take the ride for one a closed
 * browser had left behind: it offered to save or discard a ride still being ridden.
 *
 * The window holds a lock of the browser's own for the ride. The browser lets the lock go the moment the window closes,
 * reloads or crashes, so a ride really left behind is offered at once. Where a browser has no such locks, the time the
 * recording was last written stands in: the recording window writes it at least every ten seconds, paused or not, and a
 * ride not written for ninety seconds has stopped being recorded (a window in the background may run only once a minute).
 * The installed apps have one window, so there a ride is never in another.
 */
import { inApp } from '../shell';
import type { Recording } from './types';

export const BEAT_MS = 10_000;
export const STALE_AFTER_MS = 90_000;
const PREFIX = 'antogo-ride-';

let mine: string | undefined;
let letGo: (() => void) | undefined;

const locks = (): LockManager | undefined => (typeof navigator !== 'undefined' ? (navigator as Partial<Navigator>).locks : undefined);

/** This window takes the ride in hand. */
export function holdRide(id: string): void {
  releaseRide();
  mine = id;
  let done!: () => void;
  const held = new Promise<void>((r) => { done = r; });
  letGo = done;
  void locks()?.request(PREFIX + id, () => held).catch(() => undefined);
}

/** The ride is saved, discarded or left: any window may deal with it now. */
export function releaseRide(): void { letGo?.(); letGo = undefined; mine = undefined; }

/** A test of whether a ride is in hand in another window, good for this moment. */
export async function inOtherWindow(now = Date.now()): Promise<(r: Pick<Recording, 'id' | 'status' | 'savedMs'>) => boolean> {
  const me = mine;
  const l = locks();
  if (l) {
    try {
      const held = new Set(((await l.query()).held ?? []).map((x) => x.name));
      return (r) => r.id !== me && held.has(PREFIX + r.id);
    } catch { /* locks refused here: the time last written decides */ }
  }
  if (inApp()) return () => false;
  return (r) => r.id !== me && r.status === 'recording' && now - r.savedMs < STALE_AFTER_MS;
}
