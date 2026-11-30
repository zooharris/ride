import { describe, expect, it } from 'vitest';
import { proposedWorkout } from './screens/Plan';
import { LIBRARY } from '../library/workouts';
import type { Replan } from '../engine/adapt';
import type { Recommended } from './planService';

const ride = LIBRARY.find((w) => w.kind === 'ride' && LIBRARY.filter((x) => x.kind === 'ride' && x.name === w.name).length === 1)!;
const check = { changes: [], summary: [], review: {} } as unknown as Replan;
const rec = (judged?: Recommended['judged']): Recommended => ({ changes: [], reasons: new Map(), status: 'ready', byCoach: !!judged, judged });

describe('the ride a recommended change would put on the day', () => {
  it('is found by its name when only one ride has that name', () => {
    expect(proposedWorkout({ date: '2026-11-30', kind: 'ride', after: ride.name, note: 'changed' }, check, rec(), [])?.id).toBe(ride.id);
  });
  it('is found in the revised plan on that date', () => {
    const mine = { ...ride, id: 'made-up', name: 'A ride of my own' };
    const withPlan = { ...check, plan: { weeks: [{ sessions: [{ date: '2026-11-30', kind: 'ride', workout: mine }] }] } } as unknown as Replan;
    expect(proposedWorkout({ date: '2026-11-30', kind: 'ride', after: mine.name, note: 'added' }, withPlan, rec(), [])?.id).toBe('made-up');
  });
  it('is not offered for a change that is not one ride, or that cannot be found', () => {
    expect(proposedWorkout({ date: '2026-11-30', kind: 'strength', after: ride.name, note: 'changed' }, check, rec(), [])).toBeUndefined();
    expect(proposedWorkout({ date: '2026-11-30', kind: 'ride', after: 'No such ride anywhere', note: 'changed' }, check, rec(), [])).toBeUndefined();
    expect(proposedWorkout({ date: '2026-11-30', kind: 'ride', before: ride.name, note: 'removed' }, check, rec(), [])).toBeUndefined();
  });
});
