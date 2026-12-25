import { describe, expect, it } from 'vitest';
import { activityLine, describeSession, durationWords, readText } from './claude';
import type { PlannedWorkout, Ride, Workout } from '../engine/types';

const planned = (over: Partial<PlannedWorkout>): PlannedWorkout => ({ id: 'p', date: '2026-10-19', workoutId: 'w', basis: 'power', status: 'planned', ...over });
const strength: Workout = { id: 'w', name: 'Full body express', kind: 'strength', family: 'recovery', purpose: 'Keeps the strength work ticking over on a short day.', phases: [], bases: ['power', 'hr'], setting: 'any', blocks: [], minutes: 30, effort: 6, estimatedTss: 18, source: 'mine', exercises: [{ name: 'Goblet squat', sets: 3, reps: '8', cue: 'chest up', equipment: ['dumbbells'] }] } as Workout;

describe('the coach sees the whole calendar', () => {
  it('describes a hand-added strength session, with its exercises, as part of the day', () => {
    const line = describeSession({ planned: planned({}), workout: strength });
    expect(line).toMatch(/Full body express \(strength session\)/);
    expect(line).toMatch(/30 min/);
    expect(line).toMatch(/Goblet squat/);
    expect(line).toMatch(/placed on the calendar by the rider/);
    expect(line).toMatch(/not done yet/);
  });
  it('says when a session is already done so the coach does not prescribe it again', () => {
    const line = describeSession({ planned: planned({ status: 'completed', rpe: 7, loggedSeconds: 1500, planId: 'plan' }), workout: strength });
    expect(line).toMatch(/ALREADY DONE/);
    expect(line).toMatch(/felt 7\/10/);
    expect(line).not.toMatch(/placed on the calendar by the rider/);
  });
  it('gives a done session its recorded duration, named, so it cannot be confused with the training load', () => {
    const walk = { ...strength, name: 'Recovery walk', kind: 'walk', minutes: 30, estimatedTss: 12, exercises: undefined, walk: { zoneLow: 0, zoneHigh: 2.5 } } as Workout;
    const rec = { id: 'a', date: '2026-10-19', startTime: '', name: 'Recovery walk', type: 'Walk', sport: 'walk', seconds: 1839, tss: 16, averageHr: 92 } as Ride;
    const line = describeSession({ planned: planned({ status: 'completed', planId: 'plan', activityId: 'a' }), workout: walk, recorded: rec });
    expect(line).toMatch(/planned duration 30 min/);
    expect(line).toMatch(/recorded duration 30 min 39 s/);
    expect(line).toMatch(/recorded load 16\b/);
    expect(activityLine(rec)).toMatch(/duration 30 min 39 s, load 16\b/);
    expect(durationWords(3900)).toBe('1 h 05 min');
  });
});

describe('the daily note is never shown cut off', () => {
  it('a reply stopped at the limit is an error, not half a sentence', () => {
    expect(() => readText({ content: [{ type: 'text', text: 'Nothing is on the calendar today, and with readiness' }], stop_reason: 'max_tokens' })).toThrow(/cut off/);
    expect(readText({ content: [{ type: 'thinking' }, { type: 'text', text: 'A full note.' }], stop_reason: 'end_turn' })).toBe('A full note.');
  });
});

describe('the coach and the metrics that lead (Build 1, Stage 2)', () => {
  const rec = { id: 'a', date: '2026-10-19', startTime: '', type: 'Ride', seconds: 3600, averageHr: 140 };
  it('is told which family leads and both sets of names, and given a ride\'s figures in it', async () => {
    const { inFamily } = await import('../engine/metrics'); const { familyNote } = await import('./claude');
    const r = { ...rec, sport: 'ride', name: 'Hills', normalizedPower: 220, intensityFactor: 0.88, tss: 77, effectivePower: 190, effectiveIntensity: 0.76, effectiveLoad: 58 } as Ride;
    for (const name of ['Effective Power', 'Effective Intensity', 'Effective Load', 'weighted power', 'intensity', 'training load']) for (const f of ['effective', 'conventional'] as const) expect(inFamily(f, familyNote)).toContain(name);
    expect(inFamily('effective', () => activityLine(r))).toContain('load 58, Effective Power 190 W (Effective Intensity 0.76 of the FTP that day)');
    expect(inFamily('conventional', () => activityLine(r))).toContain('load 77, weighted power 220 W (intensity 0.88 of the FTP that day)');
  });
  it('is told the intensity the activity\'s page shows, a share of the FTP of its day, not of today\'s', async () => {
    const { readActivity, readWords } = await import('../engine/reads'); const { inFamily } = await import('../engine/metrics');
    const r = { ...rec, sport: 'ride', name: 'Hills', normalizedPower: 200, effectivePower: 180, averagePower: 170, ftpAtRide: 200, tss: 100 } as Ride;
    const read = readActivity(r, undefined, { profile: { ftp: 250, lthr: 160, maxHr: 185 } as never });
    expect(read).toMatchObject({ intensityFactor: 1, effectiveIntensity: 0.9, ftpOfDay: 200 });
    expect(inFamily('effective', () => readWords(read, { reads: [] }))[0]).toContain('Effective Power 180 W (Effective Intensity 0.90 of FTP)');
  });
  it('is told the power the page shows even where a recording fetched for the reading differs, and the reading is made again when the page\'s figures change', async () => {
    const { readActivity, readAgrees } = await import('../engine/reads');
    const time = Array.from({ length: 1800 }, (_, i) => i), s = { time, watts: time.map((i) => (i % 240 < 60 ? 340 : 160)) }, ctx = { profile: { ftp: 250, lthr: 160, maxHr: 185 } as never };
    const r = { ...rec, sport: 'ride', name: 'Hills', normalizedPower: 238, effectivePower: 223, averagePower: 215, ftpAtRide: 255, tss: 87 } as Ride;
    const read = readActivity(r, s, ctx);
    expect(read).toMatchObject({ normalizedPower: 238, effectivePower: 223, effectiveIntensity: 0.87 }); expect(readAgrees(read, r)).toBe(true);
    for (const o of [{ effectivePower: 225 }, { normalizedPower: 240 }, { ftpAtRide: 240 }]) expect(readAgrees(read, { ...r, ...o })).toBe(false);
    expect(readActivity({ ...r, normalizedPower: undefined, effectivePower: undefined }, s, ctx).effectivePower).toBeGreaterThan(0);
  });
});
