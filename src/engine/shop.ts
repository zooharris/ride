import { fixedNumbers } from './metrics';
import type { Basis, Equipment, Family, SessionKind, StrengthFocus, StrengthQuality, Workout } from './types';
import type { MaySchedule, PlannedSession } from './planner';
import type { SessionType } from './generate';
import type { WeekNeeds } from './needs';
import { contribution, QUALITY_ABILITIES, type Ability, type Contribution, type Minutes } from './contribution';
import { redose, DOSE_WORDS, FOCUS_WORDS } from '../library/strengthSessions';
import { QUALITY_LABEL } from '../library/strength';
import { estimateSessionTss } from './sessions';
import { forTrainerOnly } from './workout';
import { easyReason, harderPart, hardReason, longHow, type EasyDay } from './rideReason';
import { familyFor, workOf } from '../library/trains';
import { OUTDOORS_ON_SHORT_DAYS } from '../library/batch3';
import { tolerance } from './snap';
import { proposable, withinStc, type RiderStc } from './stcRule';

/**
 * The plan engine, step two (30 Oct 2026): the shopper. A week's needs and the
 * rider's days go in; the week's sessions come out, every one a Library
 * workout (or the rider's own). Nothing is written, generated or adapted here
 * beyond setting a strength session's level. What the Library could not
 * supply is returned as `unmet` for the developers' sweep (scripts/plan-sweep);
 * the rider never sees it.
 *
 * Order of filling: (1) the long ride; (2) quality rides, hardest first, spaced
 * by what hard and long days cost the rider; (3) strength of the week's
 * quality, alternating focus; (4) aerobic fill: rides where the bike is
 * available, walks or runs where it is not; (5) mobility, after the long ride
 * and after strength, then up to the week's floor; (6) rest days. Then the fill
 * rides are swapped longer or shorter until the week is within 5% of its budget.
 */

export type Preference = 'prefer' | 'fine' | 'needed';
export interface Prefs { walk: Preference; run: Preference; mobility: Preference }
export const DEFAULT_PREFS: Prefs = { walk: 'fine', run: 'fine', mobility: 'fine' };

export interface Slot {
  dow: number;            // 0 = Sunday
  date: string;
  minutes: number;        // time the rider has that day
  outdoor: boolean;       // rides outdoors that day
  noBike: boolean;
  pin?: SessionKind | 'rest';
  never: SessionKind[];
  /** Re-checking: the Library ids the calendar has on this day. */
  has?: Set<string>;
}

export interface ShopLibrary { rides: Workout[]; /** Rides looked at only in place of one that asks too much of the rider's STC (stcRule). */ insteadRides?: Workout[]; /** Rides for short days (library/batch3 SHORT_DAYS), looked at once the week is chosen; absent for a plan built before them. */ shortRides?: Workout[]; strength: Workout[]; mobility: Workout[]; walks: Workout[]; runs: Workout[] }

export interface ShopContext {
  basis: Basis;
  equipment: Equipment[];
  may: MaySchedule;
  prefs: Prefs;
  /** What a long ride, a hard ride and a strength day cost the next morning, 0..1 (0.3 when unknown). */
  costs: { afterLong: number; afterHard: number; afterStrength: number };
  masters: boolean;
  /** Library ids picked in recent weeks, with how many weeks ago (1 = last week). */
  recent: Map<string, number>;
  library: ShopLibrary;
  /** An event's date, for the runs guard and the openers. */
  eventDate?: string;
  /** A C event later this week, on this day: a hard ride, or a long one, for the days around it (engine/eventPriority). */
  eventDay?: { dow: number; long: boolean };
  /** A C event on the first day of the week after this one: this week's last day is the day before it, and is spaced from it as from one in this week. */
  eventAfter?: { date: string; long: boolean };
  /** The longest ride the goal wants before the taper, seconds (0 when none). */
  requiredLongest: number;
  /** The longest run of the training week before this one, minutes: no run of a recovery or taper week is longer (25 Dec 2026). */
  lastRun?: number;
  /** The days of the week the rider always runs on, with time for it. */
  runDays?: number[];
  /** The daily re-check of a plan already placed: what its calendar has on a day stays there, a standing commitment or not (25 Dec 2026). */
  placed?: boolean;
  /** The same, for a plan by feel that was placed while its easy rides could hold 20 minutes at tempo: it still chooses from them. */
  feelAsPlaced?: boolean;
  /** Quality families held from the calendar for this week (a re-check that keeps them). */
  heldFamilies?: Family[];
  /** Re-checking: Library ids the calendar already has this week; preferred over an equally good alternative (9 Nov 2026). */
  onCalendar?: Set<string>;
  /**
   * Re-checking: of those, the ids the week has twice, days already ridden included (24 Dec 2026). A plan never picks a
   * ride twice in a week, but a calendar can hold one twice (Upperville's easy days became Clarke's Gap, which some weeks
   * had already). Both are kept, so the re-check has nothing to say about either.
   */
  onCalendarTwice?: Set<string>;
  /** Re-checking a week whose load is what it was placed with (fitness on the plan's line, or near enough): the calendar's rides by day. A hard ride whose kind is held stays the ride it is (24 Dec 2026). */
  keepOn?: Map<string, string>;
  /** Re-checking, on the plan's line or off it: the calendar's rides by day. A hard ride nearly as good as the best one stays (KEEP_HARD_WITHIN). */
  calendarOn?: Map<string, string>;
  /**
   * This week's test (24 Dec 2026): the workout, and the day it is on, for one the calendar already holds. Without a day it
   * goes on the first day the rider rides, before anything whose target depends on what it finds.
   */
  test?: { workout: Workout; date?: string };
  /** For a test that takes a hard day (needs.test, and no `test` above): the kind of number it finds; absent, the plan's basis decides. */
  testBasis?: Basis;
  /** The rider's FTP and measured STC (24 Dec 2026): no ride above the limit in stcRule is chosen. Absent: no STC measured, and the choice is as it always was. */
  rider?: RiderStc;
}

/** What the Library could not supply, for the sweep. Never shown to the rider. */
export interface Unmet {
  kind: 'ride' | 'strength' | 'mobility' | 'walk' | 'run';
  /** For rides: the ability wanted ('long' for the long ride, 'easy' for the fill). */
  want: Ability | 'long' | 'test' | 'openers' | StrengthQuality | 'mobility' | 'walk' | 'run';
  focus?: StrengthFocus;
  minutes: number;        // minutes wanted (at the ability, or of the session)
  short: number;          // minutes not supplied
  slotMinutes: number;
  setting?: 'outdoor' | 'indoor';
  equipment?: Equipment[];
  nearest?: string;
  noCandidate?: boolean;
}

/** `hardStop`: why the week holds fewer hard rides than it asked for, when a day was what was missing. */
export interface ShopResult { hardStop?: 'no-day' | 'rest' | 'beside'; sessions: PlannedSession[]; unmet: Unmet[]; restDates: string[]; remaining: Minutes; tss: number;
  /** Library ids chosen though above the rider's limit, because nothing that meets the need is under it. For the tests only; absent when there are none. */
  overStc?: string[];
  /** Ids of the rides that one for a short day took the place of: the weeks after choose as if they had been ridden, so nothing else moves. */
  stoodIn?: string[] }

/** The most of an ability one session can sensibly hold: a 2 × 20 at threshold, five minutes' worth of VO2 repeats, a set of sprints. */
const SESSION_CAP: Record<Ability, number> = { easy: 240, tempo: 60, sweetspot: 60, threshold: 40, vo2: 18, anaerobic: 7 };
const W: Record<Ability, number> = { easy: 0, tempo: 1, sweetspot: 1.2, threshold: 1.5, vo2: 1.8, anaerobic: 2 };
/** Easy minutes inside a hard ride (its warm-up, recoveries and cool-down) count a little toward the week's easy need. */
const W_EASY_IN_HARD = 0.25;
const HARD_FAMILIES: Family[] = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'];
const FAMILY_ABILITY: Partial<Record<Family, Ability>> = { tempo: 'tempo', sweetspot: 'sweetspot', threshold: 'threshold', vo2max: 'vo2', anaerobic: 'anaerobic' };
/**
 * Whether a ride does a hard day's job: it is filed under the kind of day wanted, and that is the main work of its own
 * steps (library/trains). A ride of another kind that touches the effort in passing does not.
 */
