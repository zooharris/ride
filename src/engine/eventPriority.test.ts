import { afterEach, describe, expect, it } from 'vitest';
import { B_EASE_DAYS, B_EASE_LOAD, C_LEAST_LOAD, cutWeek, easesFrom, LONG_EVENT_MINUTES, noHardDays, type Priority } from './eventPriority';
import { cutNote, PRIORITY_MEANS, priorityForCoach, priorityMeans, priorityWords, willChangeWords } from './priorityWords';
import { generatePlan, type Plan, type PlannedSession, type PlanRequest } from './planner';
import { diffPlan } from './adapt';
import { judgeTheDay } from './dayJudge';
import { checkChanges, type CheckContext } from '../coach/judge';
import { availabilityOf, EVENT_TYPES, riderAssessment } from './sweep';
import { addDays } from './load';
import { contribution } from './contribution';
import { isPlansOwn } from './rideReason';
import { onScale, scaleNow, setFamily, type MetricFamily } from './metrics';
import type { Goal } from './goals';
import type { PlannedWorkout, Profile, Workout } from './types';

/** An event's priority (25 Dec 2026): the rule in engine/eventPriority, held against plans for made-up riders. */
const START = '2026-11-02';   // a Monday
const HARD = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'test'];
const profile: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
interface Case { family: MetricFamily; type: string; weeks: number; dow: number; days: number; hours: number; masters: boolean; basis: 'power' | 'hr' }
const goalOf = (c: Case, priority: Priority): Goal & { kind: 'event' } => ({ kind: 'event', name: 'E', eventType: c.type as never, date: addDays(START, c.weeks * 7 + c.dow), priority });
const request = (c: Case, priority: Priority): PlanRequest => ({ start: START, goal: goalOf(c, priority), availability: availabilityOf(c.hours, c.days, ['bodyweight', 'dumbbells', 'bench'], { walk: false, run: false }), basis: c.basis, masters: c.masters, profile: { ...profile, basis: c.basis }, assessment: riderAssessment(c.masters ? 'masters' : 'beginner') });
const run = (c: Case, r: PlanRequest): Plan => { setFamily(c.family); return onScale(scaleNow(), () => generatePlan(r)); };
const build = (c: Case, p: Priority) => run(c, request(c, p));
const all = (p: Plan): PlannedSession[] => p.weeks.flatMap((w) => w.sessions);
const id = (s: PlannedSession) => s.workout.libraryId ?? s.workout.id;
const said = (c: Case, p: Priority) => `${c.family} ${c.type}, ${c.weeks} weeks and ${c.dow} days, ${c.days} days of ${c.hours} h, ${p}`;
afterEach(() => setFamily('conventional'));

const cases: Case[] = EVENT_TYPES.flatMap((type, i) => [0, 1, 2, 3, 4, 5, 6].map((dow): Case => {
  const k = i + dow;
  return { family: k % 2 ? 'effective' : 'conventional', type, weeks: [0, 3, 6, 9, 11][(i * 3 + dow) % 5], dow, days: 3 + (k % 4), hours: [5, 8, 11][k % 3], masters: k % 3 !== 0, basis: k % 5 === 4 ? 'hr' : 'power' };
})).filter((c) => c.weeks * 7 + c.dow > 0);

