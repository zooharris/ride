/**
 * The middle one of the slopes between every two points (24 Dec 2026), without going through every pair. Five years of
 * riding holds some twenty million pairs of steady efforts, and listing and sorting them stopped the page for the best
 * part of a minute. Here the pairs below a trial slope are only counted, which takes one sort of the points, and the
 * trial is halved in on the middle: the same answer, for work that grows with the points and not with their pairs.
 */
export interface Pt { x: number; y: number }

/** Up to this many pairs are simply listed and sorted. */
const LIST = 20_000;
/** The slope is found to within this. */
const TO = 1e-10;
/** Points gone through by the last call, all its rounds together: for the test that holds the work to a budget. */
export let pointsRead = 0;

interface Set1 { x: Float64Array; y: Float64Array; /** For each point, how many (from the lowest x up) are at least `apart` below it. */ upTo: Int32Array }

/** The median slope over the pairs within each set (never across two sets) at least `apart` in x, and how many pairs there are. */
export function medianSlope(sets: Pt[][], apart: number): { n: number; slope?: number } {
  pointsRead = 0;
  let n = 0;
  const sorted = sets.map((ps): Set1 => {
    const s = [...ps].sort((a, b) => a.x - b.x), upTo = new Int32Array(s.length);
    for (let j = 0, u = 0; j < s.length; j++) { while (s[j].x - s[u].x >= apart) u++; upTo[j] = u; n += u; }
    pointsRead += s.length;
    return { x: Float64Array.from(s, (p) => p.x), y: Float64Array.from(s, (p) => p.y), upTo };
  });
  if (!n) return { n };
  const k1 = (n - 1) >> 1, k2 = n >> 1;
  if (n <= LIST) {
    const all = new Float64Array(n); let at = 0;
    for (const { x, y, upTo } of sorted) for (let j = 0; j < x.length; j++) for (let i = 0; i < upTo[j]; i++) all[at++] = (y[j] - y[i]) / (x[j] - x[i]);
    pointsRead += n;
    all.sort();
    return { n, slope: (all[k1] + all[k2]) / 2 };
  }
  let steepest = 0;
  for (const { y } of sorted) if (y.length) { let lo = y[0], hi = y[0]; for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v; } steepest = Math.max(steepest, (hi - lo) / apart); }
  const at = (k: number, lo: number, hi: number): number => {
    // Fewer than k+1 pairs are below `lo`, and more than k below `hi`, throughout.
    while (hi - lo > TO) { const mid = (lo + hi) / 2; if (sorted.reduce((t, s) => t + below(s, mid), 0) > k) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  };
  const a = at(k1, -steepest - 1, steepest + 1);
  return { n, slope: k1 === k2 ? a : (a + at(k2, a - TO, steepest + 1)) / 2 };
}

/** How many pairs of a set have a slope under `s`: those whose later point, with the slope taken off, stands lower than its earlier one. */
function below({ x, y, upTo }: Set1, s: number): number {
  const n = x.length; pointsRead += n;
  const v = new Float64Array(n); for (let i = 0; i < n; i++) v[i] = y[i] - s * x[i];
  const order = Float64Array.from(v).sort();
  /** The place of a value among them all (the first of equals). */
  const place = (q: number) => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (order[m] < q) a = m + 1; else b = m; } return a; };
  // A running tally (a Fenwick tree) of the places of the points far enough below in x.
  const tree = new Int32Array(n + 1);
  let count = 0;
  for (let j = 0, u = 0; j < n; j++) {
    for (; u < upTo[j]; u++) for (let i = place(v[u]) + 1; i <= n; i += i & -i) tree[i]++;
    let atOrUnder = 0;
    for (let i = upperPlace(order, v[j]); i > 0; i -= i & -i) atOrUnder += tree[i];
    count += u - atOrUnder;
  }
  return count;
}
/** How many values of a sorted list are at or under `q`. */
function upperPlace(order: Float64Array, q: number): number { let a = 0, b = order.length; while (a < b) { const m = (a + b) >> 1; if (order[m] <= q) a = m + 1; else b = m; } return a; }