export const doesJob = (w: Workout, want: Ability): boolean => FAMILY_ABILITY[w.family] === want && familyFor({ main: workOf(w) }, 'endurance') === w.family;
/**
 * A re-check keeps the calendar's hard ride unless the best one of its kind scores better by more than this (24 Dec 2026;
 * the owner). On the scoring's own scale (scoreOf): 4 is under three minutes of the threshold work the week still needs, or
 * four of tempo. In 54,000 choices replayed with fitness off the plan's line, 155 of the 167 swaps between rides of one kind
 * scored closer than that. The two must also be alike in load, by the rule that already says when two
 * sessions are the same (snap, tolerance: 12%, or 8 points), so a week that needs less, or more, still gets it.
 */
export const KEEP_HARD_WITHIN = 4;
const isOpeners = (w: Workout) => w.name === 'Openers' || w.subtitle === 'Openers';
/** How much longer than one of the short-day rides a day may be and still be one it is for, minutes. */
const SHORT_DAY_SLACK = 10;
/** A day ridden outdoors takes no ride that is for the trainer only (24 Dec 2026), unless a plan already placed has it on that day: a placed plan keeps its sessions. */
export const fitsSetting = (w: Workout, s: Pick<Slot, 'outdoor' | 'has' | 'minutes'>) => !s.outdoor || (w.setting !== 'indoor' && !forTrainerOnly(w) && (!OUTDOORS_ON_SHORT_DAYS.has(w.id) || s.minutes <= contribution(w).minutes + SHORT_DAY_SLACK || !!s.has?.has(w.id))) || (!!w.indoorWhy && w.setting !== 'indoor' && !!s.has?.has(w.libraryId ?? w.id));
/** The day a ride is wanted for, as far as choosing one goes. */
export type Day = Pick<Slot, 'minutes' | 'outdoor' | 'has'>;
/** The rides a hard day can choose from. */
export const hardRides = (rides: Workout[], s: Day, basis: Basis, held?: Family): Workout[] =>
  rides.filter((w) => HARD_FAMILIES.includes(w.family) && !isOpeners(w) && w.bases.includes(basis) && fitsSetting(w, s) && !(held && w.family !== held) && contribution(w).minutes <= s.minutes + 2);
/** The rides a long day can choose from. The length comes first: rides near the length asked for, when the Library has any. `easyOnly`: a recovery or taper week, or a plan ridden by feel until a test. */
export function longRides(rides: Workout[], s: Day, basis: Basis, want: number, easyOnly: boolean): Workout[] {
  const all = rides.filter((w) => {
    if (!w.bases.includes(basis) || !fitsSetting(w, s) || isOpeners(w) || w.family === 'test' || w.trainerOnly) return false;
    const c = contribution(w);
    if (c.minutes > s.minutes + 2 || c.minutes < 85 || c.at.easy < c.minutes * 0.55) return false;   // long-shaped: mostly easy
    // A long ride is not where VO2max or sprint work is placed (10 Nov 2026: durability rides with VO2max late are quality days, chosen as such).
    if (c.at.vo2 + c.at.anaerobic >= 5) return false;
    return !(easyOnly && c.work > 5);
  });
  const near = all.filter((w) => contribution(w).minutes >= want * 0.85);
  return near.length ? near : all;
}
/** The rides an easy day can choose from; the day after a long ride takes a recovery ride of 50 minutes at most. */
export const easyRides = (rides: Workout[], s: Day, basis: Basis, afterLong: boolean): Workout[] =>
  rides.filter((w) => {
    if (!(w.family === 'endurance' || w.family === 'recovery') || isOpeners(w) || !w.bases.includes(basis) || !fitsSetting(w, s) || w.trainerOnly) return false;
    const c = contribution(w);
    if (c.minutes > s.minutes + 2) return false;
    if (afterLong) return w.family === 'recovery' && c.minutes <= 50;
    return c.minutes >= Math.min(30, s.minutes);
  });
/** Of the rides for short days, those that all but fill this one. */
const forDay = (rides: Workout[], s: Pick<Slot, 'minutes'>): Workout[] => rides.filter((w) => contribution(w).minutes >= s.minutes - SHORT_DAY_SLACK);
const prev = (dow: number) => (dow + 6) % 7;
const next = (dow: number) => (dow + 1) % 7;

/**
 * Days already behind us in the week under way (a re-check): nothing new is placed before `before`, and the
 * calendar's sessions on those days count as placed, toward the week's needs, its hard days, its strength,
 * its test and its load (30 Oct 2026, the steady re-check).
 */
export interface FixedDays { before: string; sessions: PlannedSession[] }

/** The most that a ride on the day before a long event takes, minutes: short of a long ride (90). */
const EVE_MOST = 85;

