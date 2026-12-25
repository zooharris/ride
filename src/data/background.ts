/**
 * Work the app starts and nothing waits for (24 Dec 2026): a round with the rider's other devices a few seconds after a
 * change, the reading that follows a sync. Started through here, so that it can be brought to a stop before the database
 * closes. Until then it was started wherever it was needed, and one that woke after the close wrote to a database that
 * was gone ("Database has been closed").
 *
 * Nothing the rider did is lost by a stop: a change is on this device before its round is planned, and the next opening
 * of the app sends it.
 */
export interface Later { cancel(): void }

const timers = new Set<ReturnType<typeof setTimeout>>();
const running = new Set<Promise<unknown>>();
let stopped = false;

/** Work begun now that nothing waits for. A failure is its own to deal with; it is never left unhandled. Nothing begins once the app is closing. */
export function inBackground(work: () => unknown): void {
  if (stopped) return;
  const p = (async () => { await work(); })().catch(() => undefined).finally(() => { running.delete(p); });
  running.add(p);
}

/** The same, after a wait; cancel it and it never begins. */
export function later(work: () => unknown, ms: number): Later {
  if (stopped) return { cancel: () => undefined };
  const t = setTimeout(() => { timers.delete(t); inBackground(work); }, ms);
  timers.add(t);
  return { cancel: () => { clearTimeout(t); timers.delete(t); } };
}

/** The app is closing: what waits never begins, and nothing new does. */
export function stopBackground(): void {
  stopped = true;
  for (const t of timers) clearTimeout(t);
  timers.clear();
}

/** Everything begun has ended, and nothing more begins: from here the database can be closed. */
export async function backgroundEnded(): Promise<void> {
  stopBackground();
  while (running.size) await Promise.all(running);
}

/** Background work is welcome again: the page came back, or a test opened its database afresh. */
export function resumeBackground(): void { stopped = false; }
