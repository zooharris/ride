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

/** The words under the bar (24 Dec 2026): "In the range", or how far out, measured from the number the rider sees, so the two never disagree. */
export function bandWords(shown: number | undefined, low: number, high: number): string {
  if (shown == null) return '';
  const at = bandOf(shown, low, high);
  return at === 'on' ? 'In the range' : `${Math.max(1, Math.round(at === 'under' ? low - shown : shown - high))} W ${at} the range`;
}

export interface Settled { state?: BandState; pending?: BandState; count: number }

/** The label moves to a new state only after `need` seconds in a row there; the first reading sets it at once. */
export function settle(prev: Settled, now: BandState, need = 3): Settled {
  if (!prev.state) return { state: now, count: 0 };
  if (now === prev.state) return { state: prev.state, count: 0 };
  const count = prev.pending === now ? prev.count + 1 : 1;
  return count >= need ? { state: now, count: 0 } : { state: prev.state, pending: now, count };
}

/**
 * The label beside the target, only while it says the same as the big number (24 Dec 2026). The label is slower than the
 * number by design, so for some seconds after a change of step "Under" stood beside a number inside its range. While the
 * two differ, nothing is said.
 */
export function agreed(label: Settled, shown: number | undefined, band: { low: number; high: number } | undefined): BandState | undefined {
  return band && shown != null && label.state === bandOf(shown, band.low, band.high) ? label.state : undefined;
}

/** The breathing tile's numbers: ventilation over the last 30 seconds, rate and size over the last 10. */
export function breathShown(xs: Array<{ ve: number; br?: number; tv?: number }>): { ve: number; br?: number; tv?: number } {
  const mean = (v: Array<number | undefined>) => { const n = v.filter((x): x is number => x != null); return n.length ? n.reduce((p, q) => p + q, 0) / n.length : undefined; };
  const last10 = xs.slice(-10);
  return { ve: mean(xs.map((x) => x.ve))!, br: mean(last10.map((x) => x.br)), tv: mean(last10.map((x) => x.tv)) };
}