export function shopWeek(needs: WeekNeeds, slotsGiven: Slot[], ctx: ShopContext, fixed?: FixedDays): ShopResult {
  /** The day before the event that opens the next week. */
  const eve = (s: Pick<Slot, 'date'>) => !!ctx.eventAfter && addDaysIso(s.date, 1) === ctx.eventAfter.date;
  const slotsIn = ctx.eventAfter?.long ? slotsGiven.map((s) => (eve(s) ? { ...s, minutes: Math.min(s.minutes, EVE_MOST) } : s)) : slotsGiven;
  const allSlots = slotsIn.filter((s) => s.minutes > 0 && s.pin !== 'rest');
  const isFixed = (s: Slot) => !!fixed && s.date < fixed.before;
  const slots = allSlots.filter((s) => !isFixed(s));
  const sessions: PlannedSession[] = [];
  const unmet: Unmet[] = [];
  const rem: Minutes = { ...needs.minutes };
  const usedIds = new Set<string>();
  const byDow = new Map(slots.map((s) => [s.dow, s]));
  const used = new Map<number, number>();               // minutes used per day
  const free = (s: Slot) => s.minutes - (used.get(s.dow) ?? 0);
  const take = (s: Slot, min: number) => used.set(s.dow, (used.get(s.dow) ?? 0) + min);
  const never = (s: Slot, k: SessionKind) => s.pin !== k && s.never.includes(k);
  const rideable = (s: Slot) => !s.noBike && !never(s, 'ride') && !['strength', 'walk', 'run', 'mobility'].includes(s.pin ?? '');
  const rideDays = new Set<number>();
  const longDays: number[] = [];
  const hardDays: number[] = [];
  const strengthDays: number[] = [];
  /** Whether the day after this one is hard, or long: this week's own, or the event that opens the next (25 Dec 2026: a Monday event was not seen from the Sunday). */
  const hardNext = (s: Slot) => hardDays.includes(next(s.dow)) || (eve(s) && !ctx.eventAfter!.long), longNext = (s: Slot) => longDays.includes(next(s.dow)) || (eve(s) && ctx.eventAfter!.long);
  if (ctx.eventDay) (ctx.eventDay.long ? longDays : hardDays).push(ctx.eventDay.dow);

  const variety = (w: Workout) => {
    const id = w.libraryId ?? w.id;
    const secondOfTwo = () => !!ctx.onCalendarTwice?.has(id) && [...(fixed?.sessions ?? []), ...sessions].filter((x) => (x.workout.libraryId ?? x.workout.id) === id).length < 2;
    if (usedIds.has(id) && !secondOfTwo()) return 40;
    // Already on the calendar this week: keep it unless something better is genuinely called for.
    if (ctx.onCalendar?.has(id)) return -6;
    const ago = ctx.recent.get(id);
    return ago == null ? 0 : ago <= 1 ? 12 : ago === 2 ? 7 : ago === 3 ? 3 : 0;
  };
  const okBasis = (w: Workout) => w.bases.includes(ctx.basis);
  // Ridden by feel, every ride is easy (25 Dec 2026): a ride filed as easy riding with 20 minutes at tempo in it is not one of
  // those, for a rider with no number to hold the tempo to. A plan placed with such rides is checked again as it was built.
  const byFeelToo = (w: Workout) => !needs.byFeel || !!ctx.feelAsPlaced || !harderPart(w);
  const rides = ctx.library.rides.filter((w) => w.kind === 'ride' && byFeelToo(w));
  // Whatever list a ride on the calendar was chosen from, a re-check knows it (24 Dec 2026: the ones added for a small STC were not looked for).
  const everyRide = [...rides, ...(ctx.library.shortRides ?? []), ...(ctx.library.insteadRides ?? [])];
  // The one rule about the rider's STC (stcRule): applied to each list the week chooses from. What the calendar has stays choosable.
  const onCal = (w: Workout) => !!ctx.onCalendar?.has(w.libraryId ?? w.id);
  // It reads the version the day is ridden in, as the ride's page on that day does.
  const ridden = (s: Pick<Slot, 'outdoor'>) => (s.outdoor ? 'outdoor' as const : 'trainer' as const);
  /** For a day; without one, the day the ride was placed on. */
  const tooMuchOn = (w: Workout, s: Pick<Slot, 'outdoor'> | undefined = slots.find((x) => x.date === sessions.find((y) => y.workout === w)?.date)) => !!ctx.rider && !onCal(w) && !withinStc(w, ctx.rider, s && ridden(s));
  const chooseOn = (s: Pick<Slot, 'outdoor'>) => (list: Workout[], meets?: (w: Workout) => boolean) => proposable(list, ctx.rider, meets, onCal, ridden(s));
  /** `standsFor`: the ride this one takes the place of (the STC rule). The week counts that day's job as done, so its other days are chosen as they would have been. */
  const place = (s: Slot, w: Workout, type: PlannedSession['type'], reason: string, standsFor = w) => {
    const c = contribution(w);
    sessions.push({ date: s.date, kind: w.kind, type, workout: w, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), reason });
    usedIds.add(w.libraryId ?? w.id);
    take(s, c.minutes);
    if (w.kind === 'ride') {
      rideDays.add(s.dow);
      const gave = contribution(standsFor);
      for (const a of QUALITY_ABILITIES) rem[a] = Math.max(0, rem[a] - gave.at[a]);
      rem.easy = Math.max(0, rem.easy - gave.at.easy);
    }
    return c;
  };

  // ---- (0) Rest days: the days with no time count; more are taken from the days with least time, but only
  // while the days left can still carry the week's load (a rider who gives six days and needs most of them keeps them). ----
  const restDates: string[] = [];
  const timeDays = allSlots.length;
  let extraRest = Math.max(0, needs.restDays - (7 - timeDays));
  const restDows = new Set<number>();
  if (extraRest > 0) {
    const biggest = [...allSlots].sort((a, b) => b.minutes - a.minutes)[0]?.dow;
    const capacity = (except: Set<number>) => allSlots.filter((s) => rideable(s) && !except.has(s.dow)).reduce((t, s) => t + s.minutes * fixedNumbers().load.mostHour / 60 * 0.8, 0);
    // The day before the event is kept for the short efforts, not given to rest.
    const eve = needs.eventWeek && needs.openers && ctx.eventDate ? addDaysIso(ctx.eventDate, -1) : undefined;
    const cands = allSlots.filter((s) => !s.pin && s.dow !== biggest && s.date !== eve).sort((a, b) => a.minutes - b.minutes || (a.dow === next(biggest ?? -9) ? -1 : 1));
    for (const s of cands) {
      if (extraRest <= 0) break;
      const trial = new Set([...restDows, s.dow]);
      if (capacity(trial) < needs.budgetTss * 1.15) break;
      restDows.add(s.dow); if (!isFixed(s)) restDates.push(s.date); extraRest--;
    }
  }
  for (let d = 0; d < 7; d++) if (!allSlots.some((s) => s.dow === d)) { const date = slotsIn.find((s) => s.dow === d)?.date; if (date && !(fixed && date < fixed.before)) restDates.push(date); }
  const open = (s: Slot) => !restDows.has(s.dow);

  // ---- The days already behind us this week (a re-check): what the calendar has there counts as placed. ----
  let preTss = 0, hardDone = 0, strengthDone = 0, preMobility = 0, testDone = false, openersDone = false;
  const preLongs: number[] = [];
  const doneFoci: StrengthFocus[] = [];
  const deferred: Contribution[] = [];
  const bigDows = [...allSlots].filter((x) => rideable(x)).sort((a, b) => b.minutes - a.minutes || a.dow - b.dow).slice(0, 2).map((x) => x.dow);
  for (const x of fixed?.sessions ?? []) {
    const w = x.workout, c = contribution(w), dw = new Date(x.date + 'T00:00:00').getDay();
    preTss += x.tss;
    usedIds.add(w.libraryId ?? w.id);
    if (w.kind === 'ride') {
      rideDays.add(dw);
      // In the order the week was shopped: the long ride first, the hard rides after it (below), the rest last.
      const mostlyEasy = c.minutes >= 85 && c.at.easy >= c.minutes * 0.55;
      const isLong = !HARD_FAMILIES.includes(w.family) || mostlyEasy;
      if (isLong) { for (const a of QUALITY_ABILITIES) rem[a] = Math.max(0, rem[a] - c.at[a]); rem.easy = Math.max(0, rem.easy - c.at.easy); }
      else deferred.push(c);
      if (w.family === 'test') { testDone = true; hardDays.push(dw); hardDone++; }
      else if (isOpeners(w)) { openersDone = true; hardDays.push(dw); hardDone++; }
      else if (HARD_FAMILIES.includes(w.family) && c.work >= 10 && c.at.easy < c.minutes * 0.55) { hardDays.push(dw); hardDone++; }
      // The week's long ride: placed as one, or (an older calendar entry) a mostly easy ride of an hour and a half or more on
      // one of the week's two biggest days, where the long ride always goes.
      else if (x.type === 'long' || (x.type !== 'endurance' || !x.reason || /long ride|long day/i.test(x.reason)) && mostlyEasy && bigDows.includes(dw)) { longDays.push(dw); preLongs.push(c.minutes); }
    } else if (w.kind === 'strength') { strengthDays.push(dw); strengthDone++; doneFoci.push(c.focus ?? 'legs'); }
    else if (w.kind === 'mobility') preMobility += c.minutes;
  }

  // ---- (1) The long ride(s). ----
  // The test's day is kept for it. It is found by its own rule, never by which day is cheapest for a hard ride: until 24 Dec
  // 2026 it was, and among the Library's rides for the rider's own targets, so a rider going by heart rate had no ramp test at all.
  const testAt = !ctx.test || testDone ? undefined : [...slots].sort((x, y) => x.date.localeCompare(y.date))
    .find((s) => (ctx.test!.date ? s.date === ctx.test!.date : rideable(s) && open(s) && s.minutes + 2 >= contribution(ctx.test!.workout).minutes));
  const rideSlots = slots.filter((s) => rideable(s) && open(s) && s !== testAt);
  const bySize = [...rideSlots].sort((a, b) => b.minutes - a.minutes || a.dow - b.dow);
  // Quality types held from the calendar (a re-check): a long ride of a quality family (a long ride with sweet spot)
  // and the days already behind us take theirs; the rest choose the hard days' families below.
  const heldLeft: Family[] = (ctx.heldFamilies ?? []).filter((f) => FAMILY_ABILITY[f]);
  const unhold = (f: Family) => { const i = heldLeft.indexOf(f); if (i >= 0) heldLeft.splice(i, 1); };
  for (const x of fixed?.sessions ?? []) if (x.workout.kind === 'ride') unhold(x.workout.family);
  // A long ride already ridden this week is the week's first long ride; what is left is the second, if any.
  const longWants = [needs.longRideSeconds, needs.secondLongRideSeconds].filter((x) => x > 0).slice(preLongs.length);
  longWants.forEach((wantSec, k0) => {
    const k = k0 + preLongs.length;
    // Not the day before an event, while another day can hold it. Before a long event that day has no room for it (EVE_MOST): the event is the long ride.
    const s = bySize.find((x) => !rideDays.has(x.dow) && x.minutes >= 90 && !eve(x)) ?? bySize.find((x) => !rideDays.has(x.dow) && x.minutes >= 90);
    if (!s) return;
    const want = Math.min(wantSec / 60, s.minutes);
    const tempoLeft = rem.tempo + rem.sweetspot;
    const cands = chooseOn(s)(longRides(rides, s, ctx.basis, want, needs.label === 'recovery' || needs.label === 'taper' || !!needs.byFeel));
    let best: Workout | null = null, bestScore = -Infinity, bestC: Contribution | null = null;
    for (const w of cands) {
      const c = contribution(w);
      let score = -Math.abs(c.minutes - want) / want * 100;
      if (c.minutes > want * 1.1) score -= 15;
      // Tempo or sweet spot late in a long ride counts toward the week's tempo, once the specific work has begun.
      if (k === 0 && needs.specificity >= 0.5 && tempoLeft > 0) score += Math.min(c.at.tempo + c.at.sweetspot, tempoLeft) * 0.35;
      else score -= c.work * 0.3;
      score -= variety(w);
      if (score > bestScore) { bestScore = score; best = w; bestC = c; }
    }
    if (!best || !bestC) { unmet.push({ kind: 'ride', want: 'long', minutes: Math.round(want), short: Math.round(want), slotMinutes: s.minutes, setting: s.outdoor ? 'outdoor' : 'indoor', noCandidate: true }); return; }
    if (bestC.minutes < want * 0.85) unmet.push({ kind: 'ride', want: 'long', minutes: Math.round(want), short: Math.round(want - bestC.minutes), slotMinutes: s.minutes, setting: s.outdoor ? 'outdoor' : 'indoor', nearest: label(best) });
    const reason = longWords({ phase: needs.label, workout: best, second: k > 0, byFeel: needs.byFeel, basis: ctx.basis });
    place(s, best, needs.label === 'recovery' ? 'endurance' : 'long', reason);
    unhold(best.family);
    longDays.push(s.dow);
  });

  for (const c of deferred) { for (const a of QUALITY_ABILITIES) rem[a] = Math.max(0, rem[a] - c.at[a]); rem.easy = Math.max(0, rem.easy - c.at.easy); }

  // ---- (2) Quality rides, hardest first, on the days that cost least. ----
  const cost = (s: Slot) => {
    let c = 0;
    const a = ctx.costs;
    if (hardDays.includes(prev(s.dow))) c += 0.5 + a.afterHard * 3;
    if (longDays.includes(prev(s.dow))) c += 0.5 + a.afterLong * 3;
    if (hardNext(s)) c += 0.5 + a.afterHard * 2;
    if (longNext(s)) c += 3;                      // never the day before the long ride, if anything else will do
    if (slotsIn.find((x) => x.dow === prev(s.dow))?.pin === 'strength') c += a.afterStrength * 3;
    if (s.minutes < 90) c += 0.5;
    return c;
  };
  if (testAt) {
    place(testAt, ctx.test!.workout, 'test', ctx.test!.workout.test === 'ramp' ? 'The Ramp Test comes first, because it finds your FTP. Your later rides take their targets from it.'
      : ctx.test!.workout.id === LTHR_TEST ? 'This test comes first, because it finds your threshold heart rate. Your later rides take their targets from it.' : 'A test: it finds the number that your targets are built on.');
    hardDays.push(testAt.dow); hardDone++;
  }
  let hardStop: ShopResult['hardStop'];
  /**
   * A re-check whose reasons for the week's kinds of hard ride have not moved: the hard ride the calendar has on a day,
   * while it still fits that day. Its day is filled before the others. On the plan's line it stays; off it, it gives way
   * only to a ride of its kind with another load (nearlyAsGood). Fitted again day by day, a week can reach another ride just as good, and what a ride is
   * counted as can change (24 Dec 2026: on-off sets as VO2max, over-unders as threshold); neither is a reason to move a placed plan.
   */
  const placedOn = (s: Slot): Workout | undefined => {
    const w = ctx.heldFamilies?.length ? everyRide.find((x) => x.id === ctx.calendarOn?.get(s.date)) : undefined;
    return w && HARD_FAMILIES.includes(w.family) && !isOpeners(w) && okBasis(w) && fitsSetting(w, s) && contribution(w).minutes <= s.minutes + 2 ? w : undefined;
  };
  /** The calendar's ride for a day, where the one just chosen is of its kind and hardly better (KEEP_HARD_WITHIN). */
  const nearlyAsGood = (pick: Workout, s: Slot, target: Ability, last?: Family): Workout | undefined => {
    const id = ctx.calendarOn?.get(s.date), was = id && id !== pick.id && !usedIds.has(id) ? everyRide.find((w) => w.id === id) : undefined;
    if (!was || !hardRides([was], s, ctx.basis, pick.family).length) return undefined;
    const score = (w: Workout) => scoreOf(w, s, target, rem, variety, last);
    return (was === placedOn(s) || score(pick) - score(was) <= KEEP_HARD_WITHIN) && Math.abs(contribution(pick).tss - contribution(was).tss) <= tolerance('ride', contribution(was).minutes, contribution(was).tss).tss ? was : undefined;
  };
  /** The hard rides chosen, each with what it was chosen on, for the look at short days at the end. */
  const chosen: Array<{ s: Slot; w: Workout; target: Ability; rem: Minutes; held?: Family; last?: Family }> = [];
  for (let k = hardDone; k < needs.hardSessions; k++) {
    const cands = rideSlots.filter((s) => !rideDays.has(s.dow) && s.minutes >= 45);
    if (!cands.length) { hardStop = slots.some((x) => !open(x) && rideable(x) && x.minutes >= 45) ? 'rest' : 'no-day'; break; }
    const isTest = needs.test && !ctx.test && !testDone && k === hardDone;
    const isOpenersDay = needs.openers && !openersDone && k === hardDone;
    const byCost = [...cands].sort((x, y) => cost(x) - cost(y) || y.minutes - x.minutes);
    const s = (!isTest && !isOpenersDay && byCost.find(placedOn)) || byCost[0], placed = isTest || isOpenersDay ? undefined : placedOn(s), here = ctx.keepOn && placed;
    if (!here && hardDays.length > 0 && cost(s) >= 2.5) { hardStop = 'beside'; break; }
    const choose = chooseOn(s), tooMuch = (w: Workout) => tooMuchOn(w, s);
    let pick: Workout | null = null, standsFor: Workout | undefined;
    let reason = '';
    let type: SessionType = 'endurance';
    if (isTest) {
      pick = testRide(rides, s, ctx);
      reason = 'A test: it shows whether the number that your targets are built on is still right.';
      type = 'test';
    } else if (isOpenersDay) {
      const shortest = Math.min(...rides.filter(isOpeners).map((w) => contribution(w).minutes));
      const day = openersSlot(needs.eventWeek ? rideSlots.filter((x) => x.minutes + 2 >= shortest) : rideSlots, ctx.eventDate, rideDays) ?? s;
      pick = chooseOn(day)(rides.filter((w) => isOpeners(w) && contribution(w).minutes <= day.minutes + 2))[0] ?? null;
      if (pick) {
        const eve = ctx.eventDate && addDaysIso(ctx.eventDate, -1) === day.date;
        place(day, pick, 'openers', eve ? 'The day before the event: short efforts to wake the legs without adding fatigue.' : 'Openers: short efforts that keep the legs awake for the event without adding fatigue.');
        hardDays.push(day.dow); continue;
      }
    }
    if (!pick) {
      // The quality types the calendar already holds this week (a re-check that keeps them): the pick for each hard day
      // is made as it was, among rides of the held family nearest in hardness to what the week asks for next.
      const target0 = [...QUALITY_ABILITIES].reverse().find((a) => rem[a] >= 8);
      let family: Family | undefined;
      if (here) { family = here.family; unhold(family); }
      else if (placed) { family = placed.family; unhold(family); }
      else if (heldLeft.length) {
        const rank = (a: Ability) => QUALITY_ABILITIES.indexOf(a);
        const want = target0 ?? 'tempo';
        family = [...heldLeft].sort((x, y) => Math.abs(rank(FAMILY_ABILITY[x]!) - rank(want)) - Math.abs(rank(FAMILY_ABILITY[y]!) - rank(want)) || rank(FAMILY_ABILITY[y]!) - rank(FAMILY_ABILITY[x]!))[0];
        heldLeft.splice(heldLeft.indexOf(family), 1);
      }
      // The hard rides the week was placed with are all kept: a day with an easy one on the calendar does not take another.
      else if (ctx.keepOn?.has(s.date) && !HARD_FAMILIES.includes(everyRide.find((w) => w.id === ctx.keepOn!.get(s.date))?.family ?? 'endurance')) break;
      // Held types choose the family; they never add a hard day the week no longer asks for.
      const target = target0 ?? (here && FAMILY_ABILITY[here.family]);   // one it was placed with stays though the week's sum is met without it
      if (!target) break;
      const before = rem[target], last = lastHard([...(fixed?.sessions ?? []), ...sessions]);
      const r = here ? { pick: here, wanted: here } : bestQuality(rides, s, target, rem, ctx, variety, [...(fixed?.sessions ?? []), ...sessions], family, choose, tooMuch);
      if (!r) { unmet.push({ kind: 'ride', want: target, minutes: Math.round(before), short: Math.round(before), slotMinutes: s.minutes, setting: s.outdoor ? 'outdoor' : 'indoor', noCandidate: true }); continue; }
      pick = r.pick; standsFor = r.wanted;
      const stays = here ? undefined : nearlyAsGood(pick, s, target, last);
      if (stays) { pick = stays; standsFor = stays; }
      if (!here && !stays) chosen.push({ s, w: pick, target, rem: { ...rem }, held: family, last });
      const c = contribution(pick);
      // A Library gap only when no ride that fits the day could give what the day could hold of the ability
      // (the shopper may choose a ride that gives less of it for the week's sake; that is not a gap).
      const wanted = Math.min(before, Math.max(10, (s.minutes - 25) * 0.6), SESSION_CAP[target]);
      const bestPossible = Math.max(0, ...rides.filter((w) => HARD_FAMILIES.includes(w.family) && okBasis(w) && fitsSetting(w, s) && contribution(w).minutes <= s.minutes + 2).map((w) => contribution(w).at[target]));
      if (bestPossible < wanted * 0.85) {
        const near = rides.filter((w) => HARD_FAMILIES.includes(w.family) && okBasis(w) && fitsSetting(w, s) && contribution(w).minutes <= s.minutes + 2).sort((x, y) => contribution(y).at[target] - contribution(x).at[target])[0];
        unmet.push({ kind: 'ride', want: target, minutes: Math.round(wanted), short: Math.round(wanted - bestPossible), slotMinutes: s.minutes, setting: s.outdoor ? 'outdoor' : 'indoor', nearest: near ? label(near) : undefined });
      }
      void c;
      const what = c.dominant !== 'easy' && c.at[c.dominant] >= 5 ? c.dominant : target as Exclude<Ability, 'easy'>;
      reason = hardReason(pick, needs.minutes, ctx.basis, what);
      type = pick.family as SessionType;
    }
    place(s, pick, type, reason, standsFor);
    hardDays.push(s.dow);
  }

  // ---- (3) Strength, of the week's quality, alternating focus. ----
  const pinnedStrength = slots.filter((s) => s.pin === 'strength').map((s) => s.dow);
  const strengthCount = Math.max(needs.strength.count, pinnedStrength.length);
  const strengthCost = (s: Slot) => {
    let c = 0;
    const a = ctx.costs;
    if (hardDays.includes(s.dow)) c += 5;
    if (hardNext(s)) c += 1 + a.afterStrength * 3;
    if (longNext(s)) c += 0.5 + a.afterStrength * 2;
    if (longDays.includes(s.dow)) c += 2;
    if (rideDays.has(s.dow)) c += 1;
    if (strengthDays.includes(prev(s.dow)) || strengthDays.includes(next(s.dow))) c += 3;
    if (pinnedStrength.includes(s.dow)) c -= 6;
    return c;
  };
  // A day that is always a walk, a run or a ride is not given to strength (25 Dec 2026): the lifting took the day's time, or
  // the day itself, and the session the rider had asked for was left out. A ride's day can take both where both fit.
  const placedHere = (s: Slot, of: Workout[]) => !!ctx.placed && of.some((w) => s.has?.has(w.id));
  const spokenFor = (s: Slot, k: number): boolean => {
    if (placedHere(s, ctx.library.strength)) return false;
    if (s.pin === 'walk' || s.pin === 'run') return true;
    if (s.pin !== 'ride' || rideDays.has(s.dow)) return false;
    const r = bestStrength(ctx, needs.strength.quality, focusOf(k), needs.strength.dose, free(s), variety);
    return !!r && free(s) - contribution(r.w).minutes < 40;
  };
  const focusOf = (k: number): StrengthFocus => {
    // Legs then upper body, alternating; a focus already lifted this week (the days behind us) is not repeated first.
    const order: StrengthFocus[] = ['legs', 'upper', 'legs', 'upper'];
    for (const f of doneFoci) order.splice(order.indexOf(f), 1);
    return order[k - strengthDone] ?? (k % 2 === 0 ? 'legs' : 'upper');
  };
  for (let k = strengthDone; k < strengthCount; k++) {
    const minNeed = 25;
    const cands = slots.filter((s) => !strengthDays.includes(s.dow) && !never(s, 'strength') && (ctx.may.strength || pinnedStrength.includes(s.dow)) && free(s) >= minNeed && (open(s) || pinnedStrength.includes(s.dow)) && !spokenFor(s, k));
    if (!cands.length) break;
    const s = [...cands].sort((x, y) => strengthCost(x) - strengthCost(y) || y.minutes - x.minutes)[0];
    if (strengthCost(s) >= 4 && !pinnedStrength.includes(s.dow)) break;
    const focus = focusOf(k);
    const r = bestStrength(ctx, needs.strength.quality, focus, needs.strength.dose, free(s), variety);
    if (!r) { unmet.push({ kind: 'strength', want: needs.strength.quality, focus, minutes: 30, short: 30, slotMinutes: free(s), equipment: ctx.equipment, noCandidate: true }); continue; }
    if (r.mismatch) unmet.push({ kind: 'strength', want: needs.strength.quality, focus, minutes: Math.round(contribution(r.w).minutes), short: Math.round(contribution(r.w).minutes), slotMinutes: free(s), equipment: ctx.equipment, nearest: r.w.name });
    place(s, r.w, 'strength', strengthReason(r.w.strength!.quality, r.w.strength!.focus, r.w.strength!.dose ?? needs.strength.dose, !!r.w.strength!.needs.length));
    strengthDays.push(s.dow);
  }

  // ---- (4) Aerobic fill: rides where the bike is available; walks or runs where it is not. ----
  const fills: Array<{ s: Slot; w: Workout; afterLong: boolean }> = [];
  const footOk = (s: Slot, kind: 'walk' | 'run') => {
    const pref = ctx.prefs[kind];
    if (s.pin === kind) return true;
    if (!ctx.may[kind] || never(s, kind)) return false;
    if (pref === 'needed') return s.noBike;
    return true;
  };
  for (const s of slots) {
    if (rideDays.has(s.dow) || !open(s) || (testAt && !ctx.test!.date && s.date < testAt.date)) continue;
    if (['walk', 'run', 'mobility', 'strength'].includes(s.pin ?? '')) continue;
    const choose = chooseOn(s);
    // A strength day takes an easy ride too when there is time left for one (the lifting first is fine either way).
    if (strengthDays.includes(s.dow) && free(s) < 40) continue;
    const afterLong = longDays.includes(prev(s.dow)) && ctx.costs.afterLong >= 0.4;
    const short = free(s) < 45;
    // A walk or run in place of a short ride, for a rider who prefers them.
    const walkInstead = s.minutes < 60 && s.pin !== 'ride' && ((ctx.prefs.walk === 'prefer' && ctx.may.walk && !never(s, 'walk')) || (ctx.prefs.run === 'prefer' && ctx.may.run && !never(s, 'run')));
    if (rideable(s) && (!short || s.pin === 'ride') && !walkInstead) {
      const w = fillRide(rides, { ...s, minutes: free(s) }, afterLong, 0, ctx, variety, choose);
      if (!w) { unmet.push({ kind: 'ride', want: 'easy', minutes: s.minutes, short: s.minutes, slotMinutes: s.minutes, setting: s.outdoor ? 'outdoor' : 'indoor', noCandidate: true }); continue; }
      const easyDay: EasyDay = { ...(afterLong ? { afterLong } : {}), ...(needs.eventWeek ? { eventWeek: true } : {}), ...(needs.byFeel ? { byFeel: true } : {}) };
      place(s, w, w.family === 'recovery' ? 'recovery' : 'endurance', easyReason(w, easyDay, ctx.basis));
      sessions[sessions.length - 1].easyDay = easyDay;
      fills.push({ s: { ...s, minutes: free(s) + contribution(w).minutes }, w, afterLong });
    }
  }

  // Foot days: runs first where allowed and safe, then walks.
  const runCap = needs.label === 'base' ? 2 : needs.label === 'taper' ? 0 : 1;
  let runs = 0;
  const qualityOn = (dow: number) => hardDays.includes(dow);
  const nearEvent = (s: Slot) => !!ctx.eventDate && s.date > addDaysIso(ctx.eventDate, -7);
  for (const s of slots) {
    if (rideDays.has(s.dow) || strengthDays.includes(s.dow) || free(s) < 20) continue;
    if (s.pin === 'mobility' || s.pin === 'strength') continue;
    const isRest = !open(s);
    if (isRest && s.pin !== 'walk' && s.pin !== 'run' && !(ctx.prefs.walk === 'prefer' && ctx.may.walk)) continue;
    const runOk = !isRest && (s.pin !== 'walk' || placedHere(s, ctx.library.runs)) && footOk(s, 'run') && (s.pin === 'run' || (runs < runCap && !qualityOn(next(s.dow)) && !eve(s) && !longDays.includes(prev(s.dow)) && !nearEvent(s)));
    if (runOk && (s.pin === 'run' || ctx.prefs.run !== 'needed' || s.noBike)) {
      let w = bestFoot(ctx.library.runs, Math.min(free(s), 60), variety);
      // The second of two days in a row that the rider always runs on is the easier one (26 Dec 2026): at most two thirds of
      // what the day would hold. A plan placed before keeps its longer runs.
      const second = s.pin === 'run' && ctx.runDays?.includes(prev(s.dow)) && !(ctx.placed && ctx.library.runs.some((x) => s.has?.has(x.id) && contribution(x).minutes > SECOND_RUN * Math.min(free(s), 60) + 1));
      const shorter = second ? bestFoot(ctx.library.runs.filter((x) => contribution(x).minutes <= SECOND_RUN * Math.min(free(s), 60) + 1), SECOND_RUN * Math.min(free(s), 60), variety) : null;
      if (shorter) w = shorter;
      // The longest runs of a plan are not for its recovery weeks (25 Dec 2026).
      const most = needs.label === 'recovery' || needs.label === 'taper' ? ctx.lastRun : undefined;
      if (w && most && contribution(w).minutes > most + 1 && !s.has?.has(w.libraryId ?? w.id)) w = bestFoot(ctx.library.runs.filter((x) => contribution(x).minutes <= most + 1), Math.min(free(s), most), variety) ?? w;
      if (w) { place(s, w, 'run', shorter ? 'Your standing run day: a shorter run at an easy heart rate, because the day before it is a running day too.' : footReason('run', s, w)); runs++; continue; }
      unmet.push({ kind: 'run', want: 'run', minutes: free(s), short: free(s), slotMinutes: free(s), noCandidate: true });
    }
    if (footOk(s, 'walk') || (isRest && ctx.may.walk)) {
      const recovery = isRest || longDays.includes(prev(s.dow));
      const wantPack = !recovery && needs.loadingProgress >= 0.3 && needs.label !== 'recovery' && needs.label !== 'taper';
      const w = bestWalk(ctx.library.walks, isRest ? Math.min(30, free(s)) : Math.min(free(s), 90), recovery, wantPack, variety);
      if (w) { place(s, w, 'walk', footReason('walk', s, w, isRest)); continue; }
      unmet.push({ kind: 'walk', want: 'walk', minutes: free(s), short: free(s), slotMinutes: free(s), noCandidate: true });
    }
  }

  // ---- (5) Mobility: after the long ride, after strength, then up to the week's floor. ----
  const mobilityOn = ctx.may.mobility;
  const mobilityFloor = !mobilityOn ? 0 : ctx.prefs.mobility === 'prefer' ? 45 : ctx.prefs.mobility === 'needed' ? 0 : needs.mobilityMinutes;
  let mobility = preMobility;
  const pairDays: Array<{ s: Slot; after: 'long' | 'strength' }> = [];
  if (needs.pairedMobility.afterLongRide) for (const d of longDays) if (byDow.has(d)) pairDays.push({ s: byDow.get(d)!, after: 'long' });
  if (needs.pairedMobility.afterStrength) for (const d of strengthDays) if (byDow.has(d)) pairDays.push({ s: byDow.get(d)!, after: 'strength' });
  for (const { s, after } of pairDays) {
    if (!mobilityOn || never(s, 'mobility') || sessions.some((x) => x.date === s.date && x.kind === 'mobility')) continue;
    const w = pairedMobility(ctx.library.mobility, after, variety);
    if (!w) { unmet.push({ kind: 'mobility', want: 'mobility', minutes: 12, short: 12, slotMinutes: 15, noCandidate: true }); continue; }
    mobility += contribution(w).minutes;
    sessions.push(sessionOf(s, w, 'mobility', after === 'long' ? 'Mobility after the long ride: hips, back and hamstrings while they are warm.' : 'Mobility after lifting: the hips and legs just worked.'));
    usedIds.add(w.libraryId ?? w.id);
  }
  for (const s of slots.filter((x) => x.pin === 'mobility')) {
    const w = floorMobility(ctx.library.mobility.filter((x) => suitsDay(x, s)), Math.min(30, s.minutes), sessions, variety);
    if (w) { mobility += contribution(w).minutes; sessions.push(sessionOf(s, w, 'mobility', 'Your standing mobility day: the whole body, unhurried.')); usedIds.add(w.libraryId ?? w.id); take(s, contribution(w).minutes); }
  }
  // Up to the floor: rest days first, then any day with ten minutes to spare.
  const floorDays = [...slots].sort((a, b) => Number(open(a)) - Number(open(b)) || free(b) - free(a));
  for (const s of floorDays) {
    if (mobility >= mobilityFloor - 5) break;
    if (never(s, 'mobility') || sessions.some((x) => x.date === s.date && x.kind === 'mobility') || free(s) < 10) continue;
    const w = floorMobility(ctx.library.mobility.filter((x) => suitsDay(x, s)), Math.min(free(s), Math.max(10, mobilityFloor - mobility + 5), 30), sessions, variety);
    if (!w) { unmet.push({ kind: 'mobility', want: 'mobility', minutes: Math.round(mobilityFloor - mobility), short: Math.round(mobilityFloor - mobility), slotMinutes: free(s), noCandidate: true }); break; }
    mobility += contribution(w).minutes;
    sessions.push(sessionOf(s, w, 'mobility', !open(s) ? 'A rest day with a little mobility. The plan gives each week some, and nothing else is on this day.' : 'Mobility: the plan gives each week some, and this day has the time.'));
    usedIds.add(w.libraryId ?? w.id);
    take(s, contribution(w).minutes);
  }

  // ---- (6) Rebalance: swap the fill rides longer or shorter until the week is within 5% of its budget. ----
  const total = () => preTss + sessions.reduce((t, x) => t + x.tss, 0);
  for (let pass = 0; pass < 12 && fills.length && needs.budgetTss > 0; pass++) {
    const t = total();
    if (Math.abs(t - needs.budgetTss) <= needs.budgetTss * 0.05) break;
    let bestGain = 0, bestSwap: { f: (typeof fills)[number]; w: Workout } | null = null;
    for (const f of fills) {
      const cur = sessions.find((x) => x.date === f.s.date && x.workout === f.w)!;
      for (const w of chooseOn(f.s)(easyRides(rides, f.s, ctx.basis, f.afterLong))) {
        if (w === f.w || (usedIds.has(w.id) && w.id !== f.w.id)) continue;
        const nt = t - cur.tss + Math.round(contribution(w).tss);
        // A swap must earn its place: a few TSS closer to the budget does not justify handing back a ride done recently.
        const gain = Math.abs(t - needs.budgetTss) - Math.abs(nt - needs.budgetTss) - variety(w);
        if (gain > bestGain + 0.5) { bestGain = gain; bestSwap = { f, w }; }
      }
    }
    if (!bestSwap) break;
    const { f, w } = bestSwap;
    const i = sessions.findIndex((x) => x.date === f.s.date && x.workout === f.w);
    usedIds.delete(f.w.id); usedIds.add(w.id);
    const c = contribution(w);
    sessions[i] = { ...sessions[i], workout: w, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), type: w.family === 'recovery' ? 'recovery' : 'endurance' };
    f.w = w;
  }

  // ---- (7) Short days: a ride written for a day this short takes the place of the one chosen, where it scores better by the
  // same scoring, is no further from the day's time, and is the same kind of day, or the kind the day asked for and the
  // Library had none of. Last, so that nothing else in the week is chosen differently for it. ----
  const stoodIn: string[] = [];
  const swapFor = (s: Slot, was: Workout, cands: Workout[], best: (list: Workout[]) => Workout | null, reasonOf?: (w: Workout) => string) => {
    const off = (w: Workout) => Math.abs(s.minutes - contribution(w).minutes), id = was.libraryId ?? was.id;
    // And it keeps the week within 5% of its load, or no further from it.
    const gap = (w: Workout) => Math.abs(total() - Math.round(contribution(was).tss) + Math.round(contribution(w).tss) - needs.budgetTss);
    const list = cands.filter((w) => off(w) <= off(was) && (!(needs.budgetTss > 0) || gap(w) <= Math.max(needs.budgetTss * 0.05, gap(was)))), i = sessions.findIndex((x) => x.date === s.date && x.workout === was);
    if (i < 0 || !list.length) return;
    usedIds.delete(id);                                  // compared as it was when it was chosen, not as a ride already used
    const w = best([was, ...list]);
    usedIds.add(id);
    if (!w || w === was) return;
    const c = contribution(w);
    sessions[i] = { ...sessions[i], workout: w, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), type: w.family as SessionType, ...(reasonOf ? { reason: reasonOf(w) } : {}) };
    usedIds.add(w.id); stoodIn.push(id);
  };
  const shortRides = (ctx.library.shortRides ?? []).filter(byFeelToo);
  if (shortRides.length) for (const { s, w: was, target, rem: left, held, last } of chosen) {
    const cands = hardRides(forDay(shortRides, s), s, ctx.basis, held).filter((w) => w.family === was.family || (!doesJob(was, target) && doesJob(w, target)));
    swapFor(s, was, cands, (list) => bestOf(list, s, target, left, variety, last), (w) => { const c = contribution(w), what = c.dominant !== 'easy' && c.at[c.dominant] >= 5 ? c.dominant : target; return hardReason(w, needs.minutes, ctx.basis, what as Exclude<Ability, 'easy'>); });
  }
  if (shortRides.length) for (const f of fills)
    swapFor(f.s, f.w, easyRides(forDay(shortRides, f.s), f.s, ctx.basis, f.afterLong), (list) => fillRide(list, f.s, f.afterLong, 0, ctx, variety, (x) => x));

  const t = total();
  if (needs.budgetTss > 0 && t < needs.budgetTss * 0.9 && fills.length) unmet.push({ kind: 'ride', want: 'easy', minutes: Math.round((needs.budgetTss - t) / 0.7), short: Math.round((needs.budgetTss - t) / 0.7), slotMinutes: Math.max(...fills.map((f) => f.s.minutes)) });

  // Riding days before the test hold no ride: too short for it, they are rest.
  if (testAt && !ctx.test!.date) for (const s of rideSlots) if (s.date < testAt.date && !sessions.some((x) => x.date === s.date && x.kind !== 'mobility')) restDates.push(s.date);
  const order: Record<SessionKind, number> = { ride: 0, walk: 1, run: 1, strength: 2, mobility: 3, other: 4 };
  sessions.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
  const tooMuch = (w: Workout) => tooMuchOn(w);
  const over = sessions.filter((x) => x.kind === 'ride' && tooMuch(x.workout)).map((x) => x.workout.id);
  return { sessions, unmet, restDates: [...new Set(restDates)].sort(), remaining: rem, tss: t, hardStop, ...(over.length ? { overStc: over } : {}), ...(stoodIn.length ? { stoodIn } : {}) };
}

