import { family, fixedNumbers, numbersSet, plannedScoring, shortDayRides, type MetricFamily, type NumbersSet, type PlannedScoring } from './metrics';
import type { Assessment } from './assessment';
import { hm } from './assessment';
import { demand, type Demand, type Goal } from './goals';
import type { SessionType } from './generate';
import { addDays, carryForward, fitnessSeries } from './load';
import type { Basis, Equipment, Family, Fitness, Profile, SessionKind, Workout } from './types';
import { eventWeekNeeds, planNeeds, type WeekNeeds } from './needs';
import { B_EASE_DAYS, B_EASY_AFTER, cutWeek, EASY_AFTER_MINUTES, easyDaysFollow, easesFrom, easingNeeds, joinNeeds, judgedOn, LONG_EVENT_MINUTES, priorityOf, type Priority } from './eventPriority';
import { formWords, noTargetWords, priorityWords } from './priorityWords';
import { DEFAULT_PREFS, easyRides, fitsSetting, hoursWords, LTHR_TEST, longWords, shopWeek, type Prefs, type ShopContext, type ShopLibrary, type ShopResult, type Slot, type Unmet } from './shop';
import { alreadyFitWords, closeGap, fewerHardWords, fitnessWords, forDate, noStrengthWords, phaseNote, whenWords, type Eases } from './planWords';
import { contribution } from './contribution';
import { withinStc, type RiderStc } from './stcRule';
import { easyReason, hardWord, harderPart, holds, type EasyDay } from './rideReason';
import { forTrainerOnly } from './workout';
import { lastRun, pinWords, restDaysIn, saidTruly, tooHeavy, type PlanDays } from './planTrue';
import { LIBRARY, libraryById } from '../library/workouts';
import { readyMadeSessions } from '../library/sessions';
import { knownFtp, knownLthr, numbersToFind } from './known';
import type { Stc } from './stc';
import { ADDED_FOR_STC, SHORT_DAYS } from '../library/batch3';
import { NOT_PROPOSED } from '../library/batch4';

/**
 * The planner: an assessment of the rider and a model of the goal go in; a
 * week-by-week allocation of sessions to the rider's actual slots comes out,
 * with a sentence for every decision. Every rule of thumb in here is a prior
 * that the assessment's evidence overrides when it is good enough.
 */
export interface Availability {
  hours: number[];        // index 0 = Sunday; time available that day, 0 means none
  outdoor: boolean[];     // ride outdoors on that day when the slot allows
  noBike: boolean[];      // the bike is not available that day (travel, logistics)
  equipment: Equipment[]; // what the rider has: bodyweight, dumbbells, bench, band, treadmill, outdoor-walk, trainer
  pins: Array<{ dow: number; kind: SessionKind | 'rest' }>;  // standing commitments the plan must honor ("Always")
  /** Which kinds the app may schedule at all (rides always). Undefined in plans saved before 21 Oct 2026: see mayOf. */
  may?: MaySchedule;
  /** Kinds a day must never have ("Never"). A pin for the same day and kind wins. */
  never?: Array<{ dow: number; kind: SessionKind }>;
  /** Walks, runs and mobility: prefer, fine, or only if needed (30 Oct 2026). Absent: fine for all three. */
  prefs?: Prefs;
}

export interface MaySchedule { strength: boolean; walk: boolean; run: boolean; mobility: boolean }

/**
 * What the app may schedule. A week saved before these switches existed behaves as it
 * always did: strength and mobility on, walks on when a treadmill or outdoor walks are
 * ticked, runs off.
 */
export function mayOf(av: Pick<Availability, 'may' | 'equipment'>): MaySchedule {
  return av.may ?? { strength: true, mobility: true, walk: av.equipment.includes('treadmill') || av.equipment.includes('outdoor-walk'), run: false };
}

/** The availability with every switch filled in, so nothing downstream reads undefined. */
export function normalizeAvailability(av: Availability): Availability {
  return { ...av, pins: av.pins ?? [], noBike: av.noBike ?? [false, false, false, false, false, false, false], may: mayOf(av), never: av.never ?? [] };
}

/** Days away (travel, a busy week), inclusive. Nothing is planned on them. */
export interface AwayRange { from: string; to: string; note?: string }

/** How many of a week's seven days fall inside the away ranges. */
export function awayDaysInWeek(weekStart: string, away: AwayRange[] = []): number {
  let n = 0;
  for (let k = 0; k < 7; k++) { const d = addDays(weekStart, k); if (away.some((r) => d >= r.from && d <= r.to)) n++; }
  return n;
}

export interface PlanRequest {
  start: string;          // a Monday; the plan's weeks line up with the calendar
  notBefore?: string;     // days before this are already gone (today, when the plan starts mid-week)
  away?: AwayRange[];     // dates the rider is away: nothing is placed on them
  goal: Goal;
  availability: Availability;
  basis: Basis;
  masters: boolean;
  profile: Profile;
  assessment: Assessment;
  longRideKmh?: number;   // the rider's own pace on long rides, if known
  /**
   * Re-checking a plan already on the calendar: its weeks and phases as they
   * were laid out when it was made, first week first (`start` is that week).
   * The phases are kept, weeks already past are not rebuilt (they still count
   * for where each block stands), and only the sessions are fitted again to the
   * rider's latest data. Without it the plan is laid out afresh, which shifts
   * every phase as the weeks go by.
   */
  layout?: Array<{ start: string; phase: Phase; budget?: number; eased?: number; noCheck?: boolean }>;
  /** Re-checking with fitness on the plan's line: keep each week's budget from the layout (the steady re-check). */
  keepBudgets?: boolean;
  /** The rider's own saved workouts, offered to the planner alongside the Library (Batch 6, B1). The plan never adds to them. */
  ownWorkouts?: Workout[];
  /**
   * Re-checking: the quality types already on the calendar, by plan week (its Monday), and the scores
   * the plan was made with. They are kept unless the scores have moved (Batch 6, C3).
   */
  keepQuality?: { scores: QualityScores; byWeek: Record<string, SessionType[]> };
  /** Walks, runs and mobility: prefer, fine, or only if needed (30 Oct 2026). Absent: fine. */
  prefs?: Prefs;
  /** Library workouts on the calendar before the plan's first rebuilt day, for variety: the plan avoids repeating them for three weeks. */
  recentPicks?: Array<{ date: string; id: string }>;
  /**
   * Re-checking: the plan's sessions already on the calendar from the first rebuilt day on, as Library ids (9 Nov 2026).
   * Where nothing has changed, the shopper keeps them rather than trading one equally good workout for another, so a
   * bigger Library does not make the plan shuffle itself every morning.
   */
  onCalendar?: Array<{ date: string; id: string }>;
  /**
   * Re-checking (30 Oct 2026, the steady re-check): the plan's first day as placed, and its sessions on the calendar from
   * then until today. Days of the week under way before the plan's first day are gone, as they were when it was placed;
   * days from then until today keep what the calendar has on them, which counts toward the week. A test among them (or
   * anywhere since the plan's first day) means no further test is wanted.
   */
  planStart?: string;
  pastSessions?: PlannedSession[];
  /** Re-checking: the kinds of the plan's own sessions already done today. Today's fitness holds them, so the projection does not add them again. */
  doneToday?: SessionKind[];
  /** The rider's STC, once a test has measured it (24 Dec 2026): the plan then chooses no ride that would use more than the share in stcRule. Absent: chosen for as before. */
  stc?: Stc;
  /** The test's length on its own card for this rider, in minutes (24 Dec 2026), for the sentence that says no day can hold it. Absent: as the Library writes it. */
  testMinutes?: number;
  /** Two easy days after a B event (26 Dec 2026). A new plan has them; one checked again has them only when it was built with them. */
  easyAfter?: boolean;
  /** What the rider has actually done this week up to today, planned or not, so the days left can respond to it. */
  done?: Array<{ date: string; tss: number; seconds: number; intensity?: number; kind?: SessionKind }>;
}

export type Phase = 'base' | 'build' | 'peak' | 'taper' | 'recovery';

/**
 * What decides a week's quality sessions: the goal's emphasis and the rider's
 * limiters, as numbers. They are recomputed from the data every morning, so a
 * value sitting near a line flips December between threshold and sweet spot
 * from one re-check to the next (22 Oct 2026). Batch 6, C3: a re-check keeps
 * the quality types already on the calendar unless one of these has moved by
 * HOLD_QUALITY or more since the plan was made.
 */
export interface QualityScores { threshold: number; vo2max: number; anaerobic: number; limiterVo2: number; limiterTopEnd: number }
export const HOLD_QUALITY = 0.15;
export function qualityMoved(a: QualityScores, b: QualityScores): boolean {
  return (Object.keys(a) as Array<keyof QualityScores>).some((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) >= HOLD_QUALITY - 1e-9);
}

