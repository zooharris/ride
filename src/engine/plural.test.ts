import { describe, expect, it } from 'vitest';
import { plural } from './plural';

describe('a number with its noun', () => {
  it('is singular for exactly one', () => {
    expect([0, 1, 2].map((n) => plural(n, 'ride'))).toEqual(['0 rides', '1 ride', '2 rides']);
    expect([0, 1, 2].map((n) => plural(n, 'activity', 'activities'))).toEqual(['0 activities', '1 activity', '2 activities']);
  });
});
