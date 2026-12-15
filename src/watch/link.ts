/**
 * The phone-to-watch link (Apple Watch app, step one, brief of 10 Dec 2026), on the phone's side.
 *
 * - While Cockpit's watch app is installed on a paired watch, a frame (src/watch/frame.ts) goes to it once a second
 *   during a ride (practice rides too), and every few seconds otherwise, so the watch's Ready screen is current.
 * - The watch's buttons come back as commands: start, pause, resume, lap, end, the page arrows and Lights. Each is
 *   acted on once, at the moment it was pressed (a command arrives twice: through the ride's own queue, which the
 *   phone's side keeps while the screens sleep, and through the watch's list, which a practice ride reads), and only
 *   where it makes sense (a pause only while recording; End only while paused, as on the watch).
 * - The watch's own heart rate comes back too, under the one-source rule of 6 Dec (src/engine/sources.ts): where another
 *   connected device gives heart rate as well, the rider chooses; a device added in Sensors comes before it until then,
 *   and any change of source is told in a strip, as for every device.
 * - The watch says who it is (15 Dec): its own name and its model, as watchOS reports them, and what it has found it can
 *   send. On the Sensors tab it is one more connected device, under that name, listing only what it sends or has said it
 *   can send; nothing is assumed of it.
 * - A ride started on the phone opens the watch app (Apple's way of starting a watch app for a workout).
 *
 * A rider with no watch, or with the watch app not installed, gets exactly today's Cockpit: nothing is sent, nothing
 * shows, and no screen changes. In a browser there is no watch at all.
 */
import { WATCH, urgent, watchFrame, type FrameInput, type WatchFrame, type WatchState } from './frame';

/** The watch's buttons (Remote, board 6, adds the two page arrows and Lights). */
export type WatchCommand = 'start' | 'pause' | 'resume' | 'lap' | 'end' | 'next' | 'prev' | 'lights' | 'ping' | 'route?'
  /** A field chosen on the watch (board 11): `field:<page id>:<place>:<field id>`. */
  | `field:${string}`
  /** Ready as a chooser (11 Dec): Start on a card (`ride:<card>|<route>`), a route added, a profile chosen. */
  | `ride:${string}` | `route:${string}` | `profile:${string}`;
export interface WatchStatus { supported: boolean; paired: boolean; installed: boolean; reachable: boolean }
/** What the watch says of itself over the link (15 Dec): its own name (`n`) and model (`m`) as watchOS reports them, and
 *  the measures it has found it can send (`g`, e.g. ["hr"] once its own workout has given a heart rate). */
export interface WatchSelf { n?: string; m?: string; g?: string[] }
/** Until the watch has said who it is: the model name watchOS reports for every watch (WKInterfaceDevice's model). */
export const WATCH_MODEL = 'Apple Watch';
/** The measures the phone takes from the watch: only these are listed for it, whatever else it may say. */
const WATCH_MEASURES = ['hr', 'power', 'cadence', 'speed'];
/** What the watch sends, as the phone's own side passes it on: a command (with its own id), or a heart rate. */
export type WatchEvent =
  | { t: number; k: 'cmd'; c: WatchCommand; id: string }
  | { t: number; k: 'hr'; bpm: number };

/** The phone's own side, as the link uses it (ios/App/App/SceneDelegate.swift, RideWatch). */
export interface WatchPort {
  /** Whether a watch is paired and has the app, and whether it can be reached now; and what the watch has sent since. */
  watchTake(): Promise<WatchStatus & { events: WatchEvent[]; me?: string }>;
  /** One frame, as JSON. The phone's side sends it the quick way when the watch can be reached, else keeps it as the
   *  latest for the watch to read when it can. */
  watchSend(o: { frame: string }): Promise<void>;
  /** Opens the watch app for a ride started on the phone. */
  watchOpen(): Promise<{ opened: boolean; why?: string }>;
  /** Something sent once rather than every second: the route's outline (`r`, delivered even if the watch is away for
   *  a moment) or the roads round the rider (`g`, only if it can be reached now). */
  watchData(o: { k: 'r' | 'g' | 'c'; data: string }): Promise<void>;
}