export interface PlannedSession { date: string; kind: SessionKind; type: SessionType | 'strength' | 'mobility' | 'walk' | 'run'; workout: Workout; seconds: number; tss: number; reason: string; /** Re-checking: it was on the calendar for a day now gone, and was not done. */ missed?: boolean; /** An easy ride's day: its reason is said again once its ride is settled. */ easyDay?: EasyDay }
export interface PlanWeek {
  index: number; start: string; phase: Phase; label: string; targetTss: number; tss: number; hours: number; sessions: PlannedSession[]; note: string;
  /** What the week asked for (needs.ts). */
  needs?: WeekNeeds;
  /** The week in one plain sentence: "Week 8: 3½ hours easy, a 3-hour long ride with tempo, …". */
  summary?: string;
  /** A recovery or taper week fitted lighter than its usual share of the training before it (planTrue tooHeavy): how much of that share it was given. */
  eased?: number;
  /** A taper week that would have held a test of an FTP nothing recent confirms, and does not. */
  noCheck?: boolean;
  /** What the Library could not supply this week: for the developers' sweep only, never shown or stored. */
  unmet?: Unmet[];
  /** Rides chosen though above the limit on the rider's STC, because none under it meets the need: for the tests only, never shown or stored. */
  overStc?: string[];
}

export interface Plan {
  weeks: PlanWeek[];
  demand: Demand;
  projection: Fitness[];
  goalDate: string;
  requiredCtl: number;
  projectedCtl: number;      // at the start of the taper, when a B plan begins to ease, or at the end of the plan
  formOnDay: number;
  longestPlanned: number;    // seconds
  verdict: 'on-track' | 'close' | 'short' | 'no-target';
  advice: string;
  /** For a plan that ends short of the goal: what would change that, in one or two sentences (24 Dec 2026). */
  fix?: string;
  decisions: string[];       // the reasoning, in sentences
  /** The scores that decide each week's quality sessions, kept with the plan so a re-check holds them steady (Batch 6, C3). */
  qualityScores: QualityScores;
  /** What the assessment it was built on says holds the rider back, strongest first. */
  limiters: Assessment['limiters'];
  /** The family of metrics its budgets, projection and required fitness are in (Build 1, Stage 1). Absent: conventional. */
  family?: MetricFamily;
  /** How its rides were scored (Stage 2). Absent: by their steps. */
  scoring?: PlannedScoring;
  /** Which set of Antogo's fixed numbers it was built on (23 Dec 2026). Absent: the first, or a conventional plan, whose numbers are the same in both. */
  numbers?: NumbersSet;
  /** An event's plan: the priority it was built for, and what that did, in words. */
  priority?: Priority;
  priorityWords?: string;
  /** The easy rides of the two days after a B event, which are not part of its weeks. Absent: the plan was not built with those days; empty: both are rest. */
  after?: PlannedSession[];
  /** Whether it chose from the rides added for short days (24 Dec 2026). Absent: it did not. */
  shortDays?: boolean;
}

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dow = (date: string) => new Date(date + 'T00:00:00').getDay();

export function planWeeks(goal: Goal, start: string): number {
  if (goal.kind === 'event') return Math.max(4, Math.floor((Date.parse(goal.date) - Date.parse(start)) / (7 * 864e5)));
  return Math.max(1, Math.min(24, goal.weeks));
}

