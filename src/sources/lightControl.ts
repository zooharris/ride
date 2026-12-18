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

// ── Off, found by trial (18 Dec) ──
/**
 * A light whose rules say it can be turned off, but not with which value, declares "Off, value not yet known" with the
 * values to try, in order. Nothing here is written for one light: the sending and the hearing are handed in.
 *  - Off is shown as the last button. The first time the rider taps it, each value is sent in turn and the light has
 *    about 3 seconds to report that same value as its mode; the first it reports is remembered for the device as its Off.
 *  - If it reports none, the mode it was in before is sent back (and waited for), and the Off button is taken away for
 *    the device, remembered, with no error.
 *  - A value reported only proves the light took it, not that it went dark: the rider can say "Off does not turn this
 *    light off", which forgets it, rules it out, and lets the next tap try the values after it.
 */
export interface OffUnknown { /** The values to try, in order. */ candidates: number[] }
/** What is known of a light's Off found by trial, kept for the device. */
export interface OffKnown {
  /** The value the light confirmed as its Off. */
  found?: number;
  /** Values tried and not confirmed, or confirmed and then said by the rider not to turn the light off. */
  ruledOut?: number[];
  /** No value is left to try: the light has no Off button. */
  none?: boolean;
}
/** How long a light has to report a value tried as Off, and how many times the mode before is sent back if none is. */
export const OFF_CONFIRM = { waitMs: 3000, restoreTries: 2 } as const;

/** The values still to try, in order. */
export const offLeft = (candidates: number[], k: OffKnown = {}): number[] => candidates.filter((c) => !(k.ruledOut ?? []).includes(c) && c !== k.found);
/** The Off button a light shows: its value found ("found"), one still to find ("unknown"), or none. A light that
 *  declares no Off by trial shows none of these (its Off, if it has one, is among its own modes). */
export function offButton(candidates: number[] | undefined, k: OffKnown = {}): 'found' | 'unknown' | undefined {
  if (!candidates?.length) return undefined;
  if (k.found != null) return 'found';
  if (k.none || !offLeft(candidates, k).length) return undefined;
  return 'unknown';
}
/** A light's modes with its Off once found (named "Off", so it is last on the card and in light sets, and All off finds it). */
export function modesWithOff<M extends { mode: number; name: string }>(modes: M[], found?: number): Array<M | { mode: number; name: string }> {
  const own = modes.filter((m) => m.mode !== found && !/^off$/i.test(m.name));
  return found == null ? own : [...own, { mode: found, name: 'Off' }];
}
/** The rider says Off does not turn the light off: the value is forgotten and ruled out; with none left, no Off button. */
export function offWrong(candidates: number[], k: OffKnown): OffKnown {
  const ruledOut = k.found != null && !(k.ruledOut ?? []).includes(k.found) ? [...(k.ruledOut ?? []), k.found] : [...(k.ruledOut ?? [])];
  const next: OffKnown = { ruledOut };
  if (!offLeft(candidates, next).length) next.none = true;
  return next;
}
/** The outcome of one search for Off: the value confirmed, if any, and the values tried and not confirmed. */
export interface OffResult { found?: number; refused: number[] }

/**
 * One search for a light's Off: each value sent in turn, about 3 seconds each for the light to report it; with none,
 * the mode before sent back and waited for (twice at most). `heard` takes every mode the light reports.
 */
export class OffTrial {
  private phase?: 'try' | 'restore';
  private left: number[] = [];
  private now?: number;
  private refused: number[] = [];
  private before?: number;
  private restores = 0;
  private cancel?: () => void;
  constructor(private timers: Timers, private send: (value: number) => void, private done: (r: OffResult) => void, private o: { waitMs: number; restoreTries: number } = OFF_CONFIRM) {}
  /** Whether a search is under way (values being tried, or the mode before being sent back). */
  get trying(): boolean { return this.phase != null; }
  start(candidates: number[], before?: number): void {
    this.stop();
    this.left = [...candidates]; this.refused = []; this.before = before; this.restores = 0;
    this.phase = 'try';
    this.next();
  }
  private next(): void {
    this.now = this.left.shift();
    if (this.now == null) { this.restore(); return; }
    const v = this.now;
    this.send(v);
    this.cancel = this.timers.after(this.o.waitMs, () => { this.cancel = undefined; if (this.phase !== 'try' || this.now !== v) return; this.refused.push(v); this.next(); });
  }
  private restore(): void {
    if (this.before == null || this.restores >= this.o.restoreTries) { this.finish({ refused: this.refused }); return; }
    this.phase = 'restore'; this.restores++;
    this.send(this.before);
    this.cancel = this.timers.after(this.o.waitMs, () => { this.cancel = undefined; if (this.phase === 'restore') this.restore(); });
  }
  heard(value: number): void {
    if (this.phase === 'try' && value === this.now) { this.finish({ found: value, refused: this.refused }); return; }
    if (this.phase === 'restore' && value === this.before) this.finish({ refused: this.refused });
  }
  private finish(r: OffResult): void { this.cancel?.(); this.cancel = undefined; this.phase = undefined; this.now = undefined; this.done(r); }
  /** Stop without an outcome (the rider chose another mode, or the light went away). */
  stop(): void { this.cancel?.(); this.cancel = undefined; this.phase = undefined; this.now = undefined; }
}
