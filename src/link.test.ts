import { describe, expect, it } from 'vitest';
import { MemoryFolder } from './cycling/data/folder/store';
import type { Profile } from './cycling/engine/types';
import { LIBRARY, libraryById } from './cycling/library/workouts';
import { WorkoutRun, standingOf } from './engine/workoutRun';
import { FOLDER_APP, bodyOf, deviceDoc, leaveCheck, newDeviceId, numbersFrom, readShared, retiredIds, takeOff, withLibraryNow, writeOwn } from './link';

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
    await expect(readShared(f)).rejects.toThrow(/Update Antogo Cockpit/);
    await expect(readShared(new MemoryFolder())).rejects.toThrow(/not your Antogo folder/);
  });
  it('turns the profile into Cockpit\'s numbers and zone tops, leaving out a number the rider did not know', () => {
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
  it('shows the workouts sent to Cockpit: the later entry stands, those taken off and those not found are left out', async () => {
    const f = folder(), other = LIBRARY.filter((w) => w.kind === 'ride' && w.blocks.length && w.id !== ride.id)[0];
    const mac = JSON.parse(f.files.get('devices/Mac-aaaa.json')!);
    mac.sent = [{ id: ride.id, at: '2026-12-01T10:00:00Z' }, { id: other.id, at: '2026-12-02T10:00:00Z' }, { id: 'no-such-workout', at: '2026-12-02T11:00:00Z' }];
    f.files.set('devices/Mac-aaaa.json', JSON.stringify(mac));
    // The iPad took the first off the list later.
    const ipad = JSON.parse(f.files.get('devices/iPad-bbbb.json')!);
    ipad.sent = [{ id: ride.id, at: '2026-12-01T12:00:00Z', gone: true }];
    f.files.set('devices/iPad-bbbb.json', JSON.stringify(ipad));
    expect((await readShared(f, '2026-12-02', 'Cockpit-zzzz')).sent.map((x) => x.id)).toEqual([other.id]);
    // Sent again from the Mac, later still: it is back.
    mac.sent[0].at = '2026-12-03T09:00:00Z';
    f.files.set('devices/Mac-aaaa.json', JSON.stringify(mac));
    expect((await readShared(f, '2026-12-02', 'Cockpit-zzzz')).sent.map((x) => x.id)).toEqual([ride.id, other.id]);
    // This phone's own entry counts too.
    const mine = takeOff([], other.id, '2026-12-03T10:00:00Z');
    expect((await readShared(f, '2026-12-02', 'Cockpit-zzzz', mine)).sent.map((x) => x.id)).toEqual([ride.id]);
  });
  it('writes its own device file in the shape every copy of the platform accepts, only when it has changed, and does not read it back', async () => {
    const f = folder(), id = newDeviceId();
    expect(id).toMatch(/^Cockpit-[a-z0-9]{4}$/);
    const mine = { sent: takeOff([], ride.id, '2026-12-03T10:00:00Z'), ridesRemoved: [] };
    const body = await writeOwn(f, id, 'Antogo Cockpit on iPhone', mine);
    const doc = JSON.parse(f.files.get(`devices/${id}.json`)!);
    expect(doc).toMatchObject({ app: FOLDER_APP, schema: 2, device: id, deviceName: 'Antogo Cockpit on iPhone', settings: [], workouts: [], planned: [], tombstones: [], sent: mine.sent, ridesRemoved: [] });
    expect(FOLDER_APP).toBe('Antogo Cycling');
    expect(doc.profile).toBeUndefined();
    expect(await writeOwn(f, id, 'Antogo Cockpit on iPhone', mine, body)).toBeUndefined();
    expect(await writeOwn(f, id, 'My iPhone', mine, body)).toBe(bodyOf(deviceDoc(id, 'My iPhone', mine)));
    // Read by this phone it is passed over; another bike computer's file is read, and adds no devices' numbers.
    const s = await readShared(f, '2026-12-02', id);
    expect(s.devices).not.toContain('My iPhone');
    expect((await readShared(f, '2026-12-02', 'Cockpit-other')).devices).toContain('My iPhone');
    expect(s.profile?.ftp).toBe(232);
  });
  it('leaves the folder check\'s file, named for this phone', async () => {
    const f = folder();
    expect(await leaveCheck(f, 'Ride-x7k2')).toBe(true);
    expect(f.files.get('checks/Ride-x7k2.txt')).toMatch(/^Antogo folder check, Ride-x7k2, /);
  });
});

