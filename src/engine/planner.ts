import { family, fixedNumbers, numbersSet, plannedScoring, type MetricFamily, type NumbersSet, type PlannedScoring } from './metrics';
import type { Assessment } from './assessment';
import { hm } from './assessment';
import { demand, hoursText, type Demand, type Goal } from './goals';
import type { SessionType } from './generate';
import { addDays, fitnessSeries } from './load';
import type { Basis, Equipment, Family, Fitness, Profile, SessionKind, Workout } from './types';
import { planNeeds, type WeekNeeds } from './needs';
import { DEFAULT_PREFS, hoursWords, shopWeek, type Prefs, type ShopLibrary, type Slot, type Unmet } from './shop';
import { contribution } from './contribution';
import { LIBRARY } from '../library/workouts';
import { readyMadeSessions } from '../library/sessions';
import { knownFtp, numbersToFind } from './known';
import type { Stc } from './stc';
import { ADDED_FOR_STC } from '../library/batch3';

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
  layout?: Array<{ start: string; phase: Phase; budget?: number }>;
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

export interface PlannedSession { date: string; kind: SessionKind; type: SessionType | 'strength' | 'mobility' | 'walk' | 'run'; workout: Workout; seconds: number; tss: number; reason: string }
export interface PlanWeek {
  index: number; start: string; phase: Phase; label: string; targetTss: number; tss: number; hours: number; sessions: PlannedSession[]; note: string;
  /** What the week asked for (needs.ts). */
  needs?: WeekNeeds;
  /** The week in one plain sentence: "Week 8: 3½ hours easy, a 3-hour long ride with tempo late, …". */
  summary?: string;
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
  projectedCtl: number;      // at the start of the taper, or the end of the plan
  formOnDay: number;
  longestPlanned: number;    // seconds
  verdict: 'on-track' | 'close' | 'short' | 'no-target';
  advice: string;
  decisions: string[];       // the reasoning, in sentences
  /** The scores that decide each week's quality sessions, kept with the plan so a re-check holds them steady (Batch 6, C3). */
  qualityScores: QualityScores;
  /** The family of metrics its budgets, projection and required fitness are in (Build 1, Stage 1). Absent: conventional. */
  family?: MetricFamily;
  /** How its rides were scored (Stage 2). Absent: by their steps. */
  scoring?: PlannedScoring;
  /** Which set of Antogo's fixed numbers it was built on (23 Dec 2026). Absent: the first, or a conventional plan, whose numbers are the same in both. */
  numbers?: NumbersSet;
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
  const taper = goal.kind === 'event' ? (n >= 10 ? 2 : 1) : 0;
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
  for (let i = cycle - 1; i < seq.length - taper - 1; i += cycle) seq[i] = 'recovery';
  // No event to taper for: finish on a recovery week, so the block ends fresh and the fitness shows, rather than mid-load.
  if (!taper && n >= 4 && seq[n - 1] !== 'recovery') {
    if (seq[n - 2] === 'recovery') seq[n - 2] = seq[n - 1];
    seq[n - 1] = 'recovery';
  }
  const count = (ph: Phase) => seq.filter((x) => x === ph).length;
  decisions.push(`${count('base')} base week${count('base') === 1 ? '' : 's'}, ${count('build')} build, ${count('peak')} peak, ${count('recovery')} recovery${taper ? `, ${taper} taper` : ''}: the split follows what the goal rewards (${topEmphasis(d)}) and what your data flag as the limiter (${QUALITY_WORDS[a.limiters[0]] ?? a.limiters[0]}).`);
  decisions.push(`A recovery week every ${cycle} weeks${masters ? ' for a masters rider' : ''}. Day to day, the coach (or, without one, the app) looks at how you are responding and recommends lighter days when your riding and your mornings call for them.`);
  if (!taper && n >= 4) decisions.push('No event to taper for, so the last week is a recovery week: you finish the block with form back near zero and rising, and the fitness in the bank for the next one.');
  return { seq, decisions };
}

/** The qualities a goal rewards, and a rider is held back by, as a rider reads them. */
const QUALITY_WORDS: Record<string, string> = { durability: 'durability', threshold: 'threshold power', vo2max: 'top-end power', anaerobic: 'sharp power', base: 'aerobic base' };
function topEmphasis(d: Demand): string {
  const e = Object.entries(d.emphasis).sort((x, y) => y[1] - x[1])[0][0];
  return QUALITY_WORDS[e] ?? e;
}

