import { describe, expect, it } from 'vitest';
import type { Profile, WorkoutRepeat, WorkoutStep } from '../cycling/engine/types';
import { workoutSeconds } from '../cycling/engine/workout';
import { Recorder, toRecord } from '../engine/recorder';
import { encodeFit } from '../export/fit';
import { ENUM, FILE_ID, FitWriter, MANUFACTURER_DEVELOPMENT, STRING, UINT16, UINT32, fitTime, type MesgDef } from '../export/fitWriter';
import { readRideFile } from './rideFile';
import { OPEN_STEP_SECONDS, readErgMrc, readWorkoutFile, readZwo } from './workoutFiles';

const profile = { name: '', ftp: 250, lthr: 165, maxHr: 185, restingHr: 55, weightKg: 75, basis: 'power', masters: false, units: 'imperial', rideDays: [], hoursPerWeek: 6 } as unknown as Profile;
const enc = (s: string) => new TextEncoder().encode(s);

describe('workout files', () => {
  it('reads a Zwift workout: ramps as ranges, intervals as a set, text as cues', () => {
    const zwo = `<workout_file><name>Tempo ladder</name><description>Up the ladder</description><sportType>bike</sportType><workout>
      <Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/>
      <SteadyState Duration="300" Power="0.85" Cadence="90"><textevent timeoffset="10" message="Settle in"/></SteadyState>
      <IntervalsT Repeat="4" OnDuration="120" OffDuration="60" OnPower="1.05" OffPower="0.5"/>
      <FreeRide Duration="120"/>
      <Cooldown Duration="300" PowerLow="0.7" PowerHigh="0.45"/>
    </workout></workout_file>`;
    const { workout: w, basis } = readZwo(zwo, 'ladder.zwo');
    expect(w.name).toBe('Tempo ladder');
    expect(w.purpose).toBe('Up the ladder');
    expect(basis).toBe('power');
    const [wu, ss, set, free, cd] = w.blocks as [WorkoutStep, WorkoutStep, WorkoutRepeat, WorkoutStep, WorkoutStep];
    expect(wu).toMatchObject({ seconds: 600, intensity: 0.5, intensityHigh: 0.75, label: 'Warm-up' });
    expect(ss).toMatchObject({ seconds: 300, intensity: 0.85, cadence: 90 });
    expect(ss.cues).toEqual([{ at: 10, text: 'Settle in' }]);
    expect(set.kind).toBe('repeat');
    expect(set.times).toBe(4);
    expect(set.steps.map((s) => s.intensity)).toEqual([1.05, 0.5]);
    expect(free.noFloor).toBe(true);
    expect(cd).toMatchObject({ intensity: 0.45, intensityHigh: 0.7 });
    expect(workoutSeconds(w.blocks)).toBe(600 + 300 + 4 * 180 + 120 + 300);
  });

  it('reads an .mrc in per cent and an .erg in watts against the FTP the file names', () => {
    const mrc = `[COURSE HEADER]\nDESCRIPTION = Sweet spot\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n10 75\n10 90\n22 90\n22 55\n27 55\n[END COURSE DATA]`;
    const m = readErgMrc(mrc, 'ss.mrc', 300);
    expect(m.workout.name).toBe('Sweet spot');
    expect((m.workout.blocks as WorkoutStep[]).map((s) => [s.seconds, s.intensity, s.intensityHigh])).toEqual([[600, 0.5, 0.75], [720, 0.9, undefined], [300, 0.55, undefined]]);
    const erg = `[COURSE HEADER]\nFTP = 200\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 100\n5 100\n5 200\n10 200\n[END COURSE DATA]`;
    const e = readErgMrc(erg, 'x.erg', 300);
    expect((e.workout.blocks as WorkoutStep[]).map((s) => s.intensity)).toEqual([0.5, 1]);
    expect(e.notes).toEqual([]);
    // No FTP in the file: the rider's, and said so.
    const bare = readErgMrc(erg.replace('FTP = 200\n', ''), 'x.erg', 250);
    expect((bare.workout.blocks as WorkoutStep[])[1].intensity).toBe(0.8);
    expect(bare.notes.length).toBe(1);
  });

  it('reads a FIT workout with a repeated set, power in per cent of FTP and in watts', () => {
    const WORKOUT: MesgDef = { global: 26, local: 1, fields: [{ num: 4, type: ENUM }, { num: 6, type: UINT16 }, { num: 8, type: STRING(48) }] };
    const STEP: MesgDef = { global: 27, local: 2, fields: [{ num: 254, type: UINT16 }, { num: 0, type: STRING(32) }, { num: 1, type: ENUM }, { num: 2, type: UINT32 }, { num: 3, type: ENUM }, { num: 4, type: UINT32 }, { num: 5, type: UINT32 }, { num: 6, type: UINT32 }, { num: 7, type: ENUM }] };
    const f = new FitWriter();
    f.write(FILE_ID, { 0: 5, 1: MANUFACTURER_DEVELOPMENT, 2: 0, 4: fitTime(Date.now()), 8: 'Test' });
    f.write(WORKOUT, { 4: 2, 6: 5, 8: '4 x 4 threshold' });
    f.write(STEP, { 254: 0, 0: 'Warm-up', 1: 0, 2: 600000, 3: 4, 4: 0, 5: 50, 6: 70, 7: 2 });
    f.write(STEP, { 254: 1, 1: 0, 2: 240000, 3: 4, 4: 0, 5: 1250, 6: 1270, 7: 0 }); // 250–270 W
    f.write(STEP, { 254: 2, 1: 0, 2: 120000, 3: 4, 4: 0, 5: 50, 6: 60, 7: 4 });
    f.write(STEP, { 254: 3, 1: 6, 2: 1, 4: 4 });
    f.write(STEP, { 254: 4, 0: 'Cool-down', 1: 5, 3: 2, 7: 3 });
    const { workout: w, basis, notes } = readWorkoutFile('t.fit', f.finish(), profile);
    expect(w.name).toBe('4 x 4 threshold');
    expect(basis).toBe('power');
    expect(w.blocks.length).toBe(3);
    const set = w.blocks[1] as WorkoutRepeat;
    expect(set.times).toBe(4);
    expect(set.steps[0]).toMatchObject({ seconds: 240, intensity: 1, intensityHigh: 1.08 });
    expect(set.steps[1]).toMatchObject({ seconds: 120, intensity: 0.5, intensityHigh: 0.6, label: 'Recovery' });
    expect(w.blocks[2]).toMatchObject({ seconds: OPEN_STEP_SECONDS, noFloor: true, label: 'Cool-down' });
    expect(notes.length).toBe(1);
  });

  it('folds a pattern that comes round again into a set', () => {
    const mrc = `[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 55\n10 55\n10 115\n13 115\n13 50\n16 50\n16 115\n19 115\n19 50\n22 50\n22 115\n25 115\n25 55\n35 55\n[END COURSE DATA]`;
    const w = readErgMrc(mrc, 'v.mrc', 250).workout;
    // The last effort is followed by the cool-down, not a recovery: two full sets, then the third effort on its own.
    expect(w.blocks.map((b) => (b.kind === 'repeat' ? `${b.times}x${b.steps.length}` : 'step'))).toEqual(['step', '2x2', 'step', 'step']);
  });

  it('refuses what is not a workout, in plain words', () => {
    expect(() => readWorkoutFile('x.txt', enc('hello'), profile)).toThrow(/reads workouts/);
  });
});

