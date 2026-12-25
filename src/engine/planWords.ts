import { fixedNumbers, metricNames, midSentence } from './metrics';
import { contribution } from './contribution';
import { hardWord } from './rideReason';
import type { PlannedSession, PlanWeek } from './planner';
import type { Goal } from './goals';
import { formZone } from './formZones';
import type { Fitness } from './types';
import { cutNote } from './priorityWords';

/**
 * What the plan page says about a plan (24 Dec 2026). Every sentence here is worked out from the plan as it was built:
 * until then several were templates ("volume drops by half", "climbs about 4.0 points a week") that the plan beside them
 * did not bear out. planWords.test.ts builds plans for made-up riders and goals and holds each sentence to their figures.
 */

const day = (iso: string, withWeekday = false) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { ...(withWeekday ? { weekday: 'long' as const } : {}), month: 'short', day: 'numeric' });
export const forDate = day;
/** When fitness is judged: at the start of an A event's taper, when a B event's plan begins to ease, or at the end. */
export type Eases = boolean | 'days';
export const whenWords = (tapers: Eases) => (tapers === 'days' ? ' when the plan begins to ease' : tapers ? ' at the start of the taper' : ' at the end of the plan');
const points = (x: number) => `${x.toFixed(1)} ${x.toFixed(1) === '1.0' ? 'point' : 'points'}`;
const loading = (w: Pick<PlanWeek, 'phase'>) => w.phase === 'base' || w.phase === 'build' || w.phase === 'peak';

/** What the plan does to fitness, from its own line: where it starts, where it ends up and how fast that is. */
export function fitnessWords(o: { now: number; required: number; projected: number; from: string; by: string; tapers: Eases; max: number; raised: boolean }): string {
  const now = Math.round(o.now), weeks = (Date.parse(o.by) - Date.parse(o.from)) / (7 * 864e5), rate = weeks >= 1 ? (o.projected - now) / weeks : 0;
  const pace = rate >= 0.05 ? `, which is about ${points(rate)} a week on average` : '';
  const line = `Your fitness is ${now} today${o.now ? '' : ', because no training is on record yet'}${o.required ? `, and the goal needs about ${o.required}` : ''}. If you do every session, the plan is expected to take it to about ${o.projected}${whenWords(o.tapers)}, ${day(o.by)}${pace}.`;
  if (!(o.required > o.projected)) return line;
  const limit = ` The plan aims for a climb of no more than ${points(o.max)} in a training week${o.raised ? ', a little above the usual limit because your record shows that you recover well' : ''}.`;
  return `${line}${limit}${weeks >= 1 ? ` Reaching ${o.required} by then would take about ${points((o.required - now) / weeks)} a week on average.` : ''}`;
}

/** The plan's reason about fitness when it is already what the goal needs: what the plan does with it, from the plan's own line. */
export function alreadyFitWords(goal: Goal, fitness: number, required: number, projected: number, tapers: Eases): string {
  const now = Math.round(fitness), by = projected - now;
  const does = by < -2 ? `The training in this plan is less than it takes to stay at that level, so your fitness is expected to ease to about ${projected}${whenWords(tapers)}.`
    : by <= 2 ? `It holds your fitness close to where it is: about ${projected}${whenWords(tapers)}.`
      : `It still adds training, so your fitness is expected to be about ${projected}${whenWords(tapers)}.`;
  return `Your fitness is ${now}, already ${now > required ? 'above' : 'at'} the ${required} that ${goal.kind === 'event' ? 'the event' : 'the goal'} needs, so the plan does not have to raise it. ${does}`;
}

const HARD = new Set(['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic']);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** Hard riding in a week, by kind, in the order it is ridden. */
const hardKinds = (sessions: PlannedSession[]) => [...new Set(sessions.filter((s) => s.kind === 'ride' && HARD.has(s.type)).map((s) => hardWord(s.workout, s.type)))];
const under = (x: number, of: number) => Math.round((1 - x / of) * 100);

/**
 * More riding each week, on top of a plan, that would raise its fitness by `gap` on the day it is judged, `days` from now:
 * the fitness line's own sum turned round (load.ts fitnessSeries), at the load of an hour of a plan's riding. In half hours.
 */
export function hoursToClose(gap: number, days: number): number {
  const perDay = gap / (1 - (1 - 1 / 42) ** Math.max(1, days));
  return Math.max(0.5, Math.ceil(perDay * 7 / fixedNumbers().load.budgetHour * 2 - 0.05) / 2);
}
const hourWords = (h: number): string => (h === 0.5 ? 'half an hour' : h === 1 ? 'an hour' : `${Math.floor(h)}${h % 1 ? '½' : ''} hours`);

