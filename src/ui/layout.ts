/** How a page's blocks are packed into rows. Kept apart from the drawing so it can be tested on its own. */
import type { Block, Size } from '../settings';

/** How many sixths of the width a block takes, and how much of the height its row asks for. */
export const SPAN: Record<Size, number> = { S: 2, M: 3, L: 6, XL: 6, FULL: 6 };
const WEIGHT: Record<Size, number> = { S: 1, M: 1.15, L: 1.35, XL: 2.4, FULL: 9 };
const MAP_WEIGHT: Record<Size, number> = { S: 2, M: 2.4, L: 2.6, XL: 4.6, FULL: 9 };

export function rowsOf(blocks: Block[]): Block[][] {
  const rows: Block[][] = [];
  let row: Block[] = [], used = 0;
  for (const b of blocks) {
    const span = b.kind === 'field' ? SPAN[b.size] : 6;
    if (used + span > 6 && row.length) { rows.push(row); row = []; used = 0; }
    row.push(b);
    used += span;
    if (used >= 6) { rows.push(row); row = []; used = 0; }
  }
  if (row.length) rows.push(row);
  return rows;
}
export const rowWeight = (row: Block[]) => Math.max(...row.map((b) => (b.kind === 'field' ? WEIGHT[b.size] : MAP_WEIGHT[b.size])));


/**
 * The ride screens' rules (4 Dec, board 78): no scrolling, and no small text. Every row of fields keeps at least the
 * height its biggest field needs for numbers of NUMBER_MIN_PX and labels of LABEL_MIN_PX; a map or chart gives way to
 * them. Every layout must fit the page's height on the smallest iPhone (SE, 667 points tall, with the top line kept
 * tall for radar): that is checked by the tests, so no layout can hold more fields than fit.
 */
export const RIDE_TEXT = { numberMinPx: 40, labelMinPx: 15 } as const;
/** A field's least height (5 Dec look): padding 24, a 15-point caption and its unit line below (38), and room for a number
 *  of at least 40 points (42). Measured on the smallest iPhone in stage 3. */
/** A sliding tape is shown only where the room under a tile's caption is at least this tall (points): the tape's own
 *  62 and room for a number as large as a small field's. Shorter, the tile shows its number alone, large. */
export const TAPE_NEEDS_PX = 130;
/** Board 264: on a tile too short for the tape under the number, it sits beside the number when the room under the caption
 *  is at least this wide (a number of three figures and a tape of 160) and this tall (the tape's own 56 and a little). */
export const TAPE_BESIDE = { minWidthPx: 270, minHeightPx: 58 } as const;
/** The height the workout page needs for two rows of fields (two of ROW_MIN_PX.M and the gap); below it, only the first row shows, kept large. */
export const FIELDS_ROWS_PX = 224;
/** The room the workout's small picture takes on the workout page (its height and the gap above it). */
export const PIC_ROOM_PX = 46;
export const ROW_MIN_PX: Record<Size, number> = { S: 106, M: 106, L: 112, XL: 140, FULL: 140 };
export const VISUAL_MIN_PX = 120;
export const ROW_GAP_PX = 10;
/** The page's height on the smallest iPhone (5 Dec): 667 less the status strip, the top line, the Lap and Pause row, the
 *  gaps between them and the foot. A car behind adds its band only while the car is there, and the fields give way to it. */
export const SMALLEST_PAGE_PX = 667 - 20 - 44 - 40 - 3 * 10 - 12;
export const rowMinPx = (row: Block[]) => Math.max(...row.map((b) => (b.kind === 'field' ? ROW_MIN_PX[b.size] : VISUAL_MIN_PX)));
/** The height the page's rows need at the least, gaps included. */
export const pageMinPx = (blocks: Block[]) => { const rows = rowsOf(blocks); return rows.reduce((n, r) => n + rowMinPx(r), 0) + ROW_GAP_PX * Math.max(0, rows.length - 1); };
export const fitsSmallest = (blocks: Block[]) => pageMinPx(blocks) <= SMALLEST_PAGE_PX;

/** The brightness slider (board 265): its range, where it starts when leaving Auto, and the step a tap on a sun moves it. */
export const BRIGHT = { min: 0.05, max: 1, start: 0.6, step: 0.1 } as const;

/** Where the rider sits on the live map, as a share of the map's height from its top. Flat with the heading up, the rider
 *  sits this share below the middle, so more of the road ahead shows. Tilted (the 3D map, brief 1.7), the rider sits in
 *  the lower third and the road ahead fills the rest. */
export const RIDER_ON_MAP = { flatHeadingUpDrop: 0.18, tiltedAt: 0.72 } as const;

/** A turn sign's road name goes to the sign's left once the sign is past this share of the map's width. */
export const SIGN_FLIP_AT = 0.55;

/** The height chart (activity and route pages): room kept above the plotted heights for a route's climb numbers (share
 *  of the chart's height; the scale itself is THRESHOLDS.chartMinRangeFt and its neighbours), and the two height labels
 *  are both shown only this far apart (per cent of its height). */
export const HEIGHT_CHART = { badgeRoom: 0.24, labelGapPct: 14,
  /** A distance mark this far along (per cent of the width) or further is set flush right, so it never runs off the edge. */
  endMarkPct: 96,
  /** Below this window width (points) the finger's readout is compact (tighter separators, smaller right side), so the
   *  widest readout (180 km · 3,804 m · −12% with 99.9 km/h · 1,250 W · 199 bpm) fits whole. Measured (7 Dec): at full
   *  size it needs about 426 points of window, so only the widest phones (440) keep it full size. */
  readoutCompactBelowPx: 436 };

/**
 * The activity page on a short phone (brief of 7 Dec, 2.4). Below keyBelowPx of window height (the iPhone SE is 667)
 * the color key under the chart is dropped; if the map is then still shorter than mapLeastPx (the activity map's
 * height on the SE before the 7 Dec redesign, measured: 79), the grid's rows are packed closer.
 */
export const SUMMARY_FIT = { keyBelowPx: 700, mapLeastPx: 79 } as const;
