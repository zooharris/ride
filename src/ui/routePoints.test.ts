import { describe, expect, it } from 'vitest';
import { hasPosition, routePoints } from './routePoints';

describe('the points of a ride a map can place', () => {
  it('a point with no position is left out, so the start and the finish are the first and last that have one', () => {
    const pts = routePoints([{ lat: NaN, lng: NaN }, { lat: 39, lng: -77 }, {}, { lat: 39.1, lng: NaN }, { lat: 0, lng: 0 }, { lat: 39.2, lng: -77.2 }, { lat: NaN, lng: NaN }]);
    expect(pts).toEqual([{ i: 1, lat: 39, lng: -77 }, { i: 5, lat: 39.2, lng: -77.2 }]);
  });
  it('the marker under the pointer hides where there is none', () => {
    expect(hasPosition({ lat: NaN, lng: NaN })).toBe(false); expect(hasPosition(null)).toBe(false); expect(hasPosition({ lat: 39, lng: -77 })).toBe(true);
  });
});
