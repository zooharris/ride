import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WX, condWords, fromText, moonAge, moonLit, moonPath, moonWords, periodOf, skyOf, wantsFresh, type Weather, weatherPlace } from './weather';

describe('the moon, worked out on the phone', () => {
  it('knows a new moon and a full moon', () => {
    const n = moonAge(Date.UTC(2024, 0, 11, 11, 57));
    expect(Math.min(n, 1 - n)).toBeLessThan(0.02);
    expect(moonAge(Date.UTC(2024, 0, 25, 17, 54))).toBeCloseTo(0.5, 1);
    expect(moonWords(0.5)).toBe('full moon');
    expect(moonWords(0.9)).toBe('waning crescent');
    expect(moonLit(0.25)).toBeCloseTo(0.5, 5);
  });
  it('draws a waxing crescent lit on the right and a waning one on the left', () => {
    // The limb's sweep: clockwise (1) from the top round the right for a waxing moon.
    expect(moonPath(0.1, 50, 50, 10)).toMatch(/^M50 40 A10 10 0 0 1 50 60/);
    expect(moonPath(0.9, 50, 50, 10)).toMatch(/^M50 40 A10 10 0 0 0 50 60/);
  });
});

describe('the sky the weather makes', () => {
  it('sorts conditions into skies', () => {
    expect(['clear', 'mostlyClear', 'partlyCloudy', 'mostlyCloudy', 'cloudy', 'drizzle', 'heavySnow', 'foggy', 'thunderstorms'].map(skyOf))
      .toEqual(['clear', 'clear', 'partly', 'overcast', 'overcast', 'rain', 'snow', 'fog', 'storm']);
    expect(condWords('partlyCloudy')).toBe('Partly cloudy');
    expect(condWords('drizzle')).toBe('Drizzle');
    expect(fromText(315)).toBe('NW');
  });
  it('tells dawn, day, dusk and night from sunrise and sunset', () => {
    const rise = Date.UTC(2026, 11, 4, 12, 15), set = Date.UTC(2026, 11, 4, 21, 45), H = 3600e3;
    expect([rise - H, rise + 0.5 * H, rise + 3 * H, set - 0.5 * H, set + H].map((t) => periodOf(t, rise, set))).toEqual(['night', 'dawn', 'day', 'dusk', 'night']);
  });
  it('asks again only when the answer is old or the rider has moved', () => {
    const w = { at: 1_000_000, lat: 39.1, lon: -77.7 } as Weather;
    expect(wantsFresh(undefined, 39, -77)).toBe(true);
    expect(wantsFresh(w, 39.1, -77.7, 1_000_000 + 60e3)).toBe(false);
    expect(wantsFresh(w, 39.1, -77.7, 1_000_000 + (WX.everyMin + 1) * 60e3)).toBe(true);
    expect(wantsFresh(w, 39.3, -77.7, 1_000_000 + 60e3)).toBe(true);
  });
});

describe('the place the weather is asked for', () => {
  it('is never the exact position, and never off by more than half a mile', () => {
    for (const [lat, lon] of [[38.957349, -77.352951], [0.004999, 0.004999], [-33.868712, 151.209321]]) {
      const p = weatherPlace(lat, lon);
      expect([p.lat, p.lon].every((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9)).toBe(true);
      expect(Math.hypot((p.lat - lat) * 111.32, (p.lon - lon) * 111.32 * Math.cos((lat * Math.PI) / 180))).toBeLessThan(0.8);
    }
  });
  it('is the only place handed to Apple', () => {
    const hub = readFileSync(new URL('./hub.ts', import.meta.url), 'utf8');
    expect([...hub.matchAll(/\.weather\(([^;]*)/g)].filter((m) => !m[1].includes('weatherPlace('))).toEqual([]);
  });
});
