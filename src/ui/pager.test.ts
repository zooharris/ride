import { describe, expect, it } from 'vitest';
import { PAGER, Pager, landing, wrap } from './pager';
import { PracticeRide } from '../sources/sim';

const W = 393;

describe('the page mover: where a released page lands', () => {
  it('turns the page on a long drag, and returns it on a short slow one', () => {
    expect(landing(-W * 0.5, 0, W)).toBe(1);
    expect(landing(W * 0.5, 0, W)).toBe(-1);
    expect(landing(-W * 0.2, 0, W)).toBe(0);
    expect(landing(W * 0.39, 0.05, W)).toBe(0);
  });
  it('turns the page on a quick flick, however short, once the finger has moved a little', () => {
    expect(landing(-40, -0.8, W)).toBe(1);
    expect(landing(40, 0.8, W)).toBe(-1);
    expect(landing(-10, -2, W)).toBe(0);
  });
  it('returns a page flicked back against the way it moved', () => {
    expect(landing(-W * 0.6, 0.6, W)).toBe(0);
  });
  it('never lands more than one page away', () => {
    for (let o = -2 * W; o <= 2 * W; o += 17) for (const v of [-5, -0.5, 0, 0.5, 5]) expect(Math.abs(landing(o, v, W))).toBeLessThanOrEqual(1);
  });
});

describe('the circle of pages', () => {
  it('comes round after the last page to the first, both ways', () => {
    expect(wrap(5, 5)).toBe(0);
    expect(wrap(-1, 5)).toBe(4);
    const p = new Pager(3, W);
    p.at = 2; p.go(1, 0); p.tick(1000);
    expect(p.at).toBe(0);
    p.go(-1, 2000); p.tick(3000);
    expect(p.at).toBe(2);
  });
  it('draws the pages either side before any swipe, and the other of two pages on the side it is moving to', () => {
    const p = new Pager(4, W);
    expect(p.neighbours()).toEqual([3, 1]);
    expect(p.place(3, 0)).toBe(-1);
    expect(p.place(1, 0)).toBe(1);
    const two = new Pager(2, W);
    expect(two.neighbours()).toEqual([1]);
    two.down(200, 400, 0); two.move(260, 402, 16);
    expect(two.place(1, 16)).toBe(-1);
    two.move(150, 402, 32);
    expect(two.place(1, 32)).toBe(1);
  });
  it('moves nothing with one page', () => {
    const p = new Pager(1, W);
    p.down(300, 400, 0); p.move(20, 400, 50);
    expect(p.offset).toBe(0);
    expect(p.up(60)).toBeUndefined();
    expect(p.at).toBe(0);
  });
});

describe('the page follows the finger and stops dead on a page', () => {
  it('follows the finger exactly while it is down, never past one page', () => {
    const p = new Pager(5, W);
    p.down(300, 400, 0);
    p.move(290, 401, 10);
    p.move(250, 402, 20);
    expect(p.offset).toBe(-50);
    p.move(-600, 402, 40);
    expect(p.offset).toBe(-W);
  });
  it('leaves a mostly up-and-down drag to the menus', () => {
    const p = new Pager(5, W);
    p.down(200, 300, 0);
    expect(p.move(206, 320, 20)).toBe('y');
    p.move(240, 500, 60);
    expect(p.offset).toBe(0);
    expect(p.up(80)).toBeUndefined();
    expect(p.at).toBe(0);
  });
  it('catches a glide where it is when a finger comes down, and counts on from the page it was going to', () => {
    const p = new Pager(5, W);
    p.down(300, 400, 0); p.move(100, 400, 50);
    const g = p.up(60)!;
    expect(g.dir).toBe(1);
    const mid = p.posAt(g.t0 + g.ms / 2);
    p.down(200, 400, g.t0 + g.ms / 2);
    expect(p.at).toBe(1);
    // The row has not moved: it is where it was, counted from the new page.
    expect(p.offset - W).toBeCloseTo(mid, 6);
    p.move(200, 400, g.t0 + g.ms / 2 + 10);
    p.up(g.t0 + g.ms / 2 + 200);
    p.tick(1e6);
    expect(p.at).toBe(1);
    expect(p.offset).toBe(0);
  });
});

describe('200 swipes on a simulated ride', () => {
  it('always comes to rest exactly on a page, one page per swipe at most', () => {
    // A seeded stream of numbers, so the test is the same every time.
    let seed = 14122026;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const sim = new PracticeRide(250);
    for (const count of [2, 3, 5, 7]) {
      const p = new Pager(count, W);
      let t = 1000, live = 0;
      for (let n = 0; n < 200; n++) {
        const from = p.at;
        // The ride goes on: readings arrive every quarter second whatever the fingers do.
        const ride = () => { while (live + 250 <= t) { live += 250; sim.step(live, false); } };
        const len = (rnd() * 1.6 - 0.8) * W, ms = 40 + rnd() * 500, steps = 2 + Math.floor(rnd() * 12);
        const x0 = 40 + rnd() * (W - 80), y0 = 300 + rnd() * 200;
        p.down(x0, y0, t);
        const caughtAt = p.at;
        for (let s = 1; s <= steps; s++) { t += ms / steps; ride(); p.move(x0 + (len * s) / steps, y0 + rnd() * 6 - 3, t); }
        t += rnd() * 120;
        p.up(t);
        // Sometimes the next swipe or a button comes before the glide has ended.
        const early = rnd();
        if (early < 0.25) { t += rnd() * 150; ride(); continue; }
        if (early < 0.35) { t += rnd() * 100; p.go(rnd() < 0.5 ? -1 : 1, t); }
        while (p.glide) { t += 16; ride(); p.tick(t); }
        expect(p.offset).toBe(0);
        expect(p.drag).toBeUndefined();
        expect(Number.isInteger(p.at) && p.at >= 0 && p.at < count).toBe(true);
        // At most one page from where the swipe began (two if a button press followed it).
        const moved = Math.min(wrap(p.at - caughtAt, count), wrap(caughtAt - p.at, count));
        expect(moved).toBeLessThanOrEqual(early < 0.35 && early >= 0.25 ? 2 : 1);
        void from;
        t += 200 + rnd() * 800; ride();
      }
      while (p.glide) { t += 16; p.tick(t); }
      expect(p.offset).toBe(0);
    }
  });
  it('glides for at most a page\'s time', () => {
    const p = new Pager(4, W);
    p.down(390, 400, 0); p.move(380, 400, 10); p.move(5, 400, 30);
    const g = p.up(32)!;
    expect(g.ms).toBeLessThanOrEqual(PAGER.glideMs);
    expect(g.ms).toBeGreaterThanOrEqual(PAGER.glideMinMs);
  });
});
