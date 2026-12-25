import { afterEach, describe, expect, it } from 'vitest';
import { leastDemand, mayPropose, PLAN_STC_MOST, proposable, shownShare, withinStc } from './stcRule';
import { demandWord, stcDemand } from './stc';
import { rideVersion, type Where } from './ranges';
import { generatePlan, stayPut, type Plan, type PlannedSession, type PlanRequest } from './planner';
import { contribution } from './contribution';
import { doesJob } from './shop';
import { forTrainerOnly } from './workout';
import { snap } from './snap';
import { availabilityOf, EQUIPMENT_SETS, GOAL_KINDS, riderAssessment, type GoalKey } from './sweep';
import { addDays } from './load';
import { onScale, scaleNow, setFamily, type MetricFamily } from './metrics';
import { ADDED_FOR_STC, SHORT_DAYS } from '../library/batch3';
import { NOT_PROPOSED } from '../library/batch4';
import { riderOf } from '../library/coverage';
import { LIBRARY, libraryById } from '../library/workouts';
import type { Goal } from './goals';
import type { Basis, Profile, Workout } from './types';

const START = '2026-11-02';
const goal = (k: GoalKey, weeks: number): Goal => (k === 'ftp' ? { kind: k, weeks, targetWatts: 270 } : k === 'endurance' ? { kind: k, weeks, targetHours: 4 } : ['vo2max', 'weight', 'general'].includes(k) ? { kind: k, weeks } as Goal
  : { kind: 'event', date: addDays(START, weeks * 7 + 5), name: k, eventType: k as never, priority: 'A' });
interface Case { family: MetricFamily; req: PlanRequest }
const cases = (o: { hours: number[]; days: number[]; ftp?: number; where?: Array<'weekend' | 'trainer'> }): Case[] => (['conventional', 'effective'] as const).flatMap((family) => GOAL_KINDS.flatMap((g) => o.hours.flatMap((h) => o.days.flatMap((d) => (['power', 'hr'] as Basis[]).flatMap((basis) => (o.where ?? ['weekend', 'trainer']).map((where): Case => {
  const av = availabilityOf(h, d, EQUIPMENT_SETS.bodyweight, { walk: false, run: false });
  const profile: Profile = { name: 'S', ftp: o.ftp ?? 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis, masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: h };
  return { family, req: { start: START, goal: goal(g, 10), availability: where === 'trainer' ? { ...av, outdoor: av.outdoor.map(() => false) } : av, basis, masters: h !== 8, profile, assessment: riderAssessment(h === 5 ? 'beginner' : 'masters') } };
}))))));
const build = (c: Case, more: Partial<PlanRequest> = {}): Plan => { setFamily(c.family); return onScale(scaleNow(), () => generatePlan({ ...c.req, ...more })); };
const all = (p: Plan): PlannedSession[] => p.weeks.flatMap((w) => w.sessions);
const id = (s: PlannedSession) => s.workout.libraryId ?? s.workout.id;
const said = (p: Plan) => JSON.stringify([all(p).map((s) => [s.date, s.type, id(s), s.seconds, s.tss, s.reason]), p.projection, p.decisions, p.advice]);
/** The plan checked again some days on, with everything on its calendar as it was placed. */
function again(c: Case, p: Plan, day: number, more: Partial<PlanRequest> = {}): Plan {
  const t = addDays(START, day), ss = all(p), byWeek: Record<string, never[]> = {};
  for (const w of p.weeks) for (const s of w.sessions) if (s.date >= t && s.kind === 'ride' && ['sweetspot', 'tempo', 'threshold', 'vo2max', 'anaerobic'].includes(s.workout.family)) (byWeek[w.start] ??= []).push(s.workout.family as never);
  return build(c, { layout: p.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), notBefore: t, planStart: ss[0].date, keepBudgets: true, keepQuality: { scores: p.qualityScores, byWeek },
    onCalendar: ss.filter((s) => s.date >= t).map((s) => ({ date: s.date, id: id(s) })), recentPicks: ss.filter((s) => s.date < t).map((s) => ({ date: s.date, id: id(s) })), pastSessions: ss.filter((s) => s.date < t), ...more });
}
afterEach(() => setFamily('conventional'));

const small = riderOf(200, 7, 0.45), big = riderOf(300, 25, 0.75);
const share = (w: Workout, r = small, where?: Where) => shownShare(w, r, where) ?? 0;
/** The version a plan's session is ridden in: the road's on a day outdoors. */
const rideIn = (c: Case, s: PlannedSession): Where => (c.req.availability.outdoor[new Date(`${s.date}T12:00:00`).getDay()] ? 'outdoor' : 'trainer');