/**
 * What would close the gap between where a plan takes fitness and what the goal needs (24 Dec 2026). "3 more weeks would
 * close the rest" stood on plans whose own line was flat. More weeks are spoken of only where the plan's own figures rise,
 * at the pace those figures give, and for no more weeks than it has; more riding is the fitness line's own sum.
 * All the figures are the whole numbers shown beside it.
 */
export function closeGap(o: { now: number; projected: number; required: number; days: number; event: boolean; /** An event the plan eases for over its last week: an A event. */ freshForIt?: boolean; trainingWeeks: number; /** Hours that a whole training week of the plan fills, on average, and the hours the rider gave. */ filled: number; given: number }): string {
  const now = Math.round(o.now), gap = o.required - o.projected, hours = hourWords(hoursToClose(gap, o.days));
  if (now >= o.required) return `About ${hours} more riding each week, on top of this plan, would keep it at ${o.required}.`;
  if (o.event && !o.trainingWeeks) return `There is no full week of training before the event, which is too little time to raise your fitness. This plan does not try to${o.freshForIt === false ? '' : ': it keeps you riding a little and leaves you fresh for the day'}.`;
  if (o.event && o.trainingWeeks < 4) return `There ${o.trainingWeeks === 1 ? 'is one full week' : `are ${o.trainingWeeks} full weeks`} of training before the event, and fitness rises slowly, so most of what you will have on the day you have already.`;
  const more = `about ${hours} more riding each week, on top of this plan, would`, full = o.given && o.filled >= o.given * 0.85 ? ` The plan’s training weeks already fill ${o.filled >= o.given ? `the ${hourWords(Math.round(o.given * 2) / 2)}` : `about ${hourWords(Math.round(o.filled * 2) / 2)} of the ${hourWords(Math.round(o.given * 2) / 2)}`} you gave, so that takes more time in your week.` : '';
  const rate = (o.projected - now) / (o.days / 7), weeks = Math.ceil(gap / rate);
  if (o.projected - now < 1) return `This plan ${o.projected < now ? 'lets your fitness ease a little' : 'keeps your fitness where it is'}, so more weeks of it would not close the gap. ${more.charAt(0).toUpperCase()}${more.slice(1)}.${full}`;
  if (weeks > o.trainingWeeks) return `At the pace of this plan, more weeks alone would not close the gap soon. ${more.charAt(0).toUpperCase()}${more.slice(1)}.${full}`;
  return o.event ? `At the pace of this plan, reaching ${o.required} would take about ${weeks} more ${weeks === 1 ? 'week' : 'weeks'} than there ${o.trainingWeeks === 1 ? 'is' : 'are'} before the event. Or ${more} reach it in time.${full}`
    : `At the pace of this plan, about ${weeks} more ${weeks === 1 ? 'week' : 'weeks'} would close the gap. Or ${more} close it by then.${full}`;
}

/** Weeks that hold fewer hard rides than the goal asks for, and what was missing in each: worked out from those weeks. */
export function fewerHardWords(stops: Array<'no-day' | 'rest' | 'beside'>): string | undefined {
  if (!stops.length) return undefined;
  const why = { beside: 'the only day left for another one is next to a hard or long day, and an easy ride there does more good', rest: 'the other days with enough time are kept for rest', 'no-day': 'no other day has the 45 minutes that a hard ride needs' };
  const kinds = [...new Set(stops)], of = (k: keyof typeof why) => stops.filter((s) => s === k).length, week = (n: number) => (n === 1 ? 'one week' : `${n} weeks`);
  return `In ${week(stops.length)} the plan has fewer hard rides than the goal would ask for. ${kinds.map((k, i) => `${kinds.length === 1 ? 'The reason is that' : i ? `in ${week(of(k))},` : `In ${week(of(k))},`} ${why[k]}`).join('; ')}.`;
}

