import { addDays } from './load';
import { plural } from './plural';
import { fixedNumbers } from './metrics';
import type { Phase, Plan, PlanRequest, PlanWeek } from './planner';
import type { SessionKind } from './types';

/**
 * What a plan says of itself, worked out from the plan as it came out, and the two checks that keep its weeks what their
 * names say they are (25 Dec 2026, the third tester).
 */

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ALWAYS: Record<string, string> = { ride: 'always a ride', walk: 'always a walk', run: 'always a run', strength: 'always strength', mobility: 'always mobility' };
const dayOf = (date: string) => new Date(date + 'T00:00:00').getDay();
const daysOf = (weekStart: string) => [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(weekStart, k));

/** Which days of a plan can hold a session at all: from its first day (once placed, that of its first session), before its event, and none away. */
export interface PlanDays { from: string; event?: string; away?: Array<{ from: string; to: string }> }
const isIn = (d: string, o: PlanDays) => d >= o.from && !(o.event && d >= o.event) && !(o.away ?? []).some((r) => d >= r.from && d <= r.to);

/**
 * The rest days of a week: the days that can have a session and have none but mobility, as Help says. The one count
 * (25 Dec 2026): the plan as built counted the days it had set aside for rest and left out those on which nothing fitted, and
 * the calendar counted the days with nothing at all, so a week with "one rest day" had three once it was placed.
 */
export const restDaysIn = (weekStart: string, sessions: Array<{ date: string; kind: SessionKind }>, o: PlanDays): number =>
  daysOf(weekStart).filter((d) => isIn(d, o) && !sessions.some((s) => s.date === d && s.kind !== 'mobility')).length;

/** Which of the rider's standing commitments the plan keeps, and in how many of the weeks where one is not kept. */
export function pinWords(pins: Array<{ dow: number; kind: SessionKind | 'rest' }>, weeks: Array<Pick<PlanWeek, 'start' | 'sessions'>>, o: PlanDays): string {
  const kept: string[] = [], missed: string[] = [];
  for (const p of pins) {
    const days = weeks.map((w) => ({ w, d: daysOf(w.start).find((d) => dayOf(d) === p.dow)! })).filter((x) => isIn(x.d, o));
    const held = days.filter(({ w, d }) => (p.kind === 'rest' ? !w.sessions.some((s) => s.date === d && s.kind !== 'mobility') : w.sessions.some((s) => s.date === d && s.kind === p.kind))).length;
    const says = p.kind === 'rest' ? 'a rest day' : ALWAYS[p.kind] ?? p.kind;
    if (held === days.length) kept.push(`${DAY[p.dow]} is ${says}`);
    else missed.push(`You asked for ${DAY[p.dow]} to be ${says}. The plan has that in ${held ? `${held} of ${plural(days.length, 'week')}` : 'none of its weeks'}.`);
  }
  return [kept.length ? `Standing commitments honored: ${kept.join(', ')}.` : '', ...missed].filter(Boolean).join(' ');
}

const loading = (w: Pick<PlanWeek, 'phase' | 'needs'>) => (w.phase === 'base' || w.phase === 'build' || w.phase === 'peak') && !w.needs?.eventWeek && !w.needs?.mostlyAway;
/** The share of the training week before it that a recovery or taper week is given (needs.ts). */
const shareOf = (phase: Phase, first: boolean, tapers: number) => (phase === 'recovery' ? 0.6 : first && tapers >= 2 ? 0.55 : 0.45);

/** A recovery week holds at least a tenth less than the training before it and after it, and a taper week than the training and the taper before it. */
const LIGHTER = 0.9;

/**
 * The recovery and taper weeks that came out no lighter, or hardly lighter, than the training they follow, each with the
 * load it is to be fitted to instead. A week's load is a share of what the training week before it was meant to hold. Where
 * the days given are too short for that, the training week holds less than it was meant to and the recovery week holds all of
 * its share, so the two came out alike, or the wrong way round. The share is then taken of what the training week really
 * holds. A recovery week is also set lighter than the training weeks after it, but never on account of a training week that
 * is itself lighter than a recovery week should be, and the second taper week is set lighter than the first.
 */
export function tooHeavy(weeks: PlanWeek[], startsLate: boolean): Map<string, number> {
  const out = new Map<string, number>(), whole = weeks.filter((w, i) => loading(w) && w.tss > 0 && !(i === 0 && startsLate) && !((w.needs?.budgetTss ?? w.targetTss) < w.targetTss * 0.95));   // a week cut short, by a late start or before an event, is not one to measure by
  const tapers = weeks.filter((w) => w.phase === 'taper' && !w.needs?.eventWeek);
  for (const w of weeks) {
    if ((w.phase !== 'recovery' && w.phase !== 'taper') || w.needs?.eventWeek || w.needs?.mostlyAway || !(w.tss > 0)) continue;
    const before = whole.filter((x) => x.start < w.start).pop();
    if (!before) continue;
    const later = w.phase === 'recovery' ? Math.min(Infinity, ...whole.filter((x) => x.start > w.start && x.tss * LIGHTER >= before.tss * 0.6).map((x) => x.tss)) : Infinity;
    const taperBefore = w.phase === 'taper' ? tapers[tapers.indexOf(w) - 1] : undefined, most = Math.min(before.tss, later, taperBefore && taperBefore.tss > 0 ? taperBefore.tss : Infinity) * LIGHTER;
    if (w.tss <= most) continue;
    out.set(w.start, Math.min(w.targetTss - 1, Math.round(Math.min(before.tss * shareOf(w.phase, w === tapers[0], tapers.length), most))));
  }
  return out;
}