describe('the limit', () => {
  it('is three quarters of the STC, and only above it', () => {
    expect(PLAN_STC_MOST).toBe(0.75);
    const at = (peak: number): Workout => ({ id: `at-${peak}`, name: 'x', kind: 'ride', family: 'vo2max', purpose: '', phases: ['any'], bases: ['power'], setting: 'any', source: 'mine',
      blocks: [{ kind: 'step', seconds: 60, intensity: 1 + (peak * 7000) / (200 * 60) - 0.04, intensityHigh: 1 + (peak * 7000) / (200 * 60) + 0.04 }] });
    expect([0.74, 0.75, 0.754, 0.76].map((x) => withinStc(at(x), small))).toEqual([true, true, true, false]);   // 75.4% is shown as 75%
  });
  it('and nothing within it is ever called Very high', () => {
    for (let x = 0; x <= 1.2; x += 0.001) { const shown = Math.round(x * 100) / 100; expect(demandWord(x) === 'Very high' || demandWord(x) === 'Beyond your STC', `${x}`).toBe(shown > PLAN_STC_MOST); }
  });
  it('goes by the figure a ride\'s page shows: the trainer\'s version, at the middle of its ranges', () => {
    for (const w of LIBRARY.filter((x) => x.kind === 'ride' && x.family !== 'test' && x.bases.includes('power'))) {
      const d = stcDemand(rideVersion(w, 'trainer', 200).blocks, 200, small.stc)!;
      expect(share(w), w.name).toBe(Math.round(d.peak * 100) / 100); expect(demandWord(share(w)), w.name).toBe(d.word);
    }
    expect(shownShare(libraryById('lib-ramp')!, small)).toBeUndefined();
  });
  it('a day outdoors goes by the road version, as the ride\'s page on that day does (24 Dec 2026)', () => {
    const r = { ftp: 200, stc: { joules: 7000, fast: 0.3 } }, w = libraryById('g-damascus-1')!, road = stcDemand(rideVersion(w, 'outdoor', 200).blocks, 200, r.stc)!;
    expect([shownShare(w, r), shownShare(w, r, 'trainer'), shownShare(w, r, 'outdoor')]).toEqual([0.83, 0.83, Math.round(road.peak * 100) / 100]);
    expect([withinStc(w, r), withinStc(w, r, 'outdoor'), mayPropose(w, r, 'outdoor')]).toEqual([false, true, true]);
    expect(proposable([w, libraryById('lib-z2-105')!], r, (x) => x === w, undefined, 'outdoor')).toContain(w);
  });
  it('where every ride for a need is above it, the one that asks least', () => {
    const hard = ['trail-vo2-4x4', 'b1-vo2-hr-5x4', 'lib-vo2-5x3'].map((x) => libraryById(x)).filter((w): w is Workout => !!w);
    expect(hard.every((w) => !withinStc(w, small))).toBe(true);
    expect(proposable(hard, small)).toEqual([leastDemand(hard, small)]);
    expect(proposable(hard, undefined)).toBe(hard);
    expect(proposable(hard, small, undefined, (w) => w === hard[0])).toEqual([hard[0]]);
  });
  it('the rides added with it are proposed only to a rider whose STC is measured', () => {
    const one = libraryById('c-vo2-4x2')!;
    expect([mayPropose(one), mayPropose(one, small), mayPropose(libraryById('trail-vo2-4x4')!), mayPropose(libraryById('trail-vo2-4x4')!, small)]).toEqual([false, true, true, false]);
  });
});

describe('a rider without a measured STC, or with one big enough for every ride', () => {
  const some = cases({ hours: [5, 8, 12], days: [4, 6] });
  it('several hundred plans: none holds a ride added for the rule but those for short days, and the rule on a big STC changes nothing in them', () => {
    expect(some.length).toBeGreaterThan(500);
    let n = 0;
    for (const c of some) {
      const p = build(c);
      expect(all(p).some((s) => (ADDED_FOR_STC.has(id(s)) && !SHORT_DAYS.has(id(s))) || NOT_PROPOSED.has(id(s)))).toBe(false);
      if (n++ % 3 === 0) expect(said(build(c, { stc: { joules: 1e9, fast: 0.4 } }))).toBe(said(p));
    }
  }, 180_000);
  it('an older plan\'s sessions are pointed at the rides they always were', () => {
    for (const x of ['c-vo2-4x2', 'c-thr-2x9', 'c-z2-30']) expect(ADDED_FOR_STC.has(snap({ ...libraryById(x)!, id: 'own', source: 'generated' }, { basis: 'power' })!.id)).toBe(false);
  });
});

