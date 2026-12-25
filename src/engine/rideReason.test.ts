import { afterEach, describe, expect, it } from 'vitest';
import { assess } from './assessment';
import { contribution } from './contribution';
import { eventDateProblem } from './goals';
import { addDays } from './load';
import { setFamily } from './metrics';
import { tooMuchWords } from './planWords';
import { generatePlan, type Plan } from './planner';
import { chosenReason, easyReason, hardReason, harderPart, holds, longHow, reasonFor } from './rideReason';
import { availabilityOf } from './sweep';
import type { Goal } from './goals';
import type { Profile, Workout } from './types';
import { LIBRARY } from '../library/workouts';

/** Every reason beside a ride is true of that ride (24 Dec 2026, the tester's faults 5, 6, 7, 45, 46, 47, 8, 62 and 63). */
const START = '2026-12-21';
const P: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
const by = (id: string) => LIBRARY.find((w) => w.id === id) as Workout;
afterEach(() => setFamily('conventional'));
const plan = (goal: Goal, hours: number, days: number, basis: 'power' | 'hr' = 'power', notBefore?: string): Plan =>
  generatePlan({ start: START, notBefore, goal, availability: availabilityOf(hours, days, ['bodyweight', 'trainer'], { walk: false, run: false }), basis, masters: true, profile: { ...P, basis }, assessment: assess({ today: notBefore ?? START, profile: { ...P, basis }, rides: [], wellness: [], planned: [] }) });
const event = (date: string, eventType = 'century'): Goal => ({ kind: 'event', date, name: 'E', eventType, priority: 'A' } as Goal);

describe('the sentences', () => {
  it('a hard ride: the week’s minutes are the week’s, the ride’s are its own', () => {
    const sully = LIBRARY.find((w) => w.kind === 'ride' && w.name === 'Sully')!;
    expect(hardReason(sully, { tempo: 34 }, 'power')).toBe('Tempo: this week asks for about 34 minutes at tempo, which is brisk but sustainable, and this ride has 30 minutes of them.');
    expect(hardReason(sully, {}, 'power')).toBe('Tempo: this week asks for hard riding, and this ride has 30 minutes at tempo, which is brisk but sustainable.');
    expect(hardReason(by('trail-ss-4x15'), { sweetspot: 40 }, 'hr')).toBe('Sweet spot: this week asks for hard riding, and this ride has 60 minutes just under your threshold.');
  });
  it('an easy ride: its zone, and the harder part it has', () => {
    expect(easyReason(by('b1-z2-rolling-60'))).toBe('An easy ride with 12 minutes at tempo in it. It is part of the week’s easy riding.');
    expect(easyReason(by('b1-rec-35'))).toBe('A recovery ride, wholly in zone 1. It keeps your legs moving and adds very little fatigue.');
    expect(easyReason(by('lib-z2-120'))).toBe('An easy ride, mostly in zone 2. It is part of the week’s easy riding.');
    expect(easyReason(by('g-back-bay-1'))).toContain('4 short sprints');
  });
  it('a long ride with sweet spot in it does not say steady zone 2', () => {
    expect(longHow(by('b1-ss-rolling-150'))).toMatch(/^Most of it is easy, and it has 48 minutes just under your FTP\./);
    expect(longHow(by('trail-long-150'))).toBe('Ride it at a steady, easy pace in zone 2, and eat from the first half hour on.');
  });
});

describe('a session already on the calendar, with the sentence an earlier version stored', () => {
  const entry = (reason: string, more = {}) => ({ reason, basis: 'power' as const, ...more });
  it('says it again from the ride', () => {
    const sully = LIBRARY.find((w) => w.kind === 'ride' && w.name === 'Sully')!;
    expect(reasonFor(entry('Tempo: this week asks for 34 minutes at tempo, brisk but sustainable.'), sully)).toBe(hardReason(sully, { tempo: 34 }, 'power'));
    expect(reasonFor(entry('Easy riding: the rest of the week’s load, in zone 2.'), by('b1-rec-35'))).toBe(easyReason(by('b1-rec-35')));
    expect(reasonFor(entry('The long ride: 2½ hours, with tempo late, building toward 3 hours later in the plan. Steady zone 2, fuel from the first half hour.'), by('b1-ss-rolling-150')))
      .toBe('The long ride: 2½ hours, building toward 3 hours later in the plan. Most of it is easy, and it has 48 minutes just under your FTP. Eat from the first half hour on.');
  });
  it('one the rider replaced says so; a coach’s own reason stands; one moved is not for the day after the long ride', () => {
    const w = by('b1-rec-35');
    for (const r of ['Sweet spot: this week asks for 37 minutes just under FTP.', easyReason(w), easyReason(w, { afterLong: true }), 'The long ride: 2 hours.']) expect(reasonFor(entry(r, { replacedAt: 'x' }), w)).toBe(chosenReason('ride'));
    expect(reasonFor(entry('Your legs were flat on Tuesday, so this is lighter.', { replacedAt: 'x' }), w)).toMatch(/^Your legs/);
    expect(reasonFor(entry(easyReason(w, { afterLong: true }), { movedFrom: START }), w)).toBe(easyReason(w));
    expect(reasonFor(entry('x'), undefined)).toBe('x');
  });
});

