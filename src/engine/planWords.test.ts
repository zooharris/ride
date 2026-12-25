import { harderPart } from './rideReason';
import { afterEach, describe, expect, it } from 'vitest';
import { assess, hm, type Assessment } from './assessment';
import { contribution } from './contribution';
import { demand, type Goal } from './goals';
import { addDays, fitnessSeries } from './load';
import { fixedNumbers, metricNames, midSentence, setFamily, type MetricFamily } from './metrics';
import { generatePlan, type Plan, type PlanRequest, type PlanWeek } from './planner';
import { weeksWords } from './planWords';
import { hoursWords } from './shop';
import { availabilityOf, EQUIPMENT_SETS, riderAssessment } from './sweep';
import type { Profile } from './types';

/**
 * Every sentence the plan page writes about a plan is held here to the plan's own figures (24 Dec 2026), for made-up
 * riders and goals. A new rider was told that the long ride was "building toward 4¾ hours" in a plan whose longest ride
 * was 2h02, that the plan "climbs about 4.0 points a week" when it rose by 2.7, and that a taper of 17% less was "half".
 */
const START = '2026-11-02';
const base: Profile = { name: 'S', ftp: 230, lthr: 158, maxHr: 178, restingHr: 52, weightKg: 82, basis: 'power', masters: true, units: 'imperial', rideDays: [0, 6], hoursPerWeek: 7 };
const unknown: Profile = { ...base, ftp: 0, lthr: 0, basis: 'hr', masters: false, hasPower: true, hasHr: true, unsure: { ftp: {}, lthr: {} } };
const nothing = (profile: Profile): Assessment => assess({ today: START, profile, rides: [], wellness: [], planned: [] });
const RIDERS: Array<{ name: string; profile: Profile; a: Assessment; hours: number[] }> = [
  { name: 'masters', profile: base, a: riderAssessment('masters'), hours: [6, 12] },
  { name: 'beginner', profile: { ...base, masters: false }, a: riderAssessment('beginner'), hours: [4, 8] },
  { name: 'new, no numbers', profile: unknown, a: nothing(unknown), hours: [4, 7] },
  { name: 'new, heart rate only', profile: { ...unknown, hasPower: false }, a: nothing({ ...unknown, hasPower: false }), hours: [4, 7] },
  { name: 'new, no sensors', profile: { ...unknown, hasPower: false, hasHr: false }, a: nothing({ ...unknown, hasPower: false }), hours: [6] },
];
const event = (eventType: string, days: number): Goal => ({ kind: 'event', date: addDays(START, days), name: 'Test Ride', eventType, priority: 'A' } as Goal);
const GOALS: Goal[] = [event('century', 136), event('climbing', 63), event('time-trial', 96), event('gran-fondo', 47), { kind: 'ftp', weeks: 12, targetWatts: 250 }, { kind: 'endurance', weeks: 10, targetHours: 4 }, { kind: 'weight', weeks: 9 }, { kind: 'general', weeks: 12 }];

interface Case { name: string; plan: Plan; req: PlanRequest }
const CASES: Record<MetricFamily, Case[]> = { conventional: [], effective: [] };
for (const f of ['conventional', 'effective'] as const) {
  setFamily(f);
  for (const r of RIDERS) for (const goal of GOALS) for (const hours of r.hours) for (const late of [0, 3]) {
    const req: PlanRequest = { start: START, notBefore: addDays(START, late), goal, availability: availabilityOf(hours, 5, EQUIPMENT_SETS['dumbbells+bench'], { walk: true, run: false }), basis: r.profile.basis, masters: r.profile.masters, profile: r.profile, assessment: { ...r.a, asOf: addDays(START, late) } };
    CASES[f].push({ name: `${f}, ${r.name}, ${goal.kind === 'event' ? `${goal.eventType} ${goal.date}` : goal.kind}, ${hours} h, from ${req.notBefore}`, plan: generatePlan(req), req });
  }
}
setFamily('conventional');
afterEach(() => setFamily('conventional'));

