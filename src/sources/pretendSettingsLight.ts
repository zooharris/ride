/**
 * A pretend light of the kind in settingsLight.ts, for the tests and the pictures. It answers as the unit in the
 * capture of 16 Dec answered (reads of its mode and extras, extras switched with 80/81) and can be told what is not yet
 * known: whether it accepts a mode sent to it, which value (if any) it takes as Off, whether it answers a value it
 * refuses with the mode it stays in, or whether it answers at all. Nothing here is taken from a real unit
 * beyond the message formats: no name, serial or address.
 */
import { SL_EVENTS, SL_EXTRAS, SL_IO, SL_MODE } from './settingsLight';
import type { Port } from './garmin';

export interface PretendLightOptions {
  /** The mode it starts in (0 to 3). */
  mode?: number;
  /** It changes its mode when sent 57 03 8N (N = 0 to 3), and says so. */
  acceptsMode?: boolean;
  /** The one value beyond 0 to 3 it takes as a mode (its Off, found by trial), and says so; others it refuses. */
  offValue?: number;
  /** It answers a value it refuses with the mode it stays in (otherwise it says nothing). */
  answersRefused?: boolean;
  /** It answers nothing at all. */
  silent?: boolean;
  extras?: Record<number, boolean>;
}

export class PretendSettingsLight {
  readonly chars = [SL_IO, SL_EVENTS, '8ce5cc04-0a4d-11e9-ab14-d663bd873d93', '2a19'];
  /** Everything the phone wrote, as hex, in order. */
  readonly seen: string[] = [];
  mode: number;
  extras: Record<number, boolean>;
  deliver: (c: string, b: Uint8Array) => void = () => undefined;
  readonly port: Port;
  constructor(private o: PretendLightOptions = {}) {
    this.mode = o.mode ?? 2;
    this.extras = { ...Object.fromEntries(SL_EXTRAS.map((x) => [x.key, x.key !== 0x16])), ...(o.extras ?? {}) };
    this.port = {
      write: async (c, b) => { this.seen.push(Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ')); if (c === SL_IO) this.hear(b); },
      listen: async () => undefined,
      read: async () => undefined,
    };
  }
  private say(key: number, value: number): void { this.deliver(SL_IO, Uint8Array.from([0x57, key, 0x00, value])); }
  private hear(b: Uint8Array): void {
    if (this.o.silent || b.length !== 3 || b[0] !== 0x57) return;
    const key = b[1], act = b[2];
    if (act === 0x00) { if (key === SL_MODE) this.say(key, this.mode); else if (key in this.extras) this.say(key, this.extras[key] ? 1 : 0); return; }
    if (key === SL_MODE && act >= 0x80) {
      const v = act & 0x0f, takes = (this.o.acceptsMode && v <= 3) || v === this.o.offValue;
      if (takes) { this.mode = v; this.say(key, v); } else if (this.o.answersRefused) this.say(key, this.mode);
      return;
    }
    if (key in this.extras && (act === 0x80 || act === 0x81)) { this.extras[key] = act === 0x81; this.say(key, act & 1); }
  }
  /** The rider presses the unit's own button: the next mode in the order the unit steps through them. */
  press(order: number[]): void { this.mode = order[(order.indexOf(this.mode) + 1) % order.length]; if (!this.o.silent) this.say(SL_MODE, this.mode); }
}
