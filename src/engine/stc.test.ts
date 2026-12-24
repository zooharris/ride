import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/workouts';
import type { Profile } from './types';
import {
  demandWord, fastShare, holdSeconds, holdTable, holdWords, longestAbove, mergeStc, peakStcUse, RANGE_POWER, RANGE_S, fastSeconds, slowSeconds, comesBack, solve, solveWithRange, stcDemand, stcOf, stcOn, StcRun, USUAL_FAST, withStc, type Stc, type StcEntry, type Stretch,
} from './stc';
import { stcCheck, verifiedInUse } from './stcCheck';
import { ownNumbers } from './ownNumbers';
import { mergeHistories, withEntry, type ThresholdEntry } from './thresholdHistory';
import { ftpStatus, thresholdStatus } from './thresholdStatus';

/** A made-up rider's ramp test ridden to failure: one-minute steps from `first`, until the work above `ftp` spends `stc`. */
export function rampOf(ftp: number, stc: number, first = 140, step = 20): number[] {
  const out: number[] = [];
  for (let used = 0, i = 0; used < stc; i++) { const w = first + step * Math.floor(i / 60); used += Math.max(0, w - ftp); out.push(w); }
  return out;
}
const stretches = (w: number[], n = 30): Stretch[] => Array.from({ length: Math.ceil(w.length / n) }, (_, i) => { const p = w.slice(i * n, (i + 1) * n); return [p.reduce((a, b) => a + b, 0) / p.length, p.length]; });
const run = (...parts: Array<[number, number]>) => parts.flatMap(([w, s]) => Array<number>(s).fill(w));

describe('the STC test’s arithmetic', () => {
  it('a rider with a 258 W threshold and 14,300 J: the ramp and 280 W held for 650 s give both back', () => {
    const s = solveWithRange(stretches(rampOf(258, 14300)), { watts: 280, seconds: 650 })!;
    expect(Math.abs(s.ftp - 258)).toBeLessThan(1);
    expect(Math.abs(s.stc - 14300)).toBeLessThan(300);
    expect(s.ftpLo).toBeLessThanOrEqual(258 * 0.985 + 0.5); expect(s.ftpHi).toBeGreaterThanOrEqual(258 * 1.015 - 0.5);
    expect(s.stcLo).toBeLessThan(14300); expect(s.stcHi).toBeGreaterThan(14300);
  });
  it('gives riders of very different sizes back, from ramps of 10 to 25 W', () => {
    for (const [ftp, stc, watts] of [[150, 8000, 163], [300, 25000, 335], [380, 20000, 410], [180, 6000, 195], [250, 30000, 290]]) for (const step of [10, 20, 25]) {
      const s = solve(stretches(rampOf(ftp, stc, Math.round(ftp * 0.46) + step, step)), { watts, seconds: stc / (watts - ftp) })!;
      expect(Math.abs(s.ftp - ftp), `${ftp} W, ${step} W steps`).toBeLessThan(2);
      expect(Math.abs(s.stc - stc) / stc, `${stc} J, ${step} W steps`).toBeLessThan(0.05);
    }
  });
  it('an effort no longer than the ramp’s own time above threshold has no answer that ten seconds could not undo', () => {
    // 14 kJ at 45 W above threshold is just over five minutes; the ramp was above threshold for almost as long.
    expect(solveWithRange(stretches(rampOf(150, 14000, 89)), { watts: 195, seconds: 311 })).toBeUndefined();
  });
  it('the ranges are never narrower than 1.5% either side', () => {
    const s = solveWithRange(stretches(rampOf(258, 14300, 130, 10)), { watts: 270, seconds: 14300 / 12 })!;
    expect(s.ftpHi - s.ftpLo).toBeGreaterThanOrEqual(258 * 0.03 - 0.5);
  });
  it('the range allows for the power reading differing by 1% between the two days: it holds what either reading gives', () => {
    expect(RANGE_POWER).toBe(0.01); expect(RANGE_S).toBe(10);
    const ramp = stretches(rampOf(258, 14300)), s = solveWithRange(ramp, { watts: 280, seconds: 650 })!;
    expect([Math.round(s.ftpLo), Math.round(s.ftpHi), Math.round(s.stcLo / 100), Math.round(s.stcHi / 100)]).toEqual([248, 266, 113, 186]);
    // The measured figures themselves do not move.
    expect({ ftp: s.ftp, stc: s.stc }).toEqual(solve(ramp, { watts: 280, seconds: 650 }));
    // A rider whose true FTP is 255 W, on a trainer that reads 1% low or high on the second day: 255 is inside the range now.
    const r = stretches(rampOf(255, 15000));
    for (const off of [0.99, 1.01]) { const x = solveWithRange(r, { watts: 285 * off, seconds: 500 })!; expect(x.ftpLo).toBeLessThan(255); expect(x.ftpHi).toBeGreaterThan(255); }
  });
  it('the allowance for the power reading refuses no test that the stopping moments alone would not', () => {
    let given = 0;
    for (const [ftp, stc] of [[150, 8000], [200, 7000], [200, 12000], [250, 30000], [300, 15000], [300, 25000], [380, 20000]]) for (const share of [1.05, 1.1, 1.15]) {
      const ramp = stretches(rampOf(ftp, stc, Math.round(ftp * 0.46) + 20)), watts = Math.round(ftp * share), seconds = stc / (watts - ftp);
      if (seconds < 240 || seconds > 1200) continue;
      const moved = (by: number): Stretch[] => { const o = ramp.map((x): Stretch => [...x]); let t = by; if (t > 0) o[o.length - 1][1] += t; else while (t < 0) { const l = o[o.length - 1], c = Math.min(-t, l[1]); l[1] -= c; t += c; if (l[1] <= 0) o.pop(); } return o; };
      const before = [-10, 0, 10].every((a) => [-10, 0, 10].every((b) => solve(moved(a), { watts, seconds: seconds + b })));
      expect(!!solveWithRange(ramp, { watts, seconds }), `${ftp} W, ${stc} J at ${share}`).toBe(before);
      if (before) given++;
    }
    expect(given).toBeGreaterThan(5);
  });
  it('the fast share brings the measured recovery back, and stays between 0 and 1', () => {
    for (const b of [0.4, 0.5, 0.6, 0.8, 0.95]) for (const [easy, ftp] of [[127, 258], [100, 190], [180, 400]]) expect(comesBack(180, easy, ftp, fastShare(b, easy, ftp)).all).toBeCloseTo(b, 6);
    // Less back than the slow part alone gives, or more than the fast part alone: the nearest the model can come.
    expect(fastShare(0.1, 127, 258)).toBe(0); expect(fastShare(1, 127, 258)).toBe(1);
    expect(comesBack(180, 127, 258, 0).all).toBeCloseTo(0.305, 2);
  });
});

