/**
 * Where a reference line's words go on a chart so that nothing runs through them (23 Dec 2026: "goal needs 62" on a
 * plan's fitness projection sat on the lines). The words stand just above or just below their own line, as far to the
 * right as there is a place clear of every line and every other label. Where there is none, the chart names the line
 * underneath instead.
 *
 * Widths are taken from the number of letters, generously, as for the dates along an axis (ui/axisLabels).
 */
export interface Box { left: number; right: number; top: number; bottom: number }
/** A straight piece of a drawn line: x1, y1, x2, y2. */
export type Seg = [number, number, number, number];

const CHAR_W = 6.2;
/** Letters at 10 px: how far they reach above and below the line they are written on. */
const ASCENT = 9, DESCENT = 3;
/** Room kept between the words and a line, for the line's own thickness. */
const AIR = 2;

/** The room words take, written at x and y as the chart writes them. */
export function wordsBox(text: string, x: number, y: number, anchor: 'start' | 'end'): Box {
  const w = text.length * CHAR_W;
  return { left: anchor === 'end' ? x - w : x, right: anchor === 'end' ? x : x + w, top: y - ASCENT, bottom: y + DESCENT };
}

const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Whether a straight piece of line passes through a box. */
export function crosses([x1, y1, x2, y2]: Seg, b: Box): boolean {
  let from = 0, to = 1;
  for (const [p, d, lo, hi] of [[x1, x2 - x1, b.left, b.right], [y1, y2 - y1, b.top, b.bottom]]) {
    if (d === 0) { if (p <= lo || p >= hi) return false; continue; }
    const a = (lo - p) / d, z = (hi - p) / d;
    from = Math.max(from, Math.min(a, z)); to = Math.min(to, Math.max(a, z));
  }
  return from < to || (from === to && x1 === x2 && y1 === y2);
}

/**
 * Where each threshold's words go on an activity's chart (24 Dec 2026: "FTP 255" sat on the ride's line on an iPhone):
 * the clear place nearest the right edge, clear of one another too; undefined for one with no clear place.
 */
export function clearSpots(refs: Array<{ label: string; y: number }>, plot: Box, lines: Seg[]): Array<{ x: number; y: number } | undefined> {
  const boxes: Box[] = [];
  return refs.map((r) => { const at = clearSpot(r.label, r.y, plot, lines, boxes); if (at) boxes.push(wordsBox(r.label, at.x, at.y, 'end')); return at; });
}

/** Where to write the words of a line at height `lineY` (they end at x), or undefined when no place on the chart is clear. */
export function clearSpot(text: string, lineY: number, plot: Box, lines: Seg[], labels: Box[]): { x: number; y: number } | undefined {
  const w = text.length * CHAR_W;
  for (let x = plot.right - 2; x - w >= plot.left + 2; x -= 4) {
    for (const y of [lineY - DESCENT - AIR, lineY + ASCENT + AIR]) {
      const me = wordsBox(text, x, y, 'end');
      if (me.top < plot.top || me.bottom > plot.bottom) continue;
      const room = { left: me.left - AIR, right: me.right + AIR, top: me.top - AIR + 0.5, bottom: me.bottom + AIR - 0.5 };
      if (!lines.some((l) => crosses(l, room)) && !labels.some((b) => meet(b, room))) return { x, y };
    }
  }
  return undefined;
}