/** Phase per week, derived from the goal's emphasis and the rider's limiters, with recovery weeks on a prior rhythm. */
export function phaseSequence(n: number, d: Demand, a: Assessment, goal: Goal, masters: boolean): { seq: Phase[]; decisions: string[] } {
  const decisions: string[] = [];
  // Only an A event is tapered for in whole weeks (engine/eventPriority). Before a B or C event the ordinary rhythm runs to the last week.
  const taper = goal.kind === 'event' && priorityOf(goal) === 'A' ? (n >= 10 ? 2 : 1) : 0;
  const core = n - taper;
  const lim = (k: 'durability' | 'threshold' | 'vo2max' | 'anaerobic' | 'base') => a.limiters.includes(k) ? 0.6 : 0;
  const wBase = d.emphasis.durability + d.emphasis.base + lim('durability') + lim('base');
  const wBuild = d.emphasis.threshold * 1.6 + lim('threshold');
  const wPeak = d.emphasis.vo2max + d.emphasis.anaerobic + lim('vo2max') + lim('anaerobic');
  const sum = wBase + wBuild + wPeak;
  let base = Math.round(core * Math.min(0.7, Math.max(0.3, wBase / sum)));
  let peak = Math.round(core * Math.min(0.4, wPeak / sum));
  if (goal.kind === 'endurance' || goal.kind === 'weight') peak = 0;
  let build = Math.max(goal.kind === 'general' ? 1 : 0, core - base - peak);
  if (build === 0 && core - base - peak < 0) base = core - peak;
  const seq: Phase[] = [...Array(base).fill('base'), ...Array(build).fill('build'), ...Array(peak).fill('peak'), ...Array(taper).fill('taper')];
  // Recovery rhythm: a prior of every third week for masters, every fourth otherwise,
  // shortened to every second when the evidence says long and hard days leave the rider flat.
  const cycle = masters ? 3 : 4;
  for (let i = cycle - 1; i < seq.length - (goal.kind === 'event' && !taper ? 0 : taper + 1); i += cycle) seq[i] = 'recovery';
  // No event to taper for: finish on a recovery week, so the block ends fresh and the fitness shows, rather than mid-load.
  if (goal.kind !== 'event' && n >= 4 && seq[n - 1] !== 'recovery') {
    if (seq[n - 2] === 'recovery') seq[n - 2] = seq[n - 1];
    seq[n - 1] = 'recovery';
  }
  const count = (ph: Phase) => seq.filter((x) => x === ph).length;
  decisions.push(`${count('base')} base week${count('base') === 1 ? '' : 's'}, ${count('build')} build, ${count('peak')} peak, ${count('recovery')} recovery${taper ? `, ${taper} taper, and the days before the event` : goal.kind === 'event' ? ', and the days before the event' : ''}: ${splitWords(d, a)}`);
  // How many training weeks really come before each recovery week: the last one can be moved to the end of the plan (24 Dec 2026).
  const runs: number[] = [];
  let since = 0;
  for (const p of seq) if (p === 'recovery') { if (since) runs.push(since); since = 0; } else since++;
  const lo = Math.min(...runs), hi = Math.max(...runs), num = (x: number) => (['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][x] ?? `${x}`);
  decisions.push(`${runs.length ? `${runs.length === 1 ? 'The recovery week comes' : 'A recovery week comes'} after ${lo === hi ? num(lo) : `${num(lo)} to ${num(hi)}`} training ${hi === 1 ? 'week' : 'weeks'}${masters ? ', which suits a masters rider' : ''}. ` : ''}Day to day, the coach (or, without one, the app) looks at how you are responding and recommends lighter days when your riding and your mornings call for them.`);
  return { seq, decisions };
}

/** What the split of the weeks rests on: the goal, and what holds the rider back only where their rides show it (24 Dec 2026). */
function splitWords(d: Demand, a: Assessment): string {
  const goal = `the split follows what the goal rewards (${topEmphasis(d)})`, first = QUALITY_WORDS[a.limiters[0]] ?? a.limiters[0];
  return a.limiterFrom === 'none' ? `${goal}. Your rides do not show yet what holds you back most, so the plan starts from ${first}.`
    : a.limiterFrom === 'bests' ? `${goal} and what your best efforts suggest is holding you back most (${first}). Those efforts were probably not all-out, so this may change.`
      : `${goal} and what your data show is holding you back most (${first}).`;
}

/** The qualities a goal rewards, and a rider is held back by, as a rider reads them. */
const QUALITY_WORDS: Record<string, string> = { durability: 'lasting well on long rides', threshold: 'power near your FTP', vo2max: 'hard efforts of about five minutes', anaerobic: 'short, hard efforts', base: 'basic endurance' };
function topEmphasis(d: Demand): string {
  const e = Object.entries(d.emphasis).sort((x, y) => y[1] - x[1])[0][0];
  return QUALITY_WORDS[e] ?? e;
}

/**
 * The plan. A new one whose recovery or taper weeks come out no lighter than its training weeks is fitted again with those
 * weeks lighter (planTrue, 25 Dec 2026); every other plan is the one laid out first. A plan under way keeps its weeks.
 */
export function generatePlan(req: PlanRequest): Plan {
  let plan = layPlan(req);
  if (req.layout?.length) return saidTruly(plan, req);
  const late = !!req.notBefore && req.notBefore > req.start, lighter = new Map<string, number>();
  let wrong = tooHeavy(plan.weeks, late);
  for (let pass = 0; pass < 6 && wrong.size; pass++) {
    for (const [week, load] of wrong) lighter.set(week, lighter.has(week) ? Math.max(Math.round(load * 0.8), Math.round(lighter.get(week)! * 0.9)) : load);
    const next = layPlan(req, lighter), left = tooHeavy(next.weeks, late);
    if (left.size <= wrong.size) plan = next;
    if (left.size >= wrong.size && pass > 2) break;
    wrong = left;
  }
  return saidTruly(plan, req);
}

/** `lighter`: recovery and taper weeks by their Monday, with the load each is fitted to in place of its usual share. */
function layPlan(req: PlanRequest, lighter?: Map<string, number>): Plan {
  const { goal, assessment: a, profile } = req;
  const av = normalizeAvailability(req.availability);
  const may = av.may!;
  const d = demand(goal, profile, a, req.longRideKmh);
  const fixed = req.layout?.length ? req.layout : undefined;
  // The week the event falls in is a week of its own (24 Dec 2026): until then the plan ended with the last full week before
  // it, so an event on a Saturday had five empty days before it and was itself nowhere. A plan placed before then keeps the
  // weeks it was laid out with.
  const before = goal.kind === 'event' ? Math.floor((Date.parse(goal.date) - Date.parse(req.start)) / (7 * 864e5)) : 0;
  const eventIdx = goal.kind !== 'event' || before < 0 ? -1 : fixed ? (fixed.length === before + 1 ? before : -1) : before;
  const n = fixed ? (eventIdx >= 0 ? before : fixed.length) : eventIdx >= 0 ? before : planWeeks(goal, req.start);
  const { seq, decisions } = fixed
    ? { seq: fixed.slice(0, n).map((w) => w.phase), decisions: ['The weeks keep the phases the plan was made with; only the sessions are fitted again to your latest data.'] }
    : n ? phaseSequence(n, d, a, goal, req.masters) : { seq: [] as Phase[], decisions: [] as string[] };
  // Re-checking: weeks wholly past are history (they count for where each block stands but are
  // not rebuilt). The week under way is re-fitted around what was actually done in it (below).
  const pastWeeks = fixed && req.notBefore ? fixed.filter((_, i) => addDays(req.start, i * 7 + 7) <= req.notBefore!).length : 0;
  const currentIdx = fixed && req.notBefore ? pastWeeks : -1;
  const pinOf = (dw: number): SessionKind | 'rest' | undefined => (av.pins ?? []).find((p) => p.dow === dw)?.kind;
  const never = (dw: number, kind: SessionKind) => pinOf(dw) !== kind && (av.never ?? []).some((x) => x.dow === dw && x.kind === kind);
  const daysWithTime = [0, 1, 2, 3, 4, 5, 6].filter((i) => (av.hours[i] ?? 0) > 0 && pinOf(i) !== 'rest');
  const slotsAll = daysWithTime.filter((i) => !av.noBike?.[i] && !never(i, 'ride') && !['strength', 'walk', 'run', 'mobility'].includes(pinOf(i) ?? ''));
  const pinsUsed = (av.pins ?? []).filter((p) => (av.hours[p.dow] ?? 0) > 0 || p.kind === 'rest');
  const pinsAt = decisions.length;
  if (pinsUsed.length) decisions.push('');   // said once the plan is there to say it of (below)
  const nevers = (av.never ?? []).filter((x) => pinOf(x.dow) !== x.kind && (x.kind === 'ride' || x.kind === 'mobility' || may[x.kind as keyof MaySchedule]));
  if (nevers.length) decisions.push(`${nevers.map((x) => `Never ${x.kind === 'ride' ? 'a ride' : x.kind === 'walk' ? 'a walk' : x.kind === 'run' ? 'a run' : x.kind} on ${DAY[x.dow]}`).join('; ')}.`);
  const off = (['strength', 'walk', 'run', 'mobility'] as const).filter((k) => !may[k] && (k !== 'run'));
  if (off.length && req.availability.may) decisions.push(`Not scheduled, as you asked: ${off.map((k) => (k === 'walk' ? 'walks' : k)).join(', ')}.`);
  const capMinutes = slotsAll.reduce((s, i) => s + av.hours[i] * 60, 0);

  // What each week needs (needs.ts), then the Library shopped to fill it (shop.ts).
  const bigSlots = slotsAll.map((i) => av.hours[i] * 60).sort((x, y) => y - x);
  const footMinutes = daysWithTime.filter((i) => av.noBike?.[i] || av.hours[i] * 60 < 45).reduce((s, i) => s + av.hours[i] * 60, 0);
  // Before a B or C event there is no taper: the event's own week is a training week too, cut short by the event, and a B event's last days ease.
  const priority = priorityOf(goal), sooner = goal.kind === 'event' && priority !== 'A' && eventIdx >= 0, easing = sooner ? easesFrom(goal)! : undefined;
  const eventPhase: Phase = !sooner ? 'taper' : fixed?.[eventIdx]?.phase ?? [...seq].reverse().find((p) => p === 'base' || p === 'build' || p === 'peak') ?? 'build';
  const awayDays = [...seq, ...(eventIdx >= 0 ? [0] : [])].map((_, i) => awayDaysInWeek(addDays(req.start, i * 7), req.away));
  const needs = planNeeds({ goal, demand: d, assessment: a, availability: av, seq: sooner ? [...seq, eventPhase] : seq, masters: req.masters, start: req.start, pastWeeks, awayDays, capMinutes,
    rideDays: slotsAll.length, bigSlots, daysWithTime: daysWithTime.length, footMinutes,
    budgets: req.keepBudgets && fixed ? fixed.map((w) => w.budget) : undefined });
  const phases: Phase[] = eventIdx >= 0 ? [...seq, eventPhase] : seq;
  const fitnessAt = decisions.length;
  decisions.push(...needs.decisions);
  // A recovery or taper week fitted lighter than its usual share, now or when the plan was placed, keeps that when its load is worked out again.
  const eased = new Map<string, number>();
  for (const [i, w] of needs.weeks.entries()) {
    const was = fixed?.[i]?.eased, to = lighter?.get(w.start) ?? (was ? (req.keepBudgets ? w.budgetTss : Math.round(w.budgetTss * was)) : undefined);
    if (to == null || !(w.budgetTss > 0)) continue;
    eased.set(w.start, was ?? Math.round(to / w.budgetTss * 1000) / 1000);
    w.budgetTss = to;
  }

  const qualityScores: QualityScores = {
    threshold: d.emphasis.threshold * 1.6 + (a.limiters[0] === 'threshold' ? 0.8 : 0),
    vo2max: d.emphasis.vo2max,
    anaerobic: d.emphasis.anaerobic,
    limiterVo2: a.limiters.includes('vo2max') ? 1 : 0,
    limiterTopEnd: a.limiters[0] === 'vo2max' || a.limiters[0] === 'anaerobic' ? 1 : 0,
  };
  const scoresMoved = req.keepQuality ? qualityMoved(req.keepQuality.scores, qualityScores) : true;
  if (req.keepQuality && !scoresMoved) decisions.push('Quality sessions already on the calendar are kept: what decides them (what your goal asks for, and what holds you back) has not moved enough since the plan was made to justify a change.');

  const costs = {
    afterLong: a.afterLongRide.confidence === 'none' ? 0.3 : a.afterLongRide.value,
    afterHard: a.afterHardRide.confidence === 'none' ? 0.3 : a.afterHardRide.value,
    afterStrength: a.afterStrength.confidence === 'none' ? 0.3 : a.afterStrength.value,
  };
  const ftp = knownFtp(profile), rider = req.stc && ftp ? { ftp, stc: req.stc } : undefined;
  const library = shopLibrary(req.basis, av.equipment, req.ownWorkouts ?? []);
  const everyRide = [...library.rides, ...(library.shortRides ?? []), ...(library.insteadRides ?? [])];
  // Variety: what was picked in the last three weeks, from this run and from the calendar before it.
  const picks: Array<{ date: string; id: string }> = [...(req.recentPicks ?? [])];
  const recentFor = (weekStart: string) => {
    const m = new Map<string, number>();
    for (const p of picks) {
      if (p.date >= weekStart || p.date < addDays(weekStart, -21)) continue;
      const ago = Math.ceil((Date.parse(weekStart) - Date.parse(p.date)) / (7 * 864e5));
      m.set(p.id, Math.min(m.get(p.id) ?? 9, ago));
    }
    return m;
  };
  const ctxBase = { basis: req.basis, equipment: av.equipment, may, prefs: { ...DEFAULT_PREFS, ...av.prefs, ...req.prefs }, costs, masters: req.masters, library, ...(rider ? { rider } : {}),
    eventDate: goal.kind === 'event' && !sooner ? goal.date : undefined, requiredLongest: d.requiredLongest, runDays: daysWithTime.filter((i) => pinOf(i) === 'run') };

  const goalDate = goal.kind === 'event' ? goal.date : addDays(req.start, n * 7 - 1);
  const weeks: PlanWeek[] = [];
  const planDays: PlanDays = { from: req.notBefore ?? req.start, ...(goal.kind === 'event' ? { event: goal.date } : {}), away: req.away };
  let longestPlanned = 0;
  const hardStops: Array<NonNullable<ShopResult['hardStop']>> = [];
  const onDay = new Map<string, Set<string>>();
  for (const c of req.onCalendar ?? []) onDay.set(c.date, (onDay.get(c.date) ?? new Set()).add(c.id));
  // The test (24 Dec 2026). While the number the rider's targets rest on is not known, the first riding day is the test that
  // finds it. When it is known, the plan is as before: an FTP that nothing recent confirms brings one test, on the first hard
  // day that holds it. A test the calendar already holds stays where it is; one missed, with the number still not known, is
  // wanted again.
  const toFind = numbersToFind(req.profile, av.equipment);
  const inLibrary = libraryById;
  const feelAsPlaced = !!req.keepQuality && [...(req.onCalendar ?? []).map((c) => inLibrary(c.id)), ...(req.pastSessions ?? []).map((x) => x.workout)].some((w) => !!w && (w.family === 'endurance' || w.family === 'recovery') && !!harderPart(w));
  const calendarTest = (req.onCalendar ?? []).map((c) => ({ date: c.date, workout: inLibrary(c.id) })).find((c): c is { date: string; workout: Workout } => c.workout?.family === 'test');
  const pastTests = (req.pastSessions ?? []).filter((x) => x.workout.family === 'test');
  const missedTest = pastTests.length > 0 && pastTests.every((x) => x.missed);
  // Ridden, and the number is still not known: the test gave none, or the rider did not take it. Nothing may rest on it.
  const stillUnknown = !!toFind && pastTests.length > 0 && !missedTest;
  const wanted = toFind && 'test' in toFind ? toFind : undefined;
  const finder = wanted && LIBRARY.find((w) => (wanted.test === 'ramp' ? w.test === 'ramp' : w.id === LTHR_TEST))!;
  let testPending: { workout: Workout; date?: string } | undefined = calendarTest ?? (finder && (!fixed || missedTest) ? { workout: finder } : undefined);
  // A rider by power whose threshold heart rate alone is missing: the hard-day test is one that finds it, if they can read heart rate.
  const findLthr = !toFind && !!knownFtp(req.profile) && !knownLthr(req.profile);
  let checkPending = !toFind && !calendarTest && !pastTests.length && (findLthr ? req.profile.hasHr !== false : a.ftpStatus.value !== 'fresh' && goal.kind !== 'weight');
  // With no number to give a ride its target, every ride is easy, to the end of the test's week or, with no test possible,
  // throughout. A plan placed before this keeps the harder rides its calendar holds.
  const feel = !!toFind && ('none' in toFind || toFind.feel);
  let feelNow = feel;
  const byFeelIn = (weekStart: string) => feelNow && (!fixed || missedTest || stillUnknown || !req.keepQuality?.byWeek[weekStart]?.length);
  if (toFind && 'none' in toFind && !fixed) decisions.push(toFind.none);
  let testOn: PlannedSession | undefined;
  const firstAt = decisions.length;
  let first: { need: WeekNeeds; sessions: PlannedSession[] } | undefined;

  phases.forEach((phase, i) => {
    const weekStart = addDays(req.start, i * 7);
    if (i < pastWeeks) return;
    const isEvent = i === eventIdx;
    // A test the first week could not hold (a plan starting late in the week) moves to the next.
    const test = testPending && (!testPending.date || (testPending.date >= weekStart && testPending.date < addDays(weekStart, 7))) ? testPending : undefined;
    const byFeel = byFeelIn(weekStart);
    // An all-out test to see whether an FTP is still right has no place in a taper (25 Dec 2026). A taper placed before is checked again as it was built.
    const noCheck = checkPending && !isEvent && phase === 'taper' && (!fixed || !!fixed[i]?.noCheck);
    const check = checkPending && !isEvent && !noCheck;
    const asked = isEvent && !sooner
      ? eventWeekNeeds({ index: i, start: weekStart, daysBefore: Math.round((Date.parse(goalDate) - Date.parse(weekStart)) / 864e5), taperTss: needs.weeks[i - 1]?.budgetTss ?? 0, kept: fixed?.[i]?.budget, byFeel, mobility: may.mobility })
      : needs.weeks[i];
    let need: WeekNeeds = { ...asked, test: !!test || check, ...(byFeel ? { byFeel, openers: false, hardSessions: 0, minutes: { ...asked.minutes, tempo: 0, sweetspot: 0, threshold: 0, vo2: 0, anaerobic: 0 } } : test || check ? { hardSessions: Math.max(1, asked.hardSessions) } : {}) };
    const refit = i === currentIdx && addDays(weekStart, 7) > req.notBefore! && weekStart <= req.notBefore!;
    // The event's day, and anything after it, is not training.
    const isAway = (date: string) => (goal.kind === 'event' && date >= goal.date) || (req.away ?? []).some((r) => date >= r.from && date <= r.to);
    // Placing a plan, the days before today are gone. Re-checking the week under way, only the days before the plan's
    // first day are gone (as they were when it was placed); from then until today the calendar's sessions stand (below).
    const gone = (date: string) => (refit ? !!req.planStart && date < req.planStart : !!req.notBefore && date < req.notBefore) || isAway(date);
    if (need.mostlyAway) decisions.push(`Week of ${new Date(weekStart + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} is mostly away (${awayDays[i]} of 7 days): kept light, and the block picks up again after it.`);

    Object.assign(ctxBase, { lastRun: lastRun(weeks), placed: !!req.keepQuality, feelAsPlaced } satisfies Partial<ShopContext>);
    const slots: Slot[] = [];
    for (let k = 0; k < 7; k++) {
      const date = addDays(weekStart, k);
      const dw = dow(date);
      if (gone(date)) continue;
      slots.push({ dow: dw, date, minutes: isEvent && !sooner || (easing && priority === 'B' && date >= easing) ? Math.min(60, (av.hours[dw] ?? 0) * 60) : (av.hours[dw] ?? 0) * 60, outdoor: av.outdoor[dw] ?? false, noBike: !!av.noBike?.[dw], pin: pinOf(dw), never: (av.never ?? []).filter((x) => x.dow === dw).map((x) => x.kind), ...(onDay.has(date) ? { has: onDay.get(date) } : {}) });
    }
    const heldAll = req.keepQuality && !scoresMoved ? req.keepQuality.byWeek[weekStart]?.filter((q) => q !== 'test') as Family[] | undefined : undefined;
    const fixedSessions = refit ? (req.pastSessions ?? []).filter((x) => x.date >= weekStart && x.date < req.notBefore! && !gone(x.date) && !(x.missed && x.workout.family === 'test')) : [];
    // Off the plan's line each week's load is worked out again; one that comes out the same, within the 5% a week is filled to, keeps its hard rides as on the line.
    const placedWith = fixed?.[i]?.budget, sameBudget = placedWith != null && Math.abs(need.budgetTss - placedWith) <= placedWith * 0.05;
    const coming = (req.onCalendar ?? []).filter((x) => x.date >= weekStart && x.date < addDays(weekStart, 7)).map((x) => x.id), keep = new Set(coming);
    // What the week holds twice, the days already ridden counted, is kept twice (shop.ts, onCalendarTwice).
    const inWeek = [...coming, ...fixedSessions.map((x) => x.workout.libraryId ?? x.workout.id)], twice = new Set(coming.filter((id) => inWeek.filter((x) => x === id).length > 1));
    const shopFor = (need: WeekNeeds, slots: Slot[], fixedSessions: PlannedSession[], more: Partial<ShopContext> = {}, held = heldAll) => {
    const shop = shopWeek(need, slots, { ...ctxBase, test, testBasis: findLthr ? 'hr' : undefined, recent: recentFor(weekStart), heldFamilies: held?.length ? held : undefined, onCalendar: keep.size ? keep : undefined, onCalendarTwice: twice.size ? twice : undefined, calendarOn: req.onCalendar?.length ? new Map(req.onCalendar.filter((x) => everyRide.some((w) => w.id === x.id)).map((x) => [x.date, x.id])) : undefined, keepOn: (req.keepBudgets || sameBudget) && held?.length ? new Map((req.onCalendar ?? []).filter((x) => everyRide.some((w) => w.id === x.id)).map((x) => [x.date, x.id])) : undefined, ...more }, refit ? { before: req.notBefore!, sessions: fixedSessions } : undefined);
    return { shop, shopped: keepDays(keepEasy(shop.sessions, req.onCalendar, everyRide, slots, need.budgetTss, fixedSessions.reduce((t, x) => t + x.tss, 0), req.basis), req.onCalendar) };
    };
    // A week that a B or C event cuts short: its ordinary days, as a training week, then the days that ease before a B event.
    const cutParts = () => {
      const end = addDays(weekStart, 7), span = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to < end ? to : end) - Date.parse(from > weekStart ? from : weekStart)) / 864e5));
      const eases = (x: { date: string }) => priority === 'B' && x.date >= easing!, mine = slots.filter((s) => !eases(s)), easy = slots.filter(eases);
      const trainDays = span(weekStart, easing!), easeDays = priority === 'B' ? span(easing!, goalDate) : 0;
      const most = Math.max(0, ...slotsAll.map((k) => av.hours[k] * 60)), full = need, event = { tss: d.eventTss, minutes: d.eventHours * 60, ease: priority === 'B' };
      const parts: Array<{ need: WeekNeeds } & ReturnType<typeof shopFor>> = [];
      // Re-checking: each part keeps what the calendar has on its own days, as each was filled on its own when the plan was placed.
      const has = (part: (x: { date: string }) => boolean): Partial<ShopContext> => { const ids = new Set((req.onCalendar ?? []).filter((c) => c.date >= weekStart && c.date < end && part(c)).map((c) => c.id)); return { onCalendar: ids.size ? ids : undefined }; };
      if (trainDays) {
        const n = cutWeek(full, { days: trainDays, biggestDay: mine.some((s) => slotsAll.includes(s.dow) && s.minutes >= most), event: isEvent ? event : undefined });
        const train = full.test ? { ...n, hardSessions: Math.max(1, n.hardSessions) } : n;
        // What the calendar holds of the hard kinds, without the short efforts of the easing.
        const left = heldAll && [...heldAll];
        for (const c of req.onCalendar ?? []) if (left && eases(c) && c.date < end) { const at = left.indexOf(everyRide.find((w) => w.id === c.id)?.family as Family); if (at >= 0) left.splice(at, 1); }
        parts.push({ need: train, ...shopFor(train, mine, fixedSessions.filter((x) => !eases(x)), { ...has((x) => !eases(x)), ...(isEvent && priority === 'C' ? { eventDay: { dow: dow(goalDate), long: event.minutes >= LONG_EVENT_MINUTES } } : {}) }, left) });
      }
      if (easeDays) {
        const eve = addDays(goalDate, -1), last = eve >= weekStart && eve < end, recent = recentFor(weekStart);
        for (const x of parts.flatMap((q) => [...q.shopped, ...fixedSessions.filter((y) => !eases(y))])) recent.set(x.workout.libraryId ?? x.workout.id, 1);
        const n = easingNeeds({ index: i, start: weekStart, days: easeDays, eve: last, trainingTss: needs.weeks[eventIdx].budgetTss, byFeel, mobility: may.mobility }), testNow = test && !mine.length;
        const ease = testNow ? { ...n, test: true, hardSessions: Math.max(1, n.hardSessions) } : n;
        parts.push({ need: ease, ...shopFor(ease, easy, fixedSessions.filter(eases), { ...has(eases), eventDate: goalDate, recent, ...(testNow ? {} : { test: undefined }) }, undefined) });
      }
      need = joinNeeds(full, parts.map((q) => q.need), isEvent);
      const all = <T,>(f: (x: ShopResult) => T[] | undefined): T[] => parts.flatMap((q) => f(q.shop) ?? []), over = all((x) => x.overStc), stood = all((x) => x.stoodIn);
      return { shopped: parts.flatMap((q) => q.shopped), shop: { sessions: [], remaining: need.minutes, tss: 0, unmet: all((x) => x.unmet), restDates: all((x) => x.restDates), ...(over.length ? { overStc: over } : {}), ...(stood.length ? { stoodIn: stood } : {}) } as ShopResult };
    };
    const fullBudget = need.budgetTss;
    const cut = sooner && addDays(weekStart, 7) > easing! ? cutParts() : undefined;
    // A C event on the Monday after this week is the day after its Sunday.
    const eventAfter = priority === 'C' && goalDate === addDays(weekStart, 7) ? { eventAfter: { date: goalDate, long: d.eventHours * 60 >= LONG_EVENT_MINUTES } } : {};
    const { shop, shopped } = cut ?? shopFor(need, slots, fixedSessions, eventAfter);
    let sessions = refit ? [...fixedSessions, ...shopped] : shopped;
    const testHere = shopped.find((x) => x.workout.family === 'test');
    if (testHere) { testPending = undefined; checkPending = false; testOn ??= testHere; }
    if (wanted && !testPending && !stillUnknown) feelNow = false;   // from the next week on, the test has given the rides their targets
    // Said only of whole weeks: a first week begun on a Thursday is short of days for no other reason (24 Dec 2026).
    if (!byFeel && !isEvent && !cut && shop.hardStop && !(req.notBefore && req.notBefore > weekStart) && !awayDays[i]) hardStops.push(shop.hardStop);
    if (rider) sessions = stayPut(sessions, req.onCalendar?.filter((x) => x.date >= weekStart && x.date < addDays(weekStart, 7)), rider, av, library.rides);
    first ??= { need, sessions };

    if (refit) sessions = refitWeek(sessions, req);
    for (const x of sessions) picks.push({ date: x.date, id: x.workout.libraryId ?? x.workout.id });
    for (const id of shop.stoodIn ?? []) picks.push({ date: weekStart, id });
    if (sessions.length === 0 && awayDays[i] === 0 && !isEvent) return;   // a first week already over; a week away stays, empty, so the timeline keeps its shape
    for (const s of sessions) if (s.kind === 'ride' && s.seconds > longestPlanned) longestPlanned = s.seconds;
    const total = sessions.reduce((s, x) => s + x.tss, 0);
    weeks.push({
      index: i + 1, start: weekStart, phase, label: isEvent ? `${PHASE_NAME[phase]}, event week` : weekLabel(phase, seq, i), targetTss: Math.round(fullBudget), tss: Math.round(total),
      hours: Math.round(sessions.reduce((s, x) => s + x.seconds, 0) / 360) / 10, sessions,
      note: '', needs: need, ...(eased.has(weekStart) ? { eased: eased.get(weekStart) } : {}), ...(noCheck ? { noCheck } : {}), unmet: shop.unmet, ...(shop.overStc ? { overStc: shop.overStc } : {}),
      summary: weekSummary(i + 1, sessions, restDaysIn(weekStart, sessions, weeks.length || fixed ? planDays : { ...planDays, from: sessions[0]?.date ?? planDays.from }), isEvent && goal.kind === 'event' ? goal.name || 'the event' : undefined),
    });
  });

  if (pinsUsed.length) decisions[pinsAt] = pinWords(pinsUsed, weeks, planDays);
  sayLong(weeks, req.basis);
  for (const x of weeks.flatMap((w) => w.sessions)) if (x.easyDay) x.reason = easyReason(x.workout, x.easyDay, req.basis);
  for (const w of weeks) w.note = (awayDays[w.index - 1] ?? 0) >= 7 ? 'Away all week: nothing planned.' : w.needs?.mostlyAway ? `Away ${awayDays[w.index - 1]} of 7 days: a light week.` : phaseNote(w, weeks, goal);

  // Projection and verdict.
  const loads = weeks.flatMap((w) => w.sessions.map((s) => ({ date: s.date, tss: s.tss })));
  // Today's fitness is where the line starts: from the first day for a new plan, from today for a
  // plan under way (its past weeks are history, already in today's fitness, not days of zero load).
  // A plan placed mid-week starts its line today too (30 Oct 2026): from the Monday, today's fitness would be decayed
  // across days already gone, and the line would sit a few points under the rider from the first day.
  const projFrom = req.notBefore && req.notBefore > req.start ? req.notBefore : req.start;
  const projection = projectFrom(a, projFrom, goalDate, loads, weeks.flatMap((w) => w.sessions), req.doneToday);
  const taperStart = weeks.find((w) => w.phase === 'taper')?.start;
  const judged = projection.find((f) => f.date === judgedOn(goal, weeks)), eases: Eases = taperStart ? true : judged ? 'days' : false;
  const peakPoint = taperStart ? judged : judged ?? projection[projection.length - 1];
  const projectedCtl = Math.round(peakPoint?.ctl ?? a.fitness.ctl);
  const formOnDay = Math.round(projection[projection.length - 1]?.tsb ?? 0) || 0;
  const testWords = (): string | undefined => {
    if (finder && wanted) return testOn
      ? `${wanted.test === 'ramp' ? 'The Ramp Test' : 'The threshold heart-rate test'} is on your first riding day, ${forDate(testOn.date, true)}, because ${wanted.why}. ${feel ? 'Your other rides that week are easy and go by feel. The harder rides, which need a target, start the week after.' : 'Until you have ridden it, your rides go by heart rate.'}`
      : `Your plan needs ${wanted.test === 'ramp' ? 'the Ramp Test' : 'the threshold heart-rate test'}, because ${wanted.why}, but ${daysWithTime.some((i) => av.hours[i] * 60 + 2 >= contribution(finder).minutes) ? 'no riding day comes before the event that has' : 'no day in your week has'} the ${wanted.test === 'ramp' && req.testMinutes || Math.round(contribution(finder).minutes)} minutes it takes.${feel ? ' Every ride is an easy one, ridden by feel, until that number is known.' : ''}`;
    const s = a.ftpStatus, byHr = testOn && testOn.workout.bases.length === 1 && testOn.workout.bases[0] === 'hr';
    if (testOn) return `A test is planned for ${forDate(testOn.date, true)}${findLthr ? ', because your threshold heart rate is not known yet, and this test finds it.' : s.value === 'stale' ? `, because no recent hard ride shows whether your ${byHr || !knownFtp(req.profile) ? 'threshold heart rate' : 'FTP'} is still right.` : `. ${s.note}`}`;
    return s.value === 'fresh' && s.confidence !== 'none' && goal.kind !== 'weight' ? `No test is planned. ${s.note}` : undefined;
  };
  // The reasons about the plan as it came out, each worked out from it (24 Dec 2026).
  const said: string[] = [];
  if (first && !fixed) firstWeekDecisions(said, first.need, first.sessions, weeks, a, av, may, testWords(), priority);
  const fewer = fewerHardWords(hardStops);
  if (fewer) said.push(fewer);
  const twoLongs = twoLongWords(weeks, a, costs.afterLong);
  if (twoLongs) said.push(twoLongs);
  decisions.splice(firstAt, 0, ...said);
  // A C event is ridden as training: there is no fitness the plan has to reach for it (engine/eventPriority).
  const required = goal.kind === 'event' && priority === 'C' ? 0 : d.requiredCtl;
  decisions.splice(fitnessAt, 0, needs.alreadyFit && required ? alreadyFitWords(goal, a.fitness.ctl, d.requiredCtl, projectedCtl, eases)
    : fitnessWords({ now: a.fitness.ctl, required, projected: projectedCtl, from: projFrom, by: peakPoint?.date ?? goalDate, tapers: eases, max: needs.maxRamp, raised: needs.raised }));
  if (goal.kind !== 'event' && phases[phases.length - 1] === 'recovery') decisions.push(`There is no event to taper for, so the last week is a recovery week. Your form is expected to be about ${formOnDay > 0 ? '+' : ''}${formOnDay} at the end of it.`);
  let verdict: Plan['verdict'] = 'no-target';
  if (required > 0) verdict = projectedCtl >= required ? 'on-track' : projectedCtl >= required * 0.9 ? 'close' : 'short';
  const over = overDay(weeks, av);
  if (over) decisions.push(over);
  const days = Math.max(1, Math.round((Date.parse(peakPoint?.date ?? goalDate) - Date.parse(projFrom)) / 864e5));
  const { advice, fix } = buildAdvice({ v: verdict, d, projected: projectedCtl, longest: longestPlanned, form: formOnDay, goal, given: daysWithTime.reduce((t, i) => t + av.hours[i], 0), weeks, fitness: a.fitness.ctl, days, bigSlot: (bigSlots[0] ?? 0) * 60, usual: a.longestRide.confidence === 'none' ? 0 : a.longestRide.value, eases });
  // After a B event: a short easy ride on each of two days that the rider can ride, and otherwise rest.
  const after = priority === 'B' && easyDaysFollow(goal) && (req.easyAfter ?? !fixed) ? easyAfterDays(goalDate, (date) => {
    const dw = dow(date), free = !(req.away ?? []).some((r) => date >= r.from && date <= r.to) && slotsAll.includes(dw);
    return free ? { minutes: Math.min(EASY_AFTER_MINUTES, av.hours[dw] * 60), outdoor: av.outdoor[dw] ?? false } : undefined;
  }, library.rides, picks) : undefined;
  return { weeks, ...(after ? { after } : {}), demand: { ...d, why: goalWhy(goal, d.why, weeks, projectedCtl > Math.round(a.fitness.ctl)) }, projection, goalDate, requiredCtl: required, ...(goal.kind === 'event' ? { priority, priorityWords: priorityWords({ priority, date: goalDate, weeks, ...(after ? { after: after.map((s) => ({ date: s.date, kind: s.kind })) } : {}), eventMinutes: d.eventHours * 60 }) } : {}), projectedCtl, formOnDay, longestPlanned, verdict, advice, ...(fix ? { fix } : {}), decisions, qualityScores, limiters: a.limiters, family: family(), scoring: plannedScoring(), ...(family() === 'effective' && numbersSet() !== 1 ? { numbers: numbersSet() } : {}), ...(shortDayRides() ? { shortDays: true } : {}) };
}