export function generatePlan(req: PlanRequest): Plan {
  const { goal, assessment: a, profile } = req;
  const av = normalizeAvailability(req.availability);
  const may = av.may!;
  const d = demand(goal, profile, a, req.longRideKmh);
  const fixed = req.layout?.length ? req.layout : undefined;
  const n = fixed ? fixed.length : planWeeks(goal, req.start);
  const { seq, decisions } = fixed
    ? { seq: fixed.map((w) => w.phase), decisions: ['The weeks keep the phases the plan was made with; only the sessions are fitted again to your latest data.'] }
    : phaseSequence(n, d, a, goal, req.masters);
  // Re-checking: weeks wholly past are history (they count for where each block stands but are
  // not rebuilt). The week under way is re-fitted around what was actually done in it (below).
  const pastWeeks = fixed && req.notBefore ? seq.filter((_, i) => addDays(req.start, i * 7 + 7) <= req.notBefore!).length : 0;
  const currentIdx = fixed && req.notBefore ? pastWeeks : -1;
  const pinOf = (dw: number): SessionKind | 'rest' | undefined => (av.pins ?? []).find((p) => p.dow === dw)?.kind;
  const never = (dw: number, kind: SessionKind) => pinOf(dw) !== kind && (av.never ?? []).some((x) => x.dow === dw && x.kind === kind);
  const daysWithTime = [0, 1, 2, 3, 4, 5, 6].filter((i) => (av.hours[i] ?? 0) > 0 && pinOf(i) !== 'rest');
  const slotsAll = daysWithTime.filter((i) => !av.noBike?.[i] && !never(i, 'ride') && !['strength', 'walk', 'run', 'mobility'].includes(pinOf(i) ?? ''));
  const pinsUsed = (av.pins ?? []).filter((p) => (av.hours[p.dow] ?? 0) > 0 || p.kind === 'rest');
  if (pinsUsed.length) decisions.push(`Standing commitments honored: ${pinsUsed.map((p) => `${DAY[p.dow]} is ${p.kind === 'rest' ? 'a rest day' : p.kind === 'ride' ? 'always a ride' : `always ${p.kind === 'walk' ? 'a walk' : p.kind === 'run' ? 'a run' : p.kind}`}`).join(', ')}.`);
  const nevers = (av.never ?? []).filter((x) => pinOf(x.dow) !== x.kind && (x.kind === 'ride' || x.kind === 'mobility' || may[x.kind as keyof MaySchedule]));
  if (nevers.length) decisions.push(`${nevers.map((x) => `Never ${x.kind === 'ride' ? 'a ride' : x.kind === 'walk' ? 'a walk' : x.kind === 'run' ? 'a run' : x.kind} on ${DAY[x.dow]}`).join('; ')}.`);
  const off = (['strength', 'walk', 'run', 'mobility'] as const).filter((k) => !may[k] && (k !== 'run'));
  if (off.length && req.availability.may) decisions.push(`Not scheduled, as you asked: ${off.map((k) => (k === 'walk' ? 'walks' : k)).join(', ')}.`);
  const capMinutes = slotsAll.reduce((s, i) => s + av.hours[i] * 60, 0);
  const capTss = capMinutes / 60 * fixedNumbers().load.mostHour;

  // What each week needs (needs.ts), then the Library shopped to fill it (shop.ts).
  const bigSlots = slotsAll.map((i) => av.hours[i] * 60).sort((x, y) => y - x);
  const footMinutes = daysWithTime.filter((i) => av.noBike?.[i] || av.hours[i] * 60 < 45).reduce((s, i) => s + av.hours[i] * 60, 0);
  const awayDays = seq.map((_, i) => awayDaysInWeek(addDays(req.start, i * 7), req.away));
  const needs = planNeeds({ goal, demand: d, assessment: a, availability: av, seq, masters: req.masters, start: req.start, pastWeeks, awayDays, capMinutes,
    rideDays: slotsAll.length, bigSlots, daysWithTime: daysWithTime.length, footMinutes,
    budgets: req.keepBudgets && fixed ? fixed.map((w) => w.budget) : undefined });
  const fitnessAt = decisions.length;
  decisions.push(...needs.decisions);

  const qualityScores: QualityScores = {
    threshold: d.emphasis.threshold * 1.6 + (a.limiters[0] === 'threshold' ? 0.8 : 0),
    vo2max: d.emphasis.vo2max,
    anaerobic: d.emphasis.anaerobic,
    limiterVo2: a.limiters.includes('vo2max') ? 1 : 0,
    limiterTopEnd: a.limiters[0] === 'vo2max' || a.limiters[0] === 'anaerobic' ? 1 : 0,
  };
  const scoresMoved = req.keepQuality ? qualityMoved(req.keepQuality.scores, qualityScores) : true;
  if (req.keepQuality && !scoresMoved) decisions.push('Quality sessions already on the calendar are kept: what decides them (the goal’s emphasis and your limiters) has not moved enough since the plan was made to justify a change.');

  const costs = {
    afterLong: a.afterLongRide.confidence === 'none' ? 0.3 : a.afterLongRide.value,
    afterHard: a.afterHardRide.confidence === 'none' ? 0.3 : a.afterHardRide.value,
    afterStrength: a.afterStrength.confidence === 'none' ? 0.3 : a.afterStrength.value,
  };
  const ftp = knownFtp(profile), rider = req.stc && ftp ? { ftp, stc: req.stc } : undefined;
  const library = shopLibrary(req.basis, av.equipment, req.ownWorkouts ?? []);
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
    eventDate: goal.kind === 'event' ? goal.date : undefined, requiredLongest: d.requiredLongest };

  const weeks: PlanWeek[] = [];
  let longestPlanned = 0;
  let saidHardDropped = false;
  let saidTwoLongs = false;
  // The test: wanted once, when the FTP in use looks unverified, in the first week that can hold it; a test already on
  // the calendar since the plan's first day is the test.
  // A number the rider doesn't know yet (13 Nov 2026) asks for the test that finds it, whatever the goal.
  const toFind = numbersToFind(req.profile);
  const findTest = toFind && 'basis' in toFind ? toFind : undefined;
  // No sensor to measure with: no test, whatever the evidence says (it would measure nothing).
  const nothingToMeasure = !!toFind && 'none' in toFind;
  let testPending = !nothingToMeasure && (!!findTest || (a.ftpStatus.value !== 'fresh' && goal.kind !== 'weight')) && !(req.pastSessions ?? []).some((x) => x.workout.family === 'test');
  if (toFind && 'none' in toFind && !req.layout) decisions.push(toFind.none);
  let saidTest = false;
  let firstShopped = true;

  seq.forEach((phase, i) => {
    const weekStart = addDays(req.start, i * 7);
    if (i < pastWeeks) return;
    // A test the first week could not hold (a plan starting late in the week) moves to the next.
    const need = { ...needs.weeks[i], test: testPending, hardSessions: testPending ? Math.max(1, needs.weeks[i].hardSessions) : needs.weeks[i].hardSessions };
    const refit = i === currentIdx && addDays(weekStart, 7) > req.notBefore! && weekStart <= req.notBefore!;
    const isAway = (date: string) => (req.away ?? []).some((r) => date >= r.from && date <= r.to);
    // Placing a plan, the days before today are gone. Re-checking the week under way, only the days before the plan's
    // first day are gone (as they were when it was placed); from then until today the calendar's sessions stand (below).
    const gone = (date: string) => (refit ? !!req.planStart && date < req.planStart : !!req.notBefore && date < req.notBefore) || isAway(date);
    if (need.mostlyAway) decisions.push(`Week of ${new Date(weekStart + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} is mostly away (${awayDays[i]} of 7 days): kept light, and the block picks up again after it.`);

    const slots: Slot[] = [];
    for (let k = 0; k < 7; k++) {
      const date = addDays(weekStart, k);
      const dw = dow(date);
      if (gone(date)) continue;
      slots.push({ dow: dw, date, minutes: (av.hours[dw] ?? 0) * 60, outdoor: av.outdoor[dw] ?? false, noBike: !!av.noBike?.[dw], pin: pinOf(dw), never: (av.never ?? []).filter((x) => x.dow === dw).map((x) => x.kind) });
    }
    const held = req.keepQuality && !scoresMoved ? req.keepQuality.byWeek[weekStart]?.filter((q) => q !== 'test') as Family[] | undefined : undefined;
    const fixedSessions = refit ? (req.pastSessions ?? []).filter((x) => x.date >= weekStart && x.date < req.notBefore! && !gone(x.date)) : [];
    const coming = (req.onCalendar ?? []).filter((x) => x.date >= weekStart && x.date < addDays(weekStart, 7)).map((x) => x.id), keep = new Set(coming);
    // What the week holds twice, the days already ridden counted, is kept twice (shop.ts, onCalendarTwice).
    const inWeek = [...coming, ...fixedSessions.map((x) => x.workout.libraryId ?? x.workout.id)], twice = new Set(coming.filter((id) => inWeek.filter((x) => x === id).length > 1));
    const shop = shopWeek(need, slots, { ...ctxBase, testBasis: findTest?.basis, recent: recentFor(weekStart), heldFamilies: held?.length ? held : undefined, onCalendar: keep.size ? keep : undefined, onCalendarTwice: twice.size ? twice : undefined }, refit ? { before: req.notBefore!, sessions: fixedSessions } : undefined);
    const shopped = keepDays(keepEasy(shop.sessions, req.onCalendar, library.rides, slots, need.budgetTss, fixedSessions.reduce((t, x) => t + x.tss, 0)), req.onCalendar);
    let sessions = refit ? [...fixedSessions, ...shopped] : shopped;
    if (sessions.some((x) => x.type === 'test' || x.workout.family === 'test')) testPending = false;
    if (need.test && sessions.some((x) => x.type === 'test') && !saidTest) {
      saidTest = true;
      decisions.push(findTest
        ? `A test ${i === 0 ? 'in week 1' : 'in the first full week'} because ${findTest.why}. Until it is done, rides show zones without the missing number.`
        : `A test ${i === 0 ? 'in week 1' : 'in the first full week'} because ${a.ftpStatus.note.charAt(0).toLowerCase()}${a.ftpStatus.note.slice(1)} Later tests are added only when your rides suggest the number has moved.`);
    }
    const hardPlaced = sessions.filter((x) => x.kind === 'ride' && ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic', 'test'].includes(x.type)).length;
    if (!saidHardDropped && hardPlaced < need.hardSessions && slotsAll.length >= 3) { saidHardDropped = true; decisions.push('Some weeks carry one hard session instead of two: the only free day for a second one sits right after a hard or long day, and zone 2 there does more good than a compromised interval session.'); }
    if (firstShopped) { firstShopped = false; firstWeekDecisions(decisions, i, need, sessions, a, goal, av, may); }
    const longs = sessions.filter((x) => x.type === 'long');
    if (!saidTwoLongs && longs.length >= 2) {
      saidTwoLongs = true;
      const [h1, h2] = longs.map((x) => av.hours[dow(x.date)]).sort((p, q) => q - p);
      decisions.push(`Two long rides a week: you have ${hoursText(h1)} and ${hoursText(h2)} on the two biggest days, the goal rewards durability, and ${a.afterLongRide.confidence === 'none' ? 'nothing in the data yet says long days cost you much, so the second is kept a little shorter until there is evidence' : costs.afterLong < 0.15 ? 'your mornings after long rides look like any other, so both can be full length' : 'your mornings after long rides are a little flatter, so the second is shorter'}.`);
    }

    if (refit) sessions = refitWeek(sessions, req);
    for (const x of sessions) picks.push({ date: x.date, id: x.workout.libraryId ?? x.workout.id });
    if (sessions.length === 0 && awayDays[i] === 0) return;   // a first week already over; a week away stays, empty, so the timeline keeps its shape
    for (const s of sessions) if (s.type === 'long' && s.seconds > longestPlanned) longestPlanned = s.seconds;
    const total = sessions.reduce((s, x) => s + x.tss, 0);
    weeks.push({
      index: i + 1, start: weekStart, phase, label: weekLabel(phase, seq, i), targetTss: Math.round(need.budgetTss), tss: Math.round(total),
      hours: Math.round(sessions.reduce((s, x) => s + x.seconds, 0) / 360) / 10, sessions,
      note: awayDays[i] >= 7 ? 'Away all week: nothing planned.' : need.mostlyAway ? `Away ${awayDays[i]} of 7 days: a light week.` : PHASE_NOTE[phase],
      needs: need, summary: weekSummary(i + 1, sessions, shop.restDates.filter((dt) => !refit || dt >= req.notBefore!).length), unmet: shop.unmet, ...(shop.overStc ? { overStc: shop.overStc } : {}),
    });
  });

  // Projection and verdict.
  const goalDate = goal.kind === 'event' ? goal.date : addDays(req.start, n * 7 - 1);
  const loads = weeks.flatMap((w) => w.sessions.map((s) => ({ date: s.date, tss: s.tss })));
  // Today's fitness is where the line starts: from the first day for a new plan, from today for a
  // plan under way (its past weeks are history, already in today's fitness, not days of zero load).
  // A plan placed mid-week starts its line today too (30 Oct 2026): from the Monday, today's fitness would be decayed
  // across days already gone, and the line would sit a few points under the rider from the first day.
  const projFrom = req.notBefore && req.notBefore > req.start ? req.notBefore : req.start;
  const projection = projectFrom(a, projFrom, goalDate, loads, weeks.flatMap((w) => w.sessions), req.doneToday);
  const taperStart = weeks.find((w) => w.phase === 'taper')?.start;
  const peakPoint = taperStart ? projection.find((f) => f.date === taperStart) : projection[projection.length - 1];
  const projectedCtl = Math.round(peakPoint?.ctl ?? a.fitness.ctl);
  if (needs.alreadyFit) decisions.splice(fitnessAt, 0, alreadyFitWords(goal, a.fitness.ctl, d.requiredCtl, projectedCtl, needs.ramp, !!taperStart));
  const formOnDay = Math.round(projection[projection.length - 1]?.tsb ?? 0);
  let verdict: Plan['verdict'] = 'no-target';
  if (d.requiredCtl > 0) verdict = projectedCtl >= d.requiredCtl ? 'on-track' : projectedCtl >= d.requiredCtl * 0.9 ? 'close' : 'short';
  const advice = buildAdvice(verdict, d, projectedCtl, longestPlanned, formOnDay, goal, n, capTss, weeks, a.fitness.ctl);
  return { weeks, demand: d, projection, goalDate, requiredCtl: d.requiredCtl, projectedCtl, formOnDay, longestPlanned, verdict, advice, decisions, qualityScores, family: family(), scoring: plannedScoring(), ...(family() === 'effective' && numbersSet() !== 1 ? { numbers: numbersSet() } : {}) };
}