// ---------------------------------------------------------------------------

function sessionOf(s: Slot, w: Workout, type: PlannedSession['type'], reason: string): PlannedSession {
  const c = contribution(w);
  return { date: s.date, kind: w.kind, type, workout: w, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), reason };
}

const label = (w: Workout) => (w.subtitle ? `${w.name} (${w.subtitle})` : w.name);

const lastHard = (already: PlannedSession[]): Family | undefined => [...already].reverse().find((x) => x.kind === 'ride' && HARD_FAMILIES.includes(x.workout.family))?.workout.family;

function bestQuality(rides: Workout[], s: Slot, target: Ability, rem: Minutes, ctx: ShopContext, variety: (w: Workout) => number,
  already: PlannedSession[], held: Family | undefined, choose: (list: Workout[]) => Workout[], tooMuch: (w: Workout) => boolean): { pick: Workout; wanted: Workout } | null {
  const lastFamily = lastHard(already);
  const fits = hardRides(rides, s, ctx.basis, held);
  const wanted = bestOf(fits, s, target, rem, variety, lastFamily);
  if (!wanted) return null;
  if (!tooMuch(wanted)) return { pick: wanted, wanted };
  // The ride wanted asks too much of this rider's STC: another that does the same day's job takes its place, the rides
  // added for this among them, and only where there is none under the limit, the one that asks least.
  const job = [target, FAMILY_ABILITY[wanted.family]!].find((a) => doesJob(wanted, a));
  const meets = (w: Workout) => (job ? doesJob(w, job) : w.family === wanted.family);
  const pick = bestOf(choose([...fits, ...hardRides(ctx.library.insteadRides ?? [], s, ctx.basis, held)].filter(meets)), s, target, rem, variety, lastFamily);
  return { pick: pick ?? wanted, wanted };
}