/** The days after a B event: on each one the longest recovery ride of the Library that fits it, and not one ridden just before. */
function easyAfterDays(event: string, slot: (date: string) => { minutes: number; outdoor: boolean } | undefined, rides: Workout[], picks: Array<{ date: string; id: string }>): PlannedSession[] {
  const out: PlannedSession[] = [], used = new Set(picks.filter((p) => p.date >= addDays(event, -7)).map((p) => p.id));
  for (let k = 1; k <= B_EASY_AFTER; k++) {
    const date = addDays(event, k), day = slot(date);
    if (!day) continue;
    const fit = rides.filter((w) => w.family === 'recovery' && !harderPart(w) && fitsSetting(w, day) && contribution(w).minutes <= day.minutes)
      .sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)) || contribution(b).minutes - contribution(a).minutes || (a.id < b.id ? -1 : 1))[0];
    if (!fit) continue;
    used.add(fit.id);
    const c = contribution(fit);
    out.push({ date, kind: 'ride', type: 'recovery', workout: fit, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), reason: `An easy ride, because the event ${k === 1 ? 'was the day before' : 'was two days before'}.` });
  }
  return out;
}

/**
 * The plan's fitness line from its first day. Where that day is the one today's fitness was worked out for, it is carried
 * forward as everywhere else (load.ts carryForward). A plan that starts later starts from today's fitness unchanged.
 */
