import { afterEach, describe, expect, it } from 'vitest';
import { assess, type Assessment } from './assessment';
import { contribution } from './contribution';
import type { Goal } from './goals';
import { addDays } from './load';
import { setFamily } from './metrics';
import { generatePlan, type Availability, type Plan, type PlanRequest } from './planner';
import { restDaysIn } from './planTrue';
import { harderPart } from './rideReason';
import { availabilityOf, EQUIPMENT_SETS, riderAssessment } from './sweep';
import type { Profile, SessionKind } from './types';

/** The third tester's faults in what a plan says of itself, held to the plan (25 Dec 2026). */
const S = '2026-11-02';
const known: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
const nothing: Profile = { ...known, ftp: 0, lthr: 0, basis: 'hr', masters: false, hasPower: false, hasHr: false, unsure: { ftp: {}, lthr: {} } };
const fresh = (p: Profile): Assessment => assess({ today: S, profile: p, rides: [], wellness: [], planned: [] });
const event = (eventType: string, days: number): Goal => ({ kind: 'event', date: addDays(S, days), name: 'Test Ride', eventType, priority: 'A' } as Goal);
const make = (o: Partial<PlanRequest> & { goal: Goal; availability: Availability; profile?: Profile }): Plan => {
  const profile = o.profile ?? known, from = o.notBefore ?? S;
  return generatePlan({ start: S, basis: profile.basis, masters: profile.masters, assessment: { ...(profile.ftp ? riderAssessment('masters') : fresh(profile)), asOf: from }, ...o, profile } as PlanRequest);
};
const week = (hours: number, days: number, more: Partial<Availability> = {}, foot = { walk: false, run: false }): Availability => ({ ...availabilityOf(hours, days, EQUIPMENT_SETS['dumbbells+bench'], foot), ...more });
const dow = (d: string) => new Date(d + 'T00:00:00').getDay();
const loading = (p: Plan) => p.weeks.filter((w) => ['base', 'build', 'peak'].includes(w.phase));
const rides = (p: Plan) => p.weeks.flatMap((w) => w.sessions).filter((s) => s.kind === 'ride');
afterEach(() => setFamily('conventional'));

describe('standing commitments (fault 5)', () => {
  const pinned = (kind: SessionKind, hours: number, goal: Goal) => make({ goal, availability: week(6, 5, { pins: [{ dow: 2, kind }], hours: [2, .5, hours, 1, 1, 0, 2], may: { strength: true, mobility: true, walk: true, run: true } }) });
  it('a day that is always a run, a walk or a ride has one, every week', () => {
    for (const kind of ['run', 'walk', 'ride'] as const) for (const hours of [.5, .75, 1, 1.5]) for (const goal of [{ kind: 'general', weeks: 12 } as Goal, event('century', 82)]) {
      const plan = pinned(kind, hours, goal);
      for (const w of plan.weeks) { const d = addDays(w.start, 1); if (goal.kind === 'event' && d >= goal.date) continue; expect(w.sessions.some((s) => s.date === d && s.kind === kind), `${kind} ${hours} ${d}`).toBe(true); }
      expect(plan.decisions.join(' ')).toContain(`Standing commitments honored: Tuesday is always a ${kind}.`);
    }
  });
  it('and where a week cannot keep one, the plan says in how many it does', () => {
    const hr: Profile = { ...nothing, hasHr: true };   // the threshold test comes first, and no ride before it
    const plan = make({ profile: hr, goal: event('climbing', 63), availability: week(4, 5, { pins: [{ dow: 4, kind: 'ride' }] }) });
    const has = plan.weeks.filter((w) => addDays(w.start, 3) < addDays(S, 63)), kept = has.filter((w) => w.sessions.some((s) => dow(s.date) === 4 && s.kind === 'ride')).length;
    expect(kept).toBeLessThan(has.length);
    expect(plan.decisions.join(' ')).toContain(`You asked for Thursday to be always a ride. The plan has that in ${kept} of ${has.length} weeks.`);
  });
});