describe('a rider with a small STC', () => {
  const some = cases({ hours: [5, 8], days: [4, 6], ftp: 200, where: ['weekend'] });
  it('is given no ride above the limit; the day keeps its kind, and the week its budget and most of its load', () => {
    let swaps = 0, same = 0, was = 0, is = 0, weeks = 0, fewer = 0;
    for (const c of some) {
      const a = build(c), b = build(c, { stc: small.stc });
      // A recovery or taper week fitted to what the training week before it really holds has its own load in each (planTrue, tooHeavy).
      const eased = new Set([...a.weeks, ...b.weeks].filter((w) => w.eased).map((w) => w.start)), asked = (p: Plan) => p.weeks.map((w) => [w.start, w.phase, eased.has(w.start) || p.weeks.some((x) => eased.has(x.start) && x.phase === 'taper') && w.needs?.eventWeek ? 0 : w.targetTss]);
      expect(asked(b)).toEqual(asked(a));
      expect(b.weeks.every((w) => !w.overStc)).toBe(true);
      for (const s of all(b)) if (s.kind === 'ride') { expect(share(s.workout, small, rideIn(c, s)), s.workout.name).toBeLessThanOrEqual(PLAN_STC_MOST); expect(NOT_PROPOSED.has(id(s)), s.workout.name).toBe(false); }
      b.weeks.forEach((w, i) => { weeks++; was += a.weeks[i].tss; is += w.tss; expect(w.tss).toBe(w.sessions.reduce((t, s) => t + s.tss, 0));
        if (w.sessions.filter((s) => s.type in HARD).length < a.weeks[i].sessions.filter((s) => s.type in HARD).length) fewer++; });
      for (const s of all(a)) if (s.kind === 'ride' && share(s.workout, small, rideIn(c, s)) > PLAN_STC_MOST) { swaps++; if (all(b).find((x) => x.date === s.date && x.kind === 'ride')?.type === s.type) same++; }
    }
    expect(swaps).toBeGreaterThan(100);
    expect(same / swaps).toBeGreaterThan(0.85);
    expect(is / was).toBeGreaterThan(0.97);
    expect(fewer / weeks).toBeLessThan(0.01);
  }, 120_000);
  const HARD: Record<string, true> = { tempo: true, sweetspot: true, threshold: true, vo2max: true, anaerobic: true };
  it('a week with nothing above the limit in it, in a plan with none, is as it was', () => {
    for (const c of some.filter((_, i) => i % 4 === 0)) { const a = build(c); if (all(a).every((s) => s.kind !== 'ride' || share(s.workout, small, rideIn(c, s)) <= PLAN_STC_MOST)) expect(said(build(c, { stc: small.stc }))).toBe(said(a)); }
  }, 60_000);
  it('keeps every ride a plan already placed, whatever it asks: the re-check never swaps one for that', () => {
    let kept = 0;
    for (const c of some.filter((x) => x.family === 'effective')) {
      const p = build(c), t = addDays(START, 1), without = again(c, p, 1), withIt = again(c, p, 1, { stc: small.stc });
      for (const s of all(p)) {
        if (s.date < t || s.kind !== 'ride' || share(s.workout, small, rideIn(c, s)) <= PLAN_STC_MOST || !all(without).some((x) => x.date === s.date && id(x) === id(s))) continue;
        kept++;
        expect(all(withIt).some((x) => x.date === s.date && id(x) === id(s)), `${s.date} ${s.workout.name}`).toBe(true);
      }
    }
    expect(kept).toBeGreaterThan(50);
  }, 120_000);
  it('with an STC so small that nothing for the day is under the limit, takes the ride that asks least, and says nothing of it', () => {
    const tiny = riderOf(350, 5, 0.3), c = cases({ hours: [8], days: [4], ftp: 350, where: ['weekend'] }).find((x) => x.req.goal.kind === 'vo2max')!;
    const p = build(c, { stc: tiny.stc }), over = p.weeks.flatMap((w) => w.overStc ?? []);
    expect(over.length).toBeGreaterThan(0);
    for (const x of over) expect(doesJob(libraryById(x)!, 'vo2')).toBe(true);
    expect([...p.decisions, p.advice, ...all(p).map((s) => s.reason)].join(' ')).not.toMatch(/STC|too (much|hard)/);
  });
  // The one exception to the limit (Help, "Why your plan does not offer some rides"): the least of them, and no ride above the limit but such ones.
  it('and it is the least of all that would suit the day, with every other ride of the plan inside the limit', () => {
    let seen = 0;
    for (const ftp of [300, 350]) for (const c of cases({ hours: [5, 8], days: [4, 6], ftp, where: ['weekend', 'trainer'] }).filter((x) => x.req.goal.kind === 'vo2max' && x.req.basis === 'power')) {
      const tiny = riderOf(ftp, 5, 0.3), p = build(c, { stc: tiny.stc });
      for (const w of p.weeks) for (const s of w.sessions.filter((x) => x.kind === 'ride')) {
        const at = rideIn(c, s), mine = share(s.workout, tiny, at);
        if (!w.overStc?.includes(id(s))) { expect(mine, `${s.date} ${s.workout.name}`).toBeLessThanOrEqual(PLAN_STC_MOST); continue; }
        seen++;
        expect(mine, s.workout.name).toBeGreaterThan(PLAN_STC_MOST);
        const day = c.req.availability.hours[new Date(`${s.date}T12:00:00`).getDay()] * 60;
        const suits = LIBRARY.filter((x) => x.kind === 'ride' && x.family !== 'test' && x.family === s.workout.family && !NOT_PROPOSED.has(x.id) && x.bases.includes('power') && doesJob(x, 'vo2') && contribution(x).minutes <= day && (at === 'trainer' || !forTrainerOnly(x)));
        expect(mine, `${s.date} ${s.workout.name}`).toBe(Math.min(...suits.map((x) => share(x, tiny, at))));
      }
    }
    expect(seen).toBeGreaterThan(100);
  }, 60_000);
});