function projectFrom(a: Assessment, from: string, to: string, loads: Array<{ date: string; tss: number }>, sessions: PlannedSession[], doneToday: SessionKind[] = []): Fitness[] {
  const { ctl, atl } = a.fitness;
  if (from !== a.asOf) return fitnessSeries(loads, from, to, { ctl, atl });
  const done = [...doneToday];
  const toDo = sessions.filter((s) => { if (s.date !== from) return true; const i = done.indexOf(s.kind); if (i >= 0) done.splice(i, 1); return i < 0; });
  return carryForward({ date: from, ctl, atl }, toDo, to);
}

/**
 * The Library the plan shops from, for the rider's basis and equipment, with their own workouts alongside. The rides of
 * batch 3 are kept apart: the shopper turns to them only when the ride it would have chosen asks too much of the rider's
 * STC, so every other choice is made from the rides it always was. The eight of them for short days are
 * choices for every rider in a plan built since 24 Dec 2026 (metrics shortDayRides), on the days they are for (shop, 7). The rides of
 * batch 4 are left out until PROPOSE_BATCH4 is on.
 */
export function shopLibrary(basis: Basis, equipment: Equipment[], own: Workout[]): ShopLibrary {
  const eq = equipment.length ? equipment : (['bodyweight'] as Equipment[]);
  const ready = readyMadeSessions(eq);
  const openers = (w: Workout) => w.name === 'Openers' || w.subtitle === 'Openers';
  return {
    // Openers are power-only wherever they come from (one-minute efforts cannot be held by heart rate), so the basis does not restrict them.
    rides: [...own.filter((w) => w.kind === 'ride'), ...LIBRARY].filter((w) => (w.bases.includes(basis) || openers(w)) && !ADDED_FOR_STC.has(w.id) && !NOT_PROPOSED.has(w.id)),
    insteadRides: LIBRARY.filter((w) => ADDED_FOR_STC.has(w.id) && w.bases.includes(basis)),
    ...(shortDayRides() ? { shortRides: LIBRARY.filter((w) => SHORT_DAYS.has(w.id) && w.bases.includes(basis)) } : {}),
    strength: ready.filter((w) => w.kind === 'strength' && w.strength),
    mobility: [...own.filter((w) => w.kind === 'mobility'), ...ready.filter((w) => w.kind === 'mobility')],
    walks: ready.filter((w) => w.kind === 'walk'),
    runs: ready.filter((w) => w.kind === 'run'),
  };
}

