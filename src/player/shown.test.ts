import { afterEach, describe, expect, it } from 'vitest';
import { endsAbove } from '../ui/ActivityCharts';
import { readdirSync, readFileSync } from 'node:fs';
import { inFamily, plannedLoad } from '../engine/metrics';
import { flattenSteps, stepTargets, workoutStats } from '../engine/workout';
import type { PlannedWorkout, Profile } from '../engine/types';
import type { Plan, PlanWeek } from '../engine/planner';
import { allWorkouts } from '../ui/store';
import { projectFitness, weekSummary } from '../ui/week';
import { carryForward } from '../engine/load';
import { applyFilters, sortValue } from '../ui/LibraryFilters';
import { describeSession } from '../coach/claude';
import { buildTimeline, laidOut, RAMP_STEP } from './timeline';
import { drawn, figuresLine, setRampStepNow, shown, shownLoad, shownPlan, targetWords } from './shown';

// One set of figures for the Ramp Test, wherever it is shown (24 Dec 2026).
const all = allWorkouts([]), ramp = all.find((w) => w.id === 'lib-ramp')!, ride = all.find((w) => w.kind === 'ride' && w.family === 'endurance')!;
const rider = { name: 'R', ftp: 250, lthr: 165, maxHr: 185, restingHr: 50, weightKg: 70, basis: 'power', hasPower: true, rideDays: [], hoursPerWeek: 6 } as unknown as Profile;
const newRider = { ...rider, ftp: 185, unsure: { ftp: {} } } as unknown as Profile;
const on = (workoutId: string): PlannedWorkout[] => [{ id: 'p', date: '2026-12-22', workoutId, basis: 'power', status: 'planned', planId: 'x' } as PlannedWorkout];

