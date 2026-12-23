import { describe, expect, it } from 'vitest';
import { Recorder, avgHr, summarise, toRecord } from './recorder';
import { WorkoutRun } from './workoutRun';
import { encodeFit } from '../export/fit';
import { readFit } from '../files/fitRead';
import { readRideFile } from '../files/rideFile';
import { rideEnd } from '../watch/frame';
import type { Profile, Workout } from '../cycling/engine/types';

/**
 * Average heart rate leaves stopped time out, by Antogo's rule (23 Dec 2026): only the timer's own stops are stopped
 * time. The highest heart rate is still read over every second recorded. A made-up rider.
 */
const cfg = { ftp: 250, maxHr: 190, weightKg: 75, autoPause: true };
const T0 = 1_700_000_000_000;
interface Part { secs: number; hr: number; watts?: number; still?: boolean; lapAfter?: boolean }
/** The parts ridden one after another. Auto-pause judges the still ones, unless the timer is told to run on. */
function rideOf(parts: Part[], c = cfg, manual = false): { r: Recorder; t: number } {
  const r = new Recorder(c);
  let t = T0;
  r.start(t);
  for (const p of parts) {
    if (manual && p.still) r.pause(t);
    for (let i = 0; i < p.secs; i++) {
      r.reading(t, { hr: p.hr, power: p.still ? 0 : p.watts ?? 200, cad: p.still ? 0 : 90, wheelSpd: p.still ? 0 : 8 });
      t += 1000;
    }
    r.advanceTo(t);
    if (manual && p.still) r.resume(t);
    if (p.lapAfter) r.markLap(t);
  }
  return { r, t };
}
const STOP: Part[] = [{ secs: 3600, hr: 150 }, { secs: 1800, hr: 90, still: true }, { secs: 3600, hr: 150 }];

describe('average heart rate leaves stopped time out', () => {
  for (const manual of [false, true]) it(`two hours at 150 with a half-hour stop at 90 averages 150 (${manual ? 'the rider\'s own pause' : 'auto-pause'})`, () => {
    const { r, t } = rideOf(STOP, cfg, manual), l = r.live(t);
    // The recorder takes two seconds to be sure the rider has stopped, and they count for power too.
    expect(l.hrAvg).toBeCloseTo(150, 0);
    expect(l.lapHr).toBeCloseTo(150, 0);
    expect(r.ride.hrN).toBe(r.ride.pwN);
    r.stop(t);
    expect(Math.round(summarise(r).hrAvg!)).toBe(150);
    expect(rideEnd(toRecord(r), { at: t, how: 'saved', imperial: true }).hr).toBe(150);
  });

  it('while still stopped, the average does not fall', () => {
    const { r, t } = rideOf(STOP.slice(0, 2));
    expect(r.live(t).moving).toBe(false);
    expect(Math.round(r.live(t).hrAvg!)).toBe(150);
    expect(r.live(t).hr).toBe(90);
  });

  it('a lap spanning a stop: during the lap, once it is the last lap, and after undoing the next lap', () => {
    const { r, t } = rideOf([{ secs: 600, hr: 120, lapAfter: true }, { secs: 600, hr: 160 }, { secs: 600, hr: 90, still: true }, { secs: 600, hr: 160 }]);
    expect(r.live(t).lapHr).toBeCloseTo(160, 0);
    r.markLap(t);
    expect(r.live(t).lastLapHr).toBeCloseTo(160, 0);
    r.undoLap(t);
    expect(r.live(t).lapHr).toBeCloseTo(160, 0);
  });

  it('the ride file\'s ride and lap fields say the same, and the ride brought back in agrees', () => {
    const { r, t } = rideOf([{ secs: 600, hr: 120, lapAfter: true }, { secs: 600, hr: 160 }, { secs: 600, hr: 90, still: true }, { secs: 600, hr: 160 }]);
    r.stop(t);
    const rec = toRecord(r), bytes = encodeFit(rec), msgs = readFit(bytes);
    expect(msgs.find((m) => m.global === 18)!.fields[16]).toBe(147);
    expect(msgs.filter((m) => m.global === 19).map((m) => m.fields[15])).toEqual([120, 160]);
    const back = readRideFile(bytes, cfg);
    expect(back.summary.hrAvg).toBeCloseTo(rec.summary.hrAvg!, 0);
    expect(avgHr(back.laps[1])).toBeCloseTo(160, 0);
    // The stop's own heart rate is still in the file, second by second.
    expect(msgs.filter((m) => m.global === 20 && m.fields[3] === 90).length).toBeGreaterThan(590);
  });
});