/**
 * A week's easy rides stay as the calendar has them when they serve the week's budget as well as the ones just chosen
 * (22 Dec 2026): within the 5% the fitting aims for, or no further from it. Fitting goes one swap at a time from where it
 * starts, and a re-check starts from the calendar's rides, so it can end on another set that is no better. A day just given a
 * recovery ride keeps the calendar's zone 2 ride where that day may have one: not the day after the long ride (24 Dec 2026).
 */
function keepEasy(sessions: PlannedSession[], onCalendar: Array<{ date: string; id: string }> | undefined, rides: Workout[], slots: Slot[], budget: number, already: number, basis: Basis): PlannedSession[] {
  if (!onCalendar?.length || !(budget > 0)) return sessions;
  const kept = new Map<PlannedSession, PlannedSession>();
  for (const x of sessions) {
    if (x.kind !== 'ride' || (x.type !== 'endurance' && x.type !== 'recovery')) continue;
    const here = onCalendar.filter((c) => c.date === x.date).map((c) => rides.find((w) => w.id === c.id)).filter((w): w is Workout => !!w && (w.family === 'endurance' || w.family === 'recovery'));
    const slot = slots.find((s) => s.date === x.date);
    if (here.length !== 1 || !slot || (x.type === 'recovery' && here[0].family !== 'recovery' && !easyRides([here[0]], slot, basis, !!x.easyDay?.afterLong).length) || (slot.outdoor && here[0].setting === 'indoor')) return sessions;
    const c = contribution(here[0]), others = sessions.filter((y) => y !== x && y.date === x.date && y.kind !== 'mobility').reduce((t, y) => t + y.seconds / 60, 0);
    if (c.minutes > slot.minutes - others + 2) return sessions;
    kept.set(x, { ...x, workout: here[0], seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), type: here[0].family === 'recovery' ? 'recovery' : 'endurance' });
  }
  const next = sessions.map((x) => kept.get(x) ?? x), off = (xs: PlannedSession[]) => Math.abs(already + xs.reduce((t, x) => t + x.tss, 0) - budget);
  return off(next) <= Math.max(budget * 0.05, off(sessions)) ? next : sessions;
}

/**
 * The same easy rides as the calendar has this week, on other days of it, are not a change: they stay on the days they
 * are on (22 Dec 2026). Fitting a week to its budget swaps easy rides one at a time, and a re-check, which starts from
 * the calendar's rides, can end with the same ones in another order. The same goes for the week's strength sessions
 * (24 Dec 2026), where each still fits the time its day now gives strength.
 */
function keepDays(sessions: PlannedSession[], onCalendar: Array<{ date: string; id: string }> | undefined): PlannedSession[] {
  if (!onCalendar?.length) return sessions;
  const easy = sessions.filter((x) => x.kind === 'ride' && (x.type === 'endurance' || x.type === 'recovery')), lifting = sessions.filter((x) => x.kind === 'strength');
  return keepOrder(keepOrder(sessions, easy, onCalendar), lifting, onCalendar, 5 * 60);
}
/** `easy`: the sessions looked at. `longer`: how much longer than the one it replaces a session put back may be, seconds; absent, any. */
function keepOrder(sessions: PlannedSession[], easy: PlannedSession[], onCalendar: Array<{ date: string; id: string }>, longer = Infinity): PlannedSession[] {
  const idOf = (x: PlannedSession) => x.workout.libraryId ?? x.workout.id;
  const here = easy.map((x) => onCalendar.filter((c) => c.date === x.date && easy.some((y) => idOf(y) === c.id)).map((c) => c.id));
  if (easy.length < 2 || here.some((ids) => ids.length !== 1)) return sessions;
  const was = here.map((ids) => ids[0]), now = easy.map(idOf);
  if (was.join() === now.join() || [...was].sort().join() !== [...now].sort().join()) return sessions;
  if (easy.some((x, i) => easy[now.indexOf(was[i])].seconds > x.seconds + longer)) return sessions;
  return sessions.map((x) => {
    const i = easy.indexOf(x);
    if (i < 0) return x;
    const { workout, seconds, tss, type, reason } = easy[now.indexOf(was[i])];
    return { ...x, workout, seconds, tss, type, ...(x.kind === 'strength' ? { reason } : {}) };
  });
}

