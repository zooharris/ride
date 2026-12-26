import { fixedNumbers, metricNames, midSentence, FIXED } from './metrics';
import type { PlannedWorkout, Workout } from './types';
import type { Plan, PlannedSession } from './planner';
import type { DayLine, WeekReview } from './review';
import { addDays, today } from './load';
import { hm } from './assessment';
import { contribution } from './contribution';
import { stopsShort, type Eases } from './planWords';
import { sameWithin } from './snap';

/**
 * Adaptation is the planner run again from today, plus an honest account of
 * what changed and why. There is no separate rulebook: the evidence that moved
 * the new plan is the evidence the assessment already carries.
 */
export { reviewLastWeek, type WeekReview } from './review';

export interface Change {
  date: string;
  kind: string;
  before?: string;        // session name before
  after?: string;         // session name after
  note: string;
  /** The rider edited what is on this date and kind (or moved something away from it), or put it there by hand; offered, not pre-selected. */
  userEdited?: boolean;
  /** The session on this date and kind was added by hand, not by the plan. */
  userAdded?: boolean;
  /** What a named Library workout is ("Long Endurance 3:00" for "Purcellville"), shown beside the name. */
  beforeSub?: string;
  afterSub?: string;
  /** Why, in plain sentences, from what the plan now has on the day (24 Dec 2026). Every change has one; the coach's own reason stands in its place. */
  why?: string;
  /** What it adds to the calendar, or takes off it: minutes, and load on the plan's own scale (24 Dec 2026). A move changes neither. */
  minutes?: number; load?: number;
  /** A move (note 'moved', Batch 6 C1): the date the session leaves. `date` is where it goes. */
  movedFrom?: string;
  /** The other date-and-kind slots a move touches (the date it leaves, and mobility attached to it), accepted with it. */
  alsoKeys?: string[];
}
export const changeKey = (c: { date: string; kind: string }) => `${c.date}|${c.kind}`;
/** Every date-and-kind slot a change touches, for accepting it: one for most, several for a move. */
export const changeKeys = (c: Change) => [changeKey(c), ...(c.alsoKeys ?? [])];

export interface Replan {
  review: WeekReview;
  plan: Plan;
  changes: Change[];
  summary: string[];      // where the plan stands, and what `changes` do to it, in sentences
  /** The same for the changes that are really shown, which are not always all of them: every figure in it is theirs (24 Dec 2026). */
  explain?: (shown: Change[]) => string[];
  /** Yesterday, session by session, and a missed test still open (24 Dec 2026). */
  recent?: DayLine[];
  /** Changes more than two weeks out, held back from Today because nothing has happened to justify them yet (Batch 6, C2). */
  later?: Change[];
  fitnessNow: number;
  fitnessPlanned?: number;   // what the applied plan expected today
  /** After a long break (26 Dec 2026): `plan` is the weeks ahead built again from today's fitness, and the changes are what that does to the calendar. */
  restart?: boolean;
  /** What the plan's own figures (`plan`) are multiplied by to be in the family of metrics that leads. Absent: 1. */
  scale?: number;
  /** Where fitness ends up over what is on the calendar now, at the start of the taper or the plan's end, in the family that leads. */
  projected?: number;
}

/**
 * Whether a regenerated session is, for the rider, the same session: the same
 * workout, the same name, or the same kind of session (a ride of the same
 * family; a walk in the same band with the same pack; the same run or routine)
 * within 12% (rides) or 15% (others) in length and load, with floors of 10
 * minutes and 8 points of load (Batch 6, B4; was 10 min/10% and 5 TSS, which let a
 * 47 → 54 minute endurance ride through as a change). With library-first plans
 * this is also what lets the calendar's older generated rides ("Long Endurance
 * 3:00") match the named Library ride the plan now picks ("Purcellville").
 */
export function sameSession(before: Workout, after: Workout, wide = false): boolean {
  return sameWithin(before, after, wide);
}

/** Beyond this many days the re-check allows 15 minutes / 15% before calling a session changed (Batch 6, C4). */
export const NEAR_DAYS = 14;

/** Far below the plan's line: fitness is at most this share of what the plan expected by today. */
export const FAR_BELOW = 2 / 3;
/**
 * Whether the rider has ridden so little for so long that the plan's weeks no longer fit them (26 Dec 2026; the owner). It
 * goes by the plan's own figures and not by a number of weeks: fitness is far below the line the plan drew, and no higher
 * than when that line was drawn, so the training since has added nothing. With nothing ridden that takes between two and
 * three weeks. A rider who does part of the plan falls behind its line too, and is not one of these while they are gaining.
 */