/** How much of what the week still needs a ride gives, less what it gives beyond that and a penalty for one done lately. */
function scoreOf(w: Workout, s: Slot, target: Ability, rem: Minutes, variety: (w: Workout) => number, lastFamily: Family | undefined): number {
  const c = contribution(w);
  let gain = 0, over = 0;
  for (const a of QUALITY_ABILITIES) {
    gain += W[a] * Math.min(c.at[a], rem[a]);
    over += W[a] * Math.max(0, c.at[a] - rem[a]) * (a === 'tempo' || a === 'sweetspot' ? 0.5 : 1);
  }
  gain += W_EASY_IN_HARD * Math.min(c.at.easy, rem.easy);
  let score = gain - 0.6 * over + (c.dominant === target ? 12 : 0) - variety(w) - 0.04 * (s.minutes - c.minutes);
  if (c.dominant !== target && c.at[target] < 5) score -= 25;
  if (lastFamily && w.family === lastFamily) score -= 6;
  return score;
}
/** The ride of a list that scores best; the first of them, where several do. */
function bestOf(rides: Workout[], s: Slot, target: Ability, rem: Minutes, variety: (w: Workout) => number, lastFamily: Family | undefined): Workout | null {
  let best: Workout | null = null, bestScore = -Infinity;
  for (const w of rides) { const score = scoreOf(w, s, target, rem, variety, lastFamily); if (score > bestScore) { bestScore = score; best = w; } }
  return best;
}