describe('riders with a large STC', () => {
  it('are chosen for exactly as before', () => {
    for (const c of cases({ hours: [8], days: [4], ftp: 300, where: ['weekend'] })) expect(said(build(c, { stc: big.stc }))).toBe(said(build(c)));
  }, 60_000);
});

describe('a re-check never moves a ride above the limit (24 Dec 2026)', () => {
  const day = (n: number) => addDays(START, n), av = { hours: [3, 1.5, 1.5, 1.5, 1.5, 1.5, 3], outdoor: Array(7).fill(false) as boolean[] };
  const on = (n: number, x: string): PlannedSession => { const w = libraryById(x)!; return { date: day(n), kind: 'ride', type: w.family as never, workout: w, seconds: 3600, tss: 60, reason: 'r' }; };
  const hard = 'trail-vo2-4x4', easy = 'lib-z2-60', other = 'c-vo2-4x2', cal = [{ date: day(1), id: hard }, { date: day(3), id: easy }];
  const put = (xs: PlannedSession[], c = cal) => stayPut(xs, c, small, av, LIBRARY).map((s) => [s.date, id(s)]);
  it('it goes back to its own day, and the other day has the ride the calendar has there', () => {
    expect(share(libraryById(hard)!)).toBeGreaterThan(PLAN_STC_MOST);
    expect(put([on(1, easy), on(3, hard)])).toEqual([[day(1), hard], [day(3), easy]]);
    expect(put([on(3, hard)])).toEqual([[day(1), hard], [day(3), easy]]);
  });
  it('where the week already has that ride, the day takes the one displaced; no ride is in the week twice', () => {
    expect(put([on(1, other), on(3, hard), on(5, easy)])).toEqual([[day(1), hard], [day(3), other], [day(5), easy]]);
  });
  it('a ride for the trainer only is never what a day outdoors is given in its place', () => {
    const indoor = LIBRARY.find((w) => w.kind === 'ride' && forTrainerOnly(w) && w.family === 'recovery')!, out = { ...av, outdoor: Array(7).fill(true) as boolean[] };
    const xs = [on(1, indoor.id), on(3, hard)], where = (a: typeof av) => stayPut(xs, [{ date: day(1), id: hard }], small, a, LIBRARY).map((s) => [s.date, id(s)]);
    expect(where(av)).toEqual([[day(1), hard], [day(3), indoor.id]]);
    expect(where(out)).toEqual([[day(1), hard]]);
  });
  it('a ride within the limit may still move, and one the rider moved is on its own day already', () => {
    const within = [on(1, easy), on(3, other)]; expect(stayPut(within, [{ date: day(1), id: other }], small, av, LIBRARY)).toEqual(within);
    const here = [on(1, hard), on(3, easy)]; expect(stayPut(here, cal, small, av, LIBRARY)).toEqual(here);
    expect(stayPut(here, undefined, small, av, LIBRARY)).toBe(here);
  });
});
