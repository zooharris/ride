import { describe, expect, it } from 'vitest';
import { fitParsed, fromGpx, fromTcx } from '../import/readers';
import { rideFromParsed } from '../import/importer';
import { movingFromLaps, riddenIn, stoppedIn } from './movingTime';
import { ownNumbers, type OwnContext } from './ownNumbers';
import { readActivity, readAgrees } from './reads';
import { HR_ZONES, POWER_ZONES } from './zones';
import type { Profile, Ride } from './types';

/** What Help says of a .tcx or .gpx file (export-differences, "Pauses"): a gap of more than five seconds between recorded points is a pause, and one of five is not. */
const at = (s: number) => new Date(Date.UTC(2026, 11, 1, 9, 0, s)).toISOString();
// 120 seconds at 100 W, a gap, then 120 seconds at 200 W.
const times = (gap: number) => [...Array.from({ length: 120 }, (_, i) => [i, 100]), ...Array.from({ length: 120 }, (_, i) => [119 + gap + i, 200])];
const gpx = (gap: number) => `<gpx><trk><type>cycling</type><trkseg>${times(gap).map(([t, w]) => `<trkpt lat="1" lon="1"><time>${at(t)}</time><extensions><power>${w}</power><hr>${w}</hr></extensions></trkpt>`).join('')}</trkseg></trk></gpx>`;
const tcx = (gap: number, lap = 240) => `<TrainingCenterDatabase><Activity Sport="Biking"><Lap StartTime="${at(0)}"><TotalTimeSeconds>${lap}</TotalTimeSeconds><Track>${times(gap).map(([t, w]) => `<Trackpoint><Time>${at(t)}</Time><HeartRateBpm><Value>${w}</Value></HeartRateBpm><Extensions><Watts>${w}</Watts></Extensions></Trackpoint>`).join('')}</Track></Lap></Activity></TrainingCenterDatabase>`;
const zone = [{ n: 1, name: 'All', low: 0, high: 9 }] as unknown as OwnContext['powerZones'];
const ctx: OwnContext = { sport: 'ride', ftp: 250, lthr: 160, powerZones: zone, hrZones: zone, has: {} };
const read = { gpx: (g: number) => fromGpx(gpx(g))!, tcx: (g: number) => fromTcx(tcx(g))! };

describe('a gap in a .tcx or .gpx file', () => {
  for (const kind of ['gpx', 'tcx'] as const) {
    it(`of more than five seconds is a pause (.${kind})`, () => {
      for (const gap of [6, 600]) {
        const n = ownNumbers(read[kind](gap).streams!, ctx);
        expect([n.averagePower, n.averageHr, n.powerZoneSeconds, n.hrZoneSeconds], `${gap}`).toEqual([150, 150, [240], [240]]);
      }
    });
    it(`of five seconds is ridden time, at the last reading (.${kind})`, () => {
      const n = ownNumbers(read[kind](5).streams!, ctx);
      expect([n.powerZoneSeconds, n.hrZoneSeconds]).toEqual([[244], [244]]);
    });
  }
  it('is left out of the moving time, and the time from start to finish stays as recorded', () => {
    const g = rideFromParsed(read.gpx(600)), t = rideFromParsed(read.tcx(600));
    expect([g.seconds, g.movingSeconds, g.elapsedSeconds]).toEqual([239, 239, 838]);
    expect([t.seconds, t.movingSeconds, t.elapsedSeconds]).toEqual([240, 240, 838]);
    // Five seconds is riding, and a file with no stop gives what it always did.
    for (const gap of [1, 5]) { const r = rideFromParsed(read.gpx(gap)); expect([r.seconds, r.movingSeconds]).toEqual([238 + gap, undefined]); expect(read.gpx(gap).movingBefore).toBeUndefined(); }
  });
});

describe('a .tcx file\'s lap times', () => {
  it('are the timer\'s, and stand, wherever they leave the stops out', () => {
    for (const gap of [1, 6, 600]) { const p = read.tcx(gap); expect(p.movingS).toBe(240); expect(p.movingBefore).toBeUndefined(); }
    // Recorded only now and then, with the timer running throughout: the points alone would say far less.
    const now = Array.from({ length: 400 }, (_, i) => i * 9);
    expect(movingFromLaps(3591, 3591, now)).toBe(3591);
    expect(movingFromLaps(3591, 3591 + 1200, [...now, ...now.map((t) => t + 4791)].slice(0, 401))).toBe(3591);
  });
  it('have the stops taken off where they plainly hold them', () => {
    const p = fromTcx(tcx(600, 838))!;
    expect(p.movingS).toBe(239); expect(p.movingBefore).toEqual({ s: 838 }); expect(p.elapsedS).toBe(838);
  });
  it('give way to the points where they are missing, or add up to more than the whole time', () => {
    const t = Array.from({ length: 600 }, (_, i) => i);
    expect(movingFromLaps(0, 599, t)).toBe(599);
    expect(movingFromLaps(9000, 599, t)).toBe(599);
  });
});