describe('a planned workout’s figures', () => {
  afterEach(() => setRampStepNow(RAMP_STEP));
  it('are the same for the test on its card, in the week and to the coach', () => {
    const s = shown(ramp, rider), want = workoutStats(laidOut(ramp, 250).blocks);
    expect([s.seconds, s.load, s.intensity]).toEqual([want.seconds, want.tss, want.intensityFactor]);
    const week = weekSummary('2026-12-21', on(ramp.id), [], [], rider);
    expect([week.plannedTss, week.plannedMinutes]).toEqual([s.load, Math.round(s.seconds / 60)]);
    expect(week.plannedTss).not.toBe(plannedLoad(ramp));
    expect(describeSession({ planned: on(ramp.id)[0], workout: ramp }, false, rider)).toContain(`planned load ${s.load}`);
    expect(sortValue(ramp, 'tss', undefined, rider)).toBe(s.load);
  });
  it('are what the fitness ahead is worked out from, at any FTP', () => {
    const now = { date: '2026-12-21', ctl: 40, atl: 40, tsb: 0 };
    for (const ftp of [120, 250, 450]) {
      const p = { ...rider, ftp }, load = shown(ramp, p).load!;
      expect(projectFitness(now, on(ramp.id), [], '2026-12-23', p)).toEqual(carryForward(now, [{ date: '2026-12-22', tss: load }], '2026-12-23').slice(1));
      expect(load).not.toBe(plannedLoad(ramp));
    }
    expect(projectFitness(now, on(ramp.id), [], '2026-12-23', newRider)).toEqual(carryForward(now, [], '2026-12-23').slice(1));
  });
  it('are asked for here by every screen: none adds up the load the Library writes for a planned session', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [`${d}/${e.name}`] : []));
    expect(walk('src/ui').filter((f) => /\bplannedTss\(/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(7))).toEqual(['planService.ts']);
  });
  it('follow the step size the rider chose', () => {
    setRampStepNow(10);
    expect(shown(ramp, rider).seconds).toBe(workoutStats(laidOut(ramp, 250, 10).blocks).seconds);
    expect(shown(ramp, rider).seconds).toBeGreaterThan(shown(ramp, rider, undefined, 20).seconds);
  });
  it('have no load, intensity, zone, percentage or heart rate with no FTP known', () => {
    const s = shown(ramp, newRider);
    expect(s.seconds).toBe(1500);
    expect(s.load).toBeUndefined(); expect(s.intensity).toBeUndefined();
    expect(inFamily('effective', () => figuresLine(s))).toBe('Effective Load not known yet');
    expect(shownLoad(ramp, newRider)).toBe(0);
    expect(weekSummary('2026-12-21', on(ramp.id), [], [], newRider).plannedTss).toBe(0);
    const steps = flattenSteps(s.w.blocks);
    expect(steps.slice(0, 4).map((x) => x.fixedWatts)).toEqual([60, 100, 120, 140]);
    // Whatever the profile holds, its watts are its own and nothing else is said of them.
    expect(stepTargets(steps[1], newRider)).toEqual({ watts: '100', bpm: '' });
    expect(describeSession({ planned: on(ramp.id)[0], workout: ramp }, false, newRider)).toContain('its load is not known yet');
    expect(applyFilters([ramp], { show: 'all', query: '', purpose: 'all', intensity: 'all', duration: 'u60', trains: [], includes: [], focus: 'all' } as never, 'ride', undefined, newRider)).toHaveLength(1);
  });
  it('are drawn in one plain color all along the ride’s chart with no FTP known, and in the rider’s zones with one', () => {
    const colors = (p: Profile, ftp: number) => new Set(buildTimeline(ramp, { ...p, ftp }).map((s) => s.zone));
    expect([...colors(newRider, 0)]).toEqual([1]);
    expect(colors(rider, 250).size).toBeGreaterThan(5);
  });
  it('are as they are written for every other ride, which is shown as this rider sees it: ranges, in watts only when the FTP is known', () => {
    for (const p of [rider, newRider]) {
      const seen = drawn(ride, p), steps = flattenSteps(seen.blocks);
      expect(seen.shown).toEqual({ where: 'trainer', ftp: p === rider ? 250 : 0 });
      expect(steps.every((s) => s.allOut || s.intensityHigh != null)).toBe(true);
      expect(steps.some((s) => s.watts != null)).toBe(p === rider);
      expect(drawn(ride, p, 'outdoor').shown?.where).toBe('outdoor');
      expect(drawn(drawn(ride, p, 'outdoor'), p).shown?.where).toBe('outdoor');
      expect(shownLoad(ride, p)).toBe(plannedLoad(ride));
      expect(shown(ride, p).load).toBe(plannedLoad(ride));
    }
  });
  it('a step in a list says its zone, never a made-up target, when the number it needs is not known', () => {
    const say = (p: Profile, basis: 'power' | 'hr') => targetWords(buildTimeline(ride, { ...p, ftp: p === rider ? 250 : 0 })[1], basis, p);
    expect(say(rider, 'power')).toMatch(/^\d+–\d+ W$/); expect(say(rider, 'hr')).toMatch(/^\d+–\d+ bpm$/);
    expect(say(newRider, 'power')).toMatch(/^zone \d$/); expect(say({ ...newRider, unsure: { ftp: {}, lthr: {} } } as Profile, 'hr')).toMatch(/^zone \d$/);
  });
  it('are put into a plan’s weeks as they are shown, and the plan that is placed is not touched', () => {
    const c = workoutStats(ramp.blocks), e = workoutStats(ride.blocks);
    const week = { index: 1, tss: c.tss + e.tss, hours: Math.round((c.seconds + e.seconds) / 360) / 10, phase: 'base', note: 'x', sessions: [{ kind: 'ride', type: 'test', workout: ramp, seconds: c.seconds, tss: c.tss, date: '', reason: '' }, { kind: 'ride', type: 'endurance', workout: ride, seconds: e.seconds, tss: e.tss, date: '', reason: '' }] } as unknown as PlanWeek;
    const plan = { weeks: [week] } as Plan, kept = JSON.stringify(plan);
    expect(shownPlan(plan, newRider).weeks[0].tss).toBe(e.tss);
    expect(shownPlan(plan, rider).weeks[0].tss).toBe(e.tss + shown(ramp, rider).load!);
    expect(JSON.stringify(plan)).toBe(kept);
  });
  it('count a day outdoors in the road version, as the calendar does; the plan that is placed is not touched', () => {
    const w = all.find((x) => x.id === 'b2-sprint-flying')!, load = plannedLoad(w), road = plannedLoad(drawn(w, undefined, 'outdoor'));
    expect(road).not.toBe(load);
    // 2026-12-26 is a Saturday, 2026-12-29 a Tuesday.
    const plan = { weeks: [{ index: 1, tss: 2 * load, hours: 2, phase: 'base', note: 'x', sessions: ['2026-12-26', '2026-12-29'].map((date) => ({ kind: 'ride', type: 'anaerobic', workout: w, seconds: 3600, tss: load, date, reason: '' })) }] } as unknown as Plan, kept = JSON.stringify(plan);
    const seen = shownPlan(plan, rider, [false, false, false, false, false, false, true]).weeks[0];
    expect(seen.sessions.map((s) => s.tss)).toEqual([road, load]); expect(seen.tss).toBe(load + road); expect(seen.sessions[0].workout.id).toBe(w.id);
    expect(shownPlan(plan, rider, Array(7).fill(false))).toBe(plan); expect(JSON.stringify(plan)).toBe(kept);
  });
  it('are read by the screens from here, and not from the workout as it is written', () => {
    for (const f of ['screens/Today', 'screens/Library', 'screens/Print', 'screens/Plan', 'screens/Workout', 'ChangeSheet'])
      expect(readFileSync(`src/ui/${f}.tsx`, 'utf8'), f).not.toMatch(/workoutStats\(/);
  });
});

describe('a threshold’s label on an activity’s chart', () => {
  it('goes to the side of its line that the end of the ride leaves free', () => {
    const ride = Array.from({ length: 100 }, (_, i) => (i < 80 ? 180 : 290));
    expect(endsAbove(ride, 255)).toBe(true);
    expect(endsAbove([...ride].reverse(), 255)).toBe(false);
  });
});
