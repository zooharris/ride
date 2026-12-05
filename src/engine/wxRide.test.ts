import { describe, expect, it } from 'vitest';
import type { Weather } from '../weather';
import { aheadNow, rainAlertDue, windNow, windSide } from './wxRide';

const NOW = Date.UTC(2026, 11, 5, 15, 0);
const hour = (i: number, o: Partial<Weather['hours'][0]> = {}) => ({ t: NOW + i * 3600e3, cond: 'clear', symbol: '', tempC: 8, windMs: 6, windDeg: 340, rain: 0.05, day: true, ...o });
const wx = (o: Partial<Weather> = {}): Weather => ({
  at: NOW, lat: 39.14, lon: -77.71,
  now: { t: NOW, cond: 'clear', symbol: '', tempC: 8, feelsC: 4, windMs: 6, windDeg: 340, day: true, cloud: 0.2, humidity: 0.6 },
  hours: Array.from({ length: 14 }, (_, i) => hour(i)), days: [], ...o,
});
const minutes = (wetFrom?: number, dryFrom = 99, mmh = 1) => Array.from({ length: 60 }, (_, i) => ({ t: NOW + i * 60e3, chance: wetFrom != null && i >= wetFrom && i < dryFrom ? 0.8 : 0.05, mmh: wetFrom != null && i >= wetFrom && i < dryFrom ? mmh : 0 }));

describe('the wind as the rider feels it', () => {
  it('is a headwind riding into it, a crosswind side on, a tailwind riding away', () => {
    expect(windNow(wx(), 0, NOW)?.kind).toBe('head'); // from 340, riding north
    expect(windNow(wx(), 90, NOW)?.kind).toBe('cross'); // riding east: from the left
    expect(windNow(wx(), 160, NOW)?.kind).toBe('tail');
    expect(windNow(wx(), 90, NOW)!.rel).toBeLessThan(0);
    expect(windSide(windNow(wx(), 90, NOW)!.rel!)).toBe('from your left');
  });
  it('counts how much is against the rider, negative when it helps', () => {
    expect(windNow(wx(), 340, NOW)!.headMs).toBeCloseTo(6);
    expect(windNow(wx(), 160, NOW)!.headMs).toBeCloseTo(-6);
  });
  it('gives speed and direction but no kind while the way of travel is unknown', () => {
    const n = windNow(wx(), undefined, NOW)!;
    expect(n.speedMs).toBe(6);
    expect(n.kind).toBeUndefined();
  });
});

describe('weather ahead', () => {
  it('speaks in minutes only, off a route', () => {
    const a = aheadNow(wx({ minutes: minutes(12) }), [], true, NOW);
    expect(a.line).toBe('Rain in 12 min');
    expect(a.sub).toBe('light · where you are now');
  });
  it('adds the miles when the rain is on the road ahead', () => {
    const ahead = wx({ hours: Array.from({ length: 14 }, (_, i) => hour(i, { rain: 0.8, cond: 'rain' })) });
    const a = aheadNow(wx({ minutes: minutes() }), [{ inMin: 15, distM: 4900, w: ahead }], true, NOW);
    expect(a.line).toBe('Rain in 15 min');
    expect(a.sub).toBe('on your route, about 3 mi ahead');
  });
  it('says it is raining now, and when it eases', () => {
    const a = aheadNow(wx({ minutes: minutes(0, 20, 3) }), [], true, NOW);
    expect(a.line).toBe('Raining now');
    expect(a.sub).toBe('moderate · easing in about 20 min');
  });
  it('never times a storm to the minute', () => {
    const a = aheadNow(wx({ hours: [hour(0, { cond: 'thunderstorms' }), ...Array.from({ length: 13 }, (_, i) => hour(i + 1))] }), [], true, NOW);
    expect(a.line).toBe('Storms likely this hour');
  });
  it('falls back to the hourly forecast where there is no minute forecast', () => {
    const a = aheadNow(wx({ hours: [hour(0, { rain: 0.7 }), ...Array.from({ length: 13 }, (_, i) => hour(i + 1))] }), [], true, NOW);
    expect(a.line).toBe('Rain likely this hour');
  });
  it('says dry, and when rain is likely later', () => {
    const hours = Array.from({ length: 14 }, (_, i) => hour(i, i === 3 ? { rain: 0.6 } : {}));
    const a = aheadNow(wx({ hours, minutes: minutes() }), [], true, NOW);
    expect(a.kind).toBe('dry');
    expect(a.sub).toMatch(/^rain likely after/);
  });
  it('alerts once when rain comes within fifteen minutes', () => {
    const a = aheadNow(wx({ minutes: minutes(10) }), [], true, NOW);
    expect(rainAlertDue(a, undefined, NOW)).toBe(true);
    expect(rainAlertDue(a, NOW - 5 * 60e3, NOW)).toBe(false);
    expect(rainAlertDue(aheadNow(wx({ minutes: minutes(40) }), [], true, NOW), undefined, NOW)).toBe(false);
  });
});