/** The threshold heart-rate test. */
export const LTHR_TEST = 'lib-lthr-30';

/** The test that takes a hard day: as it has been since 13 Nov 2026, for a rider whose number is known. */
function testRide(rides: Workout[], s: Slot, ctx: ShopContext): Workout | null {
  const basis = ctx.testBasis ?? ctx.basis;
  // An STC test needs a recent ramp test first, so a plan never opens with one: the rider adds it.
  const tests = rides.filter((w) => w.family === 'test' && w.test !== 'stc' && w.bases.includes(basis) && contribution(w).minutes <= s.minutes + 2);
  if (basis === 'hr') return tests.find((w) => w.id === LTHR_TEST) ?? tests[0] ?? null;
  if (s.outdoor) return tests.find((w) => w.setting !== 'indoor' && !w.trainerOnly && w.id === 'trail-20min-test') ?? tests.find((w) => !w.trainerOnly) ?? null;
  return tests.find((w) => w.test === 'ramp') ?? tests[0] ?? null;
}

function openersSlot(rideSlots: Slot[], eventDate: string | undefined, taken: Set<number>): Slot | undefined {
  if (!eventDate) return undefined;
  return [...rideSlots].filter((s) => s.date < eventDate && !taken.has(s.dow)).sort((a, b) => b.date.localeCompare(a.date))[0];
}