export function longBreak(o: { now: number; planned?: number; /** Fitness on the day the line was drawn. */ then?: number }): boolean {
  return o.planned != null && o.then != null && o.planned - o.now >= fixedNumbers().fitness.offLine && o.now <= o.planned * FAR_BELOW && o.now <= o.then + 0.05;
}
/** What the rider is told of it, above the changes: that they are asked, and what becomes of the hard rides ahead. `own`: sessions they added or changed, which stay. */
export function restartWords(o: { hardGo: number; hardStay: number; own: number; /** A recovery week ahead is now a training week, or the other way round. */ recoveryMoves?: boolean }): string[] {
  const rides = (n: number) => `${n} hard ${n === 1 ? 'ride' : 'rides'}`, out = ['You have done far less than the plan expected for some time. These changes build the weeks ahead again from the fitness you have today. Nothing changes until you accept it.'];
  if (o.hardGo || o.hardStay) out.push(o.hardGo && o.hardStay ? `They take off or replace ${rides(o.hardGo)}. ${o.hardStay === 1 ? 'One hard ride stays' : `${o.hardStay} hard rides stay`}, because the weeks built from your fitness today have ${o.hardStay === 1 ? 'it' : 'them'} too.`
    : o.hardGo ? `They take off or replace the ${rides(o.hardGo)} ahead.` : `The ${rides(o.hardStay)} ahead ${o.hardStay === 1 ? 'stays' : 'stay'}, because the weeks built from your fitness today ${o.hardStay === 1 ? 'have it' : 'have them'} too.`);
  if (o.recoveryMoves) out.push('The recovery weeks move too, because you have just had a long rest. A week that was meant for recovery can therefore hold more than before.');
  if (o.own) out.push(`${o.own === 1 ? 'One session that you added or changed yourself stays as it is' : `${o.own} sessions that you added or changed yourself stay as they are`}.`);
  return out;
}

/** Compare the current calendar (from today) with a freshly generated plan. Only changes that matter are listed. */
/**
 * What the plan would change on the calendar. A session the rider moved, replaced
 * or added by hand is their decision for that date and kind: the daily re-check
 * never suggests undoing it (a rider who moved two sessions to today was offered
 * "remove" for both, one tap below the move, and lost them, 21 Oct 2026). Only
 * Edit plan › Preview lists those changes, unticked, with `includeEdited`.
 */