describe('a file with a point only now and then', () => {
  it('does not have its riding taken for stops; a real stop still is one', () => {
    const t = Array.from({ length: 720 }, (_, i) => i * 10);                   // two hours, a point every ten seconds
    expect(stoppedIn(t).stopped).toBe(0); expect(riddenIn(t)).toBe(7190);
    const stop = t.map((x) => (x > 3600 ? x + 1200 : x));
    expect(riddenIn(stop)).toBe(7190 + 1200 - 1209);
    const two = Array.from({ length: 60 }, (_, i) => i * 120);                 // every two minutes
    expect(riddenIn(two)).toBe(59 * 120);
  });
  it('is told apart from a ride recorded every second with many short stops', () => {
    let at = 0; const t: number[] = [];
    for (let i = 0; i < 7200; i++) { t.push(at); at += i % 240 === 239 ? 31 : 1; }   // a 30-second light every four minutes
    expect(riddenIn(t)).toBe(7199);
  });
});

describe('a .fit file', () => {
  const time = [...Array.from({ length: 120 }, (_, i) => i), ...Array.from({ length: 120 }, (_, i) => 719 + i)], said = { startUnix: Date.parse(at(0)) / 1000, sport: 2, elapsedS: 838 };
  it('with the timer\'s own total keeps it; without one, its stops are left out', () => {
    const own = fitParsed({ id: '', time }, { ...said, timerS: 500 } as never)!;
    expect([own.movingS, own.elapsedS, own.movingBefore]).toEqual([500, 838, undefined]);
    expect(fitParsed({ id: '', time }, said as never)).toMatchObject({ movingS: 239, elapsedS: 838, movingBefore: {} });
    expect(fitParsed({ id: '', time, pauses: [[119, 719]] }, said as never)!.movingS).toBe(238);
  });
});

describe('heart rate follows the same stops as power (23 Dec 2026)', () => {
  // Two hours of riding at 200 W and 150 bpm, with a 30-minute stop at 90 bpm in the middle that the device records through.
  const n = 9000, stop: [number, number] = [3599, 5400], still = (i: number) => i > stop[0] && i < stop[1];
  const time = Array.from({ length: n }, (_, i) => i), heartrate = time.map((i) => (still(i) ? 90 : 150)), watts = time.map((i) => (still(i) ? 0 : 200));
  const hz = (s: Parameters<typeof ownNumbers>[0], sport: OwnContext['sport'] = 'ride') => ownNumbers(s, { ...ctx, sport, powerZones: POWER_ZONES, hrZones: HR_ZONES });
  it('average heart rate, Watts per heartbeat and time in zones leave a recorded stop out', () => {
    const o = hz({ time, watts, heartrate, pauses: [stop] });
    expect([o.averageHr, o.averagePower, o.efficiencyFactor]).toEqual([150, 200, 1.33]);      // it was 138 bpm, and 1.45
    expect(o.hrZoneSeconds).toEqual([0, 0, 7200, 0, 0, 0, 0]);                                   // the stop's 30 minutes were in zone 1
    expect(o.maxHr).toBe(150);
  });
  it('the same with heart rate alone: a ride, a run and a walk', () => {
    for (const sport of ['ride', 'run', 'walk'] as const) expect(hz({ time, heartrate, pauses: [stop] }, sport), sport).toMatchObject({ averageHr: 150, hrZoneSeconds: [0, 0, 7200, 0, 0, 0, 0] });
  });
  it('no stop is made up: where the file shows none, a low heart rate and power at zero are riding', () => {
    for (const pauses of [undefined, []]) {
      expect(hz({ time, watts, heartrate, pauses }).averageHr).toBe(138);
      expect(hz({ time, heartrate, pauses }, 'walk').averageHr).toBe(138);
    }
  });
  it('the highest heart rate is still read over the whole recording: it often comes just after stopping', () => {
    expect(hz({ time, watts, heartrate: heartrate.map((h, i) => (i >= 3600 && i < 3606 ? 158 : h)), pauses: [stop] })).toMatchObject({ averageHr: 150, maxHr: 158 });
  });
  it('the coach\'s reading of the activity says the same', () => {
    const profile = { name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 } as Profile;
    const r = { id: 'a', date: '2026-12-01', startTime: '2026-12-01T09:00:00', name: 'Ride', type: 'Ride', sport: 'ride', seconds: 7200 } as Ride;
    const read = readActivity(r, { time, watts, heartrate, pauses: [stop] }, { profile });
    expect(read.averageHr).toBe(150); expect(read.hrZones).toEqual([0, 0, 7200, 0, 0, 0, 0]);
    // A reading made before is made again once the activity's own figure is put right.
    expect(readAgrees({ ...read, averageHr: 138 }, { ...r, averageHr: 150 })).toBe(false); expect(readAgrees(read, { ...r, averageHr: 150 })).toBe(true);
  });
});