describe('Peak STC use', () => {
  const stc: Stc = { joules: 14300, fast: fastShare(0.6, 127, 258) };
  it('a steady ride below FTP uses none', () => expect(peakStcUse(run([200, 3600]), 258, stc)).toBe(0));
  it('one effort that exactly spends the STC uses all of it', () => expect(peakStcUse(run([150, 900], [280, 650], [130, 600]), 258, stc)).toBeCloseTo(1, 6));
  it('the two time constants are the published ones, and stall at FTP (Chorley and others, 2023)', () => {
    expect(fastSeconds(50)).toBeCloseTo(22.3, 1); expect(slowSeconds(50)).toBeCloseTo(503, 0);
    expect(fastSeconds(15)).toBeCloseTo(36.5, 1); expect(slowSeconds(15)).toBeCloseTo(2728, 0);
    expect(fastSeconds(0)).toBeGreaterThan(10_000); expect(slowSeconds(0)).toBeGreaterThan(10_000);
    expect(USUAL_FAST).toBe(0.36);
  });
  it('recovery follows how far below FTP the riding is: what the test measured at its own power, next to nothing at FTP, more the easier', () => {
    const left = (watts: number | undefined, seconds = 180) => { const r = new StcRun(258, stc); for (const w of run([280, 650])) r.second(w); expect(r.used).toBeCloseTo(14300, 6); for (let i = 0; i < seconds; i++) r.second(watts); return 1 - r.used / 14300; };
    expect(left(127)).toBeCloseTo(0.6, 9);
    for (const [w, s] of [[0, 30], [127, 600], [219, 240]]) expect(left(w, s)).toBeCloseTo(comesBack(s, w, 258, stc.fast).all, 9);
    expect(left(258)).toBeCloseTo(0, 12); expect(left(257)).toBeLessThan(0.05);
    expect(left(0.95 * 258)).toBeLessThan(0.5 * left(0.5 * 258));
    const all = [0, 60, 127, 160, 200, 230, 250, 257, 258].map((w) => left(w));
    for (let i = 1; i < all.length; i++) expect(all[i], `${i}`).toBeLessThan(all[i - 1]);
    expect(left(undefined)).toBe(left(0));
  });
  it('work above FTP is taken from the two parts in proportion to what each holds', () => {
    // A second at 400 W after a rest that has given the fast part more of itself back than the slow one.
    const a = new StcRun(258, stc); for (const w of run([280, 650], [127, 60])) a.second(w);
    const F = 14300 * stc.fast, S = 14300 - F, d = (127 / 258), f = F * (1 - Math.exp(-60 / fastSeconds((1 - d) * 100))), s = S * (1 - Math.exp(-60 / slowSeconds((1 - d) * 100)));
    a.second(400);
    const k = 1 - 142 / (f + s), after = 14300 - f * k - s * k;
    expect(a.used).toBeCloseTo(after, 6);
    for (const _ of run([0, 30])) a.second(0);
    expect(a.used).toBeCloseTo((F - f * k) * Math.exp(-30 / fastSeconds(100)) + (S - s * k) * Math.exp(-30 / slowSeconds(100)), 6);
  });
  it('a ride that goes past empty is followed beyond it, joule for joule, and comes back', () => {
    const r = new StcRun(258, stc); for (const w of run([280, 800])) r.second(w);
    expect(r.used).toBeCloseTo(800 * 22, 6); expect(r.peak).toBe(r.used);
    for (const w of run([100, 60])) r.second(w); const u = r.used; expect(u).toBeLessThan(800 * 22 * 0.7);
    r.second(300); expect(r.used).toBeCloseTo(u + 42, 6);
  });
  it('after 3 minutes easy the rider’s own share has come back', () => {
    const r = new StcRun(258, stc);
    for (const w of run([280, 650], [127, 180])) r.second(w);
    expect(1 - r.used / 14300).toBeCloseTo(0.6, 2);
    // The second effort as they rode it, 390 s, spends what came back: the ride's peak is the whole STC, twice.
    for (const w of run([280, 390])) r.second(w);
    expect(r.used / 14300).toBeCloseTo(1, 2);
  });
  it('time stopped is time at rest, and riding exactly at FTP neither uses nor gives back', () => {
    const use = (mid: Array<number | undefined>) => peakStcUse([...run([300, 170]), ...mid, ...run([300, 170])], 258, stc)!;
    expect(use(Array(180).fill(undefined))).toBeCloseTo(use(run([0, 180])), 6);
    expect(use(run([258, 180]))).toBeCloseTo((2 * 170 * 42) / 14300, 6);
  });
  it('a ride with no power has none, and nothing is worked out without an STC', () => {
    expect(peakStcUse([undefined, undefined], 258, stc)).toBeUndefined();
    const s = { time: run([1, 1]).length ? Array.from({ length: 1200 }, (_, i) => i) : [], watts: run([150, 600], [300, 300], [150, 300]) };
    const ctx = { sport: 'ride' as const, ftp: 258, lthr: 0, powerZones: [], hrZones: [], has: {} };
    expect(ownNumbers(s, ctx).peakStc).toBeUndefined();
    const n = ownNumbers(s, { ...ctx, stc });
    expect(n.peakStc).toBeCloseTo((300 * 42) / 14300, 2); expect(n.stcEffortJ).toBe(300 * 42);
  });
  it('the longest effort above FTP is one unbroken stretch: an easy part ends it, a second’s dip does not', () => {
    expect(longestAbove(run([280, 600], [130, 180], [280, 300]), 258)).toBe(600 * 22);
    expect(longestAbove(run([280, 300], [250, 2], [280, 300]), 258)).toBe(600 * 22 - 16);
  });
});