export function diffPlan(current: PlannedWorkout[], workouts: Map<string, Workout>, plan: Plan, from = today(), opts: { includeEdited?: boolean; /** Fitness is off the plan's line: under it (-1) or above it (1). */ offLine?: -1 | 1 } = {}): Change[] {
  const future = current.filter((p) => p.date >= from && p.status !== 'completed');
  const key = (date: string, kind: string) => `${date}|${kind}`;
  const before = new Map<string, Workout[]>();
  for (const p of future) {
    const w = workouts.get(p.workoutId);
    if (!w) continue;
    const k = key(p.date, w.kind);
    before.set(k, [...(before.get(k) ?? []), w]);
  }
  const after = new Map<string, PlannedSession[]>();
  for (const s of [...plan.weeks.flatMap((w) => w.sessions), ...(plan.after ?? [])]) {
    if (s.date < from) continue;
    const k = key(s.date, s.kind);
    after.set(k, [...(after.get(k) ?? []), s]);
  }
  // The calendar is the plan: a session the rider placed by hand counts as their
  // decision for that date and kind, the same as one they edited.
  const edited = new Set<string>();
  const added = new Set<string>();
  for (const p of future) {
    const w = workouts.get(p.workoutId);
    if (!w) continue;
    if (p.userEdited) edited.add(key(p.date, w.kind));
    if (p.movedFrom) edited.add(key(p.movedFrom, w.kind));
    if (!p.planId) { edited.add(key(p.date, w.kind)); added.add(key(p.date, w.kind)); }
  }
  // A date and kind already done is history: never suggested again.
  const doneKeys = new Set(current.filter((p) => p.date >= from && p.status === 'completed').map((p) => { const w = workouts.get(p.workoutId); return w ? key(p.date, w.kind) : ''; }));
  // A session done early moved to the day it was done (13 Nov 2026): its planned day is not a gap to refill.
  for (const p of current) {
    const w = p.status === 'completed' && p.plannedFor && p.plannedFor >= from ? workouts.get(p.workoutId) : undefined;
    if (w) doneKeys.add(key(p.plannedFor!, w.kind));
  }
  const changes: Change[] = [];
  const removedW = new Map<string, Workout[]>(), addedW = new Map<string, Workout[]>();
  const keys = new Set([...before.keys(), ...after.keys()]);
  for (const k of [...keys].sort()) {
    if (doneKeys.has(k)) continue;
    const [date, kind] = k.split('|');
    const b = before.get(k) ?? [];
    const a = after.get(k) ?? [];
    const bNames = b.map((w) => w.name);
    const aNames = a.map((s) => s.workout.name);
    if (bNames.join(',') === aNames.join(',')) continue;
    const wide = date >= addDays(from, NEAR_DAYS);
    if (b.length === a.length && b.every((w, i) => sameSession(w, a[i].workout, wide))) continue;   // a few minutes either way is not a change
    const userEdited = edited.has(k) || undefined;
    const userAdded = added.has(k) || undefined;
    if (userEdited && !opts.includeEdited) continue;
    const beforeSub = b.map((w) => w.subtitle).filter(Boolean).join(', ') || undefined;
    const afterSub = a.map((x) => x.workout.subtitle).filter(Boolean).join(', ') || undefined;
    const load = (ws: Workout[]) => ws.reduce((t, w) => t + contribution(w).tss, 0), length = (ws: Workout[]) => ws.reduce((t, w) => t + minutes(w), 0), now = a.map((x) => x.workout);
    const rest = { userEdited, userAdded, why: whyChange(date, kind, b, a, plan, opts.offLine), minutes: Math.round(length(now) - length(b)), load: load(now) - load(b) };
    if (!b.length) changes.push({ date, kind, after: aNames.join(', '), afterSub, note: 'added', ...rest });
    else if (!a.length) changes.push({ date, kind, before: bNames.join(', '), beforeSub, note: 'removed', ...rest });
    else changes.push({ date, kind, before: bNames.join(', '), beforeSub, after: aNames.join(', '), afterSub, note: 'changed', ...rest });
    removedW.set(k, b); addedW.set(k, a.map((x) => x.workout));
  }
  return pairMoves(opts.includeEdited ? changes : withoutSwaps(changes, removedW, addedW, plan), removedW, addedW, plan);
}

/**
 * Rides that only change places within a week (25 Dec 2026): Signal Knob for Dranesville on Tuesday, and Dranesville for
 * Signal Knob on Thursday. The week holds the same rides after it as before, so there is nothing to recommend, whether two
 * change places or three. A hard ride that changes places with an easy one is another matter, since it moves the hard day,
 * and is still offered. An edit to the plan (`includeEdited`) lists what the rider's own change brings, as before.
 */
function withoutSwaps(changes: Change[], removedW: Map<string, Workout[]>, addedW: Map<string, Workout[]>, plan: Plan): Change[] {
  const weekOf = (date: string) => plan.weeks.find((w) => date >= w.start && date < addDays(w.start, 7))?.start;
  const one = changes.flatMap((c) => {
    const was = removedW.get(changeKey(c)) ?? [], now = addedW.get(changeKey(c)) ?? [];
    return c.kind === 'ride' && c.note === 'changed' && was.length === 1 && now.length === 1 ? [{ c, was: was[0], now: now[0], week: weekOf(c.date) }] : [];
  });
  const hard = (w: Workout) => QUALITY_FAMILIES.has(w.family), gone = new Set<Change>();
  for (const first of one) {
    if (gone.has(first.c)) continue;
    // From the ride a day is given to the day that gives it up, until the round closes on the day it began with.
    const round = [first];
    for (let at = first; !sameSession(first.was, at.now);) {
      const next = one.find((x) => !gone.has(x.c) && !round.includes(x) && x.week === first.week && hard(x.was) === hard(first.was) && sameSession(x.was, at.now));
      if (!next) { round.length = 0; break; }
      round.push(at = next);
    }
    for (const x of round) gone.add(x.c);
  }
  return changes.filter((c) => !gone.has(c));
}

/** The hard kinds of ride. */
export const QUALITY_FAMILIES: ReadonlySet<string> = new Set(['sweetspot', 'tempo', 'threshold', 'vo2max', 'anaerobic']);
const KIND_WORDS: Record<string, string> = { ride: 'ride', strength: 'strength session', walk: 'walk', run: 'run', mobility: 'mobility session' };
const onDay = (plan: Plan, date: string) => plan.weeks.flatMap((w) => w.sessions).filter((s) => s.date === date);
const names = (ss: PlannedSession[]) => ss.map((s) => s.workout.name).join(' and ');
const minutes = (w: Workout) => contribution(w).minutes;

