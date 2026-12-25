import { metricNames, midSentence } from './metrics';
import { contribution } from './contribution';
import type { Plan, PlannedSession, PlanWeek } from './planner';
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

const WORD: Record<string, string> = { tempo: 'tempo', sweetspot: 'sweet spot', threshold: 'threshold', vo2max: 'VO2max', anaerobic: 'sprints' };
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** Hard riding in a week, by kind, in the order it is ridden. */
const hardKinds = (sessions: PlannedSession[]) => [...new Set(sessions.filter((s) => s.kind === 'ride' && WORD[s.type]).map((s) => WORD[s.type]))];
const under = (x: number, of: number) => Math.round((1 - x / of) * 100);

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

/** For a re-check's list: whether the plan still leads to the goal, and what would change it when it does not. */
export function stopsShort(plan: Pick<Plan, 'verdict' | 'fix'>): string {
  return plan.verdict === 'on-track' ? 'The plan is still on track for the goal.'
    : plan.verdict === 'close' ? `The plan is expected to end close to the goal, but a little short of it.${plan.fix ? ` ${plan.fix}` : ''}`
      : plan.verdict === 'short' ? `The plan is expected to end short of the goal.${plan.fix ? ` ${plan.fix}` : ''}` : '';
}