describe('how long a power can be held', () => {
  it('is STC over the watts above FTP, as the approved page shows it', () => {
    expect(holdTable(258, 14300).map((x) => [x.watts, holdWords(x.seconds)])).toEqual([[270, '19:50'], [280, '10:50'], [300, '5:40'], [330, '3:20']]);
    expect(holdSeconds(250, 258, 14300)).toBeUndefined();
  });
  it('gives four different powers, none held for more than half an hour, whatever the rider', () => {
    for (const ftp of [90, 120, 180, 258, 340, 430]) for (const j of [4000, 9000, 14300, 30000]) {
      const t = holdTable(ftp, j);
      expect(new Set(t.map((x) => x.watts)).size, `${ftp} W, ${j} J`).toBe(4);
      for (const x of t) { expect(x.watts).toBeGreaterThan(ftp); expect(x.seconds).toBeLessThanOrEqual(1800); }
    }
  });
});

describe('STC demand', () => {
  const small: Stc = { joules: 7000, fast: fastShare(0.5, 127, 258) }, large: Stc = { joules: 25000, fast: fastShare(0.65, 127, 258) };
  const word = (name: string, stc: Stc, ftp = 258) => { const w = LIBRARY.find((x) => x.name === name)!; return stcDemand(w.blocks, ftp, stc)!.word; };
  it('one word each side of its lines', () => {
    expect([0, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75, 1, 1.004, 1.01].map(demandWord)).toEqual(['Low', 'Low', 'Moderate', 'Moderate', 'Moderate', 'High', 'High', 'Very high', 'Very high', 'Beyond your STC']);
    // As the rider reads it: 75.4% is shown as 75%, and 75.6% as 76%.
    expect([0.504, 0.506, 0.754, 0.756, 1.004, 1.006].map(demandWord)).toEqual(['Moderate', 'High', 'High', 'Very high', 'Very high', 'Beyond your STC']);
  });
  it('the same three Library rides, for a rider with a small STC and one with a large STC', () => {
    // An endurance ride asks nothing of either; a VO2max ride is beyond one and comfortable for the other.
    expect([word('Reston', small), word('Reston', large)]).toEqual(['Low', 'Low']);
    expect([word('Clarks Crossing', small), word('Clarks Crossing', large)]).toEqual(['Beyond your STC', 'Moderate']);
    expect([word('Raven Rocks', small), word('Raven Rocks', large)]).toEqual(['Very high', 'Low']);
  });
  it('says which effort is the hardest, and the first that is too much', () => {
    const w = LIBRARY.find((x) => x.name === 'Clarks Crossing')!, d = stcDemand(w.blocks, 258, small)!;
    expect(d.efforts).toHaveLength(5); expect(d.at).toBe(3);   // every effort asks for the same power, and after the third they are shorter for the same rest
    expect(d.over).toBeGreaterThan(1);
    expect(d.efforts[d.over! - 1]).toBeGreaterThan(1); expect(d.efforts[d.over! - 2]).toBeLessThanOrEqual(1.005);
  });
});

