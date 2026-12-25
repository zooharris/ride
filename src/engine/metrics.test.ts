import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { Ride } from './types';
import { fillEffective, FIXED, fixedNumbers, inFamily, intensityFamily, leadingWatts, loadsOf, needsEffective, ownRatio, rideCarbs, rideLoad, ridePowerIntensity, rideSteadiness, rideUncounted, rideWatts, rideWattsPerBeat, setFamily, summaryEffective, USUAL_RATIO, withNumbers, type Fixed, type MetricFamily } from './metrics';
import { estimatedRideTss, fitnessSeries, reachesIntensity } from './load';
import { formZone } from './formZones';
import { formScore, readiness } from './readiness';
import { dayKind } from './mornings';
import { isSteadyAerobicRide, aerobicPoints } from './progress';
import { improvement } from './compareRides';
import { improved } from './improved';
import { tolerance } from './snap';
import { splitByHorizon, summarize } from './adapt';
import { formBands } from '../ui/LineChart';
import { GLOSSARY } from '../ui/glossary';
import { shownTotals, totals } from '../player/summary';
import { scoreActivity, applyLoadEdits } from '../sync/syncService';

/** Every rider here is made up. */
afterEach(() => setFamily('conventional'));
const ride = (o: Partial<Ride> = {}): Ride => ({ id: 'r', date: '2026-12-01', startTime: '2026-12-01T09:00:00', name: 'Ride', type: 'Ride', sport: 'ride', seconds: 3600, tss: 81, tssBasis: 'power', normalizedPower: 225, averagePower: 190, intensityFactor: 0.9, variabilityIndex: 1.18, averageHr: 150, efficiencyFactor: 1.5, carbsUsedG: 120, effectivePower: 200, effectiveIntensity: 0.8, effectiveLoad: 64, effectiveCarbsG: 110, effectiveFrom: 'recording', ...o });
const figures = (r: Ride) => [rideLoad(r), rideWatts(r), ridePowerIntensity(r), rideSteadiness(r), rideWattsPerBeat(r), rideCarbs(r), leadingWatts(r)];

