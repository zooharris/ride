import type { Basis, PlannedWorkout, Workout, WorkoutStep } from './types';
import type { Ability } from './contribution';
import { middleOf } from './ranges';
import { flattenSteps } from './workout';
import { bandOf, onOffSets, workOf, type System } from '../library/trains';

/**
 * Why a ride is on the plan, in words that are true of that ride (24 Dec 2026, the tester's faults 5, 6, 7 and 46). Until
 * then a reason was written for the day before its ride was chosen, or for the ride the day first had: "this week asks for
 * 34 minutes at tempo" stood beside a ride with 30, and "easy riding, in zone 2" beside one with tempo in it, one wholly in
 * zone 1, and one the rider had put there. Every figure said of a ride here is counted from its own steps, as its page
 * counts them (library/trains), and what the week asks for is said to be the week's.
 */
type Hard = Exclude<Ability, 'easy'>;
const ABILITY: Partial<Record<System, Hard>> = { tempo: 'tempo', sweetspot: 'sweetspot', threshold: 'threshold', vo2: 'vo2', anaerobic: 'anaerobic', sprint: 'anaerobic' };
const NAME: Record<Hard, string> = { tempo: 'Tempo', sweetspot: 'Sweet spot', threshold: 'Threshold work', vo2: 'VO2max work', anaerobic: 'Short, sharp efforts' };
const where = (a: Hard, by: Basis): string => {
  const line = by === 'hr' ? 'threshold' : 'FTP';
  return { tempo: 'at tempo, which is brisk but sustainable', sweetspot: `just under your ${line}`, threshold: `at about your ${line}`, vo2: `above your ${line}`, anaerobic: `well above your ${line}` }[a];
};

const WARM_COOL = /warm|cool/i;
function eachStep(w: Workout, fn: (s: WorkoutStep, times: number) => void): void {
  for (const b of w.blocks) if (b.kind === 'step') fn(b, 1); else for (const s of b.steps) fn(s, b.times);
}

export interface RideHolds {
  /** The kind of hard riding that is its main work; none for an easy ride. */
  top?: Hard;
  /** Minutes of each hard kind it has, warm-up and cool-down left out, and no rest counted. */
  minutes: Record<Hard, number>;
  sprints: number;
  /** Minutes of its VO2max work that are the short rests of an on-off set. */
  rests?: number;
  /** Share of its time in zone 1 and in zone 2. */
  zone1: number; zone2: number;
}
export function holds(w: Workout): RideHolds {
  const minutes: Record<Hard, number> = { tempo: 0, sweetspot: 0, threshold: 0, vo2: 0, anaerobic: 0 };
  let sprints = 0, z1 = 0, z2 = 0, all = 0;
  // A set of short efforts and short rests is VO2max work, whole, as the ride's page and the plan count it (library/trains).
  const flat = flattenSteps(w.blocks), inSet = new Set(onOffSets(flat).flatMap(([i, j]) => flat.slice(i, j)));
  let rests = 0;
  eachStep(w, (s, times) => {
    const m = s.seconds * times / 60, i = middleOf(s);
    all += m;
    if (!s.allOut) { if (i < 0.555) z1 += m; else if (i < 0.755) z2 += m; }
    if (WARM_COOL.test(s.label ?? '')) return;
    if (inSet.has(s)) { minutes.vo2 += m; if (i <= 1.05) rests += m; return; }
    const sys = bandOf(s);
    if (sys === 'sprint') sprints += times;
    else if (sys && sys !== 'endurance') minutes[ABILITY[sys]!] += m;
  });
  const main = workOf(w), top = main && ABILITY[main];
  return { top, minutes, ...(rests ? { rests } : {}), sprints, zone1: all ? z1 / all : 0, zone2: all ? z2 / all : 0 };
}
const whole = (m: number) => Math.max(1, Math.round(m));
const minutesWords = (m: number) => `${whole(m)} ${whole(m) === 1 ? 'minute' : 'minutes'}`;
const sprintsWords = (n: number) => `${n} short ${n === 1 ? 'sprint' : 'sprints'}`;
/** What it has of a kind: "30 minutes"; for sprints, how many. */
const amount = (h: RideHolds, a: Hard): string => (a === 'anaerobic' && h.minutes.anaerobic < 1 ? sprintsWords(h.sprints) : `${minutesWords(h.minutes[a])}${a === 'vo2' && h.rests ? ', counting the short rests' : ''}`);