describe('what is not a stop, and the highest heart rate', () => {
  it('a low heart rate and zero power count while the timer runs', () => {
    // Coasting downhill: no power, a falling heart rate, still moving.
    const c = new Recorder(cfg);
    c.start(T0);
    for (let i = 0; i < 1200; i++) c.reading(T0 + i * 1000, i < 600 ? { hr: 150, power: 200, wheelSpd: 8 } : { hr: 90, power: 0, cad: 0, wheelSpd: 12 });
    c.advanceTo(T0 + 1200_000);
    expect(c.live(T0 + 1200_000).hrAvg).toBeCloseTo(120, 0);
    // Standing still with auto-pause off: the timer runs, so it counts.
    const { r, t } = rideOf([{ secs: 600, hr: 150 }, { secs: 600, hr: 90, still: true }], { ...cfg, autoPause: false });
    expect(r.live(t).hrAvg).toBeCloseTo(120, 0);
  });

  it('the highest heart rate is read over the whole recording, a stop included', () => {
    const { r, t } = rideOf([{ secs: 600, hr: 150 }, { secs: 60, hr: 181, still: true }, { secs: 600, hr: 150, lapAfter: true }]);
    expect(r.live(t).hrMax).toBe(181);
    r.stop(t);
    const msgs = readFit(encodeFit(toRecord(r)));
    expect(summarise(r).hrMax).toBe(181);
    expect(msgs.find((m) => m.global === 18)!.fields[17]).toBe(181);
    expect(msgs.find((m) => m.global === 19)!.fields[16]).toBe(181);
  });

  it('a lap stopped throughout has no average, and keeps its highest', () => {
    const { r, t } = rideOf([{ secs: 600, hr: 150 }, { secs: 10, hr: 140, still: true, lapAfter: true }, { secs: 60, hr: 100, still: true }]);
    expect(r.live(t).lapHr).toBeUndefined();
    r.stop(t);
    const lap = readFit(encodeFit(toRecord(r))).filter((m) => m.global === 19)[1];
    expect(lap.fields[15]).toBeUndefined();
    expect(lap.fields[16]).toBe(100);
  });
});

describe('a workout step set by heart rate', () => {
  it('leaves a stop out of the step\'s average', () => {
    const workout = { id: 'w', name: 'Made up', kind: 'ride', family: 'endurance', source: 'mine', bases: ['hr'], phases: ['any'], setting: 'any', purpose: '', blocks: [{ kind: 'step', seconds: 1800, intensity: 0.7 }] } as unknown as Workout;
    const profile = { name: 'T', ftp: 250, lthr: 165, maxHr: 190, restingHr: 55, weightKg: 75, basis: 'hr', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as unknown as Profile;
    const run = new WorkoutRun(workout, profile, 'hr'), r = new Recorder(cfg);
    r.start(T0);
    for (let i = 0; i <= 1200; i++) {
      const t = T0 + i * 1000, still = i >= 300 && i < 900, hr = still ? 90 : 140;
      r.reading(t, { hr, wheelSpd: still ? 0 : 8 });
      // As the hub does, once a second.
      const l = r.live(t);
      run.tick(l.movSecs, l.hr, r.samples);
    }
    expect(run.at(r.live(T0 + 1200_000).movSecs, 140)!.soFar).toBeCloseTo(140, 0);
  });
});
