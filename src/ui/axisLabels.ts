/**
 * Where a chart's date labels go along its axis (10 Dec 2026): one rule for every chart that names its months or dates
 * along an edge, so no label is ever drawn past the chart's edge, at any date, period or width.
 *
 * Each label asks for a place: its tick, and whether it starts there (a month's name over its first column) or sits
 * centered on it, or ends there. A label that would cross either edge is held inside it, ending exactly at the edge (the text is
 * anchored there, so its true width does not matter). A label that would then print over the one before it is left
 * out, its tick staying; or, where the chart prefers the newer one (`keep: 'later'`), the one before is left out.
 *
 * Widths are estimated from the number of letters (`charW` points each): generous, so a label kept is never wider
 * than its room.
 */
export interface AxisTick { x: number; text: string; anchor?: 'start' | 'middle' | 'end' }
export interface PlacedLabel { x: number; text: string; anchor: 'start' | 'middle' | 'end'; i: number }
export interface AxisRoom { min: number; max: number; charW: number; gap?: number; keep?: 'earlier' | 'later' }

export function fitAxisLabels(ticks: ReadonlyArray<AxisTick>, room: AxisRoom): PlacedLabel[] {
  const { min, max, charW, gap = 4, keep = 'earlier' } = room;
  const out: Array<PlacedLabel & { left: number; right: number }> = [];
  ticks.forEach((t, i) => {
    const w = t.text.length * charW;
    if (!t.text || w > max - min) return;
    let anchor: PlacedLabel['anchor'] = t.anchor ?? 'middle';
    let x = t.x, left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    if (left < min) { anchor = 'start'; x = min; left = min; }
    if (left + w > max) { anchor = 'end'; x = max; left = max - w; }
    const me = { x, text: t.text, anchor, i, left, right: left + w };
    while (out.length && left < out[out.length - 1].right + gap) {
      if (keep === 'earlier') return;
      out.pop();
    }
    out.push(me);
  });
  return out.map(({ x, text, anchor, i }) => ({ x, text, anchor, i }));
}

/** Which weeks under a plan's weekly load bars are dated: the first, the last, and about six evenly between; never this week, which says "today". */
export function planWeekLabels(texts: string[], at: { x0: number; colW: number; max: number }, todayIdx = -1): PlacedLabel[] {
  const n = texts.length, every = Math.ceil(n / 6);
  // Where the last week falls right after an evenly spaced one, the last is the one kept (23 Dec 2026: the two overlapped on a phone).
  return fitAxisLabels(texts.map((text, i) => ({ x: at.x0 + i * at.colW + at.colW / 2, text: (i === 0 || i === n - 1 || i % every === 0) && i !== todayIdx ? text : '' })), { min: 0, max: at.max, charW: 5.5, keep: 'later' });
}

/**
 * The month names over a grid of weeks (a column a week, the oldest on the left): a month is named over the first
 * column that starts in it (or, for the first column, whatever month it starts in). When a month begins within three
 * columns of the one named before it, the earlier name (a sliver of a month) gives way. Then placed by fitAxisLabels,
 * so the newest month, begun in the last column or two, ends at the grid's edge rather than past it.
 */
export function weekGridMonths(start: string, cols: number, at: { x0: number; colW: number; max: number; charW: number }, name: (date: string) => string, addDays: (d: string, n: number) => string): PlacedLabel[] {
  const months: Array<{ i: number; date: string }> = [];
  for (let c = 0; c < cols; c++) {
    const d = addDays(start, c * 7);
    if (c === 0 || d.slice(8) <= '07') { if (months.length && c - months[months.length - 1].i < 3) months.pop(); months.push({ i: c, date: d }); }
  }
  return fitAxisLabels(months.map((m) => ({ x: at.x0 + m.i * at.colW, text: name(m.date), anchor: 'start' as const })), { min: 0, max: at.max, charW: at.charW });
}

/**
 * Where a time goes under a chart whose width is known only to the page, as a share of it from 0 to 1 (24 Dec 2026): from
 * the edge for the first, centered on its tick, and held inside the other edge for one so near it that half of its words
 * would hang out.
 */
export const timePlace = (share: number): string => (share <= 0 ? 'left:0' : share > 0.93 ? 'right:0' : `left:${share * 100}%;transform:translateX(-50%)`);
