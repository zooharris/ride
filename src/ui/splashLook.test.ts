import { describe, expect, it } from 'vitest';
import { RAINING, SPLASH_LOOKS, splashKind } from './splashLook';

describe('the splash sky', () => {
  it('follows the time of day when the sky is clear', () => {
    expect(splashKind('dawn', 'clear', true)).toBe('dawn');
    expect(splashKind('day', 'partly', true)).toBe('day');
    expect(splashKind('dusk', 'clear', true)).toBe('dusk');
    expect(splashKind('night', 'clear', true)).toBe('night');
  });
  it('turns wet for rain or heavy cloud, by day or after dark', () => {
    expect(splashKind('day', 'rain', true)).toBe('wet');
    expect(splashKind('dawn', 'overcast', true)).toBe('wet');
    expect(splashKind('night', 'storm', true)).toBe('wetNight');
    expect(RAINING).toContain('rain');
    expect(RAINING).not.toContain('overcast');
  });
  it('ignores an out-of-date forecast', () => {
    expect(splashKind('day', 'rain', false)).toBe('day');
  });
  it('has a look for every kind', () => {
    for (const k of ['dawn', 'day', 'dusk', 'night', 'wet', 'wetNight'] as const) expect(SPLASH_LOOKS[k].sky).toHaveLength(4);
  });
});