/** What the watch's commands do: the same things the ride screen's own buttons do. */
export interface RideControls {
  state(): WatchState;
  /** Each at the moment the watch's button was pressed (ms since 1970, as the phone heard it). */
  start(at: number): void;
  pause(at: number): void;
  resume(at: number): void;
  lap(at: number): void;
  end(at: number): void;
  /** The phone's ride pages, one on or one back. */
  page(by: 1 | -1): void;
  /** The next light set. */
  lights(): void;
  /** A field chosen on the watch, for a page of the profile ridden. */
  setField(pageId: string, slot: number, fieldId: string): void;
  heartRate(t: number, bpm: number): void;
  /** Ready as a chooser (11 Dec): Start on a card (with the route added on the watch: an id, "-" for none, or empty). */
  startCard?(cardId: string, route: string, at: number): void;
  /** A route added on the watch ("-" for No route), and a profile chosen there: the phone's own choice changes too. */
  chooseRoute?(routeId: string): void;
  chooseProfile?(profileId: string): void;
}

export const NO_WATCH: WatchStatus = { supported: false, paired: false, installed: false, reachable: false };
/** While no watch app is known, how often the phone asks again (milliseconds). */
const ASK_EVERY_MS = 15000;
/** A heart rate from the watch counts as current for this long (milliseconds). */
export const WATCH_HR_FRESH_MS = 15000;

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

  /** The route's outline last sent, so it is sent again only when it changes or the watch asks. */
  private routeSent?: string;
  /** Where the roads were last sent from. */
  private roadsBusy = false;

  constructor(private port: WatchPort | undefined, private ride: RideControls) {}

  /** The route's outline (and the road ridden so far), sent once when it changes or the watch asks (board 9). */
  sendRoute(key: string, data: () => string): void {
    if (!this.port || !this.present || this.routeSent === key) return;
    this.routeSent = key;
    void this.port.watchData({ k: 'r', data: data() }).catch(() => { this.routeSent = undefined; });
  }
  /** Ready's cards (11 Dec), sent whenever they change while no ride is on. */
  private cardsSent?: string;
  sendCards(data: string): void {
    if (!this.port || !this.present || this.cardsSent === data) return;
    this.cardsSent = data;
    void this.port.watchData({ k: 'c', data }).catch(() => { this.cardsSent = undefined; });
  }
  /** The roads round the rider, when fetched (board 9). */
  sendRoads(get: () => Promise<string | undefined>): void {
    if (!this.port || !this.present || this.roadsBusy) return;
    this.roadsBusy = true;
    void get().then((d) => (d ? this.port!.watchData({ k: 'g', data: d }) : undefined)).catch(() => undefined).finally(() => { this.roadsBusy = false; });
  }

  /** A watch app to talk to. */
  get present(): boolean { return this.status.paired && this.status.installed; }
  /** When the watch last sent a heart rate (ms since 1970, as the phone heard it), and what it was. */
  hrAt = -Infinity;
  bpm?: number;
  /** What the watch has said of itself (15 Dec), and whether a heart rate has come from it since it connected. */
  me?: WatchSelf;
  private heardHr = false;
  /** The watch's own name, else its model as watchOS reports it (15 Dec). */
  get title(): string { return this.me?.n?.trim() || this.me?.m?.trim() || WATCH_MODEL; }
  /** What the watch gives while it is connected: what it has said it can send, and what it has sent since it connected. */
  gives(now: number): string[] {
    if (!this.sensing(now)) return [];
    return WATCH_MEASURES.filter((m) => (this.me?.g ?? []).includes(m) || (m === 'hr' && this.heardHr));
  }
  /** Its heart rate, while one is current. */
  bpmNow(now: number): number | undefined { return now - this.hrAt < WATCH_HR_FRESH_MS ? this.bpm : undefined; }
  /** The watch as a sensor (Todd, 14 Dec, 11:40 pm): connected to Cockpit and able to send heart rate, that is, its app
   *  is there and can be reached now, or a heart rate came from it in the last few seconds. */
  sensing(now: number): boolean { return this.present && (this.status.reachable || now - this.hrAt < WATCH_HR_FRESH_MS); }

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
      if (typeof r.me === 'string') this.introduced(r.me);
      for (const e of r.events ?? []) this.take(e);
      // Gone: what it sent is forgotten, so a watch that comes back is listed again only for what it sends then.
      if (!this.sensing(now)) this.heardHr = false;
      if (!this.present) return;
      const next = watchFrame({ ...input(), now, seq: this.seq + 1 });
      const every = next.st === 'idle' ? WATCH.idleEveryMs : WATCH.everyMs;
      if (now - this.lastSentAt < every && !urgent(this.last, next)) return;
      this.seq = next.seq; this.last = next; this.lastSentAt = now; this.sent++;
      await port.watchSend({ frame: JSON.stringify(next) });
    } catch { /* the watch out of reach for a moment: the next second tries again */ } finally { this.asking = false; }
  }

  /** What the watch said of itself, as the JSON it sent; anything unreadable is left out. */
  introduced(text: string): void {
    try {
      const o = JSON.parse(text) as Record<string, unknown>;
      const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 60) : undefined);
      this.me = { n: str(o.n), m: str(o.m), g: Array.isArray(o.g) ? o.g.filter((x): x is string => typeof x === 'string') : [] };
    } catch { /* not what the watch sends: ignored */ }
  }

  /** One thing the watch sent. */
  take(e: WatchEvent): void {
    if (e.k === 'hr') { if (e.bpm > 25 && e.bpm < 250) { this.hrAt = e.t; this.bpm = Math.round(e.bpm); this.heardHr = true; this.ride.heartRate(e.t, this.bpm); } return; }
    if (this.seen.includes(e.id)) return;
    if (e.c === 'route?') { this.routeSent = undefined; this.cardsSent = undefined; this.lastSentAt = 0; return; }
    // Ready as a chooser: Start on a card, a route added, a profile chosen (each acted on once).
    for (const [pre, act] of [
      ['ride:', (v: string) => { if (this.ride.state() === 'idle') { const [card, route = ''] = v.split('|'); this.ride.startCard?.(card, route, e.t); } }],
      ['route:', (v: string) => this.ride.chooseRoute?.(v)],
      ['profile:', (v: string) => this.ride.chooseProfile?.(v)],
    ] as Array<[string, (v: string) => void]>) {
      if (!e.c.startsWith(pre)) continue;
      if (this.seen.includes(e.id)) return;
      this.seen.push(e.id);
      act(e.c.slice(pre.length));
      this.lastSentAt = 0;
      return;
    }
    if (e.c.startsWith('field:')) {
      this.seen.push(e.id);
      const [, pageId, slot, ...rest] = e.c.split(':');
      this.ride.setField(pageId, Number(slot), rest.join(':'));
      this.lastSentAt = 0;
      return;
    }
    this.seen.push(e.id);
    if (this.seen.length > 256) this.seen.shift();
    const st = this.ride.state();
    switch (e.c) {
      case 'start': if (st === 'idle') this.ride.start(e.t); break;
      case 'pause': if (st === 'recording') this.ride.pause(e.t); break;
      case 'resume': if (st === 'paused') this.ride.resume(e.t); break;
      case 'lap': if (st === 'recording') this.ride.lap(e.t); break;
      case 'end': if (st === 'paused') this.ride.end(e.t); break;
      case 'next': if (st !== 'idle') this.ride.page(1); break;
      case 'prev': if (st !== 'idle') this.ride.page(-1); break;
      case 'lights': this.ride.lights(); break;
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