/** Why one change is recommended: what it is for, and how it differs from what is there, read from the two sessions and the day. */
function whyChange(date: string, kind: string, before: Workout[], after: PlannedSession[], plan: Plan, offLine?: -1 | 1): string {
  const what = KIND_WORDS[kind] ?? 'session', load = (ws: Workout[]) => ws.reduce((t, w) => t + contribution(w).tss, 0);
  const more = load(after.map((s) => s.workout)) - load(before), parts: string[] = [];
  if (offLine === -1 && more < -1) parts.push('Your fitness is below what the plan expected by now, so the days ahead ask for a little less.');
  if (offLine === 1 && more > 1) parts.push('Your fitness is above what the plan expected by now, so the days ahead ask for a little more.');
  if (!after.length) {
    const left = onDay(plan, date);
    parts.push(left.length ? `The plan no longer needs this ${what}, and keeps ${names(left)} on this day.` : `The plan no longer needs this ${what}, and keeps the day free for rest.`);
  } else {
    if (!before.length) parts.push(`The plan now has a ${what} on this day.`);
    else {
      const d = Math.round(after.reduce((t, s) => t + minutes(s.workout), 0) - before.reduce((t, w) => t + minutes(w), 0));
      parts.push(Math.abs(d) >= 5 ? `It is ${Math.abs(d)} minutes ${d > 0 ? 'longer' : 'shorter'} than the ${what} it replaces.` : `It is about as long as the ${what} it replaces, with different work in it.`);
    }
    parts.push(...new Set(after.map((s) => s.reason).filter(Boolean)));
  }
  return parts.join(' ');
}
function whyMoved(from: string, to: Change, plan: Plan): string {
  const left = onDay(plan, from), s = onDay(plan, to.date).find((x) => x.kind === to.kind);
  return `The plan now keeps ${left.length ? `${names(left)} on ${DAY_NAME(from)}` : `${DAY_NAME(from)} free for rest`}, and this fits better on ${DAY_NAME(to.date)}.${s?.reason ? ` ${s.reason}` : ''}`;
}

/**
 * Batch 6, C1: a session the regenerated plan puts on another day of the same
 * plan week is one change, a move, not a removal here and an addition there
 * (the long ride from Saturday to Sunday was three rows on 22 Oct, mobility
 * included). The same session is the same workout or the same session by the
 * re-check's rule. Mobility removed on the day the session leaves and added on
 * the day it arrives goes with it, folded into the move. Accepting the move
 * accepts every slot it touches.
 */
function pairMoves(changes: Change[], removedW: Map<string, Workout[]>, addedW: Map<string, Workout[]>, plan: Plan): Change[] {
  const weekOf = (date: string) => plan.weeks.find((w) => date >= w.start && date < addDays(w.start, 7))?.start;
  const out = [...changes];
  const gone = new Set<Change>();
  for (const r of changes) {
    if (r.note !== 'removed' || r.userEdited || gone.has(r) || r.kind === 'mobility') continue;
    const rw = removedW.get(changeKey(r));
    if (!rw || rw.length !== 1) continue;
    const wk = weekOf(r.date);
    const a = changes.find((c) => c.note === 'added' && !c.userEdited && !gone.has(c) && c.kind === r.kind && c.date !== r.date && wk && weekOf(c.date) === wk
      && (addedW.get(changeKey(c)) ?? []).length === 1 && sameSession(rw[0], addedW.get(changeKey(c))![0]));
    if (!a) continue;
    gone.add(r); gone.add(a);
    const also = [changeKey(r)];
    // Mobility that goes with it: removed on the day it leaves, added on the day it arrives.
    const mobOut = changes.find((c) => c.kind === 'mobility' && c.note === 'removed' && c.date === r.date && !c.userEdited && !gone.has(c));
    const mobIn = changes.find((c) => c.kind === 'mobility' && c.note === 'added' && c.date === a.date && !c.userEdited && !gone.has(c));
    if (mobOut && mobIn) { gone.add(mobOut); gone.add(mobIn); also.push(changeKey(mobOut), changeKey(mobIn)); }
    out.push({ date: a.date, kind: a.kind, before: r.before, beforeSub: r.beforeSub, after: a.after, afterSub: a.afterSub, note: 'moved', movedFrom: r.date, alsoKeys: also, why: whyMoved(r.date, a, plan) });
  }
  return out.filter((c) => !gone.has(c)).sort((x, y) => x.date.localeCompare(y.date) || x.kind.localeCompare(y.kind));
}

const DAY_NAME = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long' });
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

export interface Standing {
  review: Pick<WeekReview, 'missed'>;
  /** The changes shown to the rider, and no others: what is said of "these changes" is added up from them. */
  changes: Change[];
  fitnessNow: number;
  fitnessPlanned?: number;
  /** Where the calendar as it stands takes fitness, and by when, and what the goal needs: 0 for a goal with no figure. In the family that leads. */
  projected?: number; required: number; tapers: Eases;
  /** What would close the gap, from the plan (planner buildAdvice). */
  fix?: string;
  /** The longest ride on the calendar from today, before and with these changes, seconds. */
  longest?: [number, number];
  /** What a load on the plan's scale is multiplied by to be in the family that leads. */
  scale?: number;
}

/**
 * Where the plan stands and what the changes beside it do, in sentences (rewritten 24 Dec 2026). Each is worked out from
 * the figures it names: "the targets edge up and the long ride grows a little sooner" stood over a change that made a ride
 * shorter, and "No changes: the plan on the calendar still fits" beside a recommended change.
 */
export function summarize(o: Standing): string[] {
  const out: string[] = [];
  if (o.fitnessPlanned != null) {
    const gap = Math.round(o.fitnessNow - o.fitnessPlanned);
    // Off the line by the family's own measure (3 points; 2.9 in Effective figures).
    const off = Math.round(((o.fitnessNow - o.fitnessPlanned) * FIXED.conventional.fitness.offLine) / fixedNumbers().fitness.offLine);
    out.push(off <= -3 ? `Your fitness is ${points(-gap)} below what the plan expected by today.` : off >= 3 ? `Your fitness is ${points(gap)} above what the plan expected by today.` : 'Your fitness is about what the plan expected by today.');
  }
  const own = o.changes.filter((c) => c.minutes != null && c.note !== 'moved'), minutesMore = own.reduce((t, c) => t + c.minutes!, 0), loadMore = Math.round(own.reduce((t, c) => t + (c.load ?? 0), 0) * (o.scale ?? 1));
  if (o.review.missed && minutesMore <= 0) out.push(`The ${o.review.missed === 1 ? 'session' : `${o.review.missed} sessions`} missed last week ${o.review.missed === 1 ? 'is' : 'are'} not added to the days ahead.`);
  for (const m of o.changes.filter((c) => c.note === 'moved' && c.kind === 'ride')) out.push(`${m.after} moves from ${DAY_NAME(m.movedFrom!)} to ${DAY_NAME(m.date)}.`);
  if (own.length > 1) {
    const load = midSentence(metricNames().load), time = Math.abs(minutesMore) >= 5 ? `${hm(Math.abs(minutesMore) * 60)} ${minutesMore > 0 ? 'more' : 'less'} training` : 'about the same training time';
    out.push(`Together, the plan’s ${own.length} changes give ${time}, and ${Math.abs(loadMore) >= 5 ? `${Math.abs(loadMore)} ${loadMore > 0 ? 'more' : 'less'} ${load}` : `about the same ${load}`}.`);
  }
  if (o.longest && Math.abs(o.longest[0] - o.longest[1]) >= 5 * 60) out.push(`The longest ride ahead goes from ${hm(o.longest[0])} to ${hm(o.longest[1])}.`);
  if (o.projected != null && o.required > 0) out.push(stopsShort({ projected: o.projected, required: o.required, tapers: o.tapers, fix: o.fix }));
  return out;
}

/**
 * Batch 6, C2: what Today shows. Changes in the next two weeks always; later
 * ones only when something has happened that justifies them now (fitness three
 * or more points off the plan's line, a missed session, or a big unplanned one
 * last week). Otherwise they wait: the plan re-checks itself every day, and a
 * change two months out is reviewed again many times before it matters.
 */
export function splitByHorizon(changes: Change[], review: WeekReview, fitnessNow: number, fitnessPlanned: number | undefined, from = today()): { now: Change[]; later: Change[] } {
  const cause = (fitnessPlanned != null && Math.abs(fitnessNow - fitnessPlanned) >= fixedNumbers().fitness.offLine) || review.missed > 0 || (review.unplannedTss ?? 0) >= fixedNumbers().load.unplanned;
  if (cause) return { now: changes, later: [] };
  const edge = addDays(from, NEAR_DAYS);
  return { now: changes.filter((c) => c.date < edge), later: changes.filter((c) => c.date >= edge) };
}
