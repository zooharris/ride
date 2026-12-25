import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { WATCH, readyPick, urgent, watchFrame, watchName, workoutShape, type FrameInput } from './frame';
import { LIBRARY } from '../cycling/library/workouts';
import { roadSteps } from '../engine/road';
import { POWER_ZONE_NAMES, HR_ZONE_NAMES, ZONE_COLOURS } from '../engine/zones';
import { DI2_VOLUME_STEP } from '../sources/di2';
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
    expect(watchFrame(input({ turn: { cue, inM: 183, road: 'Main St', words: 'Right onto Main St' } })).tn).toEqual({ id: 0, kind: 'right', inM: 183, road: 'Main St', words: 'Right onto Main St', near: true });
    expect(watchFrame(input({ turn: { cue, inM: WATCH.turnCloseM + 1, words: 'x' } })).tn?.near).toBe(false);
  });

  it('says off route, and nothing about it on route', () => {
    expect(watchFrame(input({ offRoute: true })).off).toBe(true);
    expect('off' in watchFrame(input())).toBe(false);
  });

  it(`lights the car-behind bar as the radar's fuse does, and counts down to "Now" (14 Dec): eight seconds away shows 6 and lights three of eight`, () => {
    expect(watchFrame(input({ vehicles: [{ eta: 8 }, { eta: 11 }] })).car).toEqual({ eta: 6, n: 2, lit: 3 });
    expect(watchFrame(input({ vehicles: [{ eta: 0.2 }] })).car?.lit).toBe(1);
    expect(watchFrame(input({ vehicles: [{}] })).car?.lit).toBe(WATCH.carSegments);
    expect(watchFrame(input()).car).toBeUndefined();
  });

  it('carries the workout step: target, time left, how the rider stands, and what comes next', () => {
    const w = { name: 'Sweet spot', step: { name: '2 × 12 min', index: 3, seconds: 720 }, band: { low: 230, high: 250, mid: 240, text: '230–250 W' }, left: 312.4, totalLeft: 1800, standing: 'edge', held: false, done: false, next: { step: { name: 'Easy', seconds: 180 }, band: { text: '120–150 W' } } } as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: w, workoutBasis: 'power', workoutSteps: 4 })).wk).toEqual({ i: 3, n: 4, dur: 720, name: 'Sweet spot', step: '2 × 12 min', low: 230, high: 250, unit: 'W', left: 312, totalLeft: 1800, standing: 'edge', next: 'Easy · 3:00', held: false, done: false });
  });

  it('says the cadence a step asks for, and says it of the next step when that is all that changes', () => {
    const s = (cadence: number, name: string) => ({ name, index: 1, seconds: 360, cadence, low: 0.89, high: 0.95, noFloor: false, step: {} });
    const w = { name: 'W', step: s(80, 'Sweet spot, settle'), band: { low: 230, high: 250 }, left: 1, totalLeft: 1, held: false, done: false, next: { step: s(95, 'Sweet spot, quicker legs'), band: {} } } as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: w, workoutBasis: 'power', workoutSteps: 4 })).wk).toMatchObject({ step: '80 rpm · Sweet spot', next: '95 rpm · 6:00' });
  });

  it('tells an all-out step from one ridden by feel: both have no target', () => {
    const w = (allOut: boolean) => ({ name: 'W', step: { name: 'Sprint, all out', index: 1, seconds: 15, step: { allOut } }, band: { low: 0, high: 0 }, left: 1, totalLeft: 1, held: false, done: false }) as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: w(true), workoutBasis: 'power' })).wk).toMatchObject({ low: 0, high: 0, say: 'all out' });
    expect(watchFrame(input({ workout: w(false), workoutBasis: 'power' })).wk?.say).toBe('ride by feel');
    const test = { ...w(false), step: { name: 'Test', index: 1, seconds: 1200, step: { letGo: true } }, band: { low: 0, high: 0, text: 'Your best even effort' } } as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: test, workoutBasis: 'power' })).wk?.say).toBe('best even effort');
    const short = { ...w(false), band: { low: 0, high: 0, text: 'zone 5, by feel' } } as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: short, workoutBasis: 'hr' })).wk?.say).toBe('zone 5, by feel');
    const page = readFileSync(join(process.cwd(), 'ios/App/Watch/Pages.swift'), 'utf8'), model = readFileSync(join(process.cwd(), 'ios/App/Watch/Model.swift'), 'utf8');
    expect(model).toMatch(/struct Workout[\s\S]*?var say: String\?/); expect(page).toMatch(/w\.say \?\? "ride by feel"/);
    // A test's set power is said as one number on the watch too, as on the phone.
    const t = { name: 'Ramp Test', step: { name: 'Step 4', index: 4, seconds: 60, step: { single: true } }, band: { low: 191, high: 211, mid: 201 }, left: 1, totalLeft: 1, held: false, done: false } as unknown as WorkoutNow;
    expect(watchFrame(input({ workout: t, workoutBasis: 'power' })).wk).toMatchObject({ low: 191, high: 211, set: 201 });
    expect(model).toMatch(/struct Workout[\s\S]*?var set: Double\?/); expect(page).toMatch(/if let x = w\.set/);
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

