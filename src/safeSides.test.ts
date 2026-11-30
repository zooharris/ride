import { describe, expect, it } from 'vitest';
import { sideRoom } from './safeSides';

describe('the room kept clear at each side of a phone held sideways', () => {
  it('is what the device reports where the page runs edge to edge (the app, the home-screen web app)', () => {
    expect(sideRoom({ envL: 62, envR: 62, inner: 874, long: 874, angle: 90 })).toBeNull();
  });
  it('drops the notch side where Safari has already moved the page clear of it (Todd, 29 Nov 2026)', () => {
    // The page began 62 points in and the menu stood another 60 beyond; Safari's own column was on the right.
    expect(sideRoom({ envL: 60, envR: 67, inner: 797, long: 859, angle: 90 })).toEqual({ l: 0, r: 67 });
    expect(sideRoom({ envL: 67, envR: 60, inner: 797, long: 859, angle: 270 })).toEqual({ l: 67, r: 0 });
  });
  it('keeps what is still needed when the browser took less than the notch', () => {
    expect(sideRoom({ envL: 62, envR: 0, inner: 834, long: 874, angle: 90 })).toEqual({ l: 22, r: 0 });
  });
  it('changes nothing upright, on a computer, or when the turn is not known', () => {
    expect(sideRoom({ envL: 0, envR: 0, inner: 402, long: 874, angle: 0 })).toBeNull();
    expect(sideRoom({ envL: 0, envR: 0, inner: 1280, long: 2560, angle: 0 })).toBeNull();
    expect(sideRoom({ envL: 60, envR: 67, inner: 797, long: 859, angle: 0 })).toBeNull();
  });
});