describe('the switch point', () => {
  it('gives every figure in the family that leads, and changing there and back changes nothing on the ride', () => {
    const r = ride(), before = JSON.stringify(r);
    // Carbohydrate (the sixth) is a physical fact: one figure whichever leads (24 Dec 2026, fault 31).
    expect(figures(r)).toEqual([81, 225, 0.9, 1.18, 1.5, 110, 225]);
    setFamily('effective');
    expect(figures(r)).toEqual([64, 200, 0.8, 1.05, 1.33, 110, 200]);
    expect(loadsOf([r])).toEqual([{ date: '2026-12-01', tss: 64 }]);
    setFamily('conventional');
    expect(figures(r)).toEqual([81, 225, 0.9, 1.18, 1.5, 110, 225]);
    expect(JSON.stringify(r)).toBe(before);
  });
  it('an activity with one load has it in both families; one left out keeps both of what it would have counted', () => {
    for (const f of ['conventional', 'effective'] as MetricFamily[]) inFamily(f, () => {
      expect(rideLoad(ride({ sport: 'walk', tss: 30, tssBasis: 'heart-rate', normalizedPower: undefined, effectivePower: undefined, effectiveLoad: undefined }))).toBe(30);
      expect(rideUncounted(ride({ tss: 0, effectiveLoad: 0, uncountedTss: 81, uncountedEffective: 64 }))).toBe(f === 'effective' ? 64 : 81);
      expect(rideUncounted(ride({ tss: 0, effectiveLoad: undefined, uncountedTss: 30 }))).toBe(30);
    });
  });
  it('inFamily puts the family back, whatever happens inside', () => {
    expect(() => inFamily('effective', () => { throw new Error('x'); })).toThrow();
    expect(fixedNumbers()).toBe(FIXED.conventional);
  });
  it('a ride with nothing to work Effective Power out from keeps its conventional figures, out of the trends', () => {
    const r = ride({ effectivePower: undefined, effectiveIntensity: undefined, effectiveLoad: undefined, effectiveFrom: 'load', averagePower: undefined });
    setFamily('effective');
    expect(rideLoad(r)).toBe(81); expect(rideWatts(r)).toBe(225); expect(intensityFamily(r)).toBe('conventional');
    expect(rideWattsPerBeat(r)).toBeUndefined(); expect(rideSteadiness(r)).toBeUndefined(); expect(leadingWatts(r)).toBe(0);
  });
  it('nothing outside the files that make, keep or export the figures reads them from a ride directly', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (n === 'fixtures' ? [] : walk(p)) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : []; });
    // Working out, keeping, exporting (which stays conventional until Stage 2), and the coach's kept reading, which holds both.
    const may = new Set(['engine/metrics.ts', 'engine/ownNumbers.ts', 'engine/load.ts', 'engine/reads.ts', 'data/metrics.ts', 'data/healthFill.ts', 'data/db.ts', 'sync/ownService.ts', 'sync/syncService.ts', 'player/figures.ts', 'export/activityFiles.ts', 'export/activity.ts', 'export/bulk.ts']);
    const FIGURE = /\b(\w+)\??\.(normalizedPower|variabilityIndex|efficiencyFactor|carbsUsedG|uncountedTss|effectivePower|effectiveIntensity|effectiveLoad|effectiveCarbsG|uncountedEffective)\b/g;
    // A planned ride's own intensity and load (workoutStats) carry the same two names, from variables called s, st, t, x or stats.
    const RIDE = /\b(r|ride|rec|recorded|recording|activity)\??\.(tss|intensityFactor)\b/g;
    // One load only (a walk's), or whether there is a load at all.
    const fine = new Set(['ui/store.ts: r.tss', 'ui/ThresholdHistory.tsx: r.tss', 'ui/judgeService.ts: r.tss', 'export/activity.ts: r.tss', 'export/bulk.ts: r.tss', 'sync/records.ts: ride.tss']);
    const found = walk(root).flatMap((p) => {
      const f = relative(root, p);
      if (may.has(f)) return [];
      const code = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      return [...code.matchAll(FIGURE), ...code.matchAll(RIDE)].map((m) => `${f}: ${m[0]}`).filter((x) => !fine.has(x));
    });
    expect([...new Set(found)]).toEqual([]);
  });
});

describe('rides without a recording', () => {
  it('Effective Power from the two totals: average × (weighted ÷ average)^0.338, marked', () => {
    const r = ride({ effectivePower: undefined, effectiveIntensity: undefined, effectiveLoad: undefined, effectiveFrom: undefined, averagePower: 160, normalizedPower: 200, ftpAtRide: 250 });
    fillEffective(r, 250);
    expect(summaryEffective(160, 200)).toBeCloseTo(160 * 1.25 ** 0.338, 9);
    expect(r).toMatchObject({ effectivePower: 173, effectiveIntensity: 0.69, effectiveFrom: 'summary' });
    scoreActivity(r, { ftp: 250, lthr: 160 });
    expect(r.tss).toBe(64); expect(r.effectiveLoad).toBe(48);   // 3600 × (173/250)² ÷ 36
    expect(needsEffective(r)).toBe(false);
  });
  it('a steady ride is the same in both families', () => { expect(summaryEffective(200, 200)).toBe(200); });
  it('with weighted power alone, the existing load counts, marked', () => {
    const r = ride({ averagePower: undefined, effectivePower: undefined, effectiveIntensity: undefined, effectiveLoad: undefined, effectiveFrom: undefined });
    expect(needsEffective(r)).toBe(true);
    scoreActivity(r, { ftp: 250, lthr: 160 });
    expect(r.effectiveFrom).toBe('load'); expect(r.effectiveLoad).toBeUndefined();
    expect(inFamily('effective', () => rideLoad(r))).toBe(r.tss);
  });
  it('by heart rate, on foot and by effort there is one load; a ride with no sensor has 45 and 31 an hour', () => {
    const hr = ride({ normalizedPower: undefined, averagePower: undefined });
    scoreActivity(hr, { ftp: 250, lthr: 160 });
    expect(hr).toMatchObject({ tssBasis: 'heart-rate' }); expect(hr.effectiveLoad).toBeUndefined(); expect(hr.effectivePower).toBeUndefined();
    const walk = ride({ sport: 'walk', type: 'Walk', averageHr: undefined, seconds: 3600 });
    scoreActivity(walk, { ftp: 250, lthr: 160 });
    expect(walk.tss).toBe(38); expect(walk.effectiveLoad).toBeUndefined();
    const none = ride({ normalizedPower: undefined, averagePower: undefined, averageHr: undefined, effectiveLoad: undefined });
    scoreActivity(none, { ftp: 250, lthr: 160 });
    expect([none.tss, none.effectiveLoad]).toEqual([45, 31]);
    expect(estimatedRideTss(7200, 'effective')).toBe(62);
  });
  it('power recorded for too little of the ride: heart rate scores it, once for both', () => {
    const r = ride({ powerCoverage: 0.5 });
    scoreActivity(r, { ftp: 250, lthr: 160 });
    expect(r.tssBasis).toBe('heart-rate'); expect(r.effectiveLoad).toBeUndefined();
  });
  it('left out of training load: 0 in both families', () => {
    const r = ride();
    applyLoadEdits([r], [{ id: 'r', date: r.date, excluded: true }], []);
    for (const f of ['conventional', 'effective'] as MetricFamily[]) expect(inFamily(f, () => rideLoad(r))).toBe(0);
    expect(inFamily('effective', () => rideUncounted(r))).toBe(64);
  });
});