/**
 * A hard ride: what the week asks for of its kind of riding, and what the ride has. `week`: the minutes the week asks for
 * at each kind; where it names none for this ride's kind, only the ride's own are said. The opening words, the kind and
 * "this week asks for", are the ones every plan has used: data/uppervilleMove, in this version and in earlier ones on the
 * rider's other devices, tells a hard day by them.
 */
export function hardReason(w: Workout, week: Partial<Record<Ability, number>>, by: Basis, wanted?: Hard): string {
  const h = holds(w), a = h.top ?? wanted ?? 'tempo', need = Math.round(week[a] ?? 0);
  const own = amount(h, a), counts = !own.startsWith('0 ');
  // What the week asks for is said only where the ride gives it, or a part of it (25 Dec 2026): "about 9 minutes, and this
  // ride has 20" read as though the wrong ride had been chosen.
  const has = h.minutes[a];
  if (need > 0 && counts && has <= need * 1.25 + 1) return `${NAME[a]}: this week asks for about ${minutesWords(need)} ${where(a, by)}, and this ride has ${has < need * 0.9 ? own.replace(/^([^,]*)/, '$1 of them') : own}.`;
  return `${NAME[a]}: this week asks for hard riding, and this ride has ${own}${a === 'anaerobic' && h.minutes.anaerobic < 1 ? '' : ` ${where(a, by)}`}.`;
}

const ONE_WORD: Record<Hard, string> = { tempo: 'tempo', sweetspot: 'sweet spot', threshold: 'threshold', vo2: 'VO2max', anaerobic: 'short, sharp efforts' };
const FILED: Record<string, Hard> = { tempo: 'tempo', sweetspot: 'sweetspot', threshold: 'threshold', vo2max: 'vo2', anaerobic: 'anaerobic' };
/**
 * A hard ride's kind in a word, for a week's line: read from the ride as its own reason is (24 Dec 2026), so a week never
 * has "sprints" where the ride's reason is "Threshold work".
 */
export function hardWord(w: Workout, filed: string): string {
  const h = holds(w), a = h.top ?? FILED[filed] ?? 'tempo';
  return a === 'anaerobic' && h.minutes.anaerobic < 1 ? 'sprints' : ONE_WORD[a];
}

/** The day an easy ride is for: the day after the long ride, one in the event's week, or one ridden by feel. */
export interface EasyDay { afterLong?: boolean; eventWeek?: boolean; byFeel?: boolean }
/** The harder part of a ride that is mostly easy: "12 minutes at tempo"; nothing when it has none worth a word. */
export function harderPart(w: Workout, by: Basis = 'power', least = 5): string | undefined {
  const h = holds(w), line = by === 'hr' ? 'threshold' : 'FTP';
  const AT: Record<Hard, string> = { tempo: 'at tempo', sweetspot: `just under your ${line}`, threshold: `at about your ${line}`, vo2: `above your ${line}`, anaerobic: `well above your ${line}` };
  const parts = (['anaerobic', 'vo2', 'threshold', 'sweetspot', 'tempo'] as Hard[]).filter((a) => h.minutes[a] >= least).map((a) => `${minutesWords(h.minutes[a])} ${AT[a]}`);
  if (h.sprints >= 3) parts.unshift(sprintsWords(h.sprints));
  return parts.length ? parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : undefined;
}
const zones = (h: RideHolds): string => (h.zone1 >= 0.9 ? 'in zone 1' : h.zone2 >= 0.6 ? 'mostly in zone 2' : 'in zones 1 and 2');

export function easyReason(w: Workout, day: EasyDay = {}, by: Basis = 'power'): string {
  const part = harderPart(w, by), h = holds(w);
  if (day.afterLong) return part ? `An easy ride for the day after the long ride, with ${part} in it.` : `An easy ride ${day.byFeel ? 'by feel' : zones(h)} for the day after the long ride, so that your legs can recover from it.`;
  if (day.byFeel) return part ? `Easy riding by feel, with ${part} in it. Ride the rest at a pace at which you could talk in full sentences.` : 'Easy riding by feel, at a pace at which you could talk in full sentences.';
  if (day.eventWeek && !part) return 'A short, easy ride before the event: it keeps your legs moving and leaves them fresh.';
  if (part) return `An easy ride with ${part} in it. It is part of the week’s easy riding.`;
  return h.zone1 >= 0.9 ? 'A recovery ride, wholly in zone 1. It keeps your legs moving and adds very little fatigue.' : `An easy ride, ${zones(h)}. It is part of the week’s easy riding.`;
}

