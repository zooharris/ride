/**
 * Garmin's multi-link channel (brief of 14 Dec, 7.2): handle 0 manages the others (close all, register a service and
 * read its handle from the answer, close a handle); a "reliable" handle numbers every frame, acknowledges every frame
 * received by its number, sends again what is not acknowledged, and takes a repeated frame without falling out of step.
 * No fixed waits stand in for answers. Written from Garmin's own app's exchanges with the rider's units and from the
 * public write-up of the protocol (gadgetbridge.org), read for facts only; the code is Antogo's own.
 *
 * A reliable frame's first two bytes: 1, the handle (3 bits), the number of the next frame expected from the other
 * side (6 bits), and this frame's own number (6 bits). A frame of just those two bytes acknowledges and carries nothing.
 */
import { cobsDecode, cobsEncode, decodeMessage, encodeMessage, type Message } from './gfdi';

/** The client id Garmin's app gives itself, on every management message. */
export const CLIENT_ID = [0x56, 0x4d, 0x41, 0x00, 0x00, 0x00, 0x00, 0x01];

export const MGMT = { REGISTER: 0, REGISTERED: 1, CLOSE: 2, CLOSED: 3, CLOSE_ALL: 5, ALL_CLOSED: 6 } as const;

export const closeAll = () => Uint8Array.from([0, MGMT.CLOSE_ALL, ...CLIENT_ID, 0, 0]);
/** Register a service (0x0001 device messages, 0x0004, 0x0018, …), reliable or not. */
export const register = (service: number, reliable: boolean) => Uint8Array.from([0, MGMT.REGISTER, ...CLIENT_ID, service & 0xff, service >> 8, reliable ? 2 : 0]);
/** The answer to a registration: the service, whether it was accepted, and the handle given. */
export function registered(b: Uint8Array): { service: number; ok: boolean; handle: number; reliable: boolean } | undefined {
  if (b.length < 14 || b[0] !== 0 || b[1] !== MGMT.REGISTERED) return undefined;
  for (let i = 0; i < 8; i++) if (b[2 + i] !== CLIENT_ID[i]) return undefined;
  const handle = b[13];
  return { service: b[10] | (b[11] << 8), ok: b[12] === 0, handle: handle & 0x07, reliable: (handle & 0x80) !== 0 || b[14] === 1 };
}
export const isAllClosed = (b: Uint8Array) => b.length >= 2 && b[0] === 0 && b[1] === MGMT.ALL_CLOSED;

export const RELIABLE = {
  /** A frame not acknowledged this long (ms) is sent again; after this many sends it is given up. */
  resendMs: 1000, tries: 6,
  /** At most this many frames out at once, waiting to be acknowledged. */
  window: 8,
} as const;

export interface Timers { now(): number; after(ms: number, fn: () => void): () => void }

export const frameHeader = (handle: number, req: number, seq: number) => [0x80 | ((handle & 7) << 4) | ((req >> 2) & 0x0f), ((req & 3) << 6) | (seq & 0x3f)];
export function readHeader(b: Uint8Array): { handle: number; req: number; seq: number } | undefined {
  if (b.length < 2 || !(b[0] & 0x80)) return undefined;
  return { handle: (b[0] >> 4) & 7, req: ((b[0] & 0x0f) << 2) | (b[1] >> 6), seq: b[1] & 0x3f };
}

/** One reliable handle. `send` puts a frame on the air; whole payloads received in order come out through `take`. */
export class Reliable {
  /** The number of the next frame expected from the unit, and of the next frame this side sends. */
  private expect = 0;
  private next = 0;
  private out: Array<{ seq: number; bytes: Uint8Array; sent: number; tries: number }> = [];
  private queue: Uint8Array[] = [];
  private stop?: () => void;
  /** Frames received twice, and frames sent again, for the device log and the tests. */
  repeats = 0; resends = 0;
  failed = false;

  constructor(readonly handle: number, private readonly send: (frame: Uint8Array) => void, private readonly take: (payload: Uint8Array) => void, private readonly t: Timers) {}

