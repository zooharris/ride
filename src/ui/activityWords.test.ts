import { describe, expect, it } from 'vitest';
import { lowHigh } from './ActivityLarge';
import { leftOutWords, shortIn } from './lab/util';
import { zeroSeconds } from '../engine/progress';
import { readActivity, readWords } from '../engine/reads';
import { setFamily, steadinessSays } from '../engine/metrics';
import { readinessSeries, fitnessFromRides } from './derived';
import { fillingIn } from '../engine/load';
import { dayWords } from '../engine/thresholdHistory';
import { NEEDS, PERIOD_SPAN } from '../engine/lab';
import type { Profile, Ride } from '../engine/types';

const profile = { ftp: 255, lthr: 168, maxHr: 188, restingHr: 50, weightKg: 70, basis: 'power' } as Profile;

describe('what an activity’s page says is true of the recording', () => {
  it('the lowest and highest are the recording’s own seconds, over the part looked at (fault 31)', () => {
    const time = [0, 1, 2, 3, 4], w = [100, 304, null, 90, 700];
    expect(lowHigh(time, w, 0, 3)).toEqual({ low: 90, high: 304 });
    expect(lowHigh(time, [null, null], 0, 3)).toBeUndefined();
  });
  it('coasting is counted for the line under the distribution, stops and lost readings are not (fault 38)', () => {
    expect(zeroSeconds([0, 1, 2, 3, 4, 200, 201], [100, 0, 0, null, 0, 0, 100])).toBe(8);
    expect(zeroSeconds([0, 1, 2, 3, 4], [100, 0, 0, 0, 100], [[1, 3]])).toBe(2);
  });
  it('Steadiness is not said to be higher for a surging ride where it is not (fault 30)', () => {
    setFamily('effective'); expect(steadinessSays()).toMatch(/a race or a group ride can read close to 1\.00/); expect(steadinessSays()).not.toMatch(/surging ride is higher/);
    setFamily('conventional'); expect(steadinessSays()).toMatch(/surging ride is higher/);
  });
  it('one intensity on one page, and the hard efforts of a test are said (faults 33 and 39)', () => {
    setFamily('conventional');
    const time = Array.from({ length: 3600 }, (_, i) => i), watts = time.map((i) => (i >= 1200 && i < 1500 ? 334 : i >= 2400 && i < 2460 ? 493 : 150));
    const r = { id: 'a', date: '2026-12-15', name: 'x', sport: 'ride', type: 'Ride', seconds: 3600, normalizedPower: 261, intensityFactor: 1.03, averagePower: 170, ftpAtRide: 255 } as unknown as Ride;
    const said = readWords(readActivity(r, { time, watts }, { profile } as never), { reads: [] }).join(' ');
    expect(said).toContain('1.03 of FTP'); expect(said).toMatch(/hardest efforts were 493 W for 1 minute and 334 W for 5 minutes/);
    const easy = readWords(readActivity(r, { time, watts: time.map(() => 150) }, { profile } as never), { reads: [] }).join(' ');
    expect(easy).not.toMatch(/hardest/);
    // Zones by the FTP of its day: 150 W is zone 2 at 255 W and zone 3 at 180 W, whatever the FTP is now.
    expect(readActivity({ ...r, ftpAtRide: 180 }, { time, watts: time.map(() => 150) }, { profile } as never).powerZones![2]).toBeGreaterThan(3500);
  });
});

describe('Insights and the Lab', () => {
  const day = (i: number) => new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10);
  const rides = Array.from({ length: 90 }, (_, i) => ({ id: `r${i}`, date: day(i), startTime: `${day(i)}T08:00:00`, name: 'r', type: 'Ride', sport: 'ride', seconds: 3600, tss: 50, tssBasis: 'power' }) as unknown as Ride);
  it('a rider with no overnight readings has the readiness over time that the dial leads to (fault 34)', () => {
    setFamily('conventional');
    const series = fitnessFromRides(rides, day(89)), got = readinessSeries([], series, rides.map((r) => ({ date: r.date, tss: 50 })) as never, day(0), day(89));
    expect(got.length).toBeGreaterThan(80);
    expect(got[0].date >= day(6)).toBe(true);        // not before a week of training
  });
  it('the first six weeks of a record are the figures filling in (fault 36)', () => { expect(fillingIn('2026-08-11', '2026-07-01')).toBe(true); expect(fillingIn('2026-08-12', '2026-07-01')).toBe(false); });
  it('what is missing is what is really missing (fault 40), and periods and days read as they should (fault 45)', () => {
    expect(NEEDS.allOut).not.toMatch(/recorded with power/); expect(NEEDS.serviceFtp).toMatch(/Intervals\.icu/);
    expect(`these ${PERIOD_SPAN['1y']}`).toBe('these 12 months');
    expect(dayWords('2026-09-01', '2026-12-24')).toBe('Sep 1'); expect(dayWords('2025-09-01', '2026-12-24')).toBe('Sep 1, 2025');
    expect(shortIn('2025-11-11', '2026-12-24')).toMatch(/2025/); expect(shortIn('2026-11-11', '2026-12-24')).not.toMatch(/2026/);
  });
  it('bests say when readings were left out (fault 26)', () => { expect(leftOutWords([{}, {}])).toBe(''); expect(leftOutWords([{ spikes: 1 }, { spikes: 3 }])).toMatch(/^4 seconds of power in 2 rides/); });
});