/**
 * The plan's fitness line from its first day. Where that day is the one today's fitness was worked out for, today is
 * already in it: the line's first point is today's fitness with today's sessions still to do added, and the days are
 * stepped from tomorrow. Until 23 Dec 2026 today was stepped through a second time, which took a day's fall off fitness
 * and fatigue and began form some points too high. A plan that starts later starts from today's fitness unchanged.
 */
function projectFrom(a: Assessment, from: string, to: string, loads: Array<{ date: string; tss: number }>, sessions: PlannedSession[], doneToday: SessionKind[] = []): Fitness[] {
  const { ctl, atl } = a.fitness;
  if (from !== a.asOf) return fitnessSeries(loads, from, to, { ctl, atl });
  const done = [...doneToday];
  const toDo = sessions.filter((s) => { if (s.date !== from) return false; const i = done.indexOf(s.kind); if (i >= 0) done.splice(i, 1); return i < 0; }).reduce((t, s) => t + s.tss, 0);
  const now = { ctl: ctl + toDo / 42, atl: atl + toDo / 7 }, r1 = (x: number) => Math.round(x * 10) / 10;
  return [{ date: from, ctl: r1(now.ctl), atl: r1(now.atl), tsb: r1(now.ctl - now.atl) }, ...fitnessSeries(loads, addDays(from, 1), to, now)];
}

