import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/workouts';
import { flattenSteps } from '../engine/workout';
import type { Profile } from '../engine/types';
import { buildTimeline } from './timeline';
import { lthrFromStreams, lthrResult, LTHR_WHY, shapedLikeLthrTest } from './lthrTest';
import { readAsTest, resultKeyFor, testLines } from './tests';
import { scoreRide } from '../engine/compliance';
import { gatherEvidence } from '../engine/thresholdEvidence';

/** The threshold heart-rate test gives its number (24 Dec 2026). A made-up rider who goes by heart rate and has no FTP. */
const test = LIBRARY.find((w) => w.id === 'lib-lthr-30')!;
const rider = { ftp: 0, lthr: 0, maxHr: 0, unsure: { ftp: {}, lthr: {}, maxHr: {} }, basis: 'hr', weightKg: 70 } as unknown as Profile;
const tl = buildTimeline(test, rider);
/** Heart rate of a well-ridden test: 15 minutes easy, thirty hard and rising a little, ten easy. */
const hearts = (o: { effort?: number; hard?: (t: number) => number } = {}): number[] => {
  const out: number[] = [], effort = o.effort ?? 1800;
  let h = 100;
  const go = (n: number, to: (t: number) => number) => { for (let t = 0; t < n; t++) { h += (to(t) - h) / 40; out.push(Math.round(h)); } };
  go(900, () => 122); go(effort, o.hard ?? ((t) => 160 + (t / 1800) * 6)); go(600, () => 118);
  return out;
};
const recOf = (hr: Array<number | undefined>, more: object = {}) => ({ samples: hr.map((x, i) => ({ t: i, p: i, s: i < 900 ? 0 : i < 2700 ? 1 : 2, hr: x })), events: [], ...more }) as never;
const time = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);
const meanOf = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

describe('ridden in the player', () => {
  const hr = hearts(), right = meanOf(hr.slice(1500, 2700));
  it('the average heart rate of the last twenty of the thirty minutes', () => {
    const r = lthrResult(recOf(hr), tl);
    expect(r).toEqual({ kind: 'lthr', lthrEstimate: right });
    expect(right).toBeGreaterThan(160); expect(right).toBeLessThan(167);
    expect(testLines(r)).toEqual([`Threshold heart rate estimate: ${right} bpm (the last 20 minutes of the test)`]);
    expect(resultKeyFor(r, 'a')).toBe('testResult:a');
  });
  it('no FTP is ever taken from it, with power recorded too', () => {
    const rec = recOf(hr) as { samples: Array<{ w?: number }> };
    for (const s of rec.samples) s.w = 250;
    expect(lthrResult(rec as never, tl)).toEqual({ kind: 'lthr', lthrEstimate: right });
  });
  it('on the simulated trainer it is a practice result', () => { expect(lthrResult(recOf(hr, { simulated: true }), tl)).toMatchObject({ simulated: true, lthrEstimate: right }); });
  it('cut short, stopped, heart rate missing or uneven: says why, and gives no number', () => {
    const why = (r: ReturnType<typeof lthrResult>) => { expect(r.lthrEstimate).toBeUndefined(); expect(LTHR_WHY[r.lthrMissing!]).toBeTruthy(); return r.lthrMissing; };
    expect(why(lthrResult(recOf(hr.slice(0, 900 + 28 * 60)), tl))).toBe('short');
    expect(why(lthrResult(recOf(hr.slice(0, 600)), tl))).toBe('short');
    expect(why(lthrResult(recOf(hr.map(() => undefined)), tl))).toBe('no-hr');
    expect(why(lthrResult(recOf(hr.map((x, i) => (i > 1500 && i < 1700 ? undefined : x))), tl))).toBe('gaps');
    expect(why(lthrResult(recOf(hr.map((x, i) => (i > 1500 && i < 1700 ? 0 : x))), tl))).toBe('gaps');   // 0 is no reading
    expect(why(lthrResult(recOf(hearts({ hard: (t) => (t < 1200 ? 168 : 150) })), tl))).toBe('uneven');
    expect(why(lthrResult(recOf(hr, { events: [{ t: 1400, type: 'pause' }, { t: 1500, type: 'resume' }] }), tl))).toBe('stopped');
    expect(lthrResult(recOf(hr.map((x, i) => (i > 1500 && i < 1600 ? undefined : x))), tl).lthrEstimate).toBeGreaterThan(160);
  });
});

