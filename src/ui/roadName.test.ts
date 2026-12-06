import { describe, expect, it } from 'vitest';
import { roadName } from './MapBlock';
describe('the road a turn leads onto', () => {
  it('reads the name from the route’s own instruction, and never guesses', () => {
    expect(roadName('Turn right onto Market St')).toBe('Market St');
    expect(roadName('Turn left onto W&OD Trail.')).toBe('W&OD Trail');
    expect(roadName('Slight right onto Snickersville Tpke for 2.1 mi')).toBe('Snickersville Tpke');
    expect(roadName('Keep left on Route 7 toward Leesburg')).toBe('Route 7');
    expect(roadName('Turn right')).toBeUndefined();
    expect(roadName('Right')).toBeUndefined();
    expect(roadName(undefined)).toBeUndefined();
    expect(roadName('turn on your lights')).toBeUndefined();
  });
});

import { aheadPoints } from './MapBlock';
describe('what is not a road', () => {
  it('skips sides and distances, and keeps short forms whole', () => {
    expect(roadName('Your destination is on the Right')).toBeUndefined();
    expect(roadName('Arrive, on the Left')).toBeUndefined();
    expect(roadName('Continue on 12 miles')).toBeUndefined();
    expect(roadName('Turn left onto St. Mary St.')).toBe('St Mary St');
    expect(roadName('Turn right to stay on Harmony Church Rd')).toBe('Harmony Church Rd');
  });
});
describe('aheadPoints', () => {
  const r = { lat: [0, 0, 0], lon: [0, 1, 2], dist: [0, 1000, 2000] };
  it('starts at the rider, not at the point behind', () => {
    expect(aheadPoints(r, 250)).toEqual([[0, 0.25], [0, 1], [0, 2]]);
  });
  it('is the whole route at the start', () => { expect(aheadPoints(r, 0).length).toBe(3); });
  it('is nothing past the end', () => { expect(aheadPoints(r, 5000)).toEqual([]); });
});