it('a plan ridden by feel has no harder riding in any ride, as it says (fault 6)', () => {
  for (const hours of [4, 5, 7]) for (const goal of [event('century', 89), { kind: 'general', weeks: 12 } as Goal]) {
    const plan = make({ profile: nothing, goal, availability: week(hours, 5) });
    expect(plan.decisions.join(' ')).toContain('Every ride is an easy one, ridden by feel');
    expect(rides(plan).map((s) => harderPart(s.workout)).filter(Boolean)).toEqual([]);
    expect(rides(plan).length).toBeGreaterThan(10);
  }
});

it('a recovery or taper week is lighter than the training before it, for riders with numbers and without (fault 7)', () => {
  let met = 0;
  for (const f of ['effective', 'conventional'] as const) { setFamily(f);
    for (const profile of [known, nothing]) for (const goal of [event('century', 89), { kind: 'ftp', weeks: 6, targetWatts: 250 } as Goal]) for (const hours of [4, 5]) {
      const plan = make({ profile, goal, availability: week(hours, 4), masters: true });
      for (const w of plan.weeks.filter((x) => (x.phase === 'recovery' || x.phase === 'taper') && !x.needs?.eventWeek)) {
        const before = loading(plan).filter((x) => x.start < w.start).pop()!;
        expect(w.tss, `${f} ${goal.kind} ${hours} ${w.start}`).toBeLessThan(before.tss); if (w.eased) met++;
        const taper = plan.weeks[plan.weeks.indexOf(w) - 1]; if (w.phase === 'taper' && taper.phase === 'taper') expect(w.tss).toBeLessThanOrEqual(taper.tss * 1.1);   // about level at most: the shortest rides and the short efforts leave the last one no lower
        expect(w.note).toMatch(/\d+% below/);
      }
    } }
  expect(met).toBeGreaterThan(3);
});

it('a week lighter than its usual share stays so when the plan is checked again (fault 7)', () => {
  const goal: Goal = { kind: 'ftp', weeks: 6, targetWatts: 250 }, availability = week(4, 4), plan = make({ goal, availability }), all = plan.weeks.flatMap((w) => w.sessions);
  expect(plan.weeks.some((w) => w.eased)).toBe(true);
  const layout = plan.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss, ...(w.eased ? { eased: w.eased } : {}) }));
  for (const keepBudgets of [true, false]) {
    const again = make({ goal, availability, layout, keepBudgets, planStart: S, notBefore: S, onCalendar: all.map((s) => ({ date: s.date, id: s.workout.libraryId ?? s.workout.id })) });
    for (const [i, w] of again.weeks.entries()) if (plan.weeks[i].eased) expect(Math.abs(w.targetTss - plan.weeks[i].targetTss)).toBeLessThanOrEqual(1);
  }
});

it('an event eight days away: no zeros, no test of a known FTP, and freshness only where the form says so (fault 11)', () => {
  const none: Profile = { ...known, ftp: 250, masters: false }, from = addDays(S, 4);
  const plan = generatePlan({ start: S, notBefore: from, goal: event('century', 12), availability: week(8, 5), basis: 'power', masters: false, profile: none, assessment: assess({ today: from, profile: none, rides: [], wellness: [], planned: [] }) });
  const said = plan.decisions.join(' ');
  expect(said).not.toMatch(/0 base|0 peak|starts from|A recovery week every/);
  expect(rides(plan).some((s) => s.type === 'test')).toBe(false);
  expect(plan.formOnDay).toBeLessThan(0); expect(plan.advice).not.toMatch(/leaves you fresh/); expect(plan.weeks.some((w) => /leaves you fresh/.test(w.note))).toBe(false);
  expect(said).toContain(`it is expected to be about ${Math.round(plan.projection[plan.projection.length - 1].ctl)} on the day of the event`);
});