describe('ridden on another device', () => {
  const hr = hearts(), right = meanOf(hr.slice(1500, 2700));
  it('with the test’s laps, and without any, the same number to a beat', () => {
    expect(lthrFromStreams({ time: time(hr.length), heartrate: hr, intervals: [{ start: 0, end: 900 }, { start: 900, end: 2700 }, { start: 2700, end: 3300 }] })).toEqual({ kind: 'lthr', fromStreams: true, lthrEstimate: right });
    expect(Math.abs(lthrFromStreams({ time: time(hr.length), heartrate: hr }).lthrEstimate! - right)).toBeLessThanOrEqual(1);
  });
  it('time stopped is left out, whether or not the device recorded through it', () => {
    // A stop of ten minutes in the warm-up; and one of 40 seconds inside the effort.
    const cut = (at: number, len: number) => { const t = [...time(at), ...time(hr.length - at, at + len)]; return { time: t, heartrate: hr }; };
    expect(Math.abs(lthrFromStreams(cut(400, 600)).lthrEstimate! - right)).toBeLessThanOrEqual(1);
    expect(Math.abs(lthrFromStreams({ ...cut(1800, 40), pauses: [[1799, 1840]] }).lthrEstimate! - right)).toBeLessThanOrEqual(1);
    expect(lthrFromStreams({ ...cut(1800, 200), pauses: [[1799, 2000]] }).lthrMissing).toBe('stopped');
  });
  it('cut short, or with no heart rate: no number', () => {
    const short = hearts({ effort: 1200 });
    expect(lthrFromStreams({ time: time(short.length), heartrate: short }).lthrMissing).toBe('short');
    expect(lthrFromStreams({ time: time(3300) }).lthrMissing).toBe('no-hr');
  });
});

describe('what is read as the test', () => {
  const hr = hearts(), o = { testName: test.name, name: 'Morning Ride', heartrate: hr, time: time(hr.length) };
  it('one ridden as it in the player, one with its name, one with its shape', () => {
    expect(readAsTest('lthr', { ...o, heartrate: undefined, rec: { workoutId: test.id, test: { kind: 'lthr' } } })).toBe(true);
    expect(readAsTest('lthr', { ...o, heartrate: undefined, rec: { workoutId: test.id }, recIs: 'lthr' })).toBe(true);
    expect(readAsTest('lthr', { ...o, heartrate: undefined, name: test.name })).toBe(true);
    expect(readAsTest('lthr', { ...o, heartrate: undefined, name: 'LTHR Test, 30 minutes' })).toBe(true); // its name before 24 Dec 2026
    expect(readAsTest('lthr', o)).toBe(true);
  });
  it('never a ride recorded as another session, or one that only shares its day', () => {
    expect(readAsTest('lthr', { ...o, rec: { workoutId: 'lib-tempo-2x12' } })).toBe(false);
    const easy = hr.map(() => 130);
    expect(readAsTest('lthr', { ...o, heartrate: easy })).toBe(false);
    expect(readAsTest('lthr', { ...o, heartrate: undefined })).toBe(false);
  });
  it('no other ride in the Library has its shape, ridden as written', () => {
    const wrong: string[] = [];
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && x.family !== 'test')) {
      let h = 100; const out: number[] = [];
      for (const s of flattenSteps(w.blocks)) for (let t = 0; t < s.seconds; t++) { h += (Math.min(178, 75 + 88 * (s.intensityHigh ? (s.intensity + s.intensityHigh) / 2 : s.intensity)) - h) / 40; out.push(h); }
      if (shapedLikeLthrTest(out, time(out.length))) wrong.push(w.name);
    }
    expect(wrong).toEqual([]);
  });
});

describe('around it', () => {
  it('the ride says what the app does, and never asks for the lap button', () => {
    expect(`${test.purpose} ${JSON.stringify(test.blocks)}`).not.toMatch(/press lap|lap at/i);
    expect(tl.map((s) => s.name)).toEqual(['Warm up', 'Test', 'Cool down']);
  });
  it('a ridden one is done, never short of plan', () => { expect(scoreRide(test, { seconds: 1800, tss: 20 } as never)).toMatchObject({ verdict: 'done' }); });
  it('it is no FTP test: the reminder to test an FTP is as it was, and the coach is told what it measured', () => {
    const e = gatherEvidence({ profile: { ...rider, ftp: 200, unsure: undefined, lthr: 160 }, rides: [], curves: [], tests: [{ date: '2026-12-20', kind: 'lthr', lthrEstimate: 163 }], notes: [], today: '2026-12-24' });
    expect(e.everTested).toBe(false); expect(e.lastTestDate).toBeUndefined(); expect(e.tests).toEqual([]);
    expect(e.lines.join(' ')).toContain('2026-12-20: 163 bpm');
  });
});
