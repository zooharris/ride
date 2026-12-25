import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lapSeconds } from '../engine/laps';
import { RideEngine } from '../player/engine';
import { buildTimeline } from '../player/timeline';
import { LIBRARY } from '../library/workouts';
import { DEFAULT_PROFILE } from '../data/db';
import { whenWords } from './CorrectActivity';

/** The new-rider test of 24 Dec 2026, its small faults: laps that add up, names shown whole, words over lines, one clock. */
const src = (f: string) => readFileSync(join(__dirname, f), 'utf8');

describe('laps (fault 59)', () => {
  it('leave a stop out, so that they add up to the moving time', () => {
    const laps = [{ start: 0, end: 720 }, { start: 720, end: 1260 }, { start: 1260, end: 1434 }, { start: 1434, end: 1465 }];
    const stops: Array<[number, number]> = [[700, 740], [1300, 1311]];
    const inside = Array.from({ length: 1465 }, (_, t) => t).filter((t) => !stops.some(([a, b]) => t > a && t < b)).length;
    expect(laps.reduce((n, l) => n + lapSeconds(l, stops), 0)).toBe(inside);
    expect(lapSeconds(laps[0])).toBe(720);
  });
  it('a ride kept while it is being ridden holds the step under way, so a recovered one is missing none', () => {
    const w = LIBRARY.find((x) => x.kind === 'ride' && !x.test && !x.trainerOnly)!;
    const t0 = 1_700_000_000_000;
    const e = new RideEngine({ timeline: buildTimeline(w, DEFAULT_PROFILE), ftp: 200, basis: 'power', mode: 'erg', autoPause: false, guard: false }, t0);
    const live = { watts: 120, cadence: 90, speedKmh: 30 } as never;
    let i = 1;
    for (; i < 60; i++) e.tick(t0 + i * 1000, live);
    expect(e.laps).toHaveLength(0);
    const now = e.lapsNow;
    expect(now).toHaveLength(1);
    expect(now[0].end).toBe(e.samples[e.samples.length - 1].t + 1);
    // Skipped on to the next step: both are there, end to end, and what the engine itself keeps is untouched.
    e.skip(t0 + i * 1000);
    for (; i < 90; i++) e.tick(t0 + i * 1000, live);
    const two = e.lapsNow;
    expect(two).toHaveLength(2);
    expect(two[1].start).toBe(two[0].end);
    expect(e.laps).toHaveLength(1);
  });
});

describe('words and names (faults 64, 67, 69, 70, 71)', () => {
  it('a start is written with the rider\'s own clock, as on a ride\'s summary', () => {
    const t = new Date('2026-12-24T17:02').toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    expect(whenWords('2026-12-24T17:02:00')).toMatch(new RegExp(`, ${t}$`));
  });
  it('the bands\' names on a line chart are drawn after its lines', () => {
    const s = src('LineChart.tsx');
    expect(s.indexOf('class="band-name"')).toBeGreaterThan(s.indexOf('d={path(s.values, yy, s.connectGaps)}'));
    expect(s.match(/\{b\.label\}<\/text>/g)).toHaveLength(1);
  });
  it('a session\'s name is never cut in a list or in the month, and the rules for the smallest iPhone stay on it', () => {
    const css = src('../styles/global.css'), mine = css.slice(css.indexOf('/* Names are shown whole'));
    expect(mine).toMatch(/\.cal-item \.t b, \.ride-row-t b, \.ride-row-t span \{ white-space: normal/);
    expect(mine).toMatch(/\.month-item \.mi-name \{ white-space: normal/);
    expect(mine).toMatch(/@media \(max-width: 374px\)/);
    expect(src('screens/Calendar.tsx')).not.toMatch(/slice\(0, 13\)/);
  });
  it('the heading over "Planned session" always has something under it', () => {
    expect(src('screens/Rides.tsx')).toMatch(/if \(!options\.length\) return <p[^>]*>Not matched to a planned session/);
  });
  it('the ride\'s two versions stand in one order everywhere', () => {
    for (const f of ['DownloadSheet.tsx', 'SendButton.tsx', 'screens/Workout.tsx']) expect(src(f), f).not.toMatch(/\['outdoor', 'trainer'\]/);
  });
});
