import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/workouts';
import type { Profile } from '../engine/types';
import { holdSeconds, StcRun } from '../engine/stc';
import { chooseMode } from './mode';
import { RideEngine } from './engine';
import { buildTimeline, ergWatts } from './timeline';
import { easyWatts, effortGaveOut, effortWatts, nextShare, practiceLimit, practiceRamp, rampStretches, stcResult, stcView, type StcSetup } from './stcTest';
import type { Recording } from './types';

const profile = { name: 'T', ftp: 240, lthr: 166, maxHr: 186, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as Profile;
const test = LIBRARY.find((w) => w.id === 'lib-stc')!;

/** The made-up rider: a 258 W threshold and 14,300 J above it, whose ramp gave an FTP of 254 W. */
const FTP = 258, STC = 14300;
const ramp = () => { const w: number[] = []; for (let used = 0, i = 0; used < STC; i++) { const x = 140 + 20 * Math.floor(i / 60); used += Math.max(0, x - FTP); w.push(x); } return rampStretches(w); };
const setup = (x: Partial<StcSetup> = {}): StcSetup => ({ rampDate: '2026-12-07', rampFtp: 254, ramp: ramp(), share: 280 / 254, ...x });

interface How { /** Seconds the first and the second effort are held, before the power falls away. */ first: number; second?: number; /** Press Stop as the legs go, or let the power fall and the test notice. */ press?: boolean; pauseInEasy?: number; noise?: number; missing?: number; /** Seconds the trainer takes to bring the power up to an effort. */ rise?: number }
/** Ride the whole test in the player's own engine, second by second. */
function rideIt(s: StcSetup, how: How) {
  const tl = buildTimeline(test, profile, { stc: s });
  const e = new RideEngine({ timeline: tl, ftp: s.rampFtp, basis: 'power', mode: 'erg', autoPause: true, guard: true }, 0);
  let now = 0, paused = false, k = 0;
  const notes: string[] = [], targets = new Map<string, Set<number>>();
  for (let i = 0; i < 3 * 3600 && !e.workoutDone; i++) {
    now += 1000;
    const st = e.step, into = st ? e.position - st.start : 0;
    if (st?.name === 'Easy riding' && how.pauseInEasy && !paused && into === 60) { e.pause(now); now += how.pauseInEasy * 1000; e.resume(now); paused = true; }
    const lasts = st?.name === 'First effort' ? how.first : st?.name === 'Second effort' ? how.second ?? 0 : Infinity;
    if (st?.open && into >= lasts && how.press !== false) { e.endTest(now, 'rider'); }
    const s2 = e.step, spent = s2?.open && e.position - s2.start >= lasts;
    const want = e.ergTarget() ?? 0, on = s2?.open ? e.position - s2.start : Infinity;
    const w = spent ? 140 : how.rise && on < how.rise ? 127 + (want - 127) * (on / how.rise) : want + (how.noise ? how.noise * Math.sin(k++ * 1.7) : 0);
    if (s2) (targets.get(s2.name) ?? targets.set(s2.name, new Set()).get(s2.name)!).add(want);
    const lost = how.missing && s2?.name === 'First effort' && (e.position - s2.start) % how.missing === 0;
    const out = e.tick(now, { watts: lost ? undefined : w, cadence: 88, speedKmh: 30 });
    if (out.note) notes.push(out.note);
  }
  const rec = { samples: e.samples, stc: s, openEnds: e.openEnds } as unknown as Recording;
  return { e, tl, rec, notes, targets, result: stcResult(rec, tl).stc! };
}

describe('the STC test in the player', () => {
  it('is set from the ramp test’s FTP, whatever the rider’s own setting: one wattage twice, and half of it between', () => {
    const tl = buildTimeline(test, profile, { stc: setup({ share: 1.1 }) });
    expect(tl.map((s) => s.name)).toEqual(['Warm up', 'First effort', 'Easy riding', 'Second effort', 'Cool down']);
    expect([1, 2, 3].map((i) => ergWatts(tl[i], 254))).toEqual([279, 127, 279]);
    expect(tl.filter((s) => s.open).map((s) => s.name)).toEqual(['First effort', 'Second effort']);
    expect([effortWatts(setup({ share: 1.1 })), easyWatts(setup())]).toEqual([279, 127]);
  });
  it('ridden through: 280 W for 10:50, exactly 3 minutes easy, then 6:30, gives 258 W, 14.3 kJ and 60%', () => {
    for (const how of [{ first: 650, second: 390 }, { first: 650, second: 390, press: false }, { first: 650, second: 390, noise: 8 }]) {
      const { result: f, tl, targets, notes } = rideIt(setup(), how);
      expect(f.outcome).toBe('ok');
      expect([f.first, f.second]).toEqual([650, 390]);
      expect(Math.abs(f.ftp! - 258)).toBeLessThanOrEqual(1); expect(Math.abs(f.stc! - 14300)).toBeLessThanOrEqual(300);
      expect(Math.abs(f.back! - 0.6)).toBeLessThan(0.015);
      expect([...targets.get('First effort')!]).toEqual([280]); expect([...targets.get('Second effort')!]).toEqual([280]);
      expect(tl.find((s) => s.name === 'Easy riding')!.seconds).toBe(180);
      if (how.press === false) expect(notes.join(' ')).toContain('Three easy minutes');
    }
  });
  it('a trainer that takes up to 20 seconds to bring the power up does not end an effort, and hardly moves the result', () => {
    for (const rise of [2, 3, 5, 8, 12, 20]) for (const press of [true, false]) {
      const { result: f, tl } = rideIt(setup(), { first: 650, second: 390, rise, press });
      expect(tl.map((s) => s.name), `${rise} s`).toEqual(['Warm up', 'First effort', 'Easy riding', 'Second effort', 'Cool down']);
      expect(f.outcome, `${rise} s`).toBe('ok'); expect([f.first, f.second]).toEqual([650, 390]);
      expect(Math.abs(f.ftp! - 258), `${rise} s`).toBeLessThanOrEqual(2); expect(Math.abs(f.back! - 0.6), `${rise} s`).toBeLessThan(0.04);
    }
  });
  it('an effort is judged only once its power has come up; one whose power never does ends after half a minute', () => {
    const warm = Array(9).fill(130);
    expect(effortGaveOut(warm, 280)).toBe(false);
    expect(effortGaveOut([...warm, 270, 281, 279], 280)).toBe(false);
    expect(effortGaveOut([...warm, 280, ...Array(7).fill(150)], 280)).toBe(false);
    expect(effortGaveOut([...warm, 280, ...Array(9).fill(150)], 280)).toBe(true);
    expect(effortGaveOut(Array(29).fill(130), 280)).toBe(false); expect(effortGaveOut(Array(30).fill(130), 280)).toBe(true);
    // A power meter that goes quiet for a few seconds is not legs that have gone.
    expect(effortGaveOut([280, 280, 280, 280, undefined, undefined, undefined, undefined, 280], 280)).toBe(false);
  });
  it('when the legs go, the seconds it took to notice are not counted', () => {
    const { result: f, e } = rideIt(setup(), { first: 650, second: 390, press: false });
    expect(f.first).toBe(650); expect(e.openEnds[0].at - 900).toBeGreaterThan(650);
  });
  it('still riding at 20:00: the test ends there, nothing is worked out, and the next is set higher', () => {
    const { result: f, e, notes, tl } = rideIt(setup(), { first: 5000 });
    expect(f).toMatchObject({ outcome: 'long', first: 1200 }); expect(f.ftp).toBeUndefined();
    expect(tl.map((s) => s.name)).toEqual(['Warm up', 'First effort', 'Cool down']);
    expect(e.openEnds).toEqual([{ at: 2100, to: 'cool' }]); expect(notes[0]).toContain('Twenty minutes');
    expect(nextShare(1.1, f.outcome)).toBe(1.15);
  });
  it('over before 4:00: straight to the cool-down, nothing is worked out, and the next is set lower', () => {
    const { result: f, tl } = rideIt(setup(), { first: 239 });
    expect(f).toMatchObject({ outcome: 'short', first: 239 }); expect(f.ftp).toBeUndefined();
    expect(tl.map((s) => s.name)).toEqual(['Warm up', 'First effort', 'Cool down']);
    expect(nextShare(1.1, f.outcome)).toBe(1.05); expect(nextShare(1.05, 'short')).toBe(1.05); expect(nextShare(1.3, 'long')).toBe(1.3);
  });
  it('a second effort longer than the first, or under 30 seconds: FTP and STC stand, recovery is not measured', () => {
    expect(rideIt(setup(), { first: 650, second: 700 }).result).toMatchObject({ outcome: 'ok', ftp: 258, noBack: 'longer' });
    const brief = rideIt(setup(), { first: 650, second: 25 }).result;
    expect(brief).toMatchObject({ outcome: 'ok', ftp: 258, noBack: 'brief' }); expect(brief.back).toBeUndefined(); expect(brief.fast).toBeUndefined();
  });
  it('a pause in the easy minutes: more than 3 minutes went by, so recovery is not measured', () => {
    expect(rideIt(setup(), { first: 650, second: 390, pauseInEasy: 45 }).result).toMatchObject({ outcome: 'ok', noBack: 'rest' });
  });
  it('pausing in an effort ends it: its clock does not wait', () => {
    const s = setup(), tl = buildTimeline(test, profile, { stc: s });
    const e = new RideEngine({ timeline: tl, ftp: 254, basis: 'power', mode: 'erg', autoPause: true, guard: true }, 0);
    let now = 0;
    while (e.position < 900 + 400) e.tick((now += 1000), { watts: e.ergTarget(), cadence: 88 });
    e.pause(now);
    expect(e.phase).toBe('paused'); expect(e.step?.name).toBe('Easy riding'); expect(e.openEnds).toEqual([{ at: 1300, to: 'next' }]);
  });
  it('too many readings missing: nothing is worked out', () => expect(rideIt(setup(), { first: 650, second: 390, missing: 10 }).result.outcome).toBe('gaps'));
  it('nothing can be skipped, and no length is counted down, while an effort is on', () => {
    const s = setup(), tl = buildTimeline(test, profile, { stc: s });
    const e = new RideEngine({ timeline: tl, ftp: 254, basis: 'power', mode: 'erg', autoPause: true, guard: true }, 0);
    let now = 0; const beeps: string[] = [];
    while (e.position < 900 + 300) { const o = e.tick((now += 1000), { watts: e.ergTarget(), cadence: 88 }); if (e.position > 910 && o.beep) beeps.push(o.beep); }
    const at = e.position; e.skip(now);
    expect(e.position).toBe(at); expect(beeps).toEqual([]);
    // The chart ends at now: no step ahead, and the effort only as long as it has been ridden.
    const v = stcView(tl, e.position);
    expect(v.map((x) => x.name)).toEqual(['Warm up', 'First effort']); expect(v[1].end).toBe(e.position);
  });
  it('a ride recovered after the app closed is laid out as it was ridden', () => {
    const s = setup(), { tl, e } = rideIt(s, { first: 650, second: 390 });
    expect(buildTimeline(test, profile, { stc: s, openEnds: e.openEnds })).toEqual(tl);
  });
  it('what an iPhone keeps the trainer to in the background is the set power, then the cool-down at 20 minutes', () => {
    const tl = buildTimeline(test, profile, { stc: setup() });
    const e = new RideEngine({ timeline: tl, ftp: 254, basis: 'power', mode: 'erg', autoPause: true, guard: true }, 0);
    let now = 0;
    while (e.position < 960) e.tick((now += 1000), { watts: e.ergTarget(), cadence: 88 });
    const ahead = e.foresee(now, 1500);
    expect(ahead.map((x) => x.command)).toEqual([{ erg: 127 }]);
    expect(e.openEnds).toEqual([]); expect(tl[1].seconds).toBe(1200);
  });
  it('a power meter alone, or a heart-rate sensor, cannot run it: it needs a trainer in control', () => {
    const meter = [{ id: 'p', kind: 'power', name: 'Pedals', status: 'connected', values: {} }] as never;
    expect(chooseMode('power', meter, { watts: { value: 100, from: 'p' } } as never, false).mode).not.toBe('erg');
  });
});

describe('practice on the simulated trainer', () => {
  it('the made-up rider’s ramp and what they can do agree, for riders of any size', () => {
    for (const ftp of [120, 200, 258, 350, 420]) {
      const r = practiceRamp(ftp), s = setup({ rampFtp: r.ftp, ramp: r.ramp, share: 1.1, practice: true }), l = practiceLimit(s);
      const first = Math.round(holdSeconds(effortWatts(s), l.ftp, l.joules)!);
      const run = new StcRun(l.ftp, l.fast); run.second(0);
      const f = rideIt(s, { first, second: Math.round(first * 0.58) }).result;
      expect(first, `${ftp} W`).toBeGreaterThan(300); expect(first, `${ftp} W`).toBeLessThan(1100);
      expect(f.outcome, `${ftp} W`).toBe('ok'); expect(Math.abs(f.ftp! - l.ftp), `${ftp} W`).toBeLessThanOrEqual(2); expect(f.practice).toBe(true);
    }
  });
});
