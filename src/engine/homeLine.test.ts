import { describe, expect, it } from 'vitest';
import { COCKPIT_CALL_SHORT, HOME_LINE, STANCE, homeLine, type HomeLineInput } from './homeLine';
import { suggestToday } from './suggest';

const now = new Date(2026, 11, 5, 9, 0).getTime(); // a Saturday
const day = '2026-12-05';
const base: HomeLineInput = { day, now, dayReads: [], rideStarts: [] };
const hour = (h: number, rain: number) => ({ t: new Date(2026, 11, 5, h).getTime(), cond: 'Clear', symbol: '', tempC: 8, windMs: 2, windDeg: 0, rain, day: true });
const wx = (cond: string, hours: ReturnType<typeof hour>[]) => ({ at: now - 600e3, now: { t: now, cond, symbol: '', tempC: 8, feelsC: 6, windMs: 2, windDeg: 0, day: true, cloud: 0, humidity: 0.5 }, hours, days: [] }) as never;

describe('the line under the greeting', () => {
  it('leads with Antogo’s first reason', () => {
    expect(homeLine({ ...base, dayReads: [{ date: day, at: 'x', stance: 'easy', reasons: ['Sleep was short'] }] })).toBe('Sleep was short.');
  });
  it('falls back to the stance when the reason is long or repeats the suggestion', () => {
    const long = 'x'.repeat(HOME_LINE.maxChars);
    expect(homeLine({ ...base, dayReads: [{ date: day, at: 'x', stance: 'rest', reasons: [long] }] })).toBe('A rest day is the call today.');
    expect(homeLine({ ...base, suggestionReason: 'Fresh today.', dayReads: [{ date: day, at: 'x', stance: 'as planned', reasons: ['Fresh today'] }] })).toBe('Ride as planned today.');
  });
  it('ignores a read for another day, then names the plan', () => {
    expect(homeLine({ ...base, dayReads: [{ date: '2026-12-04', at: 'x', stance: 'rest' }], planned: { name: 'Sweet spot', minutes: 76 } })).toBe('Sweet spot planned: 1 hr 16.');
  });
  it('reads the forecast: a dry window in rain, or rain to come', () => {
    expect(homeLine({ ...base, weather: wx('Rain', [hour(10, 0.8), hour(15, 0.1)]) })).toBe('Dry from 3 pm. A window for the ride.');
    expect(homeLine({ ...base, weather: wx('Clear', [hour(10, 0.1), hour(16, 0.6)]) })).toBe('Rain likely from 4 pm. Ride before then.');
  });
  it('welcomes you back after a break, without guilt', () => {
    expect(homeLine({ ...base, rideStarts: [now - 9 * 86400e3] })).toBe('Welcome back. An easy spin is a good start.');
  });
  it('counts the week’s rides, or says hello', () => {
    expect(homeLine({ ...base, rideStarts: [now - 86400e3, now - 2 * 86400e3, now - 3 * 86400e3] })).toBe('Three rides so far this week.');
    expect(homeLine(base)).toBe('Good to see you.');
  });
  it("Cockpit's own call for rest comes after Antogo's read and before the plan (7 Dec)", () => {
    const call = 'Yesterday was hard. Rest, or ride easy.';
    expect(homeLine({ ...base, cockpitCall: call })).toBe(call);
    expect(homeLine({ ...base, cockpitCall: call, dayReads: [{ date: day, at: 'x', stance: 'easy' }] })).toBe('Keep it easy today.');
    expect(homeLine({ ...base, cockpitCall: 'x'.repeat(80) })).toBe('Rest, or ride easy today.');
  });
  it("a long note from Antogo's coach gives way to the verdict", () => {
    expect(homeLine({ ...base, dayReads: [{ date: day, at: 'x', stance: 'rest', reasons: ['Your overnight numbers came in low. '.repeat(20)] }] })).toBe('A rest day is the call today.');
  });
  it('keeps the capitals of a short form', () => {
    expect(homeLine({ ...base, dayReads: [{ date: day, at: 'x', stance: 'easy', reasons: ['HRV is low today.'] }] })).toBe('HRV is low today.');
  });
  it('names no app: every stock line reads on its own, within the limit (9 Dec)', () => {
    const named = /antogo|cockpit/i;
    const stock = [...Object.values(STANCE), COCKPIT_CALL_SHORT];
    // Cockpit's own calls for rest, as the suggestion makes them: after a hard day, and after days running.
    const hard = { id: 'r', start: new Date(2026, 11, 4, 9).getTime(), laps: [], samples: {} as never, summary: { secs: 3600, movSecs: 3600, dist: 30000, asc: 0, desc: 0, intensity: 0.95, load: 90, ftp: 250 } };
    const yesterday = suggestToday({ day, rides: [hard], near: [], dayReads: [], onPhone: [], ftp: 250, hasFolder: false, metrics: 'conventional' });
    const running = suggestToday({ day, rides: [1, 2, 3].map((n) => ({ ...hard, id: `r${n}`, start: new Date(2026, 11, 5 - n, 9).getTime(), summary: { ...hard.summary, intensity: 0.6, load: 40 } })), near: [], dayReads: [], onPhone: [], ftp: 250, hasFolder: false, metrics: 'conventional' });
    for (const c of [yesterday[0]?.call, running[0]?.call]) { expect(c).toBeTruthy(); stock.push(c!); }
    for (const line of stock) {
      expect(line, line).not.toMatch(named);
      expect(line.length, line).toBeLessThanOrEqual(HOME_LINE.maxChars);
      expect(line.charAt(0), line).toBe(line.charAt(0).toUpperCase());
    }
    // Antogo's own reason is shown as a sentence, never with the app's name before it.
    expect(homeLine({ ...base, dayReads: [{ date: day, at: 'x', stance: 'easy', reasons: ['legs are heavy'] }] })).toBe('Legs are heavy.');
  });
});
