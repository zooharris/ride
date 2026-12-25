import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { framesFor, steps, TIMES, type Change } from './loop';
import { keyPicturesFor } from './pictures';
import { MOVING_ON } from './on';
import list from './list.json';

const seenAt = (picture: number, pictures: number, change: Change, t: number): number => { const f = framesFor(picture, pictures, change); let i = 0; while (i < f.length - 2 && f[i + 1].offset <= t) i++; const a = f[i], b = f[i + 1], d = b.offset - a.offset; return d <= 0 ? b.opacity : a.opacity + ((b.opacity - a.opacity) * (t - a.offset)) / d; };
describe('the loop of key pictures', () => {
  it('goes start, middle, finish, middle, and rests longest at the start and the finish', () => {
    const { all } = steps(3, 'soft'); expect(all.map((s) => s.picture)).toEqual([0, 1, 2, 1]);
    expect(steps(2, 'soft').all.map((s) => s.picture)).toEqual([0, 1]); expect(steps(5, 'cut').all.map((s) => s.picture)).toEqual([0, 1, 2, 3, 4, 3, 2, 1]);
    expect(TIMES.start).toBeGreaterThan(4 * TIMES.middle); expect(steps(3, 'soft').length).toBe(steps(3, 'cut').length);
  });
  for (const change of ['soft', 'cut'] as const) for (const n of [2, 3, 5]) it(`${n} pictures, ${change}: one is always fully seen or nearly, never more than two, and the end meets the beginning`, () => {
    for (let i = 0; i < n; i++) { const f = framesFor(i, n, change); expect(f[0].offset).toBe(0); expect(f[f.length - 1].offset).toBeCloseTo(1); expect(f[0].opacity).toBe(f[f.length - 1].opacity); f.slice(1).forEach((x, k) => expect(x.offset).toBeGreaterThanOrEqual(f[k].offset)); }
    for (let k = 0; k < 400; k++) { const t = (k + 0.5) / 400, o = Array.from({ length: n }, (_, i) => seenAt(i, n, change, t)); expect(1 - o.reduce((s, x) => s * (1 - x), 1)).toBeGreaterThan(0.9); expect(o.filter((x) => x > 0).length).toBeLessThanOrEqual(2); }
  });
  it('a hold does not move', () => expect(framesFor(0, 1, 'soft').every((f) => f.opacity === 1)).toBe(true));
});
describe('the new pictures', () => {
  it('are switched off', () => expect(MOVING_ON).toBe(false));
  it('are asked for only where they are, by id or by name', () => {
    const have = { 'bw-squat': ['a', 'm', 'b'] as const, plank: ['a'] as const } as unknown as Parameters<typeof keyPicturesFor>[2];
    expect(keyPicturesFor('Bodyweight squat', undefined, have)?.m).toMatch(/art\/moves\/bw-squat-m\.webp$/); expect(keyPicturesFor('plank', undefined, have)).toMatchObject({ a: expect.stringMatching(/plank-a\.webp$/) }); expect(keyPicturesFor('plank', undefined, have)?.b).toBeUndefined(); expect(keyPicturesFor('Push-up', undefined, have)).toBeUndefined();
  });
  it('exist for everything on the list', () => { for (const [id, all] of Object.entries(list as Record<string, string[]>)) for (const x of [...all, 'a-s']) expect(existsSync(`public/art/moves/${id}-${x}.webp`), `${id}-${x}`).toBe(true); });
});
