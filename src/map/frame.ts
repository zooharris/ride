/**
 * Where a ride's small map picture is drawn, and where it sits in a box (9 Dec 2026). Pure arithmetic, tested.
 *
 * Each picture is drawn once per ride and look, centered on the ride, big enough to fill any box it is shown in: the
 * calendar's cells, the lists' rows and Today's picture differ in shape, so the picture reaches further out to the
 * sides than a box usually shows. In a box, the ride is fitted with a little room around it, as before, and the
 * picture is laid under it at the scale that box needs. The ride's line itself is drawn over the picture by the page,
 * so it stays sharp at any size and shows at once, before the picture is ready or when it cannot be had.
 *
 * Positions are in the map engine's own units: the world is 512 points across at zoom 0.
 */
export const WORLD = 512;
export const worldX = (lng: number, z: number) => ((lng + 180) / 360) * WORLD * 2 ** z;
export const worldY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * WORLD * 2 ** z;
};
const lngOf = (x: number, z: number) => (x / (WORLD * 2 ** z)) * 360 - 180;
const latOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (WORLD * 2 ** z)))) * 180) / Math.PI;

/** The two sizes of picture: small for the calendar and the lists, large for Today's picture of the day's ride. For each,
 *  the box it is drawn for, the range of box shapes (width over height) it must fill, and the largest it may be drawn
 *  (points), and the pixels drawn per point. A box taller than `largeFrom` takes the large picture. */
export const PICTURE = {
  small: { box: [96, 56] as const, aspect: [1.2, 4.2] as const, max: [520, 220] as const, pixelRatio: 2 },
  large: { box: [480, 150] as const, aspect: [2, 5.2] as const, max: [760, 300] as const, pixelRatio: 1.5 },
  largeFrom: 100,
  /** Zoom limits: a ride of a few yards is not drawn closer than this; a ride across a country no further out. */
  maxZoom: 16.5, minZoom: 3,
} as const;
export type PictureSize = 'small' | 'large';
export const pictureSizeFor = (h: number): PictureSize => (h > PICTURE.largeFrom ? 'large' : 'small');

export interface Bounds { n: number; s: number; w: number; e: number }
export function boundsOf(route: ReadonlyArray<readonly [number, number]>): Bounds {
  let n = -90, s = 90, w = 180, e = -180;
  for (const [a, b] of route) { if (a > n) n = a; if (a < s) s = a; if (b < w) w = b; if (b > e) e = b; }
  return { n, s, w, e };
}

/** The room left around a ride in a box, as the small pictures have always had it. */
export const padFor = (w: number, h: number) => Math.max(6, Math.round(Math.min(w, h) * 0.12));

/** The zoom at which the ride fits a box with its room around it. */
export function fitZoom(b: Bounds, w: number, h: number, pad = padFor(w, h)): number {
  const rw = Math.max(1e-9, worldX(b.e, 0) - worldX(b.w, 0)), rh = Math.max(1e-9, worldY(b.s, 0) - worldY(b.n, 0));
  const z = Math.log2(Math.min(Math.max(1, w - 2 * pad) / rw, Math.max(1, h - 2 * pad) / rh));
  return Math.min(PICTURE.maxZoom, Math.max(PICTURE.minZoom, z));
}

/** Where a picture is drawn: its middle, its zoom, and its size in points. */
export interface Frame { lng: number; lat: number; zoom: number; w: number; h: number }

/** The frame for a ride's picture of one size. */
export function pictureFrame(b: Bounds, size: PictureSize): Frame {
  const p = PICTURE[size];
  let zoom = fitZoom(b, p.box[0], p.box[1]);
  const cx = (worldX(b.w, 0) + worldX(b.e, 0)) / 2, cy = (worldY(b.n, 0) + worldY(b.s, 0)) / 2;
  const rw = worldX(b.e, 0) - worldX(b.w, 0), rh = worldY(b.s, 0) - worldY(b.n, 0);
  // What the widest and the tallest box would show of the ride's surroundings, with its room (at most about a fifth of
  // the box's smaller side each way, in the smallest boxes) and a tenth more for good measure.
  const roomy = 1.1 / (1 - 0.36);
  const span = (z: number) => {
    const k = 2 ** z, w = rw * k, h = rh * k;
    return [Math.ceil(Math.max(w, h * p.aspect[1], 8) * roomy), Math.ceil(Math.max(h, w / p.aspect[0], 8) * roomy)] as const;
  };
  let [w, h] = span(zoom);
  // Too big to keep: drawn a little further out.
  const over = Math.max(w / p.max[0], h / p.max[1]);
  if (over > 1) { zoom -= Math.log2(over); [w, h] = span(zoom); w = Math.min(w, p.max[0]); h = Math.min(h, p.max[1]); }
  return { lng: lngOf(cx * 2 ** zoom, zoom), lat: latOf(cy * 2 ** zoom, zoom), zoom, w, h };
}

/** How a picture sits in a box of w by h points, and the ride's line in the box's own points. */
export function placeIn(frame: Frame, b: Bounds, route: ReadonlyArray<readonly [number, number]>, w: number, h: number): { left: number; top: number; width: number; height: number; points: Array<[number, number]> } {
  const z = fitZoom(b, w, h);
  const s = 2 ** (z - frame.zoom);
  // The box's middle is the ride's middle, which is the picture's.
  const cx = (worldX(b.w, z) + worldX(b.e, z)) / 2, cy = (worldY(b.n, z) + worldY(b.s, z)) / 2;
  const px = worldX(frame.lng, z), py = worldY(frame.lat, z);
  const width = frame.w * s, height = frame.h * s;
  return {
    left: w / 2 + (px - cx) - width / 2, top: h / 2 + (py - cy) - height / 2, width, height,
    points: route.map(([a, o]) => [worldX(o, z) - cx + w / 2, worldY(a, z) - cy + h / 2]),
  };
}
