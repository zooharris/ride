import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { WATCH, urgent, watchFrame, type FrameInput } from './frame';
import type { Live } from '../engine/recorder';
import type { WorkoutNow } from '../engine/workoutRun';

const live = (p: Partial<Live> = {}): Live => ({ state: 'recording', moving: true, dist: 29934, lapDist: 0, movSecs: 4360, elapsed: 4400, lapSecs: 0, lapN: 1, asc: 0, desc: 0, ...p });
const input = (p: Partial<FrameInput> = {}): FrameInput => ({ now: 1000, seq: 1, live: live(), practice: false, imperial: true, offRoute: false, vehicles: [], ...p });

describe('the frame the watch is sent', () => {
  it('carries the ride time, distance and the key numbers, rounded', () => {
    const f = watchFrame(input({ live: live({ p3: 218.4, power: 230, hr: 141.6, spd: 8.234, cad: 88.7 }) }));
    expect(f).toMatchObject({ v: WATCH.version, st: 'recording', pr: false, im: true, rt: 4360, el: 4400, d: 29934, pw: 218, hr: 142, sp: 8.2, cad: 89, lap: 1 });
  });

  it('says when it is a practice ride, so the watch shows it as one', () => {
    expect(watchFrame(input({ practice: true })).pr).toBe(true);
  });

  it('colors the edge by the power zone, else by the heart-rate zone, else not at all', () => {
    expect(watchFrame(input({ live: live({ p3: 200, pZone: 3, hr: 140, hrZone: 2 }) })).z).toEqual({ by: 'power', n: 3, name: 'Tempo', col: '#2EE6A6' });
    expect(watchFrame(input({ live: live({ hr: 140, hrZone: 2 }) })).z).toEqual({ by: 'hr', n: 2, name: 'Endurance', col: '#3B8FFF' });
    expect(watchFrame(input()).z).toBeUndefined();
  });

  it('shows a turn inside the car-behind takeover only when it is close (board 12)', () => {
    const cue = { at: 0, kind: 'right' as const, text: 'Right onto Main St' };
    expect(watchFrame(input({ turn: { cue, inM: 183, road: 'Main St', words: 'Right onto Main St' } })).tn).toEqual({ kind: 'right', inM: 183, road: 'Main St', words: 'Right onto Main St', near: true });
    expect(watchFrame(input({ turn: { cue, inM: WATCH.turnCloseM + 1, words: 'x' } })).tn?.near).toBe(false);
  });

  it('says off route, and nothing about it on route', () => {
    expect(watchFrame(input({ offRoute: true })).off).toBe(true);
    expect('off' in watchFrame(input())).toBe(false);
  });

  it(`lights the car-behind bar as the radar's fuse does: six seconds lights three of eight (board 12)`, () => {
    expect(watchFrame(input({ vehicles: [{ eta: 6 }, { eta: 11 }] })).car).toEqual({ eta: 6, n: 2, lit: 3 });
    expect(watchFrame(input({ vehicles: [{ eta: 0.2 }] })).car?.lit).toBe(1);
    expect(watchFrame(input({ vehicles: [{}] })).car?.lit).toBe(WATCH.carSegments);
    expect(watchFrame(input()).car).toBeUndefined();
  });

  it('carries the workout step: target, time left, how the rider stands, and what comes next', () => {
    const w = { name: 'Sweet spot', step: { name: '2 × 12 min' }, band: { low: 230, high: 250, mid: 240, text: '230–250 W' }, left: 312.4, totalLeft: 1800, standing: 'edge', held: false, done: false, next: { step: { name: 'Easy' }, band: { text: '120–150 W' } } } as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: w, workoutBasis: 'power' })).wk).toEqual({ name: 'Sweet spot', step: '2 × 12 min', low: 230, high: 250, unit: 'W', left: 312, totalLeft: 1800, standing: 'edge', next: 'Easy · 120–150 W', held: false, done: false });
  });

  it(`is sent at once when the ride's state, a car, the route or a lap changes`, () => {
    const a = watchFrame(input());
    expect(urgent(undefined, a)).toBe(true);
    expect(urgent(a, watchFrame(input({ seq: 2 })))).toBe(false);
    expect(urgent(a, watchFrame(input({ live: live({ state: 'paused' }) })))).toBe(true);
    expect(urgent(a, watchFrame(input({ vehicles: [{ eta: 9 }] })))).toBe(true);
    expect(urgent(a, watchFrame(input({ live: live({ lapN: 2 }) })))).toBe(true);
  });
});

describe('the watch app, as written', () => {
  const dir = join(process.cwd(), 'ios/App/Watch');
  const swift = readdirSync(dir).filter((f) => f.endsWith('.swift')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');

  it('waits as long as the phone expects before showing Waiting for iPhone', () => {
    const m = /static let waitMs: Double = (\d+)/.exec(swift);
    expect(Number(m?.[1])).toBe(WATCH.waitMs);
  });

  it('never writes to Apple Health: its workout session is always discarded, never finished or saved', () => {
    expect(swift).toContain('discardWorkout()');
    expect(swift).not.toMatch(/finishWorkout|\.save\(|saveObjects/);
  });

  it('reads the same frame version the phone sends', () => {
    const m = /static let frameVersion = (\d+)/.exec(swift);
    expect(Number(m?.[1])).toBe(WATCH.version);
  });
});