/**
 * The Library the plan shops from, for the rider's basis and equipment, with their own workouts alongside. The rides of
 * batch 3 are kept apart: the shopper turns to them only when the ride it would have chosen asks too much of the rider's
 * STC, so every other choice is made from the rides it always was.
 */
export function shopLibrary(basis: Basis, equipment: Equipment[], own: Workout[]): ShopLibrary {
  const eq = equipment.length ? equipment : (['bodyweight'] as Equipment[]);
  const ready = readyMadeSessions(eq);
  const openers = (w: Workout) => w.name === 'Openers' || w.subtitle === 'Openers';
  return {
    // Openers are power-only wherever they come from (one-minute efforts cannot be held by heart rate), so the basis does not restrict them.
    rides: [...own.filter((w) => w.kind === 'ride'), ...LIBRARY].filter((w) => (w.bases.includes(basis) || openers(w)) && !ADDED_FOR_STC.has(w.id)),
    insteadRides: LIBRARY.filter((w) => ADDED_FOR_STC.has(w.id) && w.bases.includes(basis)),
    strength: ready.filter((w) => w.kind === 'strength' && w.strength),
    mobility: [...own.filter((w) => w.kind === 'mobility'), ...ready.filter((w) => w.kind === 'mobility')],
    walks: ready.filter((w) => w.kind === 'walk'),
    runs: ready.filter((w) => w.kind === 'run'),
  };
}