/**
 * A re-check never moves a ride that uses more of the rider's STC than the app proposes (stcRule) to another day of the
 * week: to put it on a new day would be to propose it (24 Dec 2026). It goes back to its own day. The day it was moved to
 * takes the ride the calendar has there, or the one the plan had chosen for the other day, whichever the week does not
 * have yet and the day has time for; with neither, that day has no ride. `onCalendar`: that week's.
 */
export function stayPut(sessions: PlannedSession[], onCalendar: Array<{ date: string; id: string }> | undefined, rider: RiderStc, av: Pick<Availability, 'hours' | 'outdoor'>, rides: Workout[]): PlannedSession[] {
  if (!onCalendar?.length) return sessions;
  const idOf = (x: PlannedSession) => x.workout.libraryId ?? x.workout.id, on = (date: string, id: string) => onCalendar.some((c) => c.date === date && c.id === id);
  let out = sessions;
  for (const x of sessions) {
    if (x.kind !== 'ride' || on(x.date, idOf(x)) || withinStc(x.workout, rider, av.outdoor[dow(x.date)] ? 'outdoor' : 'trainer')) continue;
    const own = onCalendar.find((c) => c.id === idOf(x) && c.date !== x.date && !out.some((y) => y.date === c.date && idOf(y) === c.id))?.date;
    if (!own || !out.includes(x)) continue;
    const displaced = out.find((y) => y.date === own && y.kind === 'ride'), left = out.filter((y) => y !== x && y !== displaced);
    const there = onCalendar.filter((c) => c.date === x.date).map((c) => rides.find((w) => w.id === c.id)).find((w): w is Workout => !!w);
    const fits = (w: Workout) => contribution(w).minutes <= (av.hours[dow(x.date)] ?? 0) * 60 + 2 && !(av.outdoor[dow(x.date)] && forTrainerOnly(w)) && !left.some((y) => idOf(y) === (w.libraryId ?? w.id));
    const w = [there, displaced?.workout].find((r): r is Workout => !!r && fits(r)), c = w && contribution(w);
    const type = w && (w === displaced?.workout ? displaced.type : w.family as SessionType);
    out = [...left, { ...x, date: own }, ...(w && c ? [{ ...x, workout: w, type: type!, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), reason: w === displaced?.workout ? displaced.reason : 'The ride your calendar has on this day.' }] : [])]
      .sort((a, b) => a.date.localeCompare(b.date) || Number(b.kind === 'ride') - Number(a.kind === 'ride'));
  }
  return out;
}

/** The reasoning for the first week planned: the test, and why strength, foot work and mobility sit where they do. `weeks`: the whole plan, for what is said of it. */
function firstWeekDecisions(decisions: string[], need: WeekNeeds, sessions: PlannedSession[], weeks: PlanWeek[], a: Assessment, av: Availability, may: MaySchedule, test?: string, priority: Priority = 'A'): void {
  if (test) decisions.push(test);
  const strength = sessions.filter((x) => x.kind === 'strength');
  if (strength.length) decisions.push(`Strength ${strength.length === 2 ? 'twice' : strength.length === 1 ? 'once' : `${strength.length} times`} a week to start, placed on days that do not fight the rides (${strength.map((x) => DAY[dow(x.date)]).join(' and ')} this week), from the Library sessions your equipment allows. The day before a hard ride is avoided in proportion to ${a.afterStrength.confidence === 'none' ? 'an assumed mild cost; there is no data yet on how you recover from lifting' : 'what your mornings after lifting show'}.`);
  else if (may.strength && need.strength.count > 0) decisions.push(noStrengthWords);
  const runs = sessions.filter((x) => x.kind === 'run');
  if (may.run) decisions.push(runs.length
    ? `Runs take the ${runs.length === 1 ? 'day' : 'days'} a ride cannot use (${runs.map((x) => DAY[dow(x.date)]).join(', ')}): easy, by heart rate, never the day before a hard ride or the day after the long one; at most two a week in base, one when the riding gets hard${priority === 'A' ? ', none in the last week before the event' : priority === 'B' ? `, none in the last ${B_EASE_DAYS} days before the event` : ''}.`
    : 'Runs are on, but no day this week has a run: a run needs a day of 25 minutes or more that a ride cannot use, not the day before a hard ride or the day after the long one.');
  const walks = sessions.filter((x) => x.kind === 'walk');
  const all = weeks.flatMap((w) => w.sessions);
  if (walks.length) decisions.push(`Walks fill the ${walks.length === 1 ? 'day' : 'days'} a ride cannot use (${walks.map((x) => DAY[dow(x.date)]).join(', ')}): easy, with no minimum heart rate and a ceiling at the top of zone 2${all.some((x) => x.kind === 'walk' && !!contribution(x.workout).packKg) ? ', with a light pack later in the block' : ''}.`);
  if (may.mobility && all.some((x) => x.kind === 'mobility')) {
    const on = (reason: RegExp) => all.some((x) => x.kind === 'mobility' && reason.test(x.reason));
    const after = [on(/^Mobility after the long ride/) ? 'the long ride' : '', on(/^Mobility after lifting/) ? 'strength sessions' : ''].filter(Boolean);
    decisions.push(after.length ? `Mobility follows ${after.join(' and ')}, while the muscles are warm, which is when stretching does the most and costs the least. A day with little else takes a short session when the week needs more.` : 'Mobility goes on days with little else, in short sessions.');
  }
  void av;
}

/** The most a day of the plan goes past the time the rider gave it, said when it does: mobility is added after a long ride or strength that fills the day (24 Dec 2026). */
function overDay(weeks: PlanWeek[], av: Availability): string | undefined {
  const by = new Map<string, number>();
  for (const s of weeks.flatMap((w) => w.sessions)) by.set(s.date, (by.get(s.date) ?? 0) + s.seconds / 60);
  const most = Math.round(Math.max(0, ...[...by].map(([d, m]) => m - (av.hours[dow(d)] ?? 0) * 60)));
  return most > 2 ? `Some days run past the time you gave them, by up to ${most} minutes. A long ride or strength can fill a day, and the short mobility session after it comes on top. You can leave the mobility out on a day without the time.` : undefined;
}

/** Two long rides a week, when the plan has them, and in how many of its training weeks. */
function twoLongWords(weeks: PlanWeek[], a: Assessment, cost: number): string | undefined {
  const training = weeks.filter((w) => w.phase !== 'recovery' && w.phase !== 'taper');
  const pairs = training.map((w) => w.sessions.filter((x) => x.type === 'long').map((x) => x.seconds).sort((p, q) => q - p)).filter((x) => x.length >= 2);
  if (!pairs.length) return undefined;
  const shorter = pairs.every(([p, q]) => q <= p - 300);
  const why = a.afterLongRide.confidence === 'none' ? 'There is no data yet on what long days cost you' : cost < 0.15 ? 'Your mornings after long rides look like any other' : 'Your mornings after long rides are a little flatter';
  return `Two long rides ${pairs.length === training.length ? 'in every training week' : `in ${pairs.length} of the ${training.length} training weeks`}: your two biggest days have the time, and the goal rewards lasting well on long rides. ${why}${shorter ? `${cost < 0.15 ? ', and' : ', so'} the second one is kept shorter` : ''}.`;
}

/** Each long ride's reason said again from the plan as it came out: how long it is, and the longest one still ahead of it (24 Dec 2026). */
function sayLong(weeks: PlanWeek[], basis: Basis): void {
  let longestSaid = false;
  const lengths = (w: PlanWeek) => w.sessions.filter((x) => x.kind === 'ride' && /long ride|long day|^Taper:/i.test(x.reason)).map((x) => x.seconds / 60);
  weeks.forEach((w, i) => {
    const ahead = Math.max(0, ...weeks.slice(i + 1).filter((x) => x.phase !== 'taper' && x.phase !== 'recovery').flatMap(lengths));
    const longest = Math.max(0, ...weeks.flatMap(lengths)), many = weeks.flatMap(lengths).filter((m) => m >= longest - 1).length, last = i ? Math.max(0, ...lengths(weeks[i - 1])) : undefined;
    for (const x of w.sessions) {
      if (x.kind !== 'ride' || !/^(The long ride|The second long day|Recovery week: )/.test(x.reason)) continue;
      // The longest length is said once, on the first ride that has it: it stood on eight rides of one plan (24 Dec 2026).
      const top = contribution(x.workout).minutes >= longest - 1 && !longestSaid;
      x.reason = longWords({ phase: w.phase, workout: x.workout, second: /second long day/.test(x.reason), byFeel: w.needs?.byFeel, basis, toward: ahead || undefined, last, longest: top ? (many > 1 ? 'first' : 'one') : undefined });
      if (/the longest in this plan|as long as the rides/.test(x.reason)) longestSaid = true;
    }
  });
}