describe('the rule, on plans', () => {
  const plans = () => cases.map((c) => ({ c, a: build(c, 'A'), b: build(c, 'B'), t: build(c, 'C') }));
  const built = plans();

  it('A tapers in whole weeks; B and C never do, and their own week is a training week', () => {
    for (const { c, a, b, t } of built) {
      expect(a.weeks.filter((w) => w.phase === 'taper'), said(c, 'A')).toHaveLength(c.weeks === 0 ? 1 : c.weeks >= 10 ? 3 : 2);
      for (const p of [b, t]) {
        expect(p.weeks.some((w) => w.phase === 'taper' || /Taper/.test(w.label)), said(c, p.priority!)).toBe(false);
        expect(p.weeks[p.weeks.length - 1].label).toMatch(/^(Base|Build|Peak), event week$/);
        expect(p.goalDate).toBe(goalOf(c, 'B').date);
        expect(all(p).every((s) => s.date < p.goalDate)).toBe(true);
        expect(p.after != null).toBe(p === b && c.type !== 'multi-day');
      }
    }
  });
  it('the weeks before a B or C event keep the plan\'s rhythm of recovery to the last', () => {
    for (const { c, b, t } of built) for (const p of [b, t]) {
      const full = p.weeks.filter((w) => w.index <= c.weeks), every = c.masters ? 3 : 4;
      for (const w of full) expect(w.phase === 'recovery', `${said(c, p.priority!)}, week ${w.index}`).toBe(w.index % every === 0);
    }
  });
  it('two easy days follow a B event, and none an A or a C event (26 Dec 2026)', () => {
    let rides = 0;
    for (const { c, a, b, t } of built.filter((x) => x.c.type !== 'multi-day')) {
      expect([a.after, t.after], said(c, 'B')).toEqual([undefined, undefined]);
      const on = [1, 2].map((n) => addDays(b.goalDate, n)), av = availabilityOf(c.hours, c.days, ['bodyweight'], { walk: false, run: false });
      for (const d of on) {
        const here = b.after!.filter((s) => s.date === d), dow = new Date(`${d}T12:00:00`).getDay();
        // A short recovery ride where the rider's week has a ride day, and otherwise nothing.
        expect(here.length, `${said(c, 'B')} ${d}`).toBe(av.hours[dow] * 60 >= 30 && !av.noBike?.[dow] ? 1 : 0);
        for (const s of here) {
          rides++;
          expect([s.kind, s.workout.family], s.workout.name).toEqual(['ride', 'recovery']);
          expect(contribution(s.workout).minutes).toBeLessThanOrEqual(Math.min(60, av.hours[dow] * 60));
          expect(isPlansOwn(s.reason)).toBe(true);
        }
      }
      expect(b.after!.every((s) => on.includes(s.date))).toBe(true);
      if (b.after!.length === 2) expect(id(b.after![0])).not.toBe(id(b.after![1]));
      expect(b.priorityWords).toMatch(/The two days after it are easy: /);
      expect(`${a.priorityWords} ${t.priorityWords}`).not.toMatch(/after it/);
    }
    expect(rides).toBeGreaterThan(20);
    // A tour of several days: its length is not known, so nothing is planned after its date, and nothing says that it is.
    for (const { c, b } of built.filter((x) => x.c.type === 'multi-day')) { expect(b.priorityWords).not.toMatch(/after it/); expect(priorityMeans(goalOf(c, 'B'))).not.toMatch(/after it/); }
    expect(priorityMeans(goalOf({ ...cases[0], type: 'century' }, 'B'))).toMatch(/two days after it are easy/);
  });
  it('a B plan checked again has them only when it was built with them', () => {
    const c = cases.find((x) => x.weeks === 6)!, b = build(c, 'B'), layout = b.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), r = { ...request(c, 'B'), layout, notBefore: START };
    expect(run(c, r).after).toBeUndefined();
    expect(run(c, { ...r, easyAfter: true }).after).toHaveLength(b.after!.length);
    expect(noHardDays(goalOf(c, 'B'))!.to).toBe(goalOf(c, 'B').date);
    expect(noHardDays(goalOf(c, 'B'), true)!.to).toBe(addDays(goalOf(c, 'B').date, 2));
    expect(noHardDays(goalOf(c, 'C'))!.to).toBe(goalOf(c, 'C').date);
  });
  it('B and C are the same plan until the B event\'s easing begins', () => {
    for (const { c, b, t } of built) {
      const from = easesFrom(goalOf(c, 'B'))!, monday = addDays(from, -((new Date(`${from}T12:00:00`).getDay() + 6) % 7)), before = (p: Plan) => all(p).filter((s) => s.date < monday).map((s) => [s.date, id(s), s.reason]);
      if (before(b).length) expect(before(b).map((x) => x.slice(0, 2)), said(c, 'B')).toEqual(before(t).map((x) => x.slice(0, 2)));
    }
  });
  it('B: the last three days hold no hard ride and nothing over an hour, with short efforts the day before', () => {
    let openers = 0;
    for (const { c, b } of built) {
      const g = goalOf(c, 'B'), last = all(b).filter((s) => s.date >= addDays(g.date, -B_EASE_DAYS));
      for (const s of last) {
        if (s.type === 'openers') { openers++; continue; }
        if (s.type === 'test') continue;   // a test that no earlier day could hold
        expect(HARD.includes(s.workout.family), `${said(c, 'B')}: ${s.workout.name}`).toBe(false);
        expect(['strength', 'run'].includes(s.kind), said(c, 'B')).toBe(false);
        if (s.kind === 'ride') expect(contribution(s.workout).minutes).toBeLessThanOrEqual(62);
      }
      // Hard rides go on until then: the event takes the place of one of its week's.
      const wk = b.weeks[b.weeks.length - 1];
      expect(wk.sessions.filter((s) => HARD.includes(s.workout.family) && s.type !== 'openers' && s.date < addDays(g.date, -B_EASE_DAYS)).length).toBeLessThanOrEqual(Math.max(1, wk.needs!.hardSessions));
    }
    expect(openers).toBeGreaterThan(20);
  });
  it('C: the days before it ask for at least three quarters of an ordinary week\'s pace, and the event takes one hard day', () => {
    for (const { c, t } of built) {
      const wk = t.weeks[t.weeks.length - 1], share = c.dow / 7;
      expect(wk.needs!.budgetTss, said(c, 'C')).toBeGreaterThanOrEqual(Math.floor(wk.targetTss * share * C_LEAST_LOAD) - 1);
      expect(wk.needs!.budgetTss, said(c, 'C')).toBeLessThanOrEqual(Math.ceil(wk.targetTss * share) + 1);
      expect(all(t).some((s) => s.type === 'openers' || /before the event/.test(s.reason)), said(c, 'C')).toBe(false);
      // The planner's own spacing: no hard ride the day before a long one.
      if (t.demand.eventHours >= 1.5 && c.weeks) expect(wk.sessions.filter((s) => s.date === addDays(t.goalDate, -1) && s.type !== 'long' && HARD.includes(s.workout.family) && wk.sessions.some((x) => x !== s && HARD.includes(x.workout.family))), said(c, 'C')).toEqual([]);
    }
  });
  it('C: an event on a Monday is seen from the Sunday before it: no hard ride that day, and none of 90 minutes before a long event (25 Dec 2026)', () => {
    let seen = 0;
    for (const family of ['conventional', 'effective'] as const) for (const type of EVENT_TYPES) for (const weeks of [3, 5, 8]) for (const [hours, days] of [[8, 4], [10, 5], [13, 6]]) {
      const c: Case = { family, type, weeks, dow: 0, days, hours, masters: weeks !== 5, basis: 'power' }, r = request(c, 'C');
      // Each day has room for a hard ride, and Sunday the most: without the event it would take the long one.
      const p = run(c, { ...r, availability: { ...r.availability, hours: r.availability.hours.map((h, i) => (i === 0 ? 4 : i === 6 ? 3 : h ? Math.max(h, 1.25) : 0)) } }), eve = addDays(p.goalDate, -1);
      for (const x of all(p).filter((s) => s.kind === 'ride' && s.date === eve)) {
        seen++;
        expect(HARD.includes(x.workout.family) && contribution(x.workout).work >= 10, `${said(c, 'C')}: ${x.workout.name}`).toBe(false);
        if (p.demand.eventHours * 60 >= LONG_EVENT_MINUTES) expect(x.seconds / 60, said(c, 'C')).toBeLessThan(90);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
  it('the hours the plan\'s weeks fill leave out a week that the event cut short (25 Dec 2026)', () => {
    let said1 = 0, short = 0;
    for (const { c, b, t } of built) for (const p of [b, t]) {
      if (!p.fix || !/more riding each week, on top of this plan, would/.test(p.fix) || /would keep it at/.test(p.fix)) continue;
      const from = easesFrom(goalOf(c, p.priority!))!, whole = p.weeks.filter((w) => w.phase !== 'recovery' && !(w === p.weeks[0] && w.sessions[0]?.date > w.start) && addDays(w.start, 6) < from);
      const filled = whole.length ? whole.reduce((n, w) => n + w.hours, 0) / whole.length : 0, given = availabilityOf(c.hours, c.days, [], { walk: false, run: false }).hours.reduce((n, h) => n + h, 0);
      short++;
      expect(/already fill/.test(p.fix), `${said(c, p.priority!)}: ${filled} of ${given}. ${p.fix}`).toBe(filled >= given * 0.85);
      if (/already fill/.test(p.fix)) said1++;
    }
    expect([short > 10, said1 > 0]).toEqual([true, true]);
  });
  it('training is not given up for them: over the plan, C holds at least the load of B, and B more than A where there is a taper to lose', () => {
    const load = (p: Plan) => all(p).reduce((x, s) => x + s.tss, 0), sum = (f: (x: (typeof built)[number]) => number) => built.filter((x) => x.c.weeks > 0).reduce((x, y) => x + f(y), 0);
    expect(sum((x) => load(x.b))).toBeGreaterThan(sum((x) => load(x.a)) * 1.03);
    expect(sum((x) => load(x.t))).toBeGreaterThan(sum((x) => load(x.b)) * 1.01);
    expect(sum((x) => x.a.formOnDay)).toBeGreaterThan(sum((x) => x.b.formOnDay)); expect(sum((x) => x.b.formOnDay)).toBeGreaterThan(sum((x) => x.t.formOnDay));
  });
  it('what is said is true of the plan', () => {
    for (const { c, a, b, t } of built) {
      const left = c.weeks * 7 + c.dow;
      expect(b.priorityWords, said(c, 'B')).toContain(left === 1 ? 'eases for the day before it' : `eases for the ${['', '', 'two', 'three'][Math.min(3, left)]} days before it`);
      expect(b.priorityWords).toContain('does not taper fully');
      expect(/Until then/.test(b.priorityWords!)).toBe(left > 3);
      expect(t.priorityWords).toContain('does not ease for it'); expect(/longest ride/.test(t.priorityWords!)).toBe(t.demand.eventHours >= 1.5);
      expect(a.priorityWords).toMatch(/^This is an A event, your main goal\./); if (c.weeks) expect(a.priorityWords).toContain(c.weeks >= 10 ? 'for two weeks' : 'for a week');
      // The verdict: B is judged when its easing begins, as A is when its taper does; C is not judged at all.
      expect(b.requiredCtl).toBe(a.requiredCtl); const eased = b.projection.find((f) => f.date === easesFrom(goalOf(c, 'B'))) ?? b.projection[b.projection.length - 1];
      expect(b.projectedCtl, said(c, 'B')).toBe(Math.round(eased.ctl)); if (left > 3) expect(b.advice + b.decisions.join()).toContain('when the plan begins to ease');
      expect([t.requiredCtl, t.verdict]).toEqual([0, 'no-target']); expect(t.advice).toContain(`about ${t.projectedCtl} on the day`); expect(t.advice).not.toMatch(/taper|on track|short of/i);
      for (const p of [b, t]) { expect(`${p.advice} ${p.decisions.join(' ')}`, said(c, p.priority!)).not.toMatch(/before the taper|start of the taper|[1-9] taper/); expect(p.demand.why).toContain('before the event'); }
      const eases = b.weeks.filter((w) => /the days are easy|Every day before it is easy|in the week before/.test(w.note));
      expect(eases.length, said(c, 'B')).toBeGreaterThan(0); expect(t.weeks[t.weeks.length - 1].note).toMatch(/hard days/);
    }
  });
});

describe('a week cut short', () => {
  const c = cases.find((x) => x.weeks === 9)!, full = { ...build(c, 'B').weeks[0].needs!, budgetTss: 350, hardSessions: 2, longRideSeconds: 7200, secondLongRideSeconds: 3600 };
  it('counts a C event\'s load toward the week, down to the least share', () => {
    const at = (tss: number, days = 6) => cutWeek(full, { days, biggestDay: true, event: { tss, minutes: 60, ease: false } }).budgetTss;
    expect([at(20), at(80), at(300)]).toEqual([300, 270, Math.round(300 * C_LEAST_LOAD)]);
  });
  it('gives up the longest ride to a long event, and one hard day to any', () => {
    const long = cutWeek(full, { days: 6, biggestDay: true, event: { tss: 200, minutes: 240, ease: false } }), short = cutWeek(full, { days: 6, biggestDay: true, event: { tss: 90, minutes: 70, ease: false } });
    expect([long.longRideSeconds, long.secondLongRideSeconds, long.hardSessions]).toEqual([3600, 0, 1]); expect([short.longRideSeconds, short.secondLongRideSeconds, short.hardSessions]).toEqual([7200, 3600, 1]);
  });
  it('eases a B event\'s days to the last taper week\'s load, for days instead of weeks', () => { expect([B_EASE_DAYS, B_EASE_LOAD]).toEqual([3, 0.45]); });
});

/** The plan checked again on a later morning with nothing changed, as the app does it (recheck-stability.test). */
function changesOn(c: Case, p: Plan, r: PlanRequest, t: string): string[] {
  const workouts = new Map<string, Workout>(all(p).map((s) => [s.workout.id, s.workout])), cal = all(p).map((s, k): PlannedWorkout => ({ id: `p${k}`, date: s.date, workoutId: s.workout.id, basis: c.basis, status: 'planned', planId: 'x', reason: s.reason }));
  const byWeek: Record<string, never[]> = {};
  for (const w of p.weeks) for (const s of w.sessions) if (s.date >= t && s.kind === 'ride' && HARD.slice(0, 5).includes(s.workout.family)) (byWeek[w.start] ??= []).push(s.workout.family as never);
  const monday = addDays(t, -((new Date(`${t}T12:00:00`).getDay() + 6) % 7));
  const again = run(c, { ...r, start: p.weeks[0].start, notBefore: t, planStart: all(p)[0].date, layout: p.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss })), keepBudgets: true, keepQuality: { scores: p.qualityScores, byWeek },
    onCalendar: all(p).filter((s) => s.date >= t).map((s) => ({ date: s.date, id: id(s) })), recentPicks: all(p).filter((s) => s.date < t && s.date >= addDays(monday, -21)).map((s) => ({ date: s.date, id: id(s) })), pastSessions: all(p).filter((s) => s.date < t) });
  return onScale(scaleNow(), () => diffPlan(cal.filter((x) => x.date >= t), workouts, again, t)).map((x) => `${t}: ${x.date} ${x.kind} ${x.before ?? '-'} → ${x.after ?? '-'}`);
}

