/**
 * A known device switched on mid-ride (brief of 14 Dec, 6.6): Cockpit asks, it does not connect. One small prompt at a
 * time, "Found: [name]. Connect?", asked once per device per ride. It never shows during a car-behind moment or over a
 * turn sign: it waits, and its time does not run while it waits. Unanswered for FOUND.showS seconds of being seen, it
 * goes, which counts as Not now. Pure, so it is tested without a phone.
 */
export const FOUND = {
  /** How long the prompt stays up, counting only time it is seen (seconds). */
  showS: 10,
  /** At the start of a ride, the devices used last time with this profile have this long (seconds) to connect by
   *  themselves, as they do before a ride; after that, any other known device that appears is asked about. */
  startWindowS: 60,
} as const;

export interface FoundState {
  /** Asked about on this ride (answered or not): never asked again on it. */
  asked: Record<string, true>;
  /** The one being asked now, and how long it has been seen (ms) as of `at`. */
  now?: { id: string; seenMs: number; at: number; seen: boolean };
}
export const startFound = (): FoundState => ({ asked: {} });

export interface FoundInput {
  now: number;
  riding: boolean;
  /** Known devices in reach now and not connected, in the order they were found. */
  nearby: string[];
  /** The prompt cannot be shown now (a car behind, a turn being called, Paused, Lap, or a sheet open). */
  hidden: boolean;
}

/** The next state, and the device to ask about on the screen now (if it can be seen). */
export function stepFound(st: FoundState, i: FoundInput): { state: FoundState; show?: string } {
  if (!i.riding) return { state: startFound() };
  const s: FoundState = { asked: { ...st.asked }, now: st.now && { ...st.now } };
  // The device asked about has connected some other way, or gone out of reach: the prompt goes.
  if (s.now && !i.nearby.includes(s.now.id)) s.now = undefined;
  if (s.now) {
    const n = s.now;
    if (n.seen && !i.hidden) n.seenMs += Math.max(0, i.now - n.at);
    n.at = i.now; n.seen = !i.hidden;
    if (n.seenMs >= FOUND.showS * 1000) s.now = undefined;
  }
  if (!s.now) {
    const next = i.nearby.find((id) => !s.asked[id]);
    if (next) { s.asked[next] = true; s.now = { id: next, seenMs: 0, at: i.now, seen: !i.hidden }; }
  }
  return { state: s, show: s.now && !i.hidden ? s.now.id : undefined };
}

/** The rider answered (Connect or Not now): the prompt goes; the device is not asked about again on this ride. */
export function answerFound(st: FoundState): FoundState { return { asked: { ...st.asked }, now: undefined }; }
