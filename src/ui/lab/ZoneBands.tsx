/**
 * A zone drawn as a colored band behind a chart, the one way everywhere in the Lab (Todd, 1 Dec 2026: the colors must
 * have enough contrast and be told apart). Each band is the zone's own color at a soft strength, with the full color
 * in a bar along the band's edge (the foot of an upright band, the left end of a level one) and a pale hairline
 * between neighbors, so a zone is told by its place and its name as well as its tint.
 */
export const BAND_TINT = 0.2;
export const BAND_BAR = 6;

/** An upright band (zones across the x axis): the bar runs along its foot. */
export function BandUp({ x0, x1, top, bottom, color, first }: { x0: number; x1: number; top: number; bottom: number; color: string; first?: boolean }) {
  const w = Math.max(0, x1 - x0);
  return (<g class="zb">
    <rect x={x0} y={top} width={w} height={Math.max(0, bottom - top)} fill={color} opacity={BAND_TINT} />
    <rect x={x0} y={bottom} width={w} height={BAND_BAR} fill={color} />
    {!first && <line x1={x0} x2={x0} y1={top} y2={bottom + BAND_BAR} stroke="var(--lc-card)" stroke-width="1.5" />}
  </g>);
}

/** A level band (zones up the y axis): the bar stands at its left end. */
export function BandAcross({ left, right, y0, y1, color, first }: { left: number; right: number; y0: number; y1: number; color: string; first?: boolean }) {
  const top = Math.min(y0, y1), h = Math.abs(y1 - y0);
  return (<g class="zb">
    <rect x={left} y={top} width={Math.max(0, right - left)} height={h} fill={color} opacity={BAND_TINT} />
    <rect x={left} y={top} width={BAND_BAR} height={h} fill={color} />
    {!first && <line x1={left} x2={right} y1={top + h} y2={top + h} stroke="var(--lc-card)" stroke-width="1.5" />}
  </g>);
}
