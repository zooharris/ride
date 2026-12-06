import { describe, expect, it } from 'vitest';
import { ADD_PAGE, TEMPLATES, arrangements } from './settings';
import { SMALLEST_PAGE_PX, pageMinPx } from './ui/layout';

const shape = (a: string[][]) => a.map((r) => r.join('')).join(' / ');
describe('the page builder', () => {
  it('offers several arrangements for four fields, including the boards\' examples', () => {
    const four = arrangements(4).map(shape);
    expect(four).toContain('MM / MM');           // four even
    expect(four).toContain('XL / L / MM');       // large, medium, two small
    expect(four).toContain('L / L / MM');        // two wide, two small
    expect(four.length).toBeGreaterThanOrEqual(4);
    expect(four.length).toBeLessThanOrEqual(6);
  });
  it('offers at least one arrangement for every count from 1 to 12, all fitting the smallest iPhone', () => {
    for (let n = 1; n <= 12; n++) {
      const ways = arrangements(n);
      expect([n, ways.length > 0]).toEqual([n, true]);
      for (const a of ways) {
        expect(a.flat().length).toBe(n);
        expect(pageMinPx(a.flat().map((z, i) => ({ id: `${i}`, kind: 'field', field: 'none', size: z }))) <= SMALLEST_PAGE_PX).toBe(true);
      }
    }
  });
  it('puts no large field under a map', () => {
    for (const a of arrangements(4, 'map')) expect(a.some((r) => r[0] === 'XL')).toBe(false);
  });
  it('offers every ready-made page that Add a page lists', () => {
    for (const name of ADD_PAGE) expect(TEMPLATES.some((t) => t.name === name)).toBe(true);
  });
});