/** The longest run in the training week before, minutes; undefined when it has none. */
export function lastRun(weeks: PlanWeek[]): number | undefined {
  const before = [...weeks].reverse().find(loading), runs = (before?.sessions ?? []).filter((s) => s.kind === 'run').map((s) => s.seconds / 60);
  return runs.length ? Math.max(...runs) : undefined;
}

const day = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const one = (x: number) => `${x.toFixed(1)} ${x.toFixed(1) === '1.0' ? 'point' : 'points'}`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Why a plan that ends short of the goal climbs more slowly than its own limit (fault 33): what its training weeks and its
 * recovery weeks do to fitness, from its own line, and whether the days given are what holds the training weeks back.
 */
export function climbWords(plan: Pick<Plan, 'weeks' | 'projection'>, from: string): string {
  const at = new Map(plan.projection.map((f) => [f.date, f.ctl]));
  const change = (w: PlanWeek) => { const a = at.get(w.start), b = at.get(addDays(w.start, 7)); return w.start >= from && a != null && b != null ? b - a : undefined; };
  const of = (ws: PlanWeek[]) => ws.map(change).filter((x): x is number => x != null);
  const train = plan.weeks.filter((w) => loading(w) && w.start >= from), up = of(train), down = of(plan.weeks.filter((w) => w.phase === 'recovery'));
  if (up.length < 2 || mean(up) < 0.05) return '';
  const held = train.reduce((t, w) => t + w.tss, 0) < train.reduce((t, w) => t + w.targetTss, 0) * 0.93;
  const eases = !down.length ? '' : mean(down) <= -0.05 ? `, and falls by about ${one(-mean(down))} in ${down.length === 1 ? 'the recovery week' : 'a recovery week'}` : mean(down) < mean(up) ? `, and by ${mean(down) < 0.05 ? 'almost nothing' : `about ${one(mean(down))}`} in ${down.length === 1 ? 'the recovery week' : 'a recovery week'}` : '';
  return ` On average, your fitness rises by about ${one(mean(up))} in a training week of this plan${eases}.${held ? ' The sessions that fit the days you gave hold less training than the plan aims for.' : ''}`;
}

/**
 * The last look at a plan's own sentences (25 Dec 2026): what a template says that this plan does not bear out is taken
 * out or said from the plan. A plan for an event eight days away gave "0 base weeks, 0 build, 0 peak", two different
 * figures for fitness on the same date, and "leaves you fresh for the day" beside a form below the fresh window.
 */
export function saidTruly(plan: Plan, req: Pick<PlanRequest, 'goal' | 'start' | 'notBefore' | 'assessment'>): Plan {
  const from = req.notBefore && req.notBefore > req.start ? req.notBefore : req.start;
  const onlyTaper = req.goal.kind === 'event' && plan.weeks.length > 0 && plan.weeks.every((w) => w.phase === 'taper');
  const noWeek = !plan.weeks.some((w) => w.phase === 'recovery' || ((w.phase === 'base' || w.phase === 'build' || w.phase === 'peak') && !w.needs?.eventWeek));
  const tired = req.goal.kind === 'event' && plan.formOnDay < fixedNumbers().form.fresh;
  const end = plan.projection[plan.projection.length - 1], now = Math.round(req.assessment.fitness.ctl);
  const decisions = plan.decisions.map((d) => {
    if (noWeek && /^0 base weeks, 0 build, 0 peak, 0 recovery/.test(d)) return `There is no full week of training before the event, so the plan has no base, build or peak weeks.${onlyTaper ? ' It is all taper.' : ''}`;
    if (!plan.weeks.some((w) => w.phase === 'recovery')) d = d.replace(/^A recovery week every \d weeks(?: for a [a-z ]+)?\. /, '');
    if (onlyTaper && end && /^Your fitness is \d+ today/.test(d)) return `Your fitness is ${now} today${req.assessment.fitness.ctl ? '' : ', because no training is on record yet'}${plan.requiredCtl ? `, and the goal needs about ${plan.requiredCtl}` : ''}. If you do every session, it is expected to be about ${Math.round(end.ctl)} on the day of the event, ${day(end.date)}.`;
    return / aims for a climb of no more than /.test(d) ? `${d}${climbWords(plan, from)}` : d;
  });
  const calm = (t: string) => (tired ? t.replace(': it keeps you riding a little and leaves you fresh for the day', ': it keeps you riding a little') : t);
  const weeks = tired ? plan.weeks.map((w) => ({ ...w, note: w.note.replace('keeps your legs moving and leaves you fresh.', 'keeps your legs moving.') })) : plan.weeks;
  return { ...plan, weeks, decisions, advice: calm(plan.advice), ...(plan.fix ? { fix: calm(plan.fix) } : {}) };
}