/** Every plan, with its family in force. */
const each = (check: (c: Case) => void) => { for (const f of ['conventional', 'effective'] as const) { setFamily(f); for (const c of CASES[f]) try { check(c); } catch (e) { (e as Error).message = `${c.name}: ${(e as Error).message}`; throw e; } } };
const day = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const loading = (w: PlanWeek) => ['base', 'build', 'peak'].includes(w.phase);
const rides = (p: Plan) => p.weeks.flatMap((w) => w.sessions.filter((s) => s.kind === 'ride').map((s) => ({ w, s })));
const HARD = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'];
/** How often each kind of sentence was met, so that a check cannot pass because its sentence went away. */
const met = (n: Record<string, number>, k: string) => { n[k] = (n[k] ?? 0) + 1; };

describe('the plan page’s sentences hold for the plan beside them', () => {
  it('fitness: where it starts, where the plan takes it and how fast, are the plan’s own line', () => {
    const n: Record<string, number> = {};
    each(({ plan, req }) => {
      const now = Math.round(req.assessment.fitness.ctl), taper = plan.weeks.find((w) => w.phase === 'taper' && !w.needs?.eventWeek)?.start ?? plan.weeks.find((w) => w.phase === 'taper')?.start;
      const end = taper ? plan.projection.find((f) => f.date === taper)! : plan.projection[plan.projection.length - 1];
      const s = plan.decisions.find((d) => /^Your fitness is/.test(d))!;
      expect(s).toContain(`Your fitness is ${now}`);
      expect(plan.projectedCtl).toBe(Math.round(end.ctl));
      const said = /expected to take it to about (\d+).*?, (\w+ \d+)(?:, which is about ([\d.]+) points? a week on average)?\./.exec(s);
      if (said) {
        met(n, 'line');
        expect(Number(said[1])).toBe(Math.round(end.ctl)); expect(said[2]).toBe(day(end.date));
        if (said[3]) expect(Math.abs(Number(said[3]) - (Number(said[1]) - req.assessment.fitness.ctl) / ((Date.parse(end.date) - Date.parse(plan.projection[0].date)) / (7 * 864e5)))).toBeLessThan(0.12);
      }
      const wanted = /Reaching (\d+) by then would take about ([\d.]+) points? a week/.exec(s);
      if (wanted) { met(n, 'more'); expect(plan.requiredCtl).toBeGreaterThan(plan.projectedCtl); expect(Number(wanted[1])).toBe(plan.requiredCtl); expect(Number(wanted[2])).toBeGreaterThan(Number(said![3] ?? 0)); }
    });
    expect(n.line).toBeGreaterThan(40); expect(n.more).toBeGreaterThan(10);
  });

  it('the verdict: the figures, the longest ride and the form on the day', () => {
    each(({ plan, req }) => {
      const longest = Math.max(0, ...rides(plan).map((x) => x.s.seconds));
      expect(plan.longestPlanned).toBe(longest);
      if (/The longest planned ride (is|reaches)/.test(plan.advice)) expect(plan.advice).toContain(longest >= 3600 ? `${Math.floor(longest / 3600)}h` : `${Math.round(longest / 60)} min`);
      if (req.goal.kind === 'event') {
        expect(plan.projection[plan.projection.length - 1].date).toBe(req.goal.date);
        expect(plan.advice).toContain(`Form on the day projects at ${plan.formOnDay > 0 ? '+' : ''}${plan.formOnDay}, `);
        expect(plan.formOnDay).toBe(Math.round(plan.projection[plan.projection.length - 1].tsb) || 0);
      }
      const v = plan.requiredCtl ? (plan.projectedCtl >= plan.requiredCtl ? 'on-track' : plan.projectedCtl >= plan.requiredCtl * 0.9 ? 'close' : 'short') : 'no-target';
      expect(plan.verdict).toBe(v); expect(!!plan.fix).toBe(v === 'close' || v === 'short');
      expect(`${plan.advice} ${plan.decisions.join(' ')}`).not.toMatch(/below says|above says|by half|building toward/);
    });
  });

  it('fault 6: what would close a gap is worked out from the figures beside it: more weeks only on a line that rises, more riding by the line itself', () => {
    const n: Record<string, number> = {};
    each(({ plan, req }) => {
      if (!plan.fix) return;
      const now = Math.round(req.assessment.fitness.ctl), gap = plan.requiredCtl - plan.projectedCtl, taper = plan.weeks.find((w) => w.phase === 'taper')?.start;
      const end = taper ? plan.projection.find((f) => f.date === taper)! : plan.projection[plan.projection.length - 1], days = Math.round((Date.parse(end.date) - Date.parse(plan.projection[0].date)) / 864e5);
      const weeks = /about (\d+) more weeks?/.exec(plan.fix)?.[1];
      if (weeks) { met(n, 'weeks'); const rate = (plan.projectedCtl - now) / (days / 7); expect(rate).toBeGreaterThan(0); expect(Number(weeks) * rate).toBeGreaterThanOrEqual(gap - 1e-9); expect((Number(weeks) - 1) * rate).toBeLessThan(gap); }
      if (plan.projectedCtl <= now) { met(n, 'flat'); expect(plan.fix).not.toMatch(/at the pace of this plan/i); }
      if (/lets your fitness ease/.test(plan.fix)) expect(plan.projectedCtl).toBeLessThan(now);
      if (/keeps your fitness where it is/.test(plan.fix)) expect(plan.projectedCtl).toBe(now);
      const h = /[Aa]bout (half an hour|an hour|\d+½? hours) more riding each week/.exec(plan.fix)?.[1];
      if (h) {
        met(n, 'hours'); const hours = h === 'half an hour' ? 0.5 : h === 'an hour' ? 1 : parseFloat(h) + (h.includes('½') ? 0.5 : 0);
        // The line again, with that much more load on every day.
        const line = fitnessSeries(Array.from({ length: days }, (_, i) => ({ date: addDays(plan.projection[0].date, i + 1), tss: hours * fixedNumbers().load.budgetHour / 7 })), addDays(plan.projection[0].date, 1), end.date);
        const more = line[line.length - 1].ctl; expect(more).toBeGreaterThanOrEqual(gap - 0.6); if (hours > 0.5) expect(more * (hours - 0.5) / hours).toBeLessThan(gap + 0.3);
      }
      const whole = plan.weeks.filter((w, i) => loading(w) && !(i === 0 && w.sessions[0]?.date > w.start)), filled = whole.reduce((t, w) => t + w.hours, 0) / (whole.length || 1), given = req.availability.hours.reduce((t, h) => t + h, 0);
      if (/training weeks already fill/.test(plan.fix)) { met(n, 'full'); expect(filled).toBeGreaterThanOrEqual(given * 0.85 - 0.01); }
      expect(`${plan.advice}`).not.toMatch(/first fix|the ceiling|would close the rest/);
    });
    expect(n.weeks).toBeGreaterThan(5); expect(n.hours).toBeGreaterThan(40); expect(n.flat).toBeGreaterThan(0); expect(n.full).toBeGreaterThan(5);
  });

  it('fault 11: fewer hard rides than asked for: in how many weeks, and what those weeks really lacked', () => {
    let some = 0;
    each(({ plan, req }) => {
      const s = plan.decisions.find((d) => /fewer hard rides than the goal/.test(d));
      if (!s) return;
      some++;
      const said = /^In (one|\d+) weeks?/.exec(s)![1], hard = (w: PlanWeek) => w.sessions.filter((x) => HARD.includes(x.type) || x.type === 'test' || x.type === 'openers').length;
      const whole = plan.weeks.filter((w) => !w.needs?.eventWeek && !(req.notBefore! > w.start) && hard(w) < w.needs!.hardSessions);
      expect(whole.length).toBeGreaterThanOrEqual(said === 'one' ? 1 : Number(said));
      // Where no other day is long enough, no easy ride is on a day that is.
      if (/^In .*? ask for\. The reason is that no other day has the 45 minutes/.test(s)) expect(whole.some((w) => w.sessions.every((x) => x.kind !== 'ride' || x.type !== 'endurance' || (req.availability.hours[new Date(x.date + 'T00:00:00').getDay()] ?? 0) * 60 < 45))).toBe(true);
    });
    expect(some).toBeGreaterThan(3);
  });

  it('fault 12: a week’s line and its notes name a hard ride as the ride’s own reason does', () => {
    const NAMED: Array<[RegExp, RegExp]> = [[/^Tempo:/, /tempo/], [/^Sweet spot:/, /sweet spot/], [/^Threshold work:/, /threshold/], [/^VO2max work:/, /VO2max/], [/^Short, sharp efforts:/, /sprints|short, sharp efforts/]];
    let some = 0;
    each(({ plan }) => { for (const w of plan.weeks) for (const s of w.sessions.filter((x) => x.kind === 'ride' && HARD.includes(x.type))) {
      const m = NAMED.find(([r]) => r.test(s.reason));
      if (!m) continue;
      some++;
      expect(/hard days? \((.*?)\)/.exec(w.summary!)![1], `${s.workout.name}: ${s.reason}`).toMatch(m[1]);
      if (/Its hard riding is/.test(w.note)) expect(w.note).toMatch(m[1]);
    } });
    expect(some).toBeGreaterThan(500);
  });

  it('the goal’s own paragraph, the recovery weeks and the longest day hold for the plan', () => {
    const n: Record<string, number> = {};
    each(({ plan, req }) => {
      const training = plan.weeks.filter((w) => loading(w) && !(w === plan.weeks[0] && w.sessions[0]?.date > w.start)), hard = training.map((w) => w.sessions.filter((x) => x.kind === 'ride' && HARD.includes(x.type)).length);
      const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six'], why = plan.demand.why;
      const k = /Its training weeks have (?:(up to|\w+)(?: or)? )?(\w+) hard rides?/.exec(why);
      if (k) { met(n, 'weight'); expect(NUM[Math.max(...hard)]).toBe(k[2]); if (/fitness rises as well/.test(why)) expect(plan.projectedCtl).toBeGreaterThan(Math.round(req.assessment.fitness.ctl)); }
      expect(why).not.toMatch(/one quality session|grow steadily/);
      const g = /longest ride of the week goes from (\S+(?: min)?) to (\S+(?: min)?)\./.exec(why);
      if (g) { met(n, 'grows'); const longs = training.map((w) => Math.max(...w.sessions.filter((x) => x.kind === 'ride').map((x) => x.seconds))); expect([hm(longs[0]), hm(Math.max(...longs))]).toEqual([g[1], g[2]]); expect(Math.max(...longs)).toBeGreaterThan(longs[0]); }
      const r = plan.decisions.find((d) => /recovery week comes/.test(d));
      if (r) { met(n, 'recovery'); const seq = plan.weeks.filter((w) => !w.needs?.eventWeek).map((w) => w.phase), runs: number[] = []; let c = 0; for (const p of seq) if (p === 'recovery') { if (c) runs.push(c); c = 0; } else c++;
        const m = /after (\w+)(?: to (\w+))? training/.exec(r)!; expect(m[1]).toBe(NUM[Math.min(...runs)] ?? 'seven'); expect(m[2] ?? m[1]).toBe(NUM[Math.max(...runs)] ?? 'seven'); }
      const slot = /The longest day in your week has (\S+?)(,|\.) /.exec(plan.advice);
      if (slot) { met(n, 'slot'); expect(hm(Math.max(...req.availability.hours) * 3600)).toBe(slot[1]); expect(Math.max(...req.availability.hours) * 3600).toBeLessThan(plan.demand.requiredLongest); }
      if (/you have already ridden in the last eight weeks/.test(plan.advice)) { met(n, 'usual'); expect(req.assessment.longestRide.value).toBeGreaterThan(Math.max(...req.availability.hours) * 3600); }
    });
    for (const k of ['weight', 'grows', 'recovery', 'slot']) expect(n[k], k).toBeGreaterThan(5);
  });

  it('a long ride: its own length, and only a longer ride that is really ahead of it', () => {
    const n: Record<string, number> = {};
    each(({ plan }) => {
      const longs = rides(plan).filter((x) => /^(The long ride|The second long day)/.test(x.s.reason));
      for (const { w, s } of longs) {
        const minutes = contribution(s.workout).minutes;
        expect(s.reason).toContain(`: ${hoursWords(minutes)}`);
        expect(/Most of it is easy, and it has|full sentences, with .* in it/.test(s.reason)).toBe(!!harderPart(s.workout));
        const toward = /building toward (.*?) later in the plan/.exec(s.reason)?.[1];
        if (toward) { met(n, 'toward'); const later = rides(plan).filter((x) => x.w.start > w.start && loading(x.w)).map((x) => contribution(x.s.workout).minutes); expect(later.some((m) => hoursWords(m) === toward && m > minutes)).toBe(true); expect(Math.max(...later)).toBeGreaterThan(minutes); }
        if (/the longest in this plan|as long as the rides in this plan get/.test(s.reason)) { met(n, 'longest'); expect(minutes).toBeGreaterThanOrEqual(Math.max(...longs.map((x) => contribution(x.s.workout).minutes)) - 1); }
      }
      for (const { w, s } of rides(plan)) if (/and shorter than last week’s/.test(s.reason)) {
        met(n, 'shorter'); const before = plan.weeks[plan.weeks.indexOf(w) - 1];
        expect(s.seconds).toBeLessThan(Math.max(...before.sessions.filter((x) => x.kind === 'ride').map((x) => x.seconds)));
      }
    });
    expect(n.toward).toBeGreaterThan(20); expect(n.longest).toBeGreaterThan(20); expect(n.shorter).toBeGreaterThan(10);
  });

  it('each week’s line: its kind of riding, and its load against the week it names', () => {
    const n: Record<string, number> = {};
    each(({ plan }) => {
      const part = (w: PlanWeek) => !!w.sessions[0] && w.sessions[0].date > w.start;
      const whole = plan.weeks.filter((w) => loading(w) && !(w === plan.weeks[0] && part(w)));
      plan.weeks.forEach((w, i) => {
        expect(w.note).not.toMatch(/half,|sixty|each week adds/);
        if (loading(w) && /every ride in it is easy or long/.test(w.note)) expect(w.sessions.some((s) => HARD.includes(s.type))).toBe(false);
        if (/Its hard riding is/.test(w.note)) expect(w.sessions.some((s) => HARD.includes(s.type))).toBe(true);
        const m = /Its ((?:training|Effective) [lL]oad) is (?:(\d+)% (below|above)|about the same as) (.*?)\.$/.exec(w.note);
        if (!m) return;
        const of = m[4] === 'the biggest week of the plan' ? Math.max(...whole.map((x) => x.tss)) : plan.weeks.slice(0, i).reverse().find((x) => whole.includes(x))!.tss;
        const p = Math.round((1 - w.tss / of) * 100);
        expect(m[1]).toBe(midSentence(metricNames().load));
        met(n, `${w.phase} ${m[3] ?? 'same'}`);
        if (m[2]) expect(m[3] === 'below' ? p : -p).toBe(Number(m[2])); else expect(Math.abs(p)).toBeLessThan(3);
      });
    });
    expect(n['taper below']).toBeGreaterThan(20); expect(n['recovery below']).toBeGreaterThan(20);
  });

  it('the bars of the weekly loads: the biggest week, and the recovery weeks only when every one is lighter', () => {
    each(({ plan }) => {
      const s = weeksWords(plan.weeks), big = /The biggest week is the week of (.*?), at (\d+)\./.exec(s)!;
      expect(Number(big[2])).toBe(Math.max(...plan.weeks.filter(loading).map((w) => w.tss)));
      expect(plan.weeks.some((w) => day(w.start) === big[1] && w.tss === Number(big[2]))).toBe(true);
      const lighter = plan.weeks.every((w, i) => w.phase !== 'recovery' || !i || w.tss < plan.weeks[i - 1].tss);
      if (/lighter than the week before it/.test(s)) expect(lighter).toBe(true);
      expect(s).not.toMatch(/climbs/);
    });
  });

  it('the first week’s reasons: strength, walks, two long rides, fewer hard rides', () => {
    each(({ plan }) => {
      const all = plan.decisions.join(' '), first = plan.weeks[0].sessions;
      if (/No strength session fitted/.test(all)) expect(first.some((s) => s.kind === 'strength')).toBe(false);
      const twice = /Strength (once|twice)/.exec(all); if (twice) expect(first.filter((s) => s.kind === 'strength')).toHaveLength(twice[1] === 'once' ? 1 : 2);
      if (/with a light pack later/.test(all)) expect(plan.weeks.some((w) => w.sessions.some((s) => s.kind === 'walk' && !!contribution(s.workout).packKg))).toBe(true);
      const training = plan.weeks.filter(loading), two = training.filter((w) => w.sessions.filter((s) => s.type === 'long').length >= 2);
      const said = /Two long rides (?:in every training week|in (\d+) of the (\d+) training weeks)/.exec(all);
      expect(!!said).toBe(two.length > 0);
      if (said?.[1]) expect([Number(said[1]), Number(said[2])]).toEqual([two.length, training.length]); else if (said) expect(two).toHaveLength(training.length);
      if (/second one is kept shorter/.test(all)) for (const w of two) { const [a, b] = w.sessions.filter((s) => s.type === 'long').map((s) => s.seconds).sort((x, y) => y - x); expect(b).toBeLessThan(a); }
      const form = /Your form is expected to be about ([+-]?\d+) at the end of it/.exec(all); if (form) expect(Number(form[1])).toBe(plan.formOnDay);
      const mob = plan.weeks.flatMap((w) => w.sessions).filter((s) => s.kind === 'mobility');
      if (/Mobility follows .*strength/.test(all)) expect(mob.some((s) => /after lifting/.test(s.reason))).toBe(true);
    });
  });

  it('what the goal asks for is said of the goal, not of the plan', () => {
    setFamily('effective');
    expect(demand(event('century', 90), base, riderAssessment('masters')).why).toMatch(/at an Effective Intensity of 0\.\d\d, which is an Effective Load of roughly \d+ in one day.*It also calls for one training ride/);
  });
});