const entry = (x: Partial<StcEntry> = {}): StcEntry => ({ from: '2026-12-14', value: 14300, source: 'stc', lo: 12000, hi: 16000, back: 0.6, fast: 0.35, ftp: 258, ftpLo: 254, ftpHi: 262, tested: '2026-12-14', rampDate: '2026-12-07', rampFtp: 254, rideFtp: 250, at: '2026-12-14T12:00:00.000Z', ...x });

describe('the STC’s history, and FTP’s status', () => {
  it('two devices’ copies are combined as FTP’s are, and nothing of an entry is lost', () => {
    const a = withStc(undefined, entry()), b = withStc(undefined, entry({ from: '2027-02-20', tested: '2027-02-20', value: 15200 }));
    const m = mergeStc(a, b);
    expect(m.entries.map((e) => [e.from, e.value, e.back, e.ftp, e.rideFtp])).toEqual([['2026-12-14', 14300, 0.6, 258, 250], ['2027-02-20', 15200, 0.6, 258, 250]]);
    expect(stcOn(m, '2027-01-01')?.value).toBe(14300); expect(stcOn(m, '2026-12-13')).toBeUndefined();
  });
  it('a test that could not measure recovery uses the last one that did, or the usual one', () => {
    const h = withStc(withStc(undefined, entry()), entry({ from: '2027-02-20', back: undefined, fast: undefined }));
    expect(stcOf(stcOn(h, '2027-03-01'), h)).toEqual({ joules: 14300, fast: 0.35 });
    expect(stcOf(entry({ fast: undefined }), undefined)?.fast).toBe(USUAL_FAST);
  });
  it('a figure one device has verified stays verified when another has the same figure on the same day', () => {
    const typed = withEntry(undefined, { from: '2026-12-14', value: 258, source: 'settings', at: '2026-12-14T08:00:00.000Z' });
    const verified = withEntry(undefined, { from: '2026-12-14', value: 258, source: 'stc', tested: '2026-12-14', at: '2026-12-14T19:00:00.000Z' });
    for (const m of [mergeHistories(typed, verified), mergeHistories(verified, typed)]) expect(m.entries[0]).toMatchObject({ source: 'stc', tested: '2026-12-14' });
  });
  it('says each source plainly, and only an STC test verifies', () => {
    const day = (d: string) => (d === '2026-12-14' ? 'Dec 14' : d);
    const s = (e: Partial<ThresholdEntry>) => ftpStatus({ from: '2026-12-14', source: 'settings', ...e }, day);
    expect(s({ source: 'stc', from: '2026-12-16', tested: '2026-12-14' })).toEqual({ words: 'verified · Dec 14', verified: true });
    expect([s({}), s({ source: 'typed' }), s({ source: 'test', note: 'Ramp Test' }), s({ source: 'test', note: '20-minute test' }), s({ source: 'rides' }), s({ source: 'device' }), s({ source: 'service' }), s({ source: 'activities' })].map((x) => x.words))
      .toEqual(['entered by you', 'entered by you', 'from ramp test', 'from 20-minute test', 'raised by your rides', 'from your device', 'from Intervals.icu', 'from your activities']);
    expect(s({ source: 'rides' }).verified).toBe(false);
  });
  it('the thresholds’ summary carries the status and a verified FTP’s range', () => {
    const p = { ftp: 258, lthr: 166 } as Profile, ftp = withEntry(undefined, { from: '2026-12-14', value: 258, source: 'stc', tested: '2026-12-14' });
    expect(thresholdStatus(p, { ftp, tests: [], verified: entry(), today: '2026-12-20' })[0]).toMatchObject({ value: '258 W', range: 'range 254 to 262', status: { verified: true } });
    expect(thresholdStatus({ ...p, ftp: 240 }, { ftp, tests: [], verified: entry(), today: '2026-12-20' })[0].status).toBeUndefined();
  });
});