/** Minutes either side of an easy day's target within which every ride is an equally good fit (9 Nov 2026). */
const FIT_SLACK = 10;

function fillRide(rides: Workout[], s: Slot, afterLong: boolean, _want: number, ctx: ShopContext, variety: (w: Workout) => number,
  choose: (list: Workout[]) => Workout[]): Workout | null {
  const alts = choose(easyRides(rides, s, ctx.basis, afterLong));
  // Start a little under the slot (the rebalance grows or shrinks it): an easy day is not a long day.
  const target = afterLong ? 45 : Math.min(s.minutes, Math.max(45, Math.min(120, s.minutes * 0.8)));
  let best: Workout | null = null, bestScore = -Infinity;
  for (const w of alts) {
    const c = contribution(w);
    // Any ride within ten minutes of the target fits the day equally well; among those, the one done longest ago wins
    // (9 Nov 2026), so an hour-long Tuesday rotates through the Library's hour-long rides instead of repeating one.
    const misfit = Math.max(0, Math.abs(c.minutes - target) - FIT_SLACK);
    const score = -misfit - variety(w) * 1.5 - (w.family === 'recovery' && !afterLong ? 10 : 0);
    if (score > bestScore) { bestScore = score; best = w; }
  }
  return best ?? (afterLong ? fillRide(rides, s, false, 0, ctx, variety, choose) : null);
}

/** Fallback order when no session of the quality asked for exists for the rider's equipment. */
const QUALITY_FALLBACK: Record<StrengthQuality, StrengthQuality[]> = {
  heavy: ['stability', 'power', 'endurance'], power: ['heavy', 'stability', 'endurance'], endurance: ['stability', 'heavy', 'power'], stability: ['endurance', 'heavy', 'power'],
};

/**
 * The Library strength session for a quality, focus and level from the rider's equipment, avoiding
 * those in `avoid` where another will do: for moving older calendar entries onto Library sessions.
 */
export function pickStrength(library: Workout[], equipment: Equipment[], quality: StrengthQuality, focus: StrengthFocus, dose: WeekNeeds['strength']['dose'], avoid: Set<string>): Workout | null {
  const ctx = { library: { strength: library }, equipment } as unknown as ShopContext;
  return bestStrength(ctx, quality, focus, dose, 999, (w) => (avoid.has(w.id) ? 40 : 0))?.w ?? null;
}

