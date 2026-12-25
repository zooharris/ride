import { describe, expect, it } from 'vitest';
import { asText, onBand, onWash } from './textColor';

describe('a data color as the color of words', () => {
  it('takes the text version of a named color, and the color itself where it has none', () => {
    expect(asText('var(--lc-gold)')).toBe('var(--lc-gold-t, var(--lc-gold))');
    expect(onWash('var(--z4)')).toBe('var(--z4-w, var(--z4))');
    expect(onBand('var(--lc-end)')).toBe('var(--lc-end-s, var(--lc-end))');
  });
  it('leaves anything else as it is', () => {
    expect(asText('#123456')).toBe('#123456');
    expect(asText('var(--x, #fff)')).toBe('var(--x, #fff)');
  });
});