describe('rides that Antogo has renamed or retired (25 Dec 2026)', () => {
  const withRides = (planned: string[], sent: Array<{ id: string; at: string }> = []) => {
    const f = folder(), mac = JSON.parse(f.files.get('devices/Mac-aaaa.json')!);
    mac.planned = planned.map((workoutId, i) => ({ id: `q${i}`, date: `2026-12-1${i}`, workoutId, basis: 'power', status: 'planned', updatedAt: '2026-12-02T00:00:00Z' }));
    mac.sent = sent;
    f.files.set('devices/Mac-aaaa.json', JSON.stringify(mac));
    return f;
  };
  it('says each ride by the name it has now; the old Fort Hunt is the thirty minutes of Reston', async () => {
    const twenty = LIBRARY.find((w) => w.name === 'Fort Hunt')!;
    const s = await readShared(withRides(['b2-ss-hr-1x40', 'b1-rec-30', twenty.id]), '2026-12-10');
    const minutes = (w: typeof twenty) => Math.round(buildTimeline(w, profile({})).reduce((a, x) => a + x.seconds, 0) / 60);
    expect(s.coming.map((c) => [c.workout.name, minutes(c.workout)]).filter(([, m]) => m === 30 || m === 20)).toEqual([['Reston', 30], ['Fort Hunt', 20]]);
    expect(s.coming[0].workout.name).toBe('Whiteoak Canyon');
    expect(twenty.id).not.toBe('b1-rec-30');
    expect(LIBRARY.some((w) => w.name === 'Lake Anna')).toBe(false);
  });
  it('files Thunder Ridge under threshold and Abingdon under tempo, which is what the suggestion on Home goes by', () => {
    expect(LIBRARY.filter((w) => w.name.startsWith('Thunder Ridge')).map((w) => w.family)).toEqual(['threshold', 'threshold', 'threshold', 'threshold']);
    expect(LIBRARY.find((w) => w.name === 'Abingdon')!.family).toBe('tempo');
  });
  it('lists a ride sent under both its ids once, and takes both off', async () => {
    const f = withRides([], [{ id: 'b1-rec-30', at: '2026-12-01T10:00:00Z' }, { id: 'lib-spin-30', at: '2026-12-02T10:00:00Z' }]);
    expect((await readShared(f, '2026-12-10')).sent.map((x) => [x.id, x.workout.name])).toEqual([['lib-spin-30', 'Reston']]);
    expect(retiredIds('lib-spin-30')).toEqual(['b1-rec-30']);
    expect(retiredIds('b1-rec-30')).toEqual(['lib-spin-30']);
    expect(retiredIds(ride.id)).toEqual([]);
    const off = ['lib-spin-30', ...retiredIds('lib-spin-30')].reduce((a, x) => takeOff(a, x, '2026-12-03T10:00:00Z'), [] as ReturnType<typeof takeOff>);
    expect((await readShared(f, '2026-12-10', undefined, off)).sent).toEqual([]);
  });
  it('shows a kept copy\'s Library rides as they are now, and leaves the rider\'s own alone', async () => {
    const s = await readShared(withRides(['b2-ss-hr-1x40', 'b1-rec-30']), '2026-12-10'), lake = libraryById('b2-ss-hr-1x40')!;
    const kept = { ...s, coming: [{ ...s.coming[0], workout: { ...lake, name: 'Lake Anna' } }, { ...s.coming[1], workout: { ...lake, id: 'b1-rec-30', name: 'Fort Hunt' } }, { ...s.coming[0], workout: { ...lake, source: 'mine' as const, name: 'Lake Anna' } }] };
    expect(withLibraryNow(JSON.parse(JSON.stringify(kept))).coming.map((c) => c.workout.name)).toEqual(['Whiteoak Canyon', 'Reston', 'Lake Anna']);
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