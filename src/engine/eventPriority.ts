import { addDays } from './load';
import type { Goal } from './goals';
import type { WeekNeeds } from './needs';
import { eventWeekNeeds } from './needs';
import { QUALITY_ABILITIES } from './contribution';

/**
 * What an event's priority does to its plan (25 Dec 2026; the owner). Until then every plan was built as for an A event.
 *
 * A: the main goal. The plan tapers for it: one or two easier weeks, then the days before it in its own week.
 * B: it matters, but the training is not given up for it. No taper weeks: only the last few days ease.
 *    Two easy days follow it (26 Dec 2026; the owner).
 * C: hard training. No taper and no easing: the event is one of its week's hard days, and nothing follows it.
 *
 * For B and C the weeks before keep the plan's ordinary rhythm of training and recovery to the last.
 */
export type Priority = 'A' | 'B' | 'C';
export const PRIORITIES: Priority[] = ['A', 'B', 'C'];
export const priorityOf = (goal: Goal): Priority => (goal.kind === 'event' ? goal.priority ?? 'A' : 'A');

/** Days that ease before a B event. Long enough for the fatigue of the last hard days to fall, too short to lose training: the middle of the two to four that coaches use. */
export const B_EASE_DAYS = 3;
/** Easy days after a B event, in its plan. An A event's plan ends with the event, and a C event is training like any other. */
export const B_EASY_AFTER = 2;
/** A tour of several days has only its date here, not its length, so the days after that date may be the tour itself: they are left to the rider. */
export const easyDaysFollow = (goal: Goal): boolean => goal.kind === 'event' && goal.eventType !== 'multi-day';
/** The longest ride on one of them, in minutes: as on the days that ease before the event. */
export const EASY_AFTER_MINUTES = 60;
/** The load of those days, as a share of an ordinary training day's: that of the last taper week before an A event (needs.ts), held for days, not weeks. */
export const B_EASE_LOAD = 0.45;
/**
 * The days before a C event hold at least this share of an ordinary week's daily load. The event's own load counts toward its
 * week, and an ordinary week whose biggest day is taken carries about this much on its other days; less would be an easing.
 */
export const C_LEAST_LOAD = 0.75;
/** An event of this many minutes takes the place of the week's long ride: the shortest day the planner gives one. */
export const LONG_EVENT_MINUTES = 90;

/** The first day that eases for the event, or the event's own day when none does. A's taper is made of weeks, so it is not here. */
export const easesFrom = (goal: Goal): string | undefined => (goal.kind !== 'event' ? undefined : priorityOf(goal) === 'B' ? addDays(goal.date, -B_EASE_DAYS) : goal.date);


/**
 * The day fitness is judged on for the event: when the plan stops building it and starts to ease. An A plan's taper, a B
 * plan's last days. Judged on the event's own day, a B plan would look worse than an A plan it is fitter than.
 */
export const judgedOn = (goal: Goal, weeks: Array<{ start: string; phase: string }> = []): string | undefined => weeks.find((w) => w.phase === 'taper')?.start ?? (priorityOf(goal) === 'B' ? easesFrom(goal) : undefined);

/** The days that take no hard ride of their own for the plan's event: a B event's easing, and an event's own day. `easyAfter`: the plan was built with the easy days after a B event. Both ends count. */
export const noHardDays = (goal: Goal, easyAfter = false): { from: string; to: string } | undefined => { const from = easesFrom(goal); return from && goal.kind === 'event' ? { from, to: easyAfter ? addDays(goal.date, B_EASY_AFTER) : goal.date } : undefined; };

/**
 * A training week that a B or C event cuts short, for the days before the easing (B) or the event (C). `days`: how many.
 * `event`: the event, when it is in this week: it counts as one of the week's hard days, and as its long ride when long enough.
 * `biggestDay`: whether the day with the most time is among them; the long ride has no other place.
 */
export function cutWeek(full: WeekNeeds, o: { days: number; biggestDay: boolean; event?: { tss: number; minutes: number; ease: boolean } }): WeekNeeds {
  const share = o.days / 7, pace = full.budgetTss * share;
  // Before a B event the easing already makes room for its load, so only a C event's is taken off the days before it.
  const budgetTss = Math.round(o.event && !o.event.ease ? Math.min(pace, Math.max(full.budgetTss - o.event.tss, pace * C_LEAST_LOAD)) : pace);
  const hard = Math.min(Math.max(0, full.hardSessions - (o.event ? 1 : 0)), Math.ceil(full.hardSessions * share));
  const minutes = { ...full.minutes };
  for (const a of QUALITY_ABILITIES) minutes[a] = full.hardSessions ? Math.round(minutes[a] * hard / full.hardSessions) : 0;
  minutes.easy = Math.round(minutes.easy * (full.budgetTss ? budgetTss / full.budgetTss : share));
  const isLong = !!o.event && o.event.minutes >= LONG_EVENT_MINUTES;
  const [longRideSeconds, secondLongRideSeconds] = !o.biggestDay ? [0, 0] : isLong ? [full.secondLongRideSeconds, 0] : [full.longRideSeconds, full.secondLongRideSeconds];
  return { ...full, budgetTss, budgetHours: Math.round(full.budgetHours * (full.budgetTss ? budgetTss / full.budgetTss : share) * 10) / 10, minutes, hardSessions: hard, longRideSeconds, secondLongRideSeconds,
    strength: { ...full.strength, count: Math.min(full.strength.count, Math.ceil(full.strength.count * share)) }, mobilityMinutes: Math.round(full.mobilityMinutes * share), openers: false,
    // The planner reads a week's rest days off all seven of its days, so the days that are not these count as given.
    restDays: 7 - o.days + Math.round(full.restDays * share) };
}

/** The days that ease before a B event, in one calendar week. `eve`: the day before the event is among them. `trainingTss`: an ordinary training week's budget. */
export function easingNeeds(o: { index: number; start: string; days: number; eve: boolean; trainingTss: number; byFeel: boolean; mobility: boolean }): WeekNeeds {
  const n = eventWeekNeeds({ index: o.index, start: o.start, daysBefore: o.days, taperTss: 0, kept: Math.round(o.trainingTss * B_EASE_LOAD * o.days / 7), byFeel: o.byFeel, mobility: o.mobility });
  return o.eve ? n : { ...n, openers: false, hardSessions: 0 };
}

/** The two parts of a cut week as one, for what is said of the week. */
export function joinNeeds(full: WeekNeeds, parts: WeekNeeds[], eventWeek: boolean): WeekNeeds {
  const sum = (f: (n: WeekNeeds) => number) => parts.reduce((t, n) => t + f(n), 0), train = parts.find((n) => !n.eventWeek), minutes = { ...full.minutes };
  for (const a of Object.keys(minutes) as Array<keyof typeof minutes>) minutes[a] = sum((n) => n.minutes[a]);
  return { ...full, budgetTss: sum((n) => n.budgetTss), budgetHours: Math.round(sum((n) => n.budgetHours) * 10) / 10, minutes, hardSessions: train?.hardSessions ?? 0,
    longRideSeconds: train?.longRideSeconds ?? 0, secondLongRideSeconds: train?.secondLongRideSeconds ?? 0, strength: train?.strength ?? { ...full.strength, count: 0 }, mobilityMinutes: sum((n) => n.mobilityMinutes),
    openers: parts.some((n) => n.openers), restDays: Math.max(0, sum((n) => n.restDays) - (parts.length - 1) * 7), ...(eventWeek ? { eventWeek: true } : {}) };
}