/** How a long ride is ridden, said from its steps. */
export function longHow(w: Workout, byFeel = false, by: Basis = 'power'): string {
  const part = harderPart(w, by);
  if (byFeel) return `Ride it by feel, at a pace at which you could talk in full sentences${part ? `, with ${part} in it` : ''}, and eat from the first half hour on.`;
  return part ? `Most of it is easy, and it has ${part}. Eat from the first half hour on.` : 'Ride it at a steady, easy pace in zone 2, and eat from the first half hour on.';
}

/** Whether a reason is one that a plan writes about its own choice of session. */
export const isPlansOwn = (reason: string): boolean => PLANS_OWN.test(reason);

/** What stands beside a session that the rider put in place of the plan's. */
export const chosenReason = (kind: Workout['kind']): string => (kind === 'ride' ? 'You chose this ride.' : 'You chose this session.');

// ---- sessions already on a calendar ------------------------------------------

const OLD_HARD = /^(Tempo|Sweet spot|Threshold work|VO2max work|Short, sharp efforts): this week asks for (\d+) minutes [^,]*(?:, brisk but sustainable)?\.$/;
const OLD_EASY = /^Easy riding: the rest of the week’s load, in zone 2\.$|^Easy riding: zone 2, the quiet work/;
const OLD_AFTER_LONG = /^Easy spin the day after the long ride/;
const OLD_LONG = /^(.*?)(?:, with tempo late)?(, building toward [^.]*| *, the longest in this plan)?\. Steady zone 2, fuel from the first half hour\.$/;
/** The sentences a plan writes about a ride of its own, old and new: none is about a ride put in its place. */
const PLANS_OWN = /^(Tempo|Sweet spot|Threshold work|VO2max work|Short, sharp efforts): |^(Easy riding|Easy spin|An easy ride|A recovery ride|A short, easy ride|An easy spin|The long ride|The second long day|Recovery week: |Taper: |Openers: |The day before the event|A test|The Ramp Test comes|This test comes)|^(Mobility|A rest day with|Your standing|A recovery walk|A short mobility|An easy )/;

/**
 * The reason shown beside a session on the calendar. A plan placed before 24 Dec 2026 keeps the sentences it was placed
 * with, and those are said again here from the ride itself, so that nothing stored has to change: a session the rider
 * replaced says that they chose it, and a coach's own reason is left as it is.
 */
export function reasonFor(p: Pick<PlannedWorkout, 'reason' | 'replacedAt' | 'basis' | 'movedFrom'>, w: Workout | undefined): string | undefined {
  const r = p.reason;
  if (!r || !w) return r;
  if (p.replacedAt && PLANS_OWN.test(r)) return chosenReason(w.kind);
  if (w.kind !== 'ride') return r;
  // Moved to another day, a ride is no longer the one for the day after the long ride.
  if (p.movedFrom && /for the day after the long ride|^Easy spin the day after/.test(r)) return easyReason(w, {}, p.basis);
  const hard = OLD_HARD.exec(r);
  if (hard) {
    const a = (Object.keys(NAME) as Hard[]).find((k) => NAME[k] === hard[1])!, said = Number(hard[2]);
    // The old sentence gave the larger of what the week asked for and what the ride had, so the ride's own figure says nothing of the week.
    return hardReason(w, said > Math.round(holds(w).minutes[a]) ? { [a]: said } : {}, p.basis, a);
  }
  if (OLD_EASY.test(r)) return easyReason(w, {}, p.basis);
  if (OLD_AFTER_LONG.test(r)) return easyReason(w, { afterLong: true }, p.basis);
  const long = OLD_LONG.exec(r);
  return long ? `${long[1]}${long[2] ?? ''}. ${longHow(w, false, p.basis)}` : r;
}