it('a week’s rest days are the days with nothing on them but mobility (fault 14)', () => {
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  for (const profile of [known, nothing]) for (const late of [0, 3]) {
    const goal = event('century', 89), plan = make({ profile, goal, availability: week(5, 5), notBefore: addDays(S, late) });
    for (const w of plan.weeks) {
      const from = w === plan.weeks[0] ? w.sessions[0].date : addDays(S, late);   // a plan begins with its first session, on the calendar too
      const empty = [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(w.start, k)).filter((d) => d >= from && d < addDays(S, 89) && !w.sessions.some((s) => s.date === d && s.kind !== 'mobility')).length;
      expect(restDaysIn(w.start, w.sessions, { from, event: addDays(S, 89) })).toBe(empty);
      if (empty) expect(w.summary).toContain(`${NUM[empty]} rest day${empty === 1 ? '' : 's'}`); else expect(w.summary).not.toContain('rest day');
    }
  }
});

it('no run of a recovery week is longer than the runs of the training before it (fault 34)', () => {
  let met = 0;
  for (const profile of [known, nothing]) for (const hours of [.75, 1, 1.25]) for (const weeks of [8, 12]) {
    const plan = make({ profile, goal: { kind: 'general', weeks }, availability: week(6, 5, { pins: [{ dow: 2, kind: 'run' }, { dow: 3, kind: 'run' }], hours: [2, .5, hours, hours, 1, 0, 2], may: { strength: true, mobility: true, walk: false, run: true } }) });
    for (const [i, w] of plan.weeks.entries()) {
      if (w.phase !== 'recovery') continue;
      const before = [...plan.weeks.slice(0, i)].reverse().find((x) => ['base', 'build', 'peak'].includes(x.phase))!, runs = (x: typeof w) => x.sessions.filter((s) => s.kind === 'run').map((s) => contribution(s.workout).minutes);
      if (runs(before).length && runs(w).length) { met++; expect(Math.max(...runs(w))).toBeLessThanOrEqual(Math.max(...runs(before)) + 1); }
    }
  }
  expect(met).toBeGreaterThan(10);
});

it('a plan short of its goal says what its training and recovery weeks do to fitness, from its own line (fault 33)', () => {
  const plan = make({ profile: { ...known, masters: false }, assessment: riderAssessment('beginner'), goal: event('century', 136), availability: week(8, 5) }), said = plan.decisions.find((d) => / aims for a climb of no more than /.test(d))!;
  const m = /rises by about ([\d.]+) points? in a training week of this plan/.exec(said);
  expect(m).toBeTruthy();
  const at = new Map(plan.projection.map((f) => [f.date, f.ctl])), up = loading(plan).map((w) => at.get(addDays(w.start, 7))! - at.get(w.start)!);
  expect(Number(m![1])).toBeCloseTo(up.reduce((a, b) => a + b, 0) / up.length, 0);
});

it('a taper placed with an FTP check due in it is checked again as it was built, and a new one stays without it (fault 11)', () => {
  // No day has the time the check takes, so it is still due when the taper comes.
  const hr: Profile = { ...known, basis: 'hr' }, assessment: Assessment = { ...riderAssessment('masters'), ftpStatus: { ...riderAssessment('masters').ftpStatus, value: 'stale' } };
  const goal = event('gran-fondo', 47), availability = week(4, 5, { hours: [.75, .5, .75, 0, .75, 0, .75] }), plan = make({ profile: hr, assessment, goal, availability });
  expect(plan.weeks.some((w) => w.noCheck)).toBe(true);
  const all = plan.weeks.flatMap((w) => w.sessions), again = (noCheck: boolean) => make({ profile: hr, assessment, goal, availability, keepBudgets: true, planStart: S, notBefore: S,
    layout: plan.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss, ...(noCheck && w.noCheck ? { noCheck: true } : {}) })), keepQuality: { scores: plan.qualityScores, byWeek: {} }, onCalendar: all.map((s) => ({ date: s.date, id: s.workout.libraryId ?? s.workout.id })) });
  const taper = (p: Plan) => p.weeks.filter((w) => w.phase === 'taper' && !w.needs?.eventWeek);
  expect(taper(again(true)).every((w) => !w.needs!.test)).toBe(true);
  expect(taper(again(false)).some((w) => w.needs!.test)).toBe(true);
});
