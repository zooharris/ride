import { describe, expect, it } from 'vitest';
import type { Profile, Workout } from './cycling/engine/types';
import { LIBRARY, libraryById } from './cycling/library/workouts';
import { workoutStats } from './cycling/engine/workout';
import { kindOf, middleOf, widthOf } from './cycling/engine/ranges';
import { roadRide, roadSteps } from './engine/road';
import { WorkoutRun } from './engine/workoutRun';
import { stepEntries } from './ui/stepList';

const rider = (ftp: number): Profile => ({ name: 'Rider', ftp, lthr: 160, maxHr: 178, restingHr: 50, weightKg: 80, units: 'imperial' } as Profile);
const rides = LIBRARY.filter((w) => w.kind === 'ride' && !w.trainerOnly);

describe('Cockpit always rides the road version (23 Dec 2026)', () => {
  it('every target is a range of the road\'s width, at least 20 watts, "up to", or all out', () => {
    for (const w of rides) for (const ftp of [130, 250, 400]) {
      const run = new WorkoutRun(w, rider(ftp), 'power');
      expect(run.workout.shown?.where).toBe('outdoor');
      for (const s of run.timeline) {
        const { text, low, high } = run.band(s);
        if (s.step.allOut) { expect(text).toBe('All out'); continue; }
        // The effort a fitness test measures is held to no number (24 Dec).
        if (s.step.letGo) { expect([w.family, text, low, high]).toEqual(['test', 'Your best even effort', 0, 0]); continue; }
        expect(text, `${w.name} ${s.name}`).toMatch(/^(\d+–\d+|up to \d+) W$/);
        if (s.noFloor) continue;
        expect(high - low, `${w.name} ${s.name}`).toBeGreaterThanOrEqual(20);
        expect(s.high - s.low, `${w.name} ${s.name}`).toBeGreaterThanOrEqual(widthOf(kindOf(middleOf(s.step)), s.seconds, 'outdoor') - 0.0015);
      }
    }
  });
  it('by heart rate every target is a range of beats too', () => {
    for (const w of rides.filter((x) => x.bases.includes('hr'))) { const run = new WorkoutRun(w, rider(250), 'hr'); for (const s of run.timeline) if (!s.step.allOut && !s.step.letGo) expect(run.band(s).text, `${w.name} ${s.name}`).toMatch(s.step.noBpm ? /^zone \d, by feel$/ : /^(\d+–\d+|up to \d+) bpm$/); }
  });
  it('the steps ridden, the steps listed and the picture are the same steps', () => {
    for (const w of rides) {
      const run = new WorkoutRun(w, rider(250), 'power'), steps = roadSteps(w, rider(250));
      expect(steps.map((s) => [s.seconds, s.low, s.high])).toEqual(run.timeline.map((s) => [s.seconds, s.low, s.high]));
      const listed = stepEntries(run.workout, run.timeline).reduce((n, e) => n + (e.kind === 'step' ? 1 : e.size * e.times), 0);
      expect(listed, w.name).toBe(run.timeline.length);
    }
  });
  it('a workout is as long, and its load the same to within 2 (5 for a road version written by hand), and what is kept is the workout as it came', () => {
    for (const w of rides) {
      const r = roadRide(w, rider(250));
      expect(roadSteps(w, rider(250)).reduce((a, s) => a + s.seconds, 0), w.name).toBe(workoutStats(w.blocks).seconds);
      expect(Math.abs(workoutStats(r.blocks).tss - workoutStats(w.blocks).tss), w.name).toBeLessThanOrEqual(w.road ? 5 : 2);   // a road version written by hand may ask a little less: Grand Caverns rolls up to its sprints easily
    }
    // Made easier, a range is still at least 20 watts wide.
    const easier = new WorkoutRun(libraryById('lib-ss-3x15')!, rider(150), 'power', 0.9);
    for (const s of easier.timeline) { const b = easier.band(s); if (!s.noFloor) expect(b.high - b.low, s.name).toBeGreaterThanOrEqual(20); }
    const w = libraryById('lib-ss-3x15')!, before = JSON.stringify(w);
    roadRide(w, rider(250));
    expect(JSON.stringify(w)).toBe(before);
  });
  it('a workout with single numbers, from a file or the rider\'s own, is shown as ranges and not changed', () => {
    const mine: Workout = { id: 'm', name: 'Mine', kind: 'ride', family: 'threshold', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', source: 'mine', blocks: [{ kind: 'step', seconds: 600, intensity: 0.5 }, { kind: 'step', seconds: 600, intensity: 1 }] };
    const run = new WorkoutRun(mine, rider(250), 'power');
    expect(run.timeline.map((s) => run.band(s).text)).toEqual(['up to 137 W', '238–263 W']);
    expect(mine.blocks[1]).toEqual({ kind: 'step', seconds: 600, intensity: 1 });
  });
});
