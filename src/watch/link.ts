/**
 * The phone-to-watch link (Apple Watch app, step one, brief of 10 Dec 2026), on the phone's side.
 *
 * - While Cockpit's watch app is installed on a paired watch, a frame (src/watch/frame.ts) goes to it once a second
 *   during a ride (practice rides too), and every few seconds otherwise, so the watch's Ready screen is current.
 * - The watch's buttons come back as commands: start, pause, resume, lap, end. Each is acted on once (a command can
 *   arrive twice, by the quick way and by the sure way) and only where it makes sense (a pause only while recording).
 * - The watch's own heart rate comes back too, offered as one more heart-rate source under the one-source rule
 *   (src/engine/sources.ts): a strap the rider added comes first; the watch is used when nothing else is sending.
 * - A ride started on the phone opens the watch app (Apple's way of starting a watch app for a workout).
 *
 * A rider with no watch, or with the watch app not installed, gets exactly today's Cockpit: nothing is sent, nothing
 * shows, and no screen changes. In a browser there is no watch at all.
 */
import { WATCH, urgent, watchFrame, type FrameInput, type WatchFrame, type WatchState } from './frame';

export type WatchCommand = 'start' | 'pause' | 'resume' | 'lap' | 'end' | 'ping';
export interface WatchStatus { supported: boolean; paired: boolean; installed: boolean; reachable: boolean }
/** What the watch sends, as the phone's own side passes it on: a command (with its own id), or a heart rate. */
export type WatchEvent =
  | { t: number; k: 'cmd'; c: WatchCommand; id: string }
  | { t: number; k: 'hr'; bpm: number };

/** The phone's own side, as the link uses it (ios/App/App/SceneDelegate.swift, RideWatch). */
export interface WatchPort {
  /** Whether a watch is paired and has the app, and whether it can be reached now; and what the watch has sent since. */
  watchTake(): Promise<WatchStatus & { events: WatchEvent[] }>;
  /** One frame, as JSON. The phone's side sends it the quick way when the watch can be reached, else keeps it as the
   *  latest for the watch to read when it can. */
  watchSend(o: { frame: string }): Promise<void>;
  /** Opens the watch app for a ride started on the phone. */
  watchOpen(): Promise<{ opened: boolean; why?: string }>;
}

/** What the watch's commands do: the same things the ride screen's own buttons do. */
export interface RideControls {
  state(): WatchState;
  start(): void;
  pause(): void;
  resume(): void;
  lap(): void;
  end(): void;
  heartRate(t: number, bpm: number): void;
}

export const NO_WATCH: WatchStatus = { supported: false, paired: false, installed: false, reachable: false };
/** While no watch app is known, how often the phone asks again (milliseconds). */
const ASK_EVERY_MS = 15000;

export class WatchLink {
  status: WatchStatus = NO_WATCH;
  /** Frames sent, and the last, for the tests and the log. */
  sent = 0;
  last?: WatchFrame;
  private seq = 0;
  private lastSentAt = 0;
  private lastAsk = -Infinity;
  private asking = false;
  private seen: string[] = [];

  constructor(private port: WatchPort | undefined, private ride: RideControls) {}

  /** A watch app to talk to. */
  get present(): boolean { return this.status.paired && this.status.installed; }

  /** Once a second, from the hub: hear the watch, and send it a frame when one is due. */
  async tick(now: number, input: () => Omit<FrameInput, 'now' | 'seq'>): Promise<void> {
    const port = this.port;
    if (!port || this.asking) return;
    if (!this.present && now - this.lastAsk < ASK_EVERY_MS) return;
    this.asking = true;
    try {
      this.lastAsk = now;
      const r = await port.watchTake();
      this.status = { supported: r.supported, paired: r.paired, installed: r.installed, reachable: r.reachable };
      for (const e of r.events ?? []) this.take(e);
      if (!this.present) return;
      const next = watchFrame({ ...input(), now, seq: this.seq + 1 });
      const every = next.st === 'idle' ? WATCH.idleEveryMs : WATCH.everyMs;
      if (now - this.lastSentAt < every && !urgent(this.last, next)) return;
      this.seq = next.seq; this.last = next; this.lastSentAt = now; this.sent++;
      await port.watchSend({ frame: JSON.stringify(next) });
    } catch { /* the watch out of reach for a moment: the next second tries again */ } finally { this.asking = false; }
  }

  /** One thing the watch sent. */
  take(e: WatchEvent): void {
    if (e.k === 'hr') { if (e.bpm > 25 && e.bpm < 250) this.ride.heartRate(e.t, Math.round(e.bpm)); return; }
    if (this.seen.includes(e.id)) return;
    this.seen.push(e.id);
    if (this.seen.length > 64) this.seen.shift();
    const st = this.ride.state();
    switch (e.c) {
      case 'start': if (st === 'idle') this.ride.start(); break;
      case 'pause': if (st === 'recording') this.ride.pause(); break;
      case 'resume': if (st === 'paused') this.ride.resume(); break;
      case 'lap': if (st !== 'idle') this.ride.lap(); break;
      case 'end': if (st !== 'idle') this.ride.end(); break;
      default: break;
    }
    // Whatever the command did, the watch hears the result at once rather than at the next second.
    this.lastSentAt = 0;
  }

  /** A ride has started on the phone: the watch app is opened for it (when there is one). */
  rideStarted(): void {
    if (this.present) void this.port?.watchOpen().catch(() => undefined);
    this.lastSentAt = 0;
  }
}
