/**
 * Cockpit's own page mover for the ride pages (brief of 14 Dec, part 1), replacing the iPhone's scroll snapping.
 *
 * The page follows the finger exactly; on release it glides to exactly one page (the next, or back to the one it left
 * if the swipe was short and slow) and stops dead on it. One swipe moves one page however fast, and the pages go round
 * in a circle. Pure: the screen feeds it touches and times and draws what it says, so the same touches always give the
 * same landing, and the rule is tested without a phone.
 *
 * Offsets are in pixels: how far the row of pages is moved from resting on the current page. Moving to the next page
 * means moving the row left, to an offset of minus one page width.
 */
export const PAGER = {
  /** A finger that has moved this far (points) has chosen its direction: sideways moves pages, up or down never does. */
  axisLockPx: 10,
  /** A release this fast (points a millisecond) in the swipe's direction turns the page, once the finger has moved flickMinPx. */
  flickSpeed: 0.3, flickMinPx: 24,
  /** A slow release turns the page once the page has moved this share of its width. */
  turnShare: 0.4,
  /** The glide's length for a whole page (milliseconds); a shorter way to go glides for its share of it, never less than glideMinMs. */
  glideMs: 280, glideMinMs: 120,
  /** The finger's speed is read over its last this many milliseconds. */
  speedOverMs: 90,
} as const;

/** The CSS curve the glide is drawn with, and the same curve worked out here. */
export const GLIDE_CURVE = 'cubic-bezier(0.22, 0.8, 0.3, 1)';

export const wrap = (i: number, n: number) => (n > 0 ? ((i % n) + n) % n : 0);

/**
 * Where a released page lands, relative to the page it left: 1 the next page, -1 the one before, 0 back where it was.
 * `off` is how far the page has moved (positive: towards the page before), `speed` the finger's speed in the same sense.
 */
export function landing(off: number, speed: number, width: number): -1 | 0 | 1 {
  if (width <= 0) return 0;
  const dir = off > 0 ? -1 : 1;
  // A flick back against the way the page has moved returns it.
  if (Math.abs(speed) >= PAGER.flickSpeed && Math.sign(speed) !== Math.sign(off) && Math.abs(off) < width * 0.95) return 0;
  if (Math.abs(off) >= PAGER.flickMinPx && Math.abs(speed) >= PAGER.flickSpeed && Math.sign(speed) === Math.sign(off)) return dir;
  if (Math.abs(off) >= width * PAGER.turnShare) return dir;
  return 0;
}

/** The glide's position at a share of its time, 0 to 1: the same ease-out as GLIDE_CURVE, near enough for a model. */
export function ease(s: number): number {
  const t = Math.max(0, Math.min(1, s));
  return 1 - (1 - t) ** 3;
}

export interface Glide { from: number; to: number; t0: number; ms: number; dir: -1 | 0 | 1 }
export type Axis = 'x' | 'y';

export class Pager {
  /** The page at rest, or the page the row is moving from. */
  at = 0;
  /** How far the row is moved from resting on `at` (pixels). */
  offset = 0;
  glide?: Glide;
  drag?: { x0: number; y0: number; off0: number; axis?: Axis; trail: Array<[number, number]> };
  /** Each landing, for the screen to follow: the pages it moved to. */
  constructor(public count: number, public width: number) {}

  get moving(): boolean { return !!this.drag || !!this.glide; }

  /** Where the row is at time t (pixels), drawn from the glide under way if there is one. */
  posAt(t: number): number {
    const g = this.glide;
    if (!g) return this.offset;
    return g.from + (g.to - g.from) * ease((t - g.t0) / g.ms);
  }

  /**
   * Stop a glide where it is (at `seen`, where the screen shows the row, or where the model has it at time t), and take
   * the page it was going to as the page: the row stays exactly where it was, counted from that page.
   */
  private catchGlide(t: number, seen?: number): void {
    const g = this.glide;
    if (!g) return;
    const p = seen ?? this.posAt(t);
    this.glide = undefined;
    this.at = wrap(this.at + g.dir, this.count);
    this.offset = this.clamp(p + g.dir * this.width);
  }

  private clamp(o: number): number { return Math.max(-this.width, Math.min(this.width, o)); }