describe('the re-check around the event', () => {
  it('offers no ride in the days that ease for a B event, and in the weeks before no more than it offers in any training week', () => {
    // On the same evidence a re-check still offers a small swap now and then in a training week, whatever the plan (recheck-stability
    // holds one rider to none). The weeks of a B or C event are training weeks, so they are held to that rate: an A plan's, in its middle.
    const rate = { A: [0, 0], B: [0, 0], C: [0, 0] }, inEasing: string[] = [];
    for (const c of cases.filter((x) => x.weeks >= 6)) for (const pr of ['A', 'B', 'C'] as const) {
      const r = request(c, pr), p = run(c, r);
      for (const back of pr === 'A' ? [38, 34, 32, 30, 29] : [10, 6, 4, 2, 1]) {
        const off = changesOn(c, p, r, addDays(p.goalDate, -back));
        rate[pr][0]++; rate[pr][1] += off.length;
        if (pr === 'B') inEasing.push(...off.filter((x) => x.includes(' ride ') && x.slice(12, 22) >= addDays(p.goalDate, -B_EASE_DAYS)).map((x) => `${said(c, pr)}: ${x}`));
      }
    }
    expect(inEasing).toEqual([]); expect(rate.B[0]).toBeGreaterThan(100);
    for (const pr of ['B', 'C'] as const) expect(rate[pr][1] / rate[pr][0], JSON.stringify(rate)).toBeLessThan(rate.A[1] / rate.A[0] * 1.25);
  }, 240_000);
  const c = cases.find((x) => x.weeks >= 6 && x.dow === 5)!, date = goalOf(c, 'B').date;
  it('the app\'s own judge moves no hard ride into a B event\'s easing or onto an event\'s day', () => {
    const t = addDays(date, -4), judged = (p: Priority) => judgeTheDay({ date: t, readiness: { score: 30, drivers: [{ name: 'HRV', effect: 'down', normal: 60 }] } as never, setAside: false, loads: [], hours: [2, 2, 2, 2, 2, 2, 2], rides: [], noHard: noHardDays(goalOf(c, p)),
      week: [{ id: 'q', date: t, kind: 'ride', name: 'Hard', family: 'threshold', minutes: 60, done: false, handPlaced: false }] }).changes.find((x) => x.action === 'move')?.toDate;
    expect(judged('C')).toBe(addDays(t, 1));
    const b = judged('B'); expect(b == null || b > date).toBe(true);
  });
  it('and neither does the coach, who is told what the priority means', () => {
    const t = addDays(date, -4), ctx: CheckContext = { today: t, horizon: 13, sessions: [], workouts: [{ ref: 'W1', id: 'h', kind: 'ride', name: 'Hard', minutes: 60, key: 'h', hard: true }, { ref: 'W2', id: 'e', kind: 'ride', name: 'Easy', minutes: 45, key: 'e' }], noHard: noHardDays(goalOf(c, 'B')) };
    const put = (workout: string, d: string) => checkChanges([{ date: d, action: 'add', kind: 'ride', workout, why: '' } as never], ctx).ok.length;
    expect([put('W1', t), put('W1', addDays(date, -3)), put('W1', date), put('W2', addDays(date, -2)), put('W1', addDays(date, 1))]).toEqual([1, 0, 0, 1, 1]);
    expect(priorityForCoach(goalOf(c, 'B'), 'B')).toContain(`from ${addDays(date, -3)} until the event`); expect(priorityForCoach(goalOf(c, 'C'), 'C')).toContain('do not lighten a day because the event is near');
    expect(priorityForCoach(goalOf(c, 'B'), undefined)).toMatch(/^priority A.*marked it B/);
  });
});

