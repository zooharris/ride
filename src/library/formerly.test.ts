import { describe, expect, it } from 'vitest';
import { LIBRARY, libraryById } from './workouts';
import { namesOf } from './formerly';
import { pairRecordings } from '../sync/syncService';
import type { PlannedWorkout, Ride } from '../engine/types';

/** Rides that were given another name on 24 Dec 2026: the ids are what they were, and what was sent under the old name still counts. */
const RENAMED: Array<[id: string, now: string, was: string]> = [
  ['b1-z2-long-210', 'James River', 'James'], ['b2-dur-thr', 'Dan River', 'Dan'], ['b2-dur-finish', 'Elizabeth River', 'Elizabeth'], ['b3-tempo-2x18', 'Jackson River', 'Jackson'],
  ['b2-tempo-3x20', 'Hughes River', 'Hughes'], ['b2-tempo-2x45', 'Tye River', 'Tye'], ['b2-z2-climbs-80', 'Hardware River', 'Hardware'], ['b2-z2-standing-80', 'Piney River', 'Piney'],
  ['b2-z2-tempo-finish-75', 'Mechums River', 'Mechums'], ['b1-ss-long-4x15', 'Clinch River', 'Clinch'], ['b2-ss-hr-1x40', 'Whiteoak Canyon', 'Lake Anna'],
];
describe('a ride with a new name', () => {
  it('keeps its id, and no ride has the old name', () => {
    for (const [id, now, was] of RENAMED) { expect(libraryById(id)!.name).toBe(now); expect(namesOf(libraryById(id)!)).toEqual([now, was]); expect(LIBRARY.some((w) => w.name === was), was).toBe(false); }
    expect(new Set(LIBRARY.map((w) => w.name.toLowerCase())).size).toBe(LIBRARY.length);
    expect(namesOf(libraryById('trail-long-90')!)).toEqual(['Goose Creek']);
  });
  it('a recording under the old name, or the new, alone or with its description, completes the session and not the other ride of that day', () => {
    for (const [id, now, was] of RENAMED) {
      const w = libraryById(id)!, seconds = w.tags!.minutes * 60;
      const plan = (pid: string, workoutId: string) => ({ id: pid, date: '2026-12-28', workoutId, basis: 'power', status: 'sent' }) as PlannedWorkout;
      for (const name of [was, now, `${was} · ${w.subtitle}`, `${was} · ${w.subtitle}`.slice(0, 32)]) {
        const ride = { id: 'r', name, type: 'Ride', sport: 'ride', date: '2026-12-28', startTime: '2026-12-28T08:00:00', seconds } as Ride;
        // The other ride planned that day comes first and is as long: only the name can tell them apart.
        const planned = [plan('other', 'x'), plan('this', id)], of = (x: string) => (x === 'x' ? { ...libraryById('trail-long-90')!, id: 'x', name: 'Mine', blocks: w.blocks, source: 'mine' as const } : libraryById(x));
        expect(pairRecordings(planned, [ride], of).get('this')?.id, `${name} for ${now}`).toBe('r');
      }
    }
  });
  it('Fort Hunt was Reston and is a new ride: the length says which of the two a recording is, in either order', () => {
    const plan = (pid: string, workoutId: string) => ({ id: pid, date: '2026-12-28', workoutId, basis: 'power', status: 'sent' }) as PlannedWorkout, fort = LIBRARY.find((w) => w.name === 'Fort Hunt')!.id;
    const rec = (minutes: number) => ({ id: 'r', name: 'Fort Hunt', type: 'Ride', sport: 'ride', date: '2026-12-28', startTime: '2026-12-28T08:00:00', seconds: minutes * 60 }) as Ride;
    for (const day of [[plan('new', fort), plan('old', 'lib-spin-30')], [plan('old', 'lib-spin-30'), plan('new', fort)]]) {
      expect([...pairRecordings(day, [rec(30)], libraryById)].map(([p]) => p)).toEqual(['old']);
      expect([...pairRecordings(day, [rec(20)], libraryById)].map(([p]) => p)).toEqual(['new']);
    }
    expect([...pairRecordings([plan('new', fort)], [rec(30)], libraryById)].map(([p]) => p)).toEqual(['new']);
  });
});