  /** A finger comes down. A glide under way is caught where it is. */
  down(x: number, y: number, t: number, seen?: number): void {
    this.catchGlide(t, seen);
    this.drag = { x0: x, y0: y, off0: this.offset, trail: [[t, x]] };
  }

  /** The finger moves. Returns the axis once it is known: 'x' moves the pages, 'y' is left to the menus. */
  move(x: number, y: number, t: number): Axis | undefined {
    const d = this.drag;
    if (!d) return undefined;
    const dx = x - d.x0, dy = y - d.y0;
    if (!d.axis && Math.hypot(dx, dy) >= PAGER.axisLockPx) d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    d.trail.push([t, x]);
    while (d.trail.length > 2 && t - d.trail[0][0] > PAGER.speedOverMs) d.trail.shift();
    if (d.axis === 'x' && this.count > 1) this.offset = this.clamp(d.off0 + dx);
    return d.axis;
  }

  /** The finger lifts (or iOS takes the touch away). Returns the glide that follows, if any. */
  up(t: number): Glide | undefined {
    const d = this.drag;
    this.drag = undefined;
    if (!d) return undefined;
    let speed = 0;
    const first = d.trail[0], last = d.trail[d.trail.length - 1];
    if (last && first && last[0] > first[0]) speed = (last[1] - first[1]) / (last[0] - first[0]);
    // A lift with no recent movement has no speed.
    if (last && t - last[0] > PAGER.speedOverMs) speed = 0;
    const dir = this.count > 1 && d.axis === 'x' ? landing(this.offset, speed, this.width) : 0;
    return this.startGlide(dir, t);
  }

  /** A page turn asked for by a button (Di2, the watch) or a dot beside this page: the same glide as a swipe. */
  go(by: -1 | 1, t: number, seen?: number): Glide | undefined {
    if (this.count < 2) return undefined;
    if (this.drag) return undefined;
    this.catchGlide(t, seen);
    return this.startGlide(by, t);
  }

  private startGlide(dir: -1 | 0 | 1, t: number): Glide | undefined {
    const to = -dir * this.width;
    if (Math.abs(this.offset - to) < 0.5) { this.offset = to; this.settle(dir); return undefined; }
    const share = this.width > 0 ? Math.min(1, Math.abs(to - this.offset) / this.width) : 1;
    const ms = Math.max(PAGER.glideMinMs, Math.round(PAGER.glideMs * share));
    this.glide = { from: this.offset, to, t0: t, ms, dir };
    return this.glide;
  }

  /** Time passes: a glide that has run its time ends exactly on its page. True when the page in view changed. */
  tick(t: number): boolean {
    const g = this.glide;
    if (!g || t < g.t0 + g.ms) return false;
    this.glide = undefined;
    this.offset = g.to;
    return this.settle(g.dir);
  }

  /** End a glide now, wherever its time stands (the screen's own glide has ended). */
  finish(): boolean {
    const g = this.glide;
    if (!g) return false;
    this.glide = undefined;
    this.offset = g.to;
    return this.settle(g.dir);
  }

  private settle(dir: -1 | 0 | 1): boolean {
    this.at = wrap(this.at + dir, this.count);
    this.offset = 0;
    return dir !== 0;
  }

  /** Straight to a page, with no glide (a dot for a page not beside this one, or the pages changing). */
  jump(i: number): void { this.glide = undefined; this.drag = undefined; this.at = wrap(i, this.count); this.offset = 0; }

  /** The pages either side of the one in view, which are drawn before any swipe starts: with two pages, the other one. */
  neighbours(): number[] {
    if (this.count < 2) return [];
    if (this.count === 2) return [wrap(this.at + 1, 2)];
    return [wrap(this.at - 1, this.count), wrap(this.at + 1, this.count)];
  }

  /** Where a page sits, in page widths from the current one: -1, 0 or 1 (the other of two pages goes the way the row is moving). */
  place(i: number, t: number): number {
    if (i === this.at) return 0;
    if (this.count === 2) return this.glide?.dir || (this.posAt(t) > 0 ? -1 : 1);
    return i === wrap(this.at - 1, this.count) ? -1 : 1;
  }
}
