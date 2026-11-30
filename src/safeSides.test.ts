import { describe, expect, it } from 'vitest';
import { sideAhead, sideFound, sideRoom } from './safeSides';

describe('the room kept clear at each side of a phone held sideways', () => {
  it('is what the device reports where the page runs edge to edge (the app, the home-screen web app)', () => {
    expect(sideRoom({ envL: 62, envR: 62, inner: 874, long: 874, angle: 90 })).toBeNull();
  });
  it('by measurement, drops the notch side where the browser has already moved the page clear of it', () => {
    expect(sideRoom({ envL: 60, envR: 67, inner: 797, long: 859, angle: 90 })).toEqual({ l: 0, r: 67 });
    expect(sideRoom({ envL: 67, envR: 60, inner: 797, long: 859, angle: 270 })).toEqual({ l: 67, r: 0 });
    expect(sideRoom({ envL: 62, envR: 0, inner: 834, long: 874, angle: 90 })).toEqual({ l: 22, r: 0 });
  });
  it('changes nothing upright, on a computer, or when the turn is not known', () => {
    expect(sideRoom({ envL: 0, envR: 0, inner: 402, long: 874, angle: 0 })).toBeNull();
    expect(sideRoom({ envL: 0, envR: 0, inner: 1280, long: 2560, angle: 0 })).toBeNull();
    expect(sideRoom({ envL: 60, envR: 67, inner: 797, long: 859, angle: 0 })).toBeNull();
  });
});

describe('settled before the turn, in a Safari tab (Todd, 29 Nov 2026: the correction came a visible second late)', () => {
  it('drops the notch side the moment the phone is turned, with nothing measured', () => {
    expect(sideAhead({ tab: true, angle: 90 })).toBe('l');
    expect(sideAhead({ tab: true, angle: 270 })).toBe('r');
    expect(sideAhead({ tab: true, angle: -90 })).toBe('r');
    expect(sideAhead({ tab: true, angle: 90, known: 'clear' })).toBe('l');
  });
  it('does nothing upright, outside a Safari tab, or on a phone found to run the page edge to edge', () => {
    expect(sideAhead({ tab: true, angle: 0 })).toBeNull();
    expect(sideAhead({ tab: false, angle: 90 })).toBeNull();
    expect(sideAhead({ tab: true, angle: 90, known: 'edge' })).toBeNull();
  });
  it('the check afterwards says which kind of phone this is, and nothing while the window has not turned', () => {
    expect(sideFound({ envL: 60, envR: 67, inner: 797, long: 859, angle: 90 })).toBe('clear');
    expect(sideFound({ envL: 62, envR: 62, inner: 859, long: 859, angle: 90 })).toBe('edge');
    expect(sideFound({ envL: 0, envR: 0, inner: 402, long: 859, angle: 90 })).toBeUndefined();   // still as wide as upright
    expect(sideFound({ envL: 0, envR: 0, inner: 402, long: 859, angle: 0 })).toBeUndefined();
  });
});
