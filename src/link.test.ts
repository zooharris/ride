import { describe, expect, it } from 'vitest';
import { MemoryFolder } from './cycling/data/folder/store';
import type { Profile } from './cycling/engine/types';
import { LIBRARY } from './cycling/library/workouts';
import { WorkoutRun, standingOf } from './engine/workoutRun';
import { leaveCheck, numbersFrom, readShared } from './link';

const profile = (over: Partial<Profile>): Profile => ({ name: 'Rider', ftp: 232, lthr: 160, maxHr: 178, restingHr: 50, weightKg: 80, units: 'imperial', ...over } as Profile);
import { buildTimeline } from './cycling/player/timeline';
const ride = LIBRARY.find((w) => w.kind === 'ride' && !w.test && buildTimeline(w, { ftp: 232, lthr: 160, maxHr: 178 } as Profile).length >= 4)!;
function folder() {
  const f = new MemoryFolder();
  f.files.set('antogo-folder.json', JSON.stringify({ app: 'Antogo', layout: 1 }));
  // The Mac changed the FTP last; the iPad changed the weight last and is the newer file.
  f.files.set('devices/Mac-aaaa.json', JSON.stringify({ device: 'Mac-aaaa', exportedAt: '2026-12-02T10:00:00Z', profile: profile({ ftp: 232, weightKg: 82, changed: { ftp: '2026-12-01T00:00:00Z', weightKg: '2026-11-01T00:00:00Z' } }), workouts: [], tombstones: [{ id: 'planned:p3', at: '2026-12-02T09:00:00Z' }],
    planned: [{ id: 'p1', date: '2026-12-03', workoutId: ride.id, basis: 'power', status: 'planned', updatedAt: '2026-12-01T00:00:00Z' }, { id: 'p0', date: '2026-11-20', workoutId: ride.id, basis: 'power', status: 'completed', updatedAt: '2026-11-20T00:00:00Z' }] }));
  f.files.set('devices/iPad-bbbb.json', JSON.stringify({ device: 'iPad-bbbb', deviceName: "Todd's iPad", exportedAt: '2026-12-02T12:00:00Z', profile: profile({ ftp: 210, weightKg: 80, changed: { ftp: '2026-10-01T00:00:00Z', weightKg: '2026-12-02T00:00:00Z' } }), workouts: [], tombstones: [],
    planned: [{ id: 'p1', date: '2026-12-04', workoutId: ride.id, basis: 'hr', status: 'planned', updatedAt: '2026-12-02T00:00:00Z' }, { id: 'p3', date: '2026-12-05', workoutId: ride.id, basis: 'power', status: 'planned', updatedAt: '2026-12-01T00:00:00Z' }, { id: 'p4', date: '2026-12-06', workoutId: 'no-such-workout', basis: 'power', status: 'planned', updatedAt: '2026-12-01T00:00:00Z' }] }));
  return f;
}

describe('reading the Antogo folder', () => {
  it('takes each number from the device that changed it last, not the newest file whole', async () => {
    const s = await readShared(folder(), '2026-12-02');
    expect(s.profile?.ftp).toBe(232);
    expect(s.profile?.weightKg).toBe(80);
    expect(s.devices.sort()).toEqual(['Mac-aaaa', "Todd's iPad"]);
  });
  it('lists coming bike rides: the later change wins, a deleted one is gone, the past and the unfindable are left out', async () => {
    const s = await readShared(folder(), '2026-12-02');
    expect(s.coming.map((c) => [c.id, c.date, c.basis])).toEqual([['p1', '2026-12-04', 'hr']]);
    expect(s.coming[0].workout.name).toBe(ride.name);
  });
  it('waits for a file that has not arrived, and refuses a folder it does not understand', async () => {
    const f = folder();
    f.arriving.add('devices/Mac-aaaa.json');
    expect((await readShared(f, '2026-12-02')).arriving).toEqual(['Mac-aaaa.json']);
    f.files.set('antogo-folder.json', JSON.stringify({ layout: 2 }));
    await expect(readShared(f)).rejects.toThrow(/Update Antogo Ride/);
    await expect(readShared(new MemoryFolder())).rejects.toThrow(/not the folder Antogo Cycling uses/);
  });
  it('turns the profile into Ride\'s numbers and zone tops, leaving out a number the rider did not know', () => {
    const n = numbersFrom(profile({}));
    expect(n).toMatchObject({ ftp: 232, maxHr: 178, weightKg: 80, units: 'imperial' });
    expect(n.powerTops).toHaveLength(6);
    expect(n.hrTops!.length).toBeGreaterThanOrEqual(4);
    expect(n.powerTops![0]).toBeLessThan(n.powerTops![5]);
    const u = numbersFrom(profile({ unsure: { ftp: {} }, distUnits: 'km' }));
    expect(u.ftp).toBeUndefined();
    expect(u.powerTops).toBeUndefined();
    expect(u.units).toBe('metric');
  });
  it('leaves the folder check\'s file, named for Ride', async () => {
    const f = folder();
    expect(await leaveCheck(f, 'Ride-x7k2')).toBe(true);
    expect(f.files.get('checks/Ride-x7k2.txt')).toMatch(/^Antogo folder check, Ride-x7k2, /);
  });
});