/** One week's line on the plan page: what kind of week it is, and its load against the week it should be read beside. */
export function phaseNote(w: PlanWeek, weeks: PlanWeek[], event?: Goal): string {
  const load = midSentence(metricNames().load), i = weeks.indexOf(w);
  const rides = w.sessions.filter((s) => s.kind === 'ride'), hard = hardKinds(w.sessions);
  const than = (ref: PlanWeek | undefined, name: string): string => {
    if (!ref || !(ref.tss > 0) || !(w.tss > 0)) return '';
    const p = under(w.tss, ref.tss);
    return p >= 3 ? ` Its ${load} is ${p}% below ${name}.` : p <= -3 ? ` Its ${load} is ${-p}% above ${name}.` : ` Its ${load} is about the same as ${name}.`;
  };
  // A first week that started part-way through is not a week to measure others by.
  const whole = weeks.filter((x) => loading(x) && !x.needs?.mostlyAway && !(x === weeks[0] && partWeek(x)));
  const biggest = whole.reduce<PlanWeek | undefined>((m, x) => (!m || x.tss > m.tss ? x : m), undefined);
  const cut = event && cutNote(event, w.start);
  if (w.needs?.eventWeek) return cut || 'The event is this week. What is planned before it keeps your legs moving and leaves you fresh.';
  if (w.phase === 'taper') return `This is a taper week: you train less so that your fatigue falls before the event.${than(biggest, 'the biggest week of the plan')}`;
  const before = weeks.slice(0, i).reverse().find((x) => whole.includes(x));
  if (w.phase === 'recovery') return `This is a recovery week, so that your body can absorb the training before it.${than(before, 'the last full training week')}${cut ?? ''}`;
  const kind = { base: 'This is a base week', build: 'This is a build week', peak: 'This is a peak week' }[w.phase];
  const easy = rides.reduce((t, s) => t + contribution(s.workout).at.easy, 0), all = rides.reduce((t, s) => t + contribution(s.workout).minutes, 0);
  const what = !rides.length ? '.' : w.sessions.some((s) => s.type === 'test') ? `, and it holds a test.${hard.length ? '' : ' Its other rides are easy.'}`
    : !hard.length ? ', and every ride in it is easy or long.' : `. Its hard riding is ${list(hard)}${easy > all / 2 ? ', and more than half of the riding time is easy' : ''}.`;
  return `${kind}${what}${partWeek(w) && i === 0 ? '' : than(before, 'the training week before it')}${cut ?? ''}`;
}
/** Whether a plan's first week began after some of its days had gone. */
const partWeek = (w: PlanWeek) => { const first = w.sessions[0]?.date; return !!first && first > w.start; };

/** What the form line shows when it runs into its lowest range: on how many days, and when (24 Dec 2026). The chart drew it and nothing said so. */
export function tooMuchWords(line: Fitness[]): string | undefined {
  const days = line.filter((f) => formZone(f.tsb).id === 'much');
  if (!days.length) return undefined;
  const zone = formZone(days[0].tsb).name, first = days[0].date, last = days[days.length - 1].date;
  return `${days.length === 1 ? `On ${day(first)}` : `On ${days.length} days between ${day(first)} and ${day(last)}`}, form falls into the ${zone} range. The training ${days.length === 1 ? 'then' : 'on those days'} is heavy for the fitness you have on record. If you feel tired, choose an easier day or a day of rest.`;
}

/** What the bars of the weekly loads show, from the weeks themselves. */
export function weeksWords(weeks: Array<Pick<PlanWeek, 'start' | 'phase' | 'tss'>>): string {
  const load = metricNames().load, whole = weeks.filter(loading), big = whole.reduce<(typeof whole)[number] | undefined>((m, w) => (!m || w.tss > m.tss ? w : m), undefined);
  const parts = [`${load} planned for each week, colored by phase.`];
  if (big) parts.push(`The biggest week is the week of ${day(big.start)}, at ${big.tss}.`);
  const recovery = weeks.map((w, i) => ({ w, before: weeks[i - 1] })).filter((x) => x.w.phase === 'recovery' && x.before);
  if (recovery.length && recovery.every((x) => x.w.tss < x.before!.tss)) parts.push(recovery.length === 1 ? 'The recovery week is lighter than the week before it.' : 'Each recovery week is lighter than the week before it.');
  return parts.join(' ');
}

export const noStrengthWords = 'No strength session fitted in the first week, because the days with time are taken by rides, are kept for rest or are too short. A strength session needs about 30 minutes on a day without a hard or long ride.';

/** For a re-check's list: where the calendar takes fitness, what the goal needs, and what would change that when it is short. */
export function stopsShort(o: { projected: number; required: number; tapers: boolean; fix?: string }): string {
  const p = Math.round(o.projected), r = Math.round(o.required);
  const line = `If you do every session on your calendar, your fitness is expected to be about ${p}${whenWords(o.tapers)}, and the goal needs about ${r}.`;
  return p >= r || !o.fix ? line : `${line} ${o.fix}`;
}