/** "Week 8: 3½ hours easy, a 3-hour long ride with tempo, two hard days (threshold, VO2max), one strength session, mobility, one rest day." */
export function weekSummary(index: number, sessions: PlannedSession[], restDays: number, event?: string): string {
  const parts: string[] = [];
  const rides = sessions.filter((x) => x.kind === 'ride');
  const long = rides.filter((x) => x.type === 'long');
  const easyMin = rides.filter((x) => x.type === 'endurance' || x.type === 'recovery').reduce((s, x) => s + x.seconds / 60, 0);
  const hard = rides.filter((x) => ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].includes(x.type));
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  const count = (n: number, one: string, many = one + 's') => `${NUM[n] ?? n} ${n === 1 ? one : many}`;
  if (easyMin >= 20) parts.push(`${hoursWords(easyMin)} easy`);
  for (const l of long) {
    const t = holds(l.workout).minutes, late = { tempo: 'tempo', sweetspot: 'sweet spot', threshold: 'threshold' }, most = (['tempo', 'sweetspot', 'threshold'] as const).reduce((a, b) => (t[b] > t[a] ? b : a));
    const h = hoursWords(l.seconds / 60).replace(/ hours$/, '-hour').replace(/^an hour$/, 'one-hour');
    parts.push(`a ${h} long ride${t[most] >= 10 ? ` with ${late[most]}` : ''}`);
  }
  if (hard.length) parts.push(`${count(hard.length, 'hard day')} (${[...new Set(hard.map((x) => hardWord(x.workout, x.type)))].join(', ')})`);
  if (sessions.some((x) => x.type === 'test')) parts.push('a test');
  if (sessions.some((x) => x.type === 'openers')) parts.push('openers');
  const strength = sessions.filter((x) => x.kind === 'strength').length;
  if (strength) parts.push(count(strength, 'strength session'));
  const walks = sessions.filter((x) => x.kind === 'walk').length;
  if (walks) parts.push(count(walks, 'walk'));
  const runs = sessions.filter((x) => x.kind === 'run').length;
  if (runs) parts.push(count(runs, 'easy run'));
  if (sessions.some((x) => x.kind === 'mobility')) parts.push('mobility');
  if (restDays) parts.push(count(restDays, 'rest day'));
  if (event) parts.push(parts.length ? `then ${event}` : event);
  return `Week ${index}: ${parts.length ? parts.join(', ') : 'nothing planned'}.`;
}

/**
 * The week under way, on a re-check: only the days from today on are planned again; what was on the days gone is
 * history. Since 1 Nov 2026 there is no load reaction here (the fixed big-day and excess rules are gone): how the
 * rider is responding to what was done is judged by the coach (with a key) or the app's day judge (without).
 */
function refitWeek(sessions: PlannedSession[], req: PlanRequest): PlannedSession[] {
  return sessions.filter((x) => x.date >= req.notBefore!);
}

const PHASE_NAME: Record<Phase, string> = { base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper', recovery: 'Recovery' };
function weekLabel(phase: Phase, seq: Phase[], i: number): string {
  const name = PHASE_NAME[phase];
  if (phase === 'recovery' || phase === 'taper') return name;
  return `${name} ${seq.slice(0, i + 1).filter((p) => p === phase).length}`;
}

/** The verdict's first sentence when fitness is already at or above what the goal needs (23 Dec 2026): it has nothing to "reach". Undefined otherwise. */
export function alreadyThere(v: Plan['verdict'], fitness: number, projected: number, required: number, when = ''): string | undefined {
  const now = Math.round(fitness);
  if (v === 'no-target' || !(required > 0) || now < required) return undefined;
  return `Your fitness is ${now}, already ${now > required ? 'above' : 'at'} the ${required} or so that the goal needs, ${v === 'on-track' ? 'and' : 'but'} it is expected to be about ${projected}${when}.`;
}

const isHard = (x: PlannedSession) => x.kind === 'ride' && ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].includes(x.type);
/** What the goal rewards, with anything it says of this plan read from the plan (24 Dec 2026): "one quality session a week" stood over weeks with two. */
function goalWhy(goal: Goal, why: string, weeks: PlanWeek[], rises: boolean): string {
  const training = weeks.filter((w) => w.phase !== 'taper' && w.phase !== 'recovery' && !(w === weeks[0] && w.sessions[0]?.date > w.start));
  if (goal.kind === 'weight') {
    const n = training.map((w) => w.sessions.filter(isHard).length), lo = Math.min(...n), hi = Math.max(...n), word = (x: number) => ['no', 'one', 'two', 'three'][x] ?? `${x}`;
    return n.length && hi ? `${why} Its training weeks have ${lo === hi ? word(lo) : `${lo ? word(lo) : 'up'} ${lo ? 'or' : 'to'} ${word(hi)}`} hard ${hi === 1 ? 'ride' : 'rides'}${rises ? ', so that your fitness rises as well' : ', so that you keep the power you have'}.` : why;
  }
  if (goal.kind === 'endurance') {
    const longs = training.map((w) => Math.max(0, ...w.sessions.filter((x) => x.kind === 'ride').map((x) => x.seconds))), grows = longs.length > 1 && Math.max(...longs) >= longs[0] + 600;
    return `${why} ${grows ? `In this plan the longest ride of the week goes from ${hm(longs[0])} to ${hm(Math.max(...longs))}.` : longs.length ? `In this plan the longest ride is ${hm(Math.max(...longs))}.` : ''}`.trim();
  }
  return why;
}

/** Share of the plan's riding time that is easy. */
const easyShare = (weeks: PlanWeek[]): number => { const cs = weeks.flatMap((w) => w.sessions).filter((x) => x.kind === 'ride').map((x) => contribution(x.workout)); const all = cs.reduce((t, c) => t + c.minutes, 0); return all ? cs.reduce((t, c) => t + c.at.easy, 0) / all : 0; };

function buildAdvice(o: { v: Plan['verdict']; d: Demand; projected: number; longest: number; form: number; goal: Goal; /** Hours in the rider's week. */ given: number; weeks: PlanWeek[]; fitness: number; /** From the line's first day to the day fitness is judged on. */ days: number; /** The longest day the rider gave, and their longest ride of late, seconds. */ bigSlot: number; usual: number; /** When fitness is judged. */ eases: Eases }): { advice: string; fix?: string } {
  const { v, d, projected, longest, form, goal, weeks, fitness, eases } = o;
  const parts: string[] = [];
  let fix: string | undefined;
  const tapers = weeks.some((w) => w.phase === 'taper'), when = whenWords(eases);
  // The weeks that the event, or the days that ease before it, cut short are not whole weeks of the plan either.
  const shortFrom = goal.kind === 'event' ? easesFrom(goal) : undefined;
  const noTraining = !weeks.some((w) => w.phase !== 'taper' && !w.needs?.eventWeek);
  const there = alreadyThere(v, fitness, projected, d.requiredCtl, when);
  if (v === 'no-target' && goal.kind === 'event') return { advice: noTargetWords(projected, form) };
  if (v === 'no-target') parts.push(goal.kind === 'weight'
    ? `There is no fitness figure to reach for a weight goal. What counts is the hours you ride and a modest, steady energy deficit that you can keep.${easyShare(weeks) > 0.6 ? ' Most of the riding in this plan is easy, which keeps your appetite level.' : ''}`
    : 'There is no single number to reach for general fitness. The fitness chart shows how it is going.');
  else if (v === 'on-track') parts.push(there ?? `Your fitness is expected to reach about ${projected}${when}, and the goal needs about ${d.requiredCtl}.`);
  else {
    const whole = weeks.filter((w) => w.phase !== 'taper' && w.phase !== 'recovery' && !w.needs?.mostlyAway && !(w === weeks[0] && w.sessions[0]?.date > w.start) && !(shortFrom && addDays(w.start, 6) >= shortFrom));
    // With no week of training in the plan there is nowhere for fitness to get to: the two figures are given as they stand.
    parts.push(there ?? (goal.kind === 'event' && noTraining ? `The goal needs fitness of about ${d.requiredCtl}, and yours is ${Math.round(fitness)} today.` : `Your fitness is expected to reach about ${projected}${when}, and the goal needs about ${d.requiredCtl}.`));
    fix = closeGap({ now: fitness, projected, required: d.requiredCtl, days: o.days, event: goal.kind === 'event', freshForIt: priorityOf(goal) === 'A', trainingWeeks: weeks.filter((w) => w.phase !== 'taper' && !w.needs?.eventWeek).length, filled: whole.length ? whole.reduce((t, w) => t + w.hours, 0) / whole.length : 0, given: o.given });
    parts.push(fix);
  }
  if (d.requiredLongest && !noTraining) parts.push(longest >= d.requiredLongest * 0.95
    ? `The longest planned ride reaches ${hm(longest)}, which covers the ${hm(d.requiredLongest)} the goal wants.`
    : `The longest planned ride is ${hm(longest)}, and the goal wants about ${hm(d.requiredLongest)}${tapers ? ' before the taper' : ''}.${o.bigSlot < d.requiredLongest * 0.95 ? ` The longest day in your week has ${hm(o.bigSlot)}${o.usual > o.bigSlot + 600 ? `, which is less than the ${hm(o.usual)} you have already ridden in the last eight weeks` : ''}. More time on that day would let the long ride grow.` : ''}`);
  const { fresh, top } = fixedNumbers().form;
  if (goal.kind === 'event') parts.push(`Form on the day projects at ${form > 0 ? '+' : ''}${form}, ${form >= fresh && form <= top ? 'inside the fresh window' : `${form < fresh ? 'below' : 'above'} the fresh window of +${fresh} to +${top}`}.${formWords(priorityOf(goal), form < fresh)}`);
  return { advice: parts.join(' '), fix };
}