describe('what rides may change after an STC test', () => {
  const h = withStc(undefined, entry()), verified: ThresholdEntry = { from: '2026-12-14', value: 258, source: 'stc', at: '' };
  const base = { history: h, ftpEntry: verified, ftp: 258, rideFtp: 250, rides: [], state: {}, today: '2027-01-10' };
  const ride = (joules: number, date = '2027-01-05') => ({ id: 'r', date, name: 'Hill repeats', joules });
  it('compares the rides’ figure with itself, never with the measured one', () => {
    expect(stcCheck(base)).toBeUndefined();
    // 4% above where the rides stood on the day of the test: the verified FTP by the same proportion.
    expect(stcCheck({ ...base, rideFtp: 260 })).toEqual({ kind: 'ftp', to: Math.round(258 * 1.04), verified: 258, tested: '2026-12-14' });
    expect(stcCheck({ ...base, rideFtp: 257 })).toBeUndefined();
  });
  it('never offers a lower figure, however the rides fall away', () => {
    for (const rideFtp of [240, 200, 150, undefined]) expect(stcCheck({ ...base, rideFtp, rides: [ride(2000)] })).toBeUndefined();
  });
  it('is asked once: a rise already refused is left until it grows, and one already taken is not offered again', () => {
    expect(stcCheck({ ...base, rideFtp: 260, state: { keptRise: 268 } })).toBeUndefined();
    expect(stcCheck({ ...base, rideFtp: 270, state: { keptRise: 268 } })?.kind).toBe('ftp');
    expect(stcCheck({ ...base, rideFtp: 260, ftp: 268, ftpEntry: { from: '2027-01-08', value: 268, source: 'rides', at: '' } })).toBeUndefined();
  });
  it('offers the STC a ride showed in one effort, and no more', () => {
    expect(stcCheck({ ...base, rides: [ride(15500), ride(14900)] })).toMatchObject({ kind: 'stc', to: 15500, now: 14300 });
    expect(stcCheck({ ...base, rides: [ride(14400)] })).toBeUndefined();                     // within a few percent of it
    expect(stcCheck({ ...base, rides: [ride(30000)] })).toBeUndefined();                     // a power reading gone wrong
    expect(stcCheck({ ...base, rides: [ride(15500, '2026-12-14')] })).toBeUndefined();       // the test's own day
  });
  it('a rider who typed another FTP over it is not told what their rides do to the verified one', () => {
    const typed: ThresholdEntry = { from: '2026-12-20', value: 240, source: 'settings', at: '' };
    expect(verifiedInUse(h, typed)).toBe(false);
    expect(stcCheck({ ...base, ftp: 240, ftpEntry: typed, rideFtp: 270, rides: [ride(15500)] })).toBeUndefined();
  });
  it('suggests the test again after ten weeks, quietly', () => {
    expect(stcCheck({ ...base, today: '2027-02-21' })).toBeUndefined();
    expect(stcCheck({ ...base, today: '2027-02-22' })).toEqual({ kind: 'retest', tested: '2026-12-14', weeks: 10 });
    expect(stcCheck({ ...base, today: '2027-02-25', state: { retestNotNowAt: '2027-02-22' } })).toBeUndefined();
    expect(stcCheck({ ...base, today: '2027-03-23', state: { retestNotNowAt: '2027-02-22' } })?.kind).toBe('retest');
    expect(stcCheck({ ...base, today: '2027-02-25', lastStcTest: '2027-02-20' })).toBeUndefined();
  });
});
