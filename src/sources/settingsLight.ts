/**
 * A light that keeps its settings behind one control place (brief of 17 Dec, part 2), recognized by the service it
 * offers, 8ce5cc01-0a4d-11e9-ab14-d663bd873d93, never by its name: every unit offering it is treated alike. Wahoo's
 * TRACKR RADAR is one; it gives no car data over Bluetooth, only a light and its battery. Written from what the rider's
 * own phone was seen to send and receive (a capture of 16 Dec); no maker's specification and no other project's code.
 *
 * Every message on the control place 8ce5cc02 (written without reply, answered by notification) is four bytes or more:
 *   57 <setting> <action> ...
 * Reading a setting:  57 NN 00        answered  57 NN 00 VV
 * Writing a setting:  57 NN 8V        answered  57 NN 00 VV   (on/off settings: 80 off, 81 on)
 * The unit also announces a change made with its own button the same way (57 03 00 VV for its mode).
 * Setting 03 is the light's mode, 0 to 3; 14, 15 and 16 are on/off extras. Setting the mode by writing (57 03 8N) was
 * confirmed on Todd's unit on 18 Dec. A unit not yet seen to take it is still put on trial the first time (the general
 * rule in src/sources/lightControl.ts), and remembered once it does.
 * Off: the maker says the light can be turned off apart from the radar, but no value for it has been seen (only 0 to 3,
 * and the maker's phone app has no mode control). It is declared as an Off whose value is not yet known, found by trial
 * with the same write (lightControl.ts, "Off, found by trial").
 */
import type { LightMode } from './radar';
import type { LightExtra, OffUnknown } from './lightControl';
import type { Port } from './garmin';
import type { Timers } from './mlr';

export const SL_SERVICE = '8ce5cc01-0a4d-11e9-ab14-d663bd873d93';
export const SL_IO = '8ce5cc02-0a4d-11e9-ab14-d663bd873d93';
export const SL_EVENTS = '8ce5cc03-0a4d-11e9-ab14-d663bd873d93';
const HEAD = 0x57;
export const SL_MODE = 0x03;

/**
 * The light's four modes: the one place their names are given, checked on Todd's unit on 18 Dec (0 High flash,
 * 1 Low flash, 2 Low steady, 3 High steady). Shown in this order: High steady, Low steady, High flash, Low flash.
 */
export const SL_MODE_NAMES: Record<number, string> = { 3: 'High steady', 2: 'Low steady', 0: 'High flash', 1: 'Low flash' };
export const SL_MODE_ORDER = [3, 2, 0, 1];
/** The order the unit steps through its modes with its own button, as seen in the capture (2, 3, 0, 1). */
export const SL_BUTTON_ORDER = [2, 3, 0, 1];
/** Its Off, value not yet known: the values tried, in order, with the same write as the modes (57 03 8N). */
export const SL_OFF: OffUnknown = { candidates: [4, 5, 6, 7] };
export const SL_MODES: LightMode[] = SL_MODE_ORDER.map((mode) => ({ mode, name: SL_MODE_NAMES[mode] }));

/** The on/off extras (confirmed in the capture: read on connecting; 80 off, 81 on; the unit answers with its value). */
export const SL_EXTRAS: Array<{ key: number; name: string }> = [{ key: 0x14, name: 'Brake light' }, { key: 0x15, name: 'Quick alert' }, { key: 0x16, name: 'Battery saver' }];

/** How long the unit has to answer a read before the next is sent, and how many times the mode is asked for. */
export const SL_READ = { waitMs: 1000, modeTries: 2 } as const;

export const slRead = (key: number) => Uint8Array.from([HEAD, key, 0x00]);
export const slSetMode = (mode: number) => Uint8Array.from([HEAD, SL_MODE, 0x80 | (mode & 0x0f)]);
export const slSetExtra = (key: number, on: boolean) => Uint8Array.from([HEAD, key, on ? 0x81 : 0x80]);
/** An answer or announcement: the setting and its value; undefined for anything else (the unit's description, a refusal). */
export function slAnswer(b: Uint8Array): { key: number; value: number } | undefined {
  if (b.length !== 4 || b[0] !== HEAD || b[2] !== 0x00) return undefined;
  return { key: b[1], value: b[3] };
}

export interface SettingsLightEvents {
  /** The mode value the unit reports (on asking, after a change sent, or after its own button), named or not. */
  mode?: (mode: number) => void;
  /** An extra the unit reports. */
  extra?: (x: LightExtra) => void;
  /** The unit answered none of the reads of its mode: it can confirm nothing. */
  silent?: () => void;
  log?: (line: string) => void;
}

export class SettingsLight {
  /** Whether the unit has answered anything. */
  answered = false;
  private waiting?: { key: number; resolve: () => void };
  private stopped = false;
  constructor(private port: Port, private timers: Timers, private on: SettingsLightEvents) {}

  /** Whether a place belongs to this light's control. */
  owns(c: string): boolean { return c === SL_IO || c === SL_EVENTS; }

  /** On connecting: listen, then read the mode (twice if need be) and each extra, one after another. */
  async start(): Promise<void> {
    this.log('listening to the control place');
    await this.port.listen(SL_IO).catch(() => undefined);
    await this.port.listen(SL_EVENTS).catch(() => undefined);
    let mode = false;
    for (let i = 0; i < SL_READ.modeTries && !mode && !this.stopped; i++) mode = await this.ask(SL_MODE);
    if (!mode && !this.stopped) { this.log('no answer to the mode read'); this.on.silent?.(); }
    for (const x of SL_EXTRAS) { if (this.stopped) break; await this.ask(x.key); }
  }
  stop(): void { this.stopped = true; this.waiting?.resolve(); this.waiting = undefined; }

  /** Ask for one setting; true once the unit answers it. */
  private ask(key: number): Promise<boolean> {
    return new Promise((done) => {
      let ok = false;
      const cancel = this.timers.after(SL_READ.waitMs, () => { this.waiting = undefined; done(ok); });
      this.waiting = { key, resolve: () => { ok = true; cancel(); this.waiting = undefined; done(true); } };
      void this.write(slRead(key));
    });
  }

  private async write(b: Uint8Array): Promise<void> {
    this.log(`sent ${hex(b)}`);
    await this.port.write(SL_IO, b, true).catch(() => undefined);
  }

  setMode(mode: number): void { void this.write(slSetMode(mode)); }
  setExtra(key: number, on: boolean): void { void this.write(slSetExtra(key, on)); }

  take(c: string, b: Uint8Array): void {
    if (c !== SL_IO) return;
    this.log(`heard ${hex(b)}`);
    const a = slAnswer(b);
    if (!a) return;
    this.answered = true;
    if (this.waiting?.key === a.key) this.waiting.resolve();
    // A value outside the named modes (an Off being tried, or a change made from a bike computer) is passed on too, and
    // written to the device log as it came.
    if (a.key === SL_MODE) { if (SL_MODE_NAMES[a.value] == null) this.log(`mode value ${a.value} reported (not a named mode)`); this.on.mode?.(a.value); return; }
    const x = SL_EXTRAS.find((e) => e.key === a.key);
    if (x && (a.value === 0 || a.value === 1)) this.on.extra?.({ key: x.key, name: x.name, on: a.value === 1 });
  }
  private log(line: string): void { this.on.log?.(`light: ${line}`); }
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');