describe('ride files', () => {
  it('brings a ride back in from its own FIT file with the same distance, time and power', () => {
    const cfg = { ftp: 250, maxHr: 185, weightKg: 75, autoPause: true };
    const rec = new Recorder(cfg), T0 = 1_800_000_000_000;
    rec.start(T0);
    for (let i = 0; i < 900; i++) {
      const t = T0 + i * 1000;
      if (i === 450) rec.markLap(t);
      rec.reading(t, { power: 200 + (i % 60), hr: 140, cad: 90 });
      rec.fix(t, { lat: 38.9 + i * 7e-5, lon: -77.3, alt: 100 + i * 0.05, acc: 5, vacc: 5, spd: 8 });
    }
    rec.stop(T0 + 900000);
    const orig = toRecord(rec);
    const back = readRideFile(encodeFit(orig), cfg);
    expect(back.from).toBe('file');
    expect(back.start).toBe(orig.start);
    expect(back.summary.movSecs).toBeGreaterThanOrEqual(orig.summary.movSecs - 2);
    expect(back.summary.dist).toBeGreaterThan(orig.summary.dist * 0.97);
    expect(back.summary.dist).toBeLessThan(orig.summary.dist * 1.03);
    expect(back.summary.pAvg!).toBeCloseTo(orig.summary.pAvg!, 0);
    expect(back.laps.length).toBe(2);
    expect(back.samples.lat.some((x) => !Number.isNaN(x))).toBe(true);
  });
});