describe(`Ready, the Remote and the phone's own side (boards 1, 4 and 6)`, () => {
  it('carries the profile, what Start would ride, the route left and arrival, lights, zone tables and devices in use', () => {
    const f = watchFrame(input({ live: live({ rtLeft: 19956.4, rtEta: 712 }), profile: 'Road', ready: { wk: { name: 'Sweet spot', mins: 60, shape: [[0.5, 0.6], [0.5, 0.9]] }, rt: { name: 'W&OD', m: 40000 } }, lights: { set: 'Day' }, zones: { pw: [110, 150, 180, 210, 240, 300], hr: [133, 144, 152, 162, 172, 178] }, ids: { hr: 'a' } }));
    expect(f).toMatchObject({ prof: 'Road', rl: 19956, eta: 712, lt: { set: 'Day' }, ids: { hr: 'a' }, rdy: { rt: { name: 'W&OD', m: 40000 } } });
    expect(f.zt?.pw).toHaveLength(6);
    expect(f.nat).toBeUndefined();
    expect(watchFrame(input({ ids: {} })).ids).toBeUndefined();
  });

  it(`draws a workout's shape in at most forty bars, by time and by effort`, () => {
    const steps = Array.from({ length: 100 }, (_, i) => ({ seconds: 60, intensity: i % 2 ? 1 : 0.5 }));
    const shape = workoutShape(steps);
    expect(shape.length).toBeLessThanOrEqual(40);
    expect(shape.reduce((a, b) => a + b[0], 0)).toBeCloseTo(1, 2);
    expect(shape[0][1]).toBe(0.67);
    expect(workoutShape([])).toEqual([]);
  });

  it(`is sent at once when the workout's step changes or another car appears`, () => {
    const w = (i: number) => ({ name: 'W', step: { name: 's', index: i, seconds: 60 }, band: { low: 1, high: 2, mid: 1, text: '' }, left: 1, totalLeft: 1, held: false, done: false }) as unknown as WorkoutNow;
    expect(urgent(watchFrame(input({ workout: w(1) })), watchFrame(input({ workout: w(2) })))).toBe(true);
    expect(urgent(watchFrame(input({ vehicles: [{}] })), watchFrame(input({ vehicles: [{}, {}] })))).toBe(true);
  });
});

describe('Ready shows what Start would ride (item 9)', () => {
  it(`shows the loaded workout; with nothing loaded, today's calendar workout marked not loaded yet; else nothing`, () => {
    expect(readyPick('loaded', 'today')).toEqual({ pick: 'loaded', notLoaded: false });
    expect(readyPick(undefined, 'today')).toEqual({ pick: 'today', notLoaded: true });
    expect(readyPick(undefined, undefined)).toBeUndefined();
    const f = watchFrame(input({ ready: { wk: { name: 'Sweet spot', mins: 65, shape: [], notLoaded: true } } }));
    expect(f.rdy?.wk?.notLoaded).toBe(true);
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

  it(`colors the edge with the same zone names and colors as the phone, when the phone's own side makes the frame`, () => {
    const phoneSide = readFileSync(join(process.cwd(), 'ios/App/App/RideWatch.swift'), 'utf8');
    for (const c of ZONE_COLOURS.dark) expect(phoneSide).toContain(c);
    for (const n of [...POWER_ZONE_NAMES, ...HR_ZONE_NAMES]) expect(phoneSide).toContain(`"${n}"`);
  });

  it('steps the volume from the watch as the Di2 buttons do', () => {
    const phoneSide = readFileSync(join(process.cwd(), 'ios/App/App/RideWatch.swift'), 'utf8');
    expect(Number(/static let volumeStep: Float = ([\d.]+)/.exec(phoneSide)?.[1])).toBe(DI2_VOLUME_STEP);
  });
});

describe('a step’s name on the watch', () => {
  it('fits every Library ride’s steps: a name too long for its line is said up to its comma', () => {
    const names = new Set(LIBRARY.filter((w) => w.kind === 'ride').flatMap((w) => roadSteps(w, { ftp: 255, lthr: 166, maxHr: 185 } as never).map((s) => watchName(s.name))));
    expect([...names].filter((n) => n.length > 24)).toEqual([]);
    expect(watchName('Town-line sprint, all out')).toBe('Town-line sprint');
    expect(watchName('Endurance, lower cadence')).toBe('Endurance, lower cadence');
  });
});
