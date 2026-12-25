import { B_EASE_DAYS, B_EASY_AFTER, easesFrom, easyDaysFollow, LONG_EVENT_MINUTES, priorityOf, type Priority } from './eventPriority';
import { addDays } from './load';
import type { Goal } from './goals';
import type { Phase } from './planner';

/** What a rider reads about an event's priority (25 Dec 2026). Every sentence about a plan is worked out from the plan as it was built. */

/** The form's one sentence for each. */
export const PRIORITY_MEANS: Record<Priority, string> = {
  A: 'A is your main goal: the plan builds toward it and tapers fully for it.',
  B: `B matters, but not enough to give up training for it: the plan eases only for the last ${wordOf(B_EASE_DAYS)} days before it, and the ${wordOf(B_EASY_AFTER)} days after it are easy.`,
  C: 'C is ridden as hard training: the plan does not ease for it, before or after.',
};

/** The same for this event: a tour of several days has no easy days planned after it. */
export const priorityMeans = (goal: Goal & { kind: 'event' }): string => (goal.priority === 'B' && !easyDaysFollow(goal) ? `B matters, but not enough to give up training for it: the plan eases only for the last ${wordOf(B_EASE_DAYS)} days before it.` : PRIORITY_MEANS[goal.priority]);

export function wordOf(n: number): string { return ['no', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n); }
const days = (n: number) => (n === 1 ? 'day' : `${wordOf(n)} days`);
const DAY = 864e5, between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

interface PlanFacts { priority: Priority; date: string; weeks: Array<{ start: string; phase: Phase }>; /** The plan's first day; absent, its first week's. */ from?: string; /** How long the event is expected to take. */ eventMinutes?: number;
  /** A plan built with the easy days after a B event: the sessions on them. */ after?: Array<{ date: string; kind: string }> }

/** What the priority did to this plan. */
export function priorityWords(o: PlanFacts): string {
  const from = o.from && o.from > (o.weeks[0]?.start ?? '') ? o.from : o.weeks[0]?.start ?? o.date, left = Math.max(0, between(from, o.date));
  if (o.priority === 'B') {
    const n = Math.min(B_EASE_DAYS, left);
    return `${n ? `This is a B event: the plan eases for the ${days(n)} before it and does not taper fully.${left > n ? ' Until then your training goes on as usual.' : ''}` : 'This is a B event: the plan does not taper for it.'}${o.after ? afterWords(o.date, o.after) : ''}`;
  }
  if (o.priority === 'C') return `This is a C event: the plan does not ease for it. The event counts as one of its week’s hard days${(o.eventMinutes ?? 0) >= LONG_EVENT_MINUTES ? ' and takes the place of its longest ride' : ''}.`;
  const taper = o.weeks.filter((w) => w.phase === 'taper' && between(w.start, o.date) >= 7).length, before = Math.max(0, ...o.weeks.filter((w) => between(w.start, o.date) < 7).map((w) => between(w.start < from ? from : w.start, o.date)));
  const parts = [taper ? `for ${taper === 1 ? 'a week' : `${wordOf(taper)} weeks`}` : '', before ? `${taper ? 'and then ' : ''}for the ${days(before)} before it` : ''].filter(Boolean);
  return `This is an A event, your main goal.${parts.length ? ` The plan eases ${parts.join(' ')}, so that you are fresh on the day.` : ''}`;
}

/** The two days after a B event, from what is on them. */
function afterWords(date: string, sessions: Array<{ date: string; kind: string }>): string {
  const on = Array.from({ length: B_EASY_AFTER }, (_, i) => addDays(date, i + 1)), ride = on.filter((d) => sessions.some((s) => s.date === d)), rest = on.filter((d) => !ride.includes(d)), said = (ds: string[]) => ds.map(weekday).join(' and ');
  if (!rest.length) return ` The two days after it are easy: a short, easy ride on ${said(ride)}.`;
  return ` The two days after it are easy: ${ride.length ? `a short, easy ride on ${said(ride)} and rest on ${said(rest)}` : `rest on ${said(rest)}`}.`;
}

