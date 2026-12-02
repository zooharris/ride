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