  /** A frame from the unit on this handle. */
  frame(b: Uint8Array): void {
    const h = readHeader(b);
    if (!h || h.handle !== this.handle) return;
    // What the unit has received of ours: everything before the number it expects.
    this.acked(h.req);
    if (b.length === 2) return;
    if (h.seq === this.expect) {
      this.expect = (this.expect + 1) & 0x3f;
      const before = this.next;
      this.take(b.subarray(2));
      // Acknowledged at once: with the next frame of ours if taking it made one, else on its own.
      if (this.next === before) this.ack();
    } else {
      // A frame had before (sent again by the unit before our acknowledgement reached it), or one out of order: our
      // count stands, and the unit is told again what we expect.
      this.repeats++;
      this.ack();
    }
  }

  private ack(): void { this.send(Uint8Array.from(frameHeader(this.handle, this.expect, 0))); }

  private acked(req: number): void {
    // A frame is acknowledged when the unit expects a number past it (counted round the 64).
    this.out = this.out.filter((f) => ((req - f.seq - 1) & 0x3f) >= RELIABLE.window);
    this.pump();
  }

  /** Send a payload on this handle, in order, until the unit has acknowledged it. */
  post(payload: Uint8Array): void { this.queue.push(payload); this.pump(); }

  private pump(): void {
    while (this.queue.length && this.out.length < RELIABLE.window) {
      const p = this.queue.shift()!, seq = this.next;
      this.next = (this.next + 1) & 0x3f;
      const bytes = Uint8Array.from([...frameHeader(this.handle, this.expect, seq), ...p]);
      this.out.push({ seq, bytes, sent: this.t.now(), tries: 1 });
      this.send(bytes);
    }
    this.arm();
  }

  private arm(): void {
    this.stop?.();
    this.stop = undefined;
    if (!this.out.length) return;
    const first = Math.min(...this.out.map((f) => f.sent));
    this.stop = this.t.after(Math.max(0, first + RELIABLE.resendMs - this.t.now()), () => this.resend());
  }

  private resend(): void {
    const now = this.t.now();
    for (const f of this.out) {
      if (now - f.sent < RELIABLE.resendMs) continue;
      if (f.tries >= RELIABLE.tries) { this.failed = true; this.out = []; this.queue = []; break; }
      // Sent again with our current count of the unit's frames.
      const h = frameHeader(this.handle, this.expect, f.seq);
      f.bytes[0] = h[0]; f.bytes[1] = h[1];
      f.sent = now; f.tries++; this.resends++;
      this.send(f.bytes);
    }
    this.arm();
  }

  /** Frames of ours still waiting to be acknowledged. */
  get waiting(): number { return this.out.length + this.queue.length; }

  close(): void { this.stop?.(); this.stop = undefined; this.out = []; this.queue = []; }
}

/** Device messages over a reliable handle: each COBS-coded between zeros; a message may run over several frames. */
export class MessageChannel {
  private buf: number[] = [];
  readonly link: Reliable;
  constructor(handle: number, send: (frame: Uint8Array) => void, private readonly got: (m: Message) => void, t: Timers, private readonly mtu = 100) {
    this.link = new Reliable(handle, send, (p) => this.payload(p), t);
  }
  frame(b: Uint8Array): void { this.link.frame(b); }
  private payload(p: Uint8Array): void {
    for (const x of p) {
      if (x === 0) {
        if (this.buf.length) { const m = decodeMessage(cobsDecode(Uint8Array.from(this.buf))); this.buf = []; if (m) this.got(m); }
        continue;
      }
      this.buf.push(x);
    }
  }
  postMessage(m: Message): void {
    const coded = cobsEncode(encodeMessage(m));
    // Each frame carries at most what the link allows after the two-byte header.
    const room = Math.max(20, this.mtu - 3 - 2);
    for (let o = 0; o < coded.length; o += room) this.link.post(coded.subarray(o, o + room));
  }
}