describe('across made-up plans', () => {
  it('no reason claims what its ride is not', () => {
    let hard = 0, easy = 0, long = 0, longestSaid = 0;
    for (const f of ['conventional', 'effective'] as const) {
      setFamily(f);
      for (const [goal, h, d] of [[event(addDays(START, 87)), 7, 5], [event(addDays(START, 87), 'group-ride'), 10, 6], [{ kind: 'ftp', weeks: 12, targetWatts: 250 }, 5, 4], [{ kind: 'vo2max', weeks: 10 }, 9, 6], [{ kind: 'general', weeks: 12 }, 4, 3]] as Array<[Goal, number, number]>) for (const basis of ['power', 'hr'] as const) {
        const p = plan(goal, h, d, basis);
        let top = 0;
        for (const w of p.weeks) for (const s of w.sessions) {
          if (/^Mobility: the plan gives/.test(s.reason) || /^A rest day with/.test(s.reason)) expect(s.workout.name).not.toMatch(/travel day|(before|after) (the|strength)/i);
          if (s.kind !== 'ride') continue;
          const has = holds(s.workout);
          expect(s.reason).not.toMatch(/Steady zone 2|the rest of the week’s load/);
          const m = /and this ride has (\d+) minutes/.exec(s.reason);
          if (m) { hard++; expect(Number(m[1])).toBe(Math.round(has.minutes[has.top!])); }
          const asked = /asks for about (\d+) minutes/.exec(s.reason);
          if (asked) expect(Number(asked[1])).toBe(w.needs!.minutes[has.top!]);
          if (/^(An easy ride|A recovery ride)/.test(s.reason)) { easy++; expect(/ in it/.test(s.reason)).toBe(!!harderPart(s.workout, basis)); if (/wholly in zone 1/.test(s.reason)) expect(has.zone1).toBeGreaterThanOrEqual(0.9); }
          if (/^(The long ride|The second long)/.test(s.reason)) { long++; if (/zone 2/.test(s.reason)) expect(harderPart(s.workout, basis)).toBeUndefined(); }
          if (/the longest in this plan|as long as the rides in this plan get/.test(s.reason)) { top++; expect(contribution(s.workout).minutes).toBeGreaterThanOrEqual(p.longestPlanned / 60 - 1); }
        }
        expect(top).toBeLessThanOrEqual(1); longestSaid += top;
        const over = /by up to (\d+) minutes/.exec(p.decisions.join(' ')), av = availabilityOf(h, d, [], { walk: false, run: false });
        const days = new Map<string, number>(); for (const s of p.weeks.flatMap((w) => w.sessions)) days.set(s.date, (days.get(s.date) ?? 0) + s.seconds / 60);
        const most = Math.round(Math.max(...[...days].map(([date, min]) => min - av.hours[new Date(date + 'T00:00:00').getDay()] * 60)));
        expect(over ? Number(over[1]) : 0).toBe(most > 2 ? most : 0);
      }
    }
    expect(hard).toBeGreaterThan(50); expect(easy).toBeGreaterThan(100); expect(long).toBeGreaterThan(50); expect(longestSaid).toBeGreaterThan(5);
  });
});

describe('an event’s date', () => {
  it('a date gone by, today, or before the plan starts is refused in words; any other is planned', () => {
    expect(eventDateProblem('2026-11-01', '2026-12-24')).toMatch(/has passed/); expect(eventDateProblem('2026-12-24', '2026-12-24')).toMatch(/is today/);
    expect(eventDateProblem('2027-01-10', '2026-12-24', '2027-01-12')).toMatch(/starts on or after/); expect(eventDateProblem('2026-12-25', '2026-12-24')).toBeUndefined();
  });
  it('near dates: what the plan can do is said, and never how many more weeks would do it', () => {
    for (const [days, says] of [[1, /no full week of training/], [6, /no full week of training/], [16, /one full week|no full week/], [30, /full weeks? of training before the event/]] as Array<[number, RegExp]>) {
      const now = '2026-12-24', p = plan(event(addDays(now, days)), 7, 5, 'power', now);
      expect(p.advice).toMatch(says); if (days < 7) expect(p.advice).not.toMatch(/expected to reach about|longer slot/); expect(p.advice).not.toMatch(/more weeks? would|Short:|NaN|Invalid/);
    }
    expect(plan(event(addDays(START, 60)), 5, 5).advice).not.toMatch(/more weeks would close/);
  });
  it('with no training on record the plan does not say what the data show', () => {
    const p = plan(event(addDays(START, 87)), 7, 5);
    expect(p.decisions[0]).toMatch(/Your rides do not show yet what holds you back most/); expect(p.decisions.join(' ')).not.toMatch(/your data show is holding/);
  });
  it('form in the Too much range is said, on the days it is drawn', () => {
    const line = [-5, -40, -45, -3].map((tsb, i) => ({ date: addDays(START, i), ctl: 10, atl: 10 - tsb, tsb }));
    expect(tooMuchWords(line)).toMatch(/^On 2 days between Dec 22 and Dec 23, form falls into the Too much range\./);
    expect(tooMuchWords([line[0]])).toBeUndefined();
  });
});