/** The verdict on a plan for a C event: it is not measured against the event. */
export const noTargetWords = (projected: number, form: number): string =>
  `This is a C event, which you ride as training, so there is no fitness that the plan has to reach for it. Your fitness is expected to be about ${projected} on the day, and your form about ${form > 0 ? '+' : ''}${form}. The plan does not ease for the event.`;

/** After the form on the day of the event. */
export const formWords = (p: Priority, below: boolean): string => (p === 'B' && below ? ' Training on until a few days before the event leaves more fatigue in your legs than a full taper would.' : '');

/** In place of the days that a plan placed before 25 Dec 2026 does not have: it was built as for an A event, whatever the rider chose. */
export const builtAsAWords = (chosen: Priority): string =>
  `You marked this as a ${chosen} event. This plan was made before Antogo used the priority, so it has the full taper of an A event. To change that, select Edit plan, then Preview changes.`;

/** On the edit page: what building the plan again does to the event, when that is not what the plan on the calendar was built for. */
export function willChangeWords(goal: Goal, builtFor: Priority | undefined): string | undefined {
  if (goal.kind !== 'event' || (builtFor ?? 'A') === goal.priority) return undefined;
  const was = builtFor ?? 'A';
  const now = goal.priority === 'A' ? 'the last weeks before the event become a full taper' : goal.priority === 'B' ? `only the last ${wordOf(B_EASE_DAYS)} days before the event ease${easyDaysFollow(goal) ? `, and the ${wordOf(B_EASY_AFTER)} days after it are easy` : ''}${was === 'A' ? ', and the taper weeks return to the plan’s ordinary rhythm of training and recovery' : ''}` : `nothing eases for the event${was === 'A' ? ', and the taper weeks return to the plan’s ordinary rhythm of training and recovery' : ''}`;
  return `This plan was built for ${was === 'A' ? 'an A' : `a ${was}`} event. Saving builds it for ${goal.priority === 'A' ? 'an A' : `a ${goal.priority}`} event: ${now}. Preview shows every session that would change.`;
}

/** For the coach: what the priority means for what it may propose. */
export const priorityForCoach = (goal: Goal & { kind: 'event' }, builtFor: Priority | undefined, easyAfter = false): string => {
  const p = builtFor ?? 'A', other = goal.priority && goal.priority !== p ? `; the rider has since marked it ${goal.priority}, but the plan is still the one built for ${p}` : '';
  return `${p === 'A' ? 'priority A, the main goal: the plan tapers fully for it' : p === 'B' ? `priority B: the plan eases only from ${easesFrom({ ...goal, priority: 'B' })} until the event, with no hard riding on those days, and does not taper${easyAfter ? `; the ${wordOf(B_EASY_AFTER)} days after the event are easy too` : ''}` : 'priority C, ridden as hard training: the plan does not ease for it, so do not lighten a day because the event is near'}${other}`;
};

const weekday = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long' });
/** What a B or C event does to one week of its plan: the event's own week, or the one before it when a B event's easing begins there. Nothing for any other. */
export function cutNote(goal: Goal, start: string): string | undefined {
  const p = priorityOf(goal), from = easesFrom(goal), end = addDays(start, 7);
  if (goal.kind !== 'event' || p === 'A' || !from) return undefined;
  if (goal.date < start || from >= end) return undefined;
  if (goal.date >= end) return ` From ${weekday(from)} on, the days are easy, because the event is on ${weekday(goal.date)}.`;
  if (p === 'C') return `The event is this week, on ${weekday(goal.date)}, and it counts as one of the week’s hard days. The plan does not ease for it.`;
  if (goal.date === start) return 'The event is on the first day of this week. The days that ease for it are in the week before.';
  if (from <= start) return `The event is this week, on ${weekday(goal.date)}. Every day before it is easy.`;
  return `The event is this week, on ${weekday(goal.date)}. You train as usual before ${weekday(from)}, and from then on the days are easy.`;
}