describe('the fixed numbers', () => {
  it('are the approved ones, for each family', () => {
    const pick = (f: Fixed) => [
      Object.values({ ...f.form, up: 0, fall: 0 }), [f.fitness.low, f.fitness.leastEvent, f.fitness.leastVo2, f.fitness.leastEndurance, f.fitness.leastFtp, f.fitness.climbMasters, f.fitness.climb, f.fitness.climbNoTarget, f.fitness.climbGood, f.fitness.climbOwn, f.fitness.unwise, f.fitness.riseFtp, f.fitness.riseVo2, f.fitness.perEnduranceHour, f.fitness.perHour, f.fitness.perWeek, f.fitness.offLine, f.fitness.change],
      f.load.shades, [f.load.leastMonth, f.load.unplanned, f.load.same, f.load.rideNoSensor, f.load.budgetHour, f.load.mostHour, f.load.easyIntensity],
      [f.intensity.hard, f.intensity.ftpCurrent, f.intensity.steady, f.intensity.carbCentre], f.intensity.event,
    ];
    expect(pick(FIXED.conventional)).toEqual([[-60, -30, -20, -10, 5, 20, 25, 0, 0], [30, 35, 40, 40, 45, 4, 6, 2.5, 1, 2, 5, 5, 6, 11, 4, 2.5, 3, 1], [1, 40, 80, 130, 200], [100, 120, 8, 45, 55, 62, 0.65], [0.85, 0.9, 0.78, 0.5],
      { 'multi-day': 0.68, century: 0.7, other: 0.75, 'gran-fondo': 0.78, 'group-ride': 0.8, climbing: 0.82, 'time-trial': 0.95 }]);
    const events = { 'multi-day': 0.59, century: 0.61, other: 0.64, 'gran-fondo': 0.67, 'group-ride': 0.67, climbing: 0.78, 'time-trial': 0.95 };
    // Those that meet the plan's own rides were corrected on 23 Dec 2026 (planRates.test.ts holds each to its rate).
    expect(pick(FIXED.effective)).toEqual([[-42, -21, -14, -7, 3, 14, 18, 0, 0], [22, 25, 29, 29, 32, 3.8, 5.7, 2.4, 0.95, 1.9, 3.6, 4.8, 5.7, 8, 3.8, 2.4, 2.9, 0.7], [1, 30, 60, 95, 140], [75, 90, 6, 31, 52, 59, 0.645], [0.75, 0.8, 0.67, 0.4], events]);
    // The first set, which plans built on it are still checked again with: exactly as it was on 22 Dec.
    const first = withNumbers(1, () => inFamily('effective', fixedNumbers));
    expect(pick(first)).toEqual([[-42, -21, -14, -7, 3, 14, 18, 0, 0], [22, 25, 29, 29, 32, 2.9, 4.3, 1.8, 0.7, 1.4, 3.6, 3.6, 4.3, 8, 2.9, 1.8, 2.2, 0.7], [1, 30, 60, 95, 140], [75, 90, 6, 31, 40, 46, 0.54], [0.75, 0.8, 0.67, 0.4], events]);
    expect(first.fitness.climbLeast).toBe(0.7); expect([first.load.hardMinute, first.load.hardDay]).toEqual([1.22, 19.5]);
    expect(withNumbers(1, fixedNumbers)).toEqual(FIXED.conventional);
  });
  it('one set of form bands: Insights, the chart and Help agree, in each family', () => {
    expect(formZone(-28).id).toBe('building'); expect(formZone(-30).id).toBe('much');
    expect(formBands().map((b) => [b.from, b.to])).toEqual([[5, 25], [-10, 5], [-30, -10], [-60, -30]]);
    expect(formBands()[3].explain).toContain('Too much is form of −30 or lower.'); expect(GLOSSARY.form.long).toContain('between −30 and −10'); expect(GLOSSARY.form.long).toContain('+5 to +25');
    setFamily('effective');
    expect(formZone(-20).id).toBe('building'); expect(formZone(-21).id).toBe('much'); expect(formZone(4).id).toBe('fresh');
    expect(formBands().map((b) => [b.from, b.to])).toEqual([[3, 18], [-7, 3], [-21, -7], [-42, -21]]);
    expect(formBands()[3].explain).toContain('Too much is form of −21 or lower.'); expect(GLOSSARY.form.long).toContain('between −21 and −7'); expect(GLOSSARY.form.long).toContain('+3 to +18');
  });
  it('readiness moves with form as it did: the same share of the way gives the same score', () => {
    const was = [-25, -20, -10, 0, 5, 10].map(formScore);
    setFamily('effective');
    const now = [-7 - 15 * 0.71, -7 - 10 * 0.71, -7, 0, 3, 3 + 5 * 0.71].map(formScore);
    now.forEach((x, i) => expect(x).toBeCloseTo(was[i], 6));
    const form = (tsb: number) => readiness(undefined, [], tsb).drivers.find((d) => d.name === 'Form')!.effect;
    expect([form(-15), form(-14), form(4)]).toEqual(['down', 'flat', 'up']);
  });
  it('a hard ride, a steady ride and FTP that looks current are judged on the ride\'s own scale; heart rate on the conventional one', () => {
    const r = ride({ intensityFactor: 0.86, effectiveIntensity: 0.76 }), easy = ride({ intensityFactor: 0.8, effectiveIntensity: 0.66, decoupling: 3 });
    expect(reachesIntensity(r, 'hard')).toBe(true); expect(dayKind([r], 160)).toBe('hard'); expect(isSteadyAerobicRide(easy)).toBe(false);
    setFamily('effective');
    expect(reachesIntensity(r, 'hard')).toBe(true); expect(reachesIntensity(r, 'ftpCurrent')).toBe(false); expect(isSteadyAerobicRide(easy)).toBe(true);
    expect(aerobicPoints([easy], () => undefined)[0].ef).toBe(1.33);
    const byHr = ride({ normalizedPower: undefined, intensityFactor: undefined, effectivePower: undefined, effectiveIntensity: undefined, averageHr: 145 });
    const hard = reachesIntensity(byHr, 'hard', 160);
    expect(inFamily('conventional', () => reachesIntensity(byHr, 'hard', 160))).toBe(hard);
  });
  it('off the plan\'s line, an unplanned week and two sessions alike use the family\'s lines', () => {
    const review = { from: '', to: '', planned: 0, completed: 0, missed: 0, lines: [], unplannedTss: 100 }, far = [{ date: '2027-02-01', kind: 'ride', note: 'added' }];
    expect(splitByHorizon(far, review, 40, 42.5, '2026-12-01').now).toHaveLength(0);
    expect(tolerance('ride', 60, 40).tss).toBe(8);
    setFamily('effective');
    expect(splitByHorizon(far, review, 40, 41, '2026-12-01').now).toHaveLength(1);                             // 100 unplanned is over 90
    expect(splitByHorizon(far, { ...review, unplannedTss: 0 }, 40, 42.5, '2026-12-01').now).toHaveLength(0);   // 2.5 is within 2.9
    expect(splitByHorizon(far, { ...review, unplannedTss: 0 }, 40, 43, '2026-12-01').now).toHaveLength(1);     // 3 is over it
    expect(withNumbers(1, () => splitByHorizon(far, { ...review, unplannedTss: 0 }, 40, 42.5, '2026-12-01').now)).toHaveLength(1);   // a plan on the first set: over 2.2
    expect(tolerance('ride', 60, 40).tss).toBe(6);
    expect(summarize({ review, changes: [], fitnessNow: 40, fitnessPlanned: 43, required: 0, tapers: false })[0]).toBe('Your fitness is 3 points below what the plan expected by today.');
  });
});

describe('the rider\'s own ratio', () => {
  it('is their Effective fitness over their conventional fitness, or 0.72 with too little to go on', () => {
    expect(ownRatio({ conventional: 50, effective: 41, days: 25 })).toBe(0.82);
    expect(ownRatio({ conventional: 8, effective: 7, days: 25 })).toBe(USUAL_RATIO);
    expect(ownRatio({ conventional: 50, effective: 41, days: 9 })).toBe(0.72);
  });
  it('fitness is linear in load, so restating a line by a ratio is the line of the restated loads', () => {
    const loads = Array.from({ length: 60 }, (_, i) => ({ date: `2026-${String(9 + Math.floor(i / 30)).padStart(2, '0')}-${String((i % 30) + 1).padStart(2, '0')}`, tss: 40 + (i % 5) * 20 }));
    const a = fitnessSeries(loads, '2026-09-01', '2026-10-30').pop()!, b = fitnessSeries(loads.map((l) => ({ ...l, tss: l.tss * 0.8 })), '2026-09-01', '2026-10-30').pop()!;
    expect(b.ctl).toBeCloseTo(a.ctl * 0.8, 0);
  });
});

describe('comparisons and the player', () => {
  it('"Have I improved?" compares watts per heartbeat in the family that leads, before and now', () => {
    const rides = Array.from({ length: 12 }, (_, i) => ride({ id: `a${i}`, date: `2026-${i < 6 ? '08' : '11'}-${String(3 + (i % 6) * 4).padStart(2, '0')}`, distanceM: 30000, elevationM: 200, normalizedPower: 220, effectivePower: i < 6 ? 180 : 198, averageHr: 145 }));
    const links = new Map(rides.map((r, i) => [r.id, `workout-${i % 3}`]));   // three workouts, each ridden in both months
    const repeat = () => improved(rides, [], links, '2026-10-01', '2026-11-30', '2026-08-01').lines.find((l) => l.key === 'repeat');
    const conv = repeat();
    setFamily('effective');
    const eff = repeat();
    if (conv?.change != null && eff?.change != null) { expect(conv.change).toBeCloseTo(0, 6); expect(eff.change).toBeCloseTo(10, 6); }
    else throw new Error('the repeated rides were not compared');
    expect(improvement(rides[0], rides[11]).watts).toBe(18);
  });
  it('the player shows the family that leads; its totals, which its file is written from, always hold the conventional figures', () => {
    const samples = Array.from({ length: 2400 }, (_, i) => ({ t: i, w: i % 120 < 60 ? 300 : 100, hr: 140 })) as never;
    const t = totals(samples, 250, 160);
    expect(shownTotals(t)).toBe(t);
    setFamily('effective');
    const s = shownTotals(t);
    expect(s.np!).toBeLessThan(t.np!); expect(s.tss).toBe(t.effective!.load); expect(totals(samples, 250, 160).np).toBe(t.np);
    const hr = totals(samples, 250, 160, undefined, 'hr');
    expect(shownTotals(hr).tss).toBe(hr.tss);
  });
});