function bestStrength(ctx: ShopContext, quality: StrengthQuality, focus: StrengthFocus, dose: WeekNeeds['strength']['dose'], freeMin: number, variety: (w: Workout) => number): { w: Workout; mismatch: boolean } | null {
  const pool = ctx.library.strength.filter((w) => w.strength && w.strength.needs.every((q) => ctx.equipment.includes(q)));
  const estimate = (minutes: number, effort: number) => estimateSessionTss({ kind: 'strength', minutes, effort });
  for (const [i, q] of [quality, ...QUALITY_FALLBACK[quality]].entries()) {
    const of = pool.filter((w) => w.strength!.quality === q);
    if (!of.length) continue;
    // The focus asked for first, then the other; within it, the session that needs the most of the rider's equipment (a barbell should be used), then variety.
    const ranked = [...of].sort((a, b) => Number(b.strength!.focus === focus) - Number(a.strength!.focus === focus) || variety(a) - variety(b) || b.strength!.needs.length - a.strength!.needs.length);
    for (const w of ranked) {
      const dosed = redose(w, dose, estimate);
      if (contribution(dosed).minutes <= freeMin + 5) return { w: { ...dosed, libraryId: w.id, id: w.id, source: 'library' }, mismatch: i > 0 || w.strength!.focus !== focus };
    }
    // Too long at this level: take the shortest level that fits rather than nothing.
    for (const lower of ['maintain', 'light'] as const) {
      const w = ranked[0];
      const dosed = redose(w, lower, estimate);
      if (contribution(dosed).minutes <= freeMin + 5) return { w: { ...dosed, libraryId: w.id, id: w.id, source: 'library' }, mismatch: true };
    }
  }
  return null;
}

/** The most of a day's run that the second of two standing run days in a row is given. */
const SECOND_RUN = 2 / 3;
function bestFoot(pool: Workout[], maxMin: number, variety: (w: Workout) => number): Workout | null {
  let best: Workout | null = null, bestScore = -Infinity;
  for (const w of pool) {
    const c = contribution(w);
    if (c.minutes > maxMin + 2 || c.work > 0) continue;               // the plan places easy runs only
    const score = -Math.abs(c.minutes - maxMin) - variety(w) * 0.5;
    if (score > bestScore) { bestScore = score; best = w; }
  }
  return best;
}

function bestWalk(pool: Workout[], maxMin: number, recovery: boolean, wantPack: boolean, variety: (w: Workout) => number): Workout | null {
  let best: Workout | null = null, bestScore = -Infinity;
  for (const w of pool) {
    const c = contribution(w);
    if (c.minutes > maxMin + 2) continue;
    const z = w.walk?.zoneHigh ?? 3;
    if (recovery && z > 3) continue;
    let score = -Math.abs(c.minutes - maxMin) - variety(w) * 0.5;
    if (recovery) score += c.recovery ? 10 : -5;
    else if ((w.walk?.zoneLow ?? 0) >= 2) score -= 4;                  // zone 2 and brisk walks are the rider's choice, not the plan's default
    if (wantPack && c.strengthEndurance) score += 6;
    if (!wantPack && c.packKg) score -= 3;
    if (score > bestScore) { bestScore = score; best = w; }
  }
  return best;
}

function pairedMobility(pool: Workout[], after: 'long' | 'strength', variety: (w: Workout) => number): Workout | null {
  const named = pool.find((w) => (after === 'long' ? /after the long ride/i : /after strength/i).test(w.name));
  if (named) return named;
  const want = after === 'long' ? ['hips', 'low-back', 'hamstrings'] : ['hips', 'glutes', 'quads'];
  let best: Workout | null = null, bestScore = -Infinity;
  for (const w of pool) {
    const c = contribution(w);
    if (c.minutes > 15) continue;
    const score = (c.targets ?? []).filter((t) => want.includes(t)).length * 3 - variety(w) - Math.abs(c.minutes - 12) * 0.3;
    if (score > bestScore) { bestScore = score; best = w; }
  }
  return best;
}

/** A routine named for a moment that an ordinary day may not have ("After the long ride", "Travel day") is not one to fill a day with (24 Dec 2026). */
const NAMED_FOR = /\b(before|after) (the|strength)\b|travel day|desk day/i;
const suitsDay = (w: Workout, s: Slot): boolean => !!s.has?.has(w.libraryId ?? w.id) || !(NAMED_FOR.test(w.name) || (/^sunday/i.test(w.name) && s.dow !== 0));

function floorMobility(pool: Workout[], maxMin: number, week: PlannedSession[], variety: (w: Workout) => number): Workout | null {
  const covered = new Set(week.filter((x) => x.kind === 'mobility').flatMap((x) => contribution(x.workout).targets ?? []));
  let best: Workout | null = null, bestScore = -Infinity;
  for (const w of pool) {
    const c = contribution(w);
    if (c.minutes > maxMin + 1 || c.minutes < Math.min(8, maxMin)) continue;
    const fresh = (c.targets ?? []).filter((t) => !covered.has(t)).length;
    const score = fresh * 3 + c.minutes * 0.3 - variety(w);
    if (score > bestScore) { bestScore = score; best = w; }
  }
  return best;
}

// ---------------------------------------------------------------------------
// One plain sentence per session, from the need. Never a word about fit, gaps or the Library.

export function hoursWords(minutes: number): string {
  const q = Math.round(minutes / 15) / 4;
  if (minutes < 55) return `${Math.round(minutes)} minutes`;
  if (q === 1) return 'an hour';
  const whole = Math.floor(q), frac = q - whole;
  const f = frac === 0.25 ? '¼' : frac === 0.5 ? '½' : frac === 0.75 ? '¾' : '';
  return `${whole}${f} hours`;
}

/**
 * Why a long ride is there. The planner says it again once every week is filled (sayLong), when the plan's own longest ride
 * is known; "long ride" and "long day" stay in the words, because a re-check tells a long ride already ridden by them.
 */
/** `toward`: the plan's longest ride still ahead, in minutes; `last`: the long ride of the week before. Both from the plan as built. */
export function longWords(o: { phase: WeekNeeds['label']; workout: Workout; second: boolean; byFeel?: boolean; basis?: Basis; toward?: number; last?: number; longest?: 'one' | 'first' }): string {
  const minutes = contribution(o.workout).minutes, length = hoursWords(minutes);
  if (o.phase === 'recovery') return `Recovery week: ${o.second ? 'the second long day' : 'the long ride'} is an easy one${!o.second && o.last && o.last - minutes >= 10 ? ', and shorter than last week’s' : ''}.`;
  if (o.phase === 'taper') return 'Taper: enough riding to stay sharp, not enough to add fatigue.';
  const next = o.second ? '' : o.toward && o.toward - minutes >= 10 && hoursWords(o.toward) !== length ? `, building toward ${hoursWords(o.toward)} later in the plan` : o.longest === 'one' ? ', the longest in this plan' : o.longest === 'first' ? ', which is as long as the rides in this plan get' : '';
  return `${o.second ? 'The second long day of the week' : 'The long ride'}: ${length}${next}. ${longHow(o.workout, o.byFeel, o.basis)}`;
}

/** `weights`: whether the session uses any. Without them nothing in it is heavy, and there are no weights to go up (25 Dec 2026). */
export function strengthReason(q: StrengthQuality, focus: StrengthFocus, dose: WeekNeeds['strength']['dose'], weights = true): string {
  const what = `${q === 'heavy' && !weights ? 'Strength without weights' : QUALITY_LABEL[q]}, ${FOCUS_WORDS[focus]}, at ${DOSE_WORDS[dose]} level`;
  if (dose === 'light') return `${what}: a lighter week, so nothing is lost and nothing is added to fatigue.`;
  if (dose === 'foundation') return `${what}: early in the block, ${weights ? 'moderate loads to learn the movements before the weights go up' : 'to learn the movements before the work gets harder'}.`;
  if (dose === 'maintain') return `${what}: two sets keep what was built while the riding is hard.`;
  switch (q) {
    case 'heavy': return `${what}: ${weights ? 'heavier' : 'harder'} work while the riding is mostly steady; this is when strength is built.`;
    case 'power': return `${what}: the block is moving from ${weights ? 'heavy lifting' : 'strength'} toward speed.`;
    case 'endurance': return `${what}: late in the block, for legs and a trunk that last the whole day.`;
    default: return `${what}: one side at a time, to even out the legs.`;
  }
}

function footReason(kind: 'walk' | 'run', s: Slot, w: Workout, rest = false): string {
  const m = contribution(w).minutes;
  if (rest) return 'A recovery walk on a rest day: blood through the legs, nothing asked of them.';
  if (s.pin === kind) return kind === 'walk' ? 'Your standing walk day: easy aerobic work on foot.' : 'Your standing run day: easy, by heart rate.';
  const on = `${kind === 'walk' ? 'An easy' : 'An easy run of'} ${hoursWords(m).replace(/^an /, '')}${kind === 'walk' ? ' on foot' : ''}`;
  if (s.noBike) return `${on}: no bike today.`;
  return `${on}: too short a window for a ride worth doing.`;
}

function addDaysIso(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