/**
 * A week's easy rides stay as the calendar has them when they serve the week's budget as well as the ones just chosen
 * (22 Dec 2026): within the 5% the fitting aims for, or no further from it. Fitting goes one swap at a time from where it
 * starts, and a re-check starts from the calendar's rides, so it can end on another set that is no better.
 */
function keepEasy(sessions: PlannedSession[], onCalendar: Array<{ date: string; id: string }> | undefined, rides: Workout[], slots: Slot[], budget: number, already: number): PlannedSession[] {
  if (!onCalendar?.length || !(budget > 0)) return sessions;
  const kept = new Map<PlannedSession, PlannedSession>();
  for (const x of sessions) {
    if (x.kind !== 'ride' || (x.type !== 'endurance' && x.type !== 'recovery')) continue;
    const here = onCalendar.filter((c) => c.date === x.date).map((c) => rides.find((w) => w.id === c.id)).filter((w): w is Workout => !!w && (w.family === 'endurance' || w.family === 'recovery'));
    const slot = slots.find((s) => s.date === x.date);
    if (here.length !== 1 || !slot || (x.type === 'recovery' && here[0].family !== 'recovery') || (slot.outdoor && here[0].setting === 'indoor')) return sessions;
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
 * the calendar's rides, can end with the same ones in another order.
 */
function keepDays(sessions: PlannedSession[], onCalendar: Array<{ date: string; id: string }> | undefined): PlannedSession[] {
  if (!onCalendar?.length) return sessions;
  const easy = sessions.filter((x) => x.kind === 'ride' && (x.type === 'endurance' || x.type === 'recovery'));
  const idOf = (x: PlannedSession) => x.workout.libraryId ?? x.workout.id;
  const here = easy.map((x) => onCalendar.filter((c) => c.date === x.date && easy.some((y) => idOf(y) === c.id)).map((c) => c.id));
  if (easy.length < 2 || here.some((ids) => ids.length !== 1)) return sessions;
  const was = here.map((ids) => ids[0]), now = easy.map(idOf);
  if (was.join() === now.join() || [...was].sort().join() !== [...now].sort().join()) return sessions;
  return sessions.map((x) => {
    const i = easy.indexOf(x);
    if (i < 0) return x;
    const { workout, seconds, tss, type } = easy[now.indexOf(was[i])];
    return { ...x, workout, seconds, tss, type };
  });
}

/** The reasoning for the first week planned: why strength, foot work and mobility sit where they do. */
function firstWeekDecisions(decisions: string[], i: number, need: WeekNeeds, sessions: PlannedSession[], a: Assessment, goal: Goal, av: Availability, may: MaySchedule): void {
  if (i === 0 && !need.test && a.ftpStatus.confidence !== 'none' && goal.kind !== 'weight') decisions.push(`No test scheduled: ${a.ftpStatus.note.charAt(0).toLowerCase()}${a.ftpStatus.note.slice(1)}`);
  const strength = sessions.filter((x) => x.kind === 'strength');
  if (may.strength || strength.length) decisions.push(strength.length
    ? `Strength ${strength.length === 2 ? 'twice' : strength.length === 1 ? 'once' : `${strength.length} times`} a week to start, placed on days that do not fight the rides (${strength.map((x) => DAY[dow(x.date)]).join(' and ')} this week), from the Library sessions your equipment allows. The day before a hard ride is avoided in proportion to ${a.afterStrength.confidence === 'none' ? 'an assumed mild cost; there is no data yet on how you recover from lifting' : 'what your mornings after lifting show'}.`
    : 'No strength session fitted this week: every day with time is already carrying a hard or long ride. Adding 30 minutes on a rest day would make room.');
  const runs = sessions.filter((x) => x.kind === 'run');
  if (may.run) decisions.push(runs.length
    ? `Runs take the ${runs.length === 1 ? 'day' : 'days'} a ride cannot use (${runs.map((x) => DAY[dow(x.date)]).join(', ')}): easy, by heart rate, never the day before a hard ride or the day after the long one; at most two a week in base, one when the riding gets hard, none in the last week before the event.`
    : 'Runs are on, but no day this week has a run: a run needs a day of 25 minutes or more that a ride cannot use, not the day before a hard ride or the day after the long one.');
  const walks = sessions.filter((x) => x.kind === 'walk');
  if (walks.length) decisions.push(`Walks fill the ${walks.length === 1 ? 'day' : 'days'} a ride cannot use (${walks.map((x) => DAY[dow(x.date)]).join(', ')}): easy, with no minimum heart rate and a ceiling at the top of zone 2, with a light pack later in the block.`);
  if (may.mobility) decisions.push('Mobility is attached to the long ride and to strength days, while the muscles are warm, which is when stretching does the most and costs the least; a rest day takes a short session when the week needs more.');
  void av;
}

/** "Week 8: 3½ hours easy, a 3-hour long ride with tempo late, two hard days (threshold, VO2max), one strength session, mobility, one rest day." */
export function weekSummary(index: number, sessions: PlannedSession[], restDays: number): string {
  const parts: string[] = [];
  const rides = sessions.filter((x) => x.kind === 'ride');
  const long = rides.filter((x) => x.type === 'long');
  const easyMin = rides.filter((x) => x.type === 'endurance' || x.type === 'recovery').reduce((s, x) => s + x.seconds / 60, 0);
  const hard = rides.filter((x) => ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'].includes(x.type));
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  const count = (n: number, one: string, many = one + 's') => `${NUM[n] ?? n} ${n === 1 ? one : many}`;
  if (easyMin >= 20) parts.push(`${hoursWords(easyMin)} easy`);
  for (const l of long) {
    const c = contribution(l.workout);
    const h = hoursWords(l.seconds / 60).replace(/ hours$/, '-hour').replace(/^an hour$/, 'one-hour');
    parts.push(`a ${h} long ride${c.at.tempo + c.at.sweetspot >= 10 ? ' with tempo late' : ''}`);
  }
  const WORD: Record<string, string> = { tempo: 'tempo', sweetspot: 'sweet spot', threshold: 'threshold', vo2max: 'VO2max', anaerobic: 'sprints' };
  if (hard.length) parts.push(`${count(hard.length, 'hard day')} (${[...new Set(hard.map((x) => WORD[x.type]))].join(', ')})`);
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

function weekLabel(phase: Phase, seq: Phase[], i: number): string {
  const name = { base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper', recovery: 'Recovery' }[phase];
  if (phase === 'recovery' || phase === 'taper') return name;
  return `${name} ${seq.slice(0, i + 1).filter((p) => p === phase).length}`;
}

const PHASE_NOTE: Record<Phase, string> = {
  base: 'Long rides and sweet spot build the aerobic engine with manageable fatigue; each week adds a little.',
  build: 'Threshold work raises FTP; a second quality day appears where the days allow; the long ride keeps growing.',
  peak: 'Shorter, sharper work above threshold; volume eases so the hard days land fresh.',
  taper: 'Volume drops by half, intensity stays in small doses, and form rises for the day.',
  recovery: 'Load drops to about sixty percent so the last two weeks turn into fitness.',
};

const whenWords = (tapers: boolean) => (tapers ? ' at the start of the taper' : ' at the end of the plan');

/** The plan's reason about fitness when it is already what the goal needs: what the plan does with it, from the plan's own line. */
function alreadyFitWords(goal: Goal, fitness: number, required: number, projected: number, ramp: number, tapers: boolean): string {
  const now = Math.round(fitness), by = projected - now;
  const does = by < -2 ? `The training in this plan is less than it takes to stay at that level, so your fitness is expected to ease to about ${projected}${whenWords(tapers)}.`
    : by <= 2 ? `It holds your fitness close to where it is: about ${projected}${whenWords(tapers)}.`
      : `It still adds load, at the slowest climb a plan uses (about ${ramp.toFixed(1)} ${ramp.toFixed(1) === '1.0' ? 'point' : 'points'} a week), so your fitness is expected to be about ${projected}${whenWords(tapers)}.`;
  return `Your fitness is ${now}, already ${now > required ? 'above' : 'at'} the ${required} that ${goal.kind === 'event' ? 'the event' : 'the goal'} needs, so the plan does not have to raise it. ${does}`;
}

/** The verdict's first sentence when fitness is already at or above what the goal needs (23 Dec 2026): it has nothing to "reach". Undefined otherwise. */
export function alreadyThere(v: Plan['verdict'], fitness: number, projected: number, required: number, when = ''): string | undefined {
  const now = Math.round(fitness);
  if (v === 'no-target' || !(required > 0) || now < required) return undefined;
  const head = v === 'on-track' ? 'On track' : v === 'close' ? 'Close' : 'Short';
  return `${head}: your fitness is ${now}, already ${now > required ? 'above' : 'at'} the ${required} or so the goal wants, ${v === 'on-track' ? 'and' : 'but'} it should be about ${projected}${when}.`;
}

function buildAdvice(v: Plan['verdict'], d: Demand, projected: number, longest: number, form: number, goal: Goal, n: number, capTss: number, weeks: PlanWeek[], fitness: number): string {
  const parts: string[] = [];
  const tapers = weeks.some((w) => w.phase === 'taper'), when = whenWords(tapers);
  const there = alreadyThere(v, fitness, projected, d.requiredCtl, when);
  if (v === 'no-target') parts.push(goal.kind === 'weight'
    ? 'No fitness target for a weight goal: the scoreboard is hours ridden and a modest, steady energy deficit you can keep. The plan keeps most riding easy and long so appetite stays level.'
    : 'No single number to hit for general fitness; the fitness chart is the scoreboard.');
  else if (v === 'on-track') parts.push(there ?? `On track: fitness should reach about ${projected}${when}, and the goal wants roughly ${d.requiredCtl}.`);
  else {
    const gap = d.requiredCtl - projected;
    const { perHour, perWeek } = fixedNumbers().fitness;
    const capped = weeks.some((w) => w.targetTss >= capTss * 0.98);
    parts.push(there ?? `${v === 'close' ? 'Close' : 'Short'}: fitness should reach about ${projected} against a goal that wants roughly ${d.requiredCtl}.`);
    // Fitness that eases down from above is held by more training each week, not by more weeks.
    parts.push(there ? `${capped ? 'Your available hours are the ceiling. ' : ''}About ${Math.ceil(gap / perHour)} more hour${gap > perHour ? 's' : ''} a week would keep it at what the goal wants.` : capped ? `Your available hours are the ceiling; about ${Math.ceil(gap / perHour)} more hour${gap > perHour ? 's' : ''} a week would close the gap, or ${Math.ceil(gap / perWeek)} more week${gap > perWeek ? 's' : ''} (${n} planned now).` : `Following the plan as written is the first fix; if that holds, ${Math.ceil(gap / perWeek)} more week${gap > perWeek ? 's' : ''} would close the rest.`);
  }
  if (d.requiredLongest) parts.push(longest >= d.requiredLongest * 0.95
    ? `The longest planned ride reaches ${hm(longest)}, which covers the ${hm(d.requiredLongest)} the goal wants.`
    : `The longest planned ride is ${hm(longest)}; the goal wants about ${hm(d.requiredLongest)}${tapers ? ' before the taper' : ''}, so a longer slot on the big day would help.`);
  if (goal.kind === 'event') parts.push(form >= fixedNumbers().form.fresh && form <= fixedNumbers().form.top ? `Form on the day projects at ${form > 0 ? '+' : ''}${form}, inside the fresh window.` : `Form on the day projects at ${form > 0 ? '+' : ''}${form}; the taper will be adjusted as the date nears.`);
  return parts.join(' ');
}