describe('a workout on the road', () => {
  it('follows the steps on riding time, with Cycling\'s targets', () => {
    const run = new WorkoutRun(ride, profile({}), 'power');
    const first = run.at(0, 0)!;
    expect(first.step.index).toBe(0);
    expect(first.left).toBe(first.step.seconds);
    expect(first.next?.step.index).toBe(1);
    expect(run.at(run.total + 5)!.done).toBe(true);
    const mid = run.at(first.step.seconds + 10, first.next!.band.mid)!;
    expect(mid.step.index).toBe(1);
    expect(mid.into).toBe(10);
    expect(mid.against).toBe('in');
    expect(run.at(first.step.seconds + 10, 5)!.against === 'under' || mid.band.low === 0).toBe(true);
  });
  it('skips a step, begins one again, and is made easier or harder within ten per cent', () => {
    const run = new WorkoutRun(ride, profile({}), 'power');
    run.skip(20);
    expect(run.at(20)!.step.index).toBe(1);
    expect(run.at(20)!.into).toBe(0);
    run.again(50);
    expect(run.at(50)!.into).toBe(0);
    expect(run.at(50)!.step.index).toBe(1);
    const work = run.timeline.find((s) => s.work) ?? run.timeline[1];
    const plain = run.at(work.start - 20 + 0 * 1)!; void plain;
    const before = new WorkoutRun(ride, profile({}), 'power'), b0 = before.at(work.start + 1)!.band.mid;
    for (let i = 0; i < 15; i++) before.nudge(1);
    expect(before.scale).toBe(1.1);
    expect(before.at(work.start + 1)!.band.mid).toBeGreaterThanOrEqual(Math.floor(b0 * 1.09));
    for (let i = 0; i < 30; i++) before.nudge(-1);
    expect(before.scale).toBe(0.9);
  });
  it('is green, yellow or red against the target', () => {
    const band = { low: 204, high: 216, mid: 210, text: '' };
    expect(standingOf(210, band)).toBe('on');
    expect(standingOf(205, band)).toBe('edge');
    expect(standingOf(215.5, band)).toBe('edge');
    expect(standingOf(203, band)).toBe('off');
    expect(standingOf(230, band)).toBe('off');
    // "Up to" targets have no bottom edge to be near.
    expect(standingOf(40, { low: 0, high: 150, mid: 75, text: '' })).toBe('on');
  });
  it('holds a step with its clock stopped, and starts it on a tap or when the target is held for three seconds', () => {
    const run = new WorkoutRun(ride, profile({}), 'power');
    const first = run.timeline[0], second = run.timeline[1];
    run.hold(first.seconds - 10);
    expect(run.at(first.seconds + 500)!.left).toBe(10);
    expect(run.at(first.seconds + 500)!.held).toBe(true);
    run.release(first.seconds + 500);
    expect(run.at(first.seconds + 505)!.left).toBe(5);
    // Steps that wait: the next step is held at its start, then begins once its target is held.
    const wait = new WorkoutRun(ride, profile({}), 'power');
    wait.start = 'every';
    wait.tick(first.seconds - 1, 100); wait.tick(first.seconds + 1, 100);
    const held = wait.at(first.seconds + 60)!;
    expect(held.held).toBe(true);
    expect(held.step.index).toBe(1);
    expect(held.into).toBe(0);
    const need = wait.band(second).low || 1;
    for (let t = 61; t <= 66; t++) wait.tick(first.seconds + t, need + 1);
    expect(wait.at(first.seconds + 66)!.held).toBe(false);
    expect(wait.at(first.seconds + 66)!.into).toBeLessThan(4);
  });
  it('keeps each step\'s average and its share of time on target', () => {
    const run = new WorkoutRun(ride, profile({}), 'power');
    const b = run.band(run.timeline[0]);
    for (let t = 0; t <= 20; t++) run.tick(t, t <= 10 ? b.mid : b.high + 50);
    const r = run.results()[0];
    expect(r.secs).toBe(20);
    expect(r.onTarget).toBeCloseTo(0.5, 1);
    expect(r.average!).toBeGreaterThan(b.mid);
    expect(run.at(20)!.average!).toBeCloseTo(r.average!, 5);
  });
});