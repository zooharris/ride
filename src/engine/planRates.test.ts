import { afterEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/workouts';
import { FIXED, fixedNumbers, inFamily, intensityLine, setFamily, withNumbers, type Fixed } from './metrics';
import { assess, type Assessment } from './assessment';
import { addDays, fitnessSeries, ridingRatio } from './load';
import { generatePlan, type Plan } from './planner';
import { availabilityOf, EQUIPMENT_SETS, riderAssessment } from './sweep';
import { workoutStats } from './workout';
import type { Goal } from './goals';
import type { Profile, Ride, Workout } from './types';

/**
 * A fixed number is converted from the conventional scale at the rate of the thing it is compared with (23 Dec 2026).
 * On 22 Dec nearly all of the planner's were converted at the rate of riders' past rides outdoors, 73%, though they meet
 * the plan's own rides, which keep 95%: recovery and taper weeks came out about a fifth too light. The rates here are
 * measured from the Library and the planner as they are, so if one of these fails after the Library changes, the number
 * it names has to be worked out again from the new rate (and the numbers in metrics.ts say what each one meets).
 */
const START = '2026-11-02';
const profile: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
const loads = (ws: Workout[]) => (['conventional', 'effective'] as const).map((f) => ws.reduce((t, w) => t + workoutStats(w.blocks, f).tss, 0));
const rate = (ws: Workout[]) => { const [c, e] = loads(ws); return e / c; };
const GOALS: Goal[] = [
  { kind: 'event', date: addDays(START, 89), name: 'E', eventType: 'century', priority: 'A' }, { kind: 'event', date: addDays(START, 89), name: 'E', eventType: 'gran-fondo', priority: 'A' },
  { kind: 'ftp', weeks: 12, targetWatts: 250 }, { kind: 'endurance', weeks: 12, targetHours: 4 }, { kind: 'general', weeks: 12 }];
/** The rides the planner puts in ordinary weeks, for riders with little and much time. */
const ordinary = (): Workout[] => GOALS.flatMap((goal) => [5, 8, 12].flatMap((hours) => generatePlan({ start: START, goal, availability: availabilityOf(hours, 5, EQUIPMENT_SETS['dumbbells+bench'], { walk: false, run: false }), basis: 'power', masters: false, profile, assessment: riderAssessment('masters') })
  .weeks.filter((w) => ['base', 'build', 'peak'].includes(w.phase)).flatMap((w) => w.sessions.filter((s) => s.kind === 'ride').map((s) => s.workout))));

/** Each number that meets the plan's own ordinary weeks. */
const MEETS_THE_PLAN: Record<string, (f: Fixed) => number> = {
  'the most load a week holds for each free hour': (f) => f.load.mostHour, 'load an hour, allowance into hours': (f) => f.load.budgetHour,
  'weekly climb': (f) => f.fitness.climb, 'weekly climb, masters': (f) => f.fitness.climbMasters, 'climb with no target': (f) => f.fitness.climbNoTarget,
  'extra climb, good recovery': (f) => f.fitness.climbGood, 'extra climb, own record': (f) => f.fitness.climbOwn, 'least climb': (f) => f.fitness.climbLeast,
  'rise for FTP': (f) => f.fitness.riseFtp, 'rise for VO2max': (f) => f.fitness.riseVo2,
  'an hour more a week': (f) => f.fitness.perHour, 'a week more': (f) => f.fitness.perWeek, 'off the plan\'s line': (f) => f.fitness.offLine,
};
/** Rounding to a tenth moves the smaller numbers by up to 2%; the rate itself moves by about 1% from one mix of riders to another. */
const NEAR = 0.03;

afterEach(() => setFamily('conventional'));

describe('each of the planner\'s numbers is converted at the rate of what it is compared with', () => {
  const week = rate(ordinary()), easy = rate(LIBRARY.filter((w) => w.kind === 'ride' && w.family === 'endurance'));
  it('the plan\'s own weeks keep about 95% of their load, its easy rides about 98%: neither is the 73% of past rides', () => {
    expect(week).toBeGreaterThan(0.92); expect(week).toBeLessThan(0.98); expect(easy).toBeGreaterThan(week);
  });
  it.each(Object.entries(MEETS_THE_PLAN))('%s', (_name, of) => {
    expect(Math.abs(of(FIXED.effective) / of(FIXED.conventional) - week)).toBeLessThan(NEAR);
    // The first set of numbers was not, by a long way.
    const first = withNumbers(1, () => inFamily('effective', () => of(fixedNumbers())));
    expect(Math.abs(first / of(FIXED.conventional) - week)).toBeGreaterThan(0.15);
  });
  it('easy riding is assumed at the Library\'s own rate for endurance rides', () => {
    expect(Math.abs((FIXED.effective.load.easyIntensity / FIXED.conventional.load.easyIntensity) ** 2 - easy)).toBeLessThan(0.01);
  });
  it('the measure is the same whichever setting builds the plans', () => {
    expect(Math.abs(inFamily('effective', () => rate(ordinary())) - week)).toBeLessThan(0.01);
  });
  it('a hard ride, and proof of FTP: at the rider\'s own rate', () => {
    for (const ratio of [1, 0.9, 0.72]) for (const line of ['hard', 'ftpCurrent'] as const) expect((intensityLine('effective', line, ratio) / FIXED.conventional.intensity[line]) ** 2).toBeCloseTo(ratio, 1);
    expect([intensityLine('effective', 'hard', 1), intensityLine('effective', 'hard', 0.77), intensityLine('effective', 'hard')]).toEqual([0.85, 0.75, 0.75]);
    expect(intensityLine('conventional', 'hard', 0.72)).toBe(0.85);
    expect(withNumbers(1, () => intensityLine('effective', 'hard', 1))).toBe(0.75);
  });
});

/** Four rides a week for twelve weeks, `share` of their conventional load in Effective Load; the hardest is at `top`. */
function rider(share: number, top: number): Ride[] {
  const out: Ride[] = [], root = Math.sqrt(share);
  for (let i = 84; i >= 1; i--) {
    const date = addDays(START, -i), dw = new Date(`${date}T00:00:00`).getDay(), x = ({ 2: top, 4: 0.75, 6: 0.68, 0: 0.65 } as Record<number, number>)[dw];
    if (x) out.push({ id: date, date, startTime: date, name: 'r', type: 'Ride', sport: 'ride', seconds: 5400, normalizedPower: x * 230, effectivePower: x * root * 230, intensityFactor: x, effectiveIntensity: Math.round(x * root * 100) / 100, tss: 150 * x * x, effectiveLoad: 150 * x * x * share });
  }
  return out;
}
const status = (rides: Ride[], f: 'effective' | 'conventional') => inFamily(f, () => assess({ today: START, profile, rides, wellness: [], planned: [] }).ftpStatus.value);
describe('whether past rides show that FTP is current', () => {
  it('a steady indoor rider is judged as under the conventional metrics: the test in week 1 is not dropped', () => {
    const rides = rider(1, 0.83);
    expect(ridingRatio(rides, START)).toBeCloseTo(1, 2);
    expect([status(rides, 'conventional'), status(rides, 'effective')]).toEqual(['stale', 'stale']);
    expect(withNumbers(1, () => status(rides, 'effective'))).toBe('fresh');         // what the population's line made of it
  });
  it('an uneven rider\'s hard rides still count', () => {
    const rides = rider(0.7, 0.93);
    expect([status(rides, 'conventional'), status(rides, 'effective')]).toEqual(['fresh', 'fresh']);
  });
  it('the rate is from rides with power alone, and is unknown with too few of them', () => {
    const rides = rider(0.75, 0.9), walks = rides.map((r) => ({ ...r, id: `w${r.id}`, sport: 'walk' as const, effectivePower: undefined, effectiveLoad: undefined }));
    expect(ridingRatio([...rides, ...walks], START)).toBeCloseTo(0.75, 2);
    expect(ridingRatio(rides.slice(-6), START)).toBeUndefined(); expect(ridingRatio(walks, START)).toBeUndefined();
  });
});

describe('a plan\'s projected fitness counts today once', () => {
  const a: Assessment = { ...riderAssessment('masters'), asOf: '2026-11-05', fitness: { date: '2026-11-05', ctl: 51, atl: 59, tsb: -8 } };
  const plan = (o: Partial<Parameters<typeof generatePlan>[0]> = {}): Plan => generatePlan({ start: START, notBefore: '2026-11-05', goal: GOALS[2], availability: availabilityOf(7, 4, EQUIPMENT_SETS.bodyweight, { walk: false, run: false }), basis: 'power', masters: true, profile, assessment: a, ...o });
  it.each(['conventional', 'effective'] as const)('%s: the line starts from today\'s fitness with today\'s session added, then steps from tomorrow', (f) => {
    setFamily(f);
    const p = plan(), sessions = p.weeks.flatMap((w) => w.sessions), today = sessions.filter((s) => s.date === '2026-11-05').reduce((t, s) => t + s.tss, 0);
    expect(p.projection[0].date).toBe('2026-11-05');
    expect(p.projection[0].ctl).toBeCloseTo(51 + today / 42, 1); expect(p.projection[0].atl).toBeCloseTo(59 + today / 7, 1);
    const after = fitnessSeries(sessions.map((s) => ({ date: s.date, tss: s.tss })), '2026-11-06', p.goalDate, { ctl: 51 + today / 42, atl: 59 + today / 7 });
    expect(p.projection.slice(1)).toEqual(after);
  });
  it('a day with nothing planned starts exactly at today\'s fitness and form', () => {
    const p = plan({ away: [{ from: '2026-11-05', to: '2026-11-05' }] });
    expect(p.projection[0]).toEqual({ date: '2026-11-05', ctl: 51, atl: 59, tsb: -8 });
  });
  it('today\'s session already done is in today\'s fitness, and is not added again', () => {
    const on = plan().weeks[0].sessions.filter((s) => s.date === '2026-11-05');
    expect(on.length).toBeGreaterThan(0);
    expect(plan({ doneToday: on.map((s) => s.kind) }).projection[0]).toEqual({ date: '2026-11-05', ctl: 51, atl: 59, tsb: -8 });
  });
  it('a plan that starts on a later day is stepped from its first day, as before', () => {
    const p = plan({ start: '2026-11-09', notBefore: '2026-11-09' }), loads = p.weeks.flatMap((w) => w.sessions).map((s) => ({ date: s.date, tss: s.tss }));
    expect(p.projection).toEqual(fitnessSeries(loads, '2026-11-09', p.goalDate, { ctl: 51, atl: 59 }));
  });
});
