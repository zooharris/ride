/**
 * Calming the power marker on the riding screen (Todd, 27 Oct: it jumped
 * about with every pedal stroke). The big number keeps the rider's chosen
 * average; the marker follows a smoother, recency-weighted average, and the
 * On target / Under / Over label changes only after a few seconds on the new
 * side. Pure, so it is tested.
 */

/** One second of an exponentially weighted average; `tau` seconds is how long it takes to move about two thirds of the way to a new level. */
export function ewma(prev: number | undefined, x: number, dtS = 1, tau = 4): number {
  return prev == null ? x : prev + (x - prev) * (1 - Math.exp(-dtS / tau));
}

export type BandState = 'on' | 'under' | 'over';

export function bandOf(w: number, low: number, high: number): BandState {
  return w < low ? 'under' : w > high ? 'over' : 'on';
}

/**
 * Where the power is, for the label and the words under the bar (24 Dec 2026). The marker's calmer average trails the big
 * number for a few seconds after a step begins, and said "4 W under the range" beside a number inside it. A big number in
 * the range is in the range; only when both are out of it is the power under or over.
 */
export const agreedBand = (marker: number, shown: number | undefined, low: number, high: number): BandState =>
  (shown != null && bandOf(shown, low, high) === 'on' ? 'on' : bandOf(marker, low, high));
/** The words under the bar: "In the range", or how far out, measured from the number the rider sees. */
export function bandWords(state: BandState | undefined, marker: number | undefined, shown: number | undefined, low: number, high: number): string {
  if (marker == null) return '';
  const at = shown ?? marker;
  if (state === 'on' || agreedBand(marker, shown, low, high) === 'on') return 'In the range';
  return `${Math.max(1, Math.round(at < low ? low - at : at - high))} W ${at < low ? 'under' : 'over'} the range`;
}

export interface Settled { state?: BandState; pending?: BandState; count: number }

/** The label moves to a new state only after `need` seconds in a row there; the first reading sets it at once. */
export function settle(prev: Settled, now: BandState, need = 3): Settled {
  if (!prev.state) return { state: now, count: 0 };
  if (now === prev.state) return { state: prev.state, count: 0 };
  const count = prev.pending === now ? prev.count + 1 : 1;
  return count >= need ? { state: now, count: 0 } : { state: prev.state, pending: now, count };
}

/** The breathing tile's numbers: ventilation over the last 30 seconds, rate and size over the last 10. */
export function breathShown(xs: Array<{ ve: number; br?: number; tv?: number }>): { ve: number; br?: number; tv?: number } {
  const mean = (v: Array<number | undefined>) => { const n = v.filter((x): x is number => x != null); return n.length ? n.reduce((p, q) => p + q, 0) / n.length : undefined; };
  const last10 = xs.slice(-10);
  return { ve: mean(xs.map((x) => x.ve))!, br: mean(last10.map((x) => x.br)), tv: mean(last10.map((x) => x.tv)) };
}