describe('a rider whose FTP is not known', () => {
  const plans = () => CASES.conventional.filter((c) => c.name.includes('new, no numbers'));
  it('opens with the Ramp Test on the first riding day, whatever the days and the goal; the rest of that week is easy, by feel', () => {
    for (const { name, plan } of plans()) {
      const all = rides(plan), tests = all.filter((x) => x.s.workout.family === 'test');
      expect(tests.map((x) => x.s.workout.id), name).toEqual(['lib-ramp']);
      expect(all[0].s.workout.id, name).toBe('lib-ramp');
      const week = all.filter((x) => x.w === tests[0].w && x !== all[0]);
      expect(week.every((x) => !HARD.includes(x.s.type) && contribution(x.s.workout).work <= 5), name).toBe(true);
      expect(week.every((x) => /by feel/.test(x.s.reason)), name).toBe(true);
      expect(plan.decisions.join(' '), name).toMatch(/The Ramp Test is on your first riding day, .*because your FTP is not known yet/);
      expect(all.some((x) => HARD.includes(x.s.type)), name).toBe(true);   // the harder rides start once it has given them their targets
    }
  });
  it('a new rider with 6 hours, short weekdays and a plan begun on a Thursday, as the tester had: with and without the trainer ticked', () => {
    for (const equipment of [['bodyweight'], ['bodyweight', 'trainer']] as const) for (const notBefore of ['2026-12-23', '2026-12-26', '2026-12-27']) {
      const plan = generatePlan({ start: '2026-12-21', notBefore, goal: { kind: 'event', date: '2027-03-18', name: 'Century', eventType: 'century', priority: 'A' }, basis: 'hr', masters: false, profile: unknown,
        availability: { hours: [2, 0.25, 0.75, 0.25, 0.75, 0, 2], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: [...equipment], pins: [] }, assessment: { ...nothing(unknown), asOf: notBefore } });
      expect(rides(plan)[0].s.workout.id).toBe('lib-ramp');
      expect(rides(plan).filter((x) => x.s.workout.family === 'test')).toHaveLength(1);
    }
  });
  it('by heart rate only: the threshold heart-rate test on the first riding day long enough for it, and no ride before it', () => {
    const cases = CASES.conventional.filter((c) => c.name.includes('heart rate only')).map((c) => c.plan);
    // Weekdays of 45 minutes cannot hold a 55-minute test: it is on the Saturday, and the days before it are rest.
    const short = generatePlan({ start: '2026-12-21', goal: event('century', 136), basis: 'hr', masters: false, profile: { ...unknown, hasPower: false }, assessment: nothing({ ...unknown, hasPower: false }),
      availability: { hours: [2, 0.25, 0.75, 0.25, 0.75, 0, 2], outdoor: [true, false, false, false, false, false, true], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight'], pins: [] } });
    expect(rides(short)[0].s.date).toBe('2026-12-26');
    for (const plan of [...cases, short]) {
      const all = rides(plan), week = all.filter((x) => x.w === all[0].w).slice(1);
      expect(all.filter((x) => x.s.workout.family === 'test').map((x) => x.s.workout.id)).toEqual(['lib-lthr-30']);
      expect(all[0].s.workout.id).toBe('lib-lthr-30');
      expect(week.every((x) => !HARD.includes(x.s.type) && contribution(x.s.workout).work <= 5 && /by feel/.test(x.s.reason))).toBe(true);
      expect(all.some((x) => HARD.includes(x.s.type))).toBe(true);
      expect(plan.decisions.join(' ')).toMatch(/The threshold heart-rate test is on your first riding day, .*because your threshold heart rate is not known yet/);
    }
  });
  it('no day long enough for the test: the plan says so, and every ride stays easy', () => {
    const plan = generatePlan({ ...CASES.conventional.find((c) => c.name.includes('heart rate only'))!.req, availability: { hours: [0.75, 0, 0.75, 0, 0.75, 0, 0.75], outdoor: [false, false, false, false, false, false, false], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight'], pins: [] } });
    expect(rides(plan).some((x) => x.s.workout.family === 'test' || HARD.includes(x.s.type))).toBe(false);
    expect(plan.decisions.join(' ')).toContain('but no day in your week has the 55 minutes it takes. Every ride is an easy one, ridden by feel, until that number is known.');
  });
  it('with nothing to measure with: no test, none promised, and every ride easy to the end', () => {
    for (const { name, plan } of CASES.conventional.filter((c) => c.name.includes('no sensors'))) {
      expect(rides(plan).some((x) => x.s.workout.family === 'test' || HARD.includes(x.s.type) || x.s.type === 'openers'), name).toBe(false);
      const said = `${plan.decisions.join(' ')} ${plan.advice} ${plan.demand.why}`;
      expect(said, name).toContain('No test is in this plan.'); expect(said, name).not.toMatch(/Ramp Test|heart-rate test|test in week|sweet spot/i);
    }
  });
  it('a known threshold heart rate gives the first week its targets; the test is still first', () => {
    const profile: Profile = { ...unknown, lthr: 160, unsure: { ftp: {} } };
    const plan = generatePlan({ start: START, goal: { kind: 'general', weeks: 8 }, availability: availabilityOf(8, 5, ['bodyweight'], { walk: false, run: false }), basis: 'hr', masters: false, profile, assessment: nothing(profile) });
    expect(rides(plan)[0].s.workout.id).toBe('lib-ramp');
    expect(rides(plan).filter((x) => x.w === plan.weeks[0]).some((x) => /by feel/.test(x.s.reason))).toBe(false);
  });
  it('a known FTP that nothing recent confirms brings one test, as it always has, and its sentence gives the day; a confirmed one brings none', () => {
    let some = 0;
    for (const value of ['stale', 'fresh'] as const) for (const { req } of CASES.conventional.filter((c) => !c.name.includes('new,'))) {
      const a = req.assessment, plan = generatePlan({ ...req, assessment: { ...a, ftpStatus: { value, confidence: 'good', note: 'Recent hard rides agree with the FTP in use, so no test is needed yet.' } } });
      const tests = rides(plan).filter((x) => x.s.workout.family === 'test'), said = plan.decisions.filter((d) => /test/i.test(d)).join(' ');
      expect(tests.length).toBeLessThanOrEqual(value === 'stale' && req.goal.kind !== 'weight' ? 1 : 0);
      if (tests.length) { some++; expect(said).toMatch(/^A test is planned for .*, because no recent hard ride shows whether your FTP is still right\.$/); expect(said).toContain(day(tests[0].s.date)); } else expect(said).not.toMatch(/A test is planned/);
    }
    expect(some).toBeGreaterThan(30);
  });
});

describe('the week of the event', () => {
  it('is in the plan: nothing on the day or after it, short easy rides and rest before it, and a week that says so', () => {
    each(({ plan, req }) => {
      if (req.goal.kind !== 'event') return;
      const last = plan.weeks[plan.weeks.length - 1], date = req.goal.date;
      expect(last.needs?.eventWeek).toBe(true);
      expect(date >= last.start && date <= addDays(last.start, 6)).toBe(true);
      expect(plan.weeks.flatMap((w) => w.sessions).every((s) => s.date < date)).toBe(true);
      expect(last.sessions.every((s) => s.seconds <= 62 * 60)).toBe(true);
      expect(last.summary).toMatch(/Test Ride\.$/);
      const taper = plan.weeks[plan.weeks.length - 2];
      if (taper.phase === 'taper') expect(last.tss).toBeLessThan(taper.tss);
    });
  });
  it('an event on any day of the week, close or far', () => {
    for (let d = 10; d < 40; d++) {
      const plan = generatePlan({ ...CASES.conventional[0].req, notBefore: START, goal: event('century', d) });
      expect(plan.weeks.map((w) => w.start)).toEqual(Array.from({ length: Math.floor(d / 7) + 1 }, (_, i) => addDays(START, i * 7)));
      expect(plan.weeks.flatMap((w) => w.sessions).every((s) => s.date < addDays(START, d))).toBe(true);
    }
  });
});