describe('the words', () => {
  it('the form says one sentence for each', () => { for (const p of ['A', 'B', 'C'] as const) { expect(PRIORITY_MEANS[p].startsWith(p)).toBe(true); expect(PRIORITY_MEANS[p].match(/\./g)).toHaveLength(1); } });
  it('the edit page says what a plan built for another priority becomes, and nothing when it is the same', () => {
    const g = (priority: Priority): Goal => ({ kind: 'event', name: 'E', eventType: 'century', date: '2027-01-23', priority });
    expect(willChangeWords(g('A'), undefined)).toBeUndefined(); expect(willChangeWords(g('B'), 'B')).toBeUndefined();
    expect(willChangeWords(g('B'), undefined)).toMatch(/built for an A event\. Saving builds it for a B event: only the last three days/); expect(willChangeWords(g('A'), 'C')).toMatch(/full taper/);
  });
  it('nothing is said of a cut week for an A event, or of a week that is not cut', () => {
    const g = (priority: Priority): Goal => ({ kind: 'event', name: 'E', eventType: 'century', date: '2027-01-05', priority });   // a Tuesday
    expect(cutNote(g('A'), '2027-01-04')).toBeUndefined(); expect(cutNote(g('B'), '2026-12-21')).toBeUndefined(); expect(cutNote(g('B'), '2026-12-28')).toContain('From Saturday on'); expect(cutNote(g('C'), '2026-12-28')).toBeUndefined();
  });
  it('with a day or none left, the B sentence keeps to them', () => { const w = (date: string) => priorityWords({ priority: 'B', date, weeks: [{ start: '2027-01-04', phase: 'build' }], from: '2027-01-06' }); expect(w('2027-01-07')).toContain('the day before it'); expect(w('2027-01-08')).toContain('two days'); });
});
