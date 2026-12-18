/**
 * One light card for every Bluetooth light (brief of 17 Dec, 9:55 pm; sheet AG). What Cockpit can do with a light's
 * mode is found out from the light itself, never from its maker or product:
 *  - "set": Cockpit can set the mode (state A): mode buttons, the mode in use yellow;
 *  - "read": Cockpit can read the mode but not set it (state B): the mode in use as words, and the line to change it on
 *    the light itself;
 *  - "none": Cockpit can do neither (state C): only that line.
 * A light whose set-mode command is not yet confirmed is shown as "set"; the first time the rider taps a mode, Cockpit
 * sends it and waits for the light to report the new mode. With no confirmation (about 3 seconds, tried twice) the light
 * falls back to "read" (or "none" if it never reports its mode), with no error, and Cockpit remembers that for the device.
 * Plain functions and one small class, so the tests can hold them without a screen or a unit.
 */
import type { Timers } from './mlr';

export type LightCard = 'set' | 'read' | 'none';
/** How far setting a light's mode is known to work: it does ("known"), it has not been tried ("trial"), or it does not ("fails"). */
export type ModeSetting = 'known' | 'trial' | 'fails';

/** The light's card state. A light that has never reported its mode can confirm nothing, so once setting is ruled out
 *  (or the light is known to report nothing at all) it can only be "none". */
export function lightCard(o: { setting?: ModeSetting; /** The light has reported its mode. */ reads?: boolean; /** The light answers nothing over its control (its reads went unanswered). */ silent?: boolean }): LightCard {
  if (o.silent) return 'none';
  if (o.setting === 'known' || o.setting === 'trial') return 'set';
  if (o.setting === 'fails') return o.reads ? 'read' : 'none';
  return 'none';
}

/** The card state of a light remembered from before, while it is away: what is kept about the device. */
export function rememberedCard(k: { lightKind?: string; modeSet?: 'works' | 'fails' }): LightCard {
  if (k.lightKind === 'unit') return 'none';
  return k.modeSet === 'fails' ? 'read' : 'set';
}

/** How long a light has to report a new mode after it is sent, and how many times it is sent. */
export const MODE_CONFIRM = { waitMs: 3000, tries: 2 } as const;

/**
 * Waits for a light to confirm a mode it was sent. `ask` sends the mode and waits; `heard` takes every mode the light
 * reports; with the mode wanted heard, `done(true)`; with none after every try, `done(false)`. A newer ask replaces an
 * older one. Written for no one light: the sending is handed in.
 */
export class ModeTrial {
  private want?: number;
  private tries = 0;
  private cancel?: () => void;
  constructor(private timers: Timers, private send: (mode: number) => void, private done: (ok: boolean) => void, private o: { waitMs: number; tries: number } = MODE_CONFIRM) {}
  /** Whether a mode is being waited for. */
  get waiting(): boolean { return this.want != null; }
  ask(mode: number): void {
    this.cancel?.();
    this.want = mode; this.tries = 0;
    this.attempt();
  }
  private attempt(): void {
    if (this.want == null) return;
    this.tries++;
    this.send(this.want);
    this.cancel = this.timers.after(this.o.waitMs, () => {
      this.cancel = undefined;
      if (this.want == null) return;
      if (this.tries < this.o.tries) { this.attempt(); return; }
      this.want = undefined;
      this.done(false);
    });
  }
  heard(mode: number): void {
    if (this.want == null || mode !== this.want) return;
    this.cancel?.(); this.cancel = undefined; this.want = undefined;
    this.done(true);
  }
  stop(): void { this.cancel?.(); this.cancel = undefined; this.want = undefined; }
}

/** An on/off setting a light has beyond its modes (a brake light, a quick alert, a battery saver): shown under EXTRAS as
 *  a switch, only once the light has said whether it is on. */
export interface LightExtra { key: number; name: string; on?: boolean }
/** Extras as drawn: two switches to a row, one left over full width. Only those the light has reported. */
export function extraRows(extras: LightExtra[]): LightExtra[][] {
  const shown = extras.filter((x) => x.on != null), rows: LightExtra[][] = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));
  return rows;
}

/** Columns for a light's mode buttons: three to a row, but four modes sit two by two (sheet AG). */
export const modeColumns = (n: number): number => (n === 4 ? 2 : 3);

/** Whether a light takes part in light sets and "All off": only one whose mode Cockpit can set. */
export const inLightSets = (card: LightCard): boolean => card === 'set';
