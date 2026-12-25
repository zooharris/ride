import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { recordText, recordTss } from '../engine/record';
import type { PlannedWorkout, Workout } from '../engine/types';
import { logLoad, withLogs } from './handLog';

/**
 * Third tester, fault 27 (25 Dec 2026): every ride opened on an effort of 3, so one press recorded a rating nobody gave.
 * Nothing is chosen now, and since 26 Dec 2026 (the owner) a session can be marked done with none: none is what is kept,
 * and none is what everything that reads ratings sees.
 */
describe('the effort of a session logged by hand', () => {
  const src = readFileSync('src/ui/SessionLog.tsx', 'utf8');
  it('starts empty, can be taken back, and is not needed for Mark done', () => {
    expect(src).toMatch(/\[rpe, setRpe\] = useState<number \| undefined>\(undefined\)/);
    expect(src).toMatch(/setRpe\(rpe === n \? undefined : n\)/);
    expect(src).not.toMatch(/if \(!rpe\)|rpe \?\?|rpe \|\|/);
    expect(src).toMatch(/disabled=\{busy\}>\{busy \? 'Saving…' : 'Mark done'\}/);
  });

  const legs = { id: 'legs', name: 'Legs', kind: 'strength', minutes: 40, estimatedTss: 26, effort: 6, blocks: [], bases: ['hr'] } as unknown as Workout;
  const done = (rpe?: number) => ({ id: 'p', date: '2026-12-24', workoutId: 'legs', basis: 'hr', status: 'completed', loggedSeconds: 1200, ...(rpe ? { rpe } : {}) }) as PlannedWorkout;
  it('with no rating counts its planned load for the time, and shows no effort anywhere', () => {
    expect(logLoad(legs, done(), 1200, undefined, null).tss).toBe(13);
    expect(logLoad(legs, done(9), 1200, 9, null).tss).toBeGreaterThan(20);
    const { planned, rides } = withLogs([done()], [], () => legs, null);
    expect(rides).toHaveLength(1);
    expect(rides[0].tss).toBe(13);
    expect(rides[0].rpe).toBeUndefined(); expect(planned[0].rpe).toBeUndefined();
    expect(recordText('Legs', { exercises: [] } as never, undefined, 'metric')).not.toMatch(/Effort/);
    expect(recordTss(legs, 1200, undefined)).toBeUndefined();
  });
});
