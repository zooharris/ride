import { rideLoad, fixedNumbers } from '../engine/metrics';
import { asPlacedThen, CLARKES_GAP, gaveOldUpperville, UPPERVILLE } from '../data/uppervilleMove';
import { idNow, nameNow, RETIRED_RIDES } from '../library/formerly';
import { libraryById } from '../library/workouts';
import { BREATH_TABLE, type BreathPowerTable } from '../player/breathControl';
import { canSendByBreath, shapedForSend } from '../library/breathSend';
import { basisFor, defaultWhere, hasTwoVersions, onGarmin, REMEMBERED, remembering, rideOn, sendDefault, setRemembered, type SendChoice } from '../library/sendWhere';
import { rideLadders } from '../engine/zones';
import { db, deviceMade, getSetting, setSetting, untracked, riderProfile } from '../data/db';
import { assess, type Limiter } from '../engine/assessment';
import { bestsForPlan, readBests } from './bests';
import { allRead, BESTS_DAYS } from '../engine/bests';
import { wantsStream } from '../sync/ownService';
import { findingsAsOf, findingsOf, type PlanFindings } from '../engine/findings';
import { describeSession, type CoachPlan } from '../coach/claude';
import { workoutStats } from '../engine/workout';
import { changeKeys, diffPlan, longBreak, NEAR_DAYS, QUALITY_FAMILIES, restartWords, reviewLastWeek, splitByHorizon, summarize, type Change, type Replan } from '../engine/adapt';
import { missedTest, missedTestWords, reviewDay, type DayLine } from '../engine/review';
import { knownLthr } from '../engine/known';
import type { Goal } from '../engine/goals';
import { B_EASE_DAYS, B_EASY_AFTER, judgedOn, priorityOf, type Priority } from '../engine/eventPriority';
import { priorityForCoach } from '../engine/priorityWords';
import type { SessionType } from '../engine/generate';
import { addDays, isoDate, rideIntensity, today } from '../engine/load';
import { generatePlan, type Availability, type AwayRange, type Plan, type Phase as PlanPhase, type PlannedSession, type QualityScores } from '../engine/planner';
import { contribution } from '../engine/contribution';
import { chosenReason, easyReason, isPlansOwn, longHow } from '../engine/rideReason';
import { weeklyLoad } from '../engine/progress';
import type { SessionKind, Basis, Equipment, Fitness, PlannedWorkout, Profile, StrengthDose, StrengthQuality, Workout } from '../engine/types';
import { SHORT_DAYS } from '../library/batch3';
import { hoursWords, pickStrength, strengthReason } from '../engine/shop';
import { newId } from '../engine/workout';
import { retargetWorkout } from '../engine/sessions';
import { sameWithin, snap } from '../engine/snap';
import { inOneStep } from '../data/oneStep';
import { finishLeaving, noteLeaving } from '../sync/leaving';
import { deleteEvent, sendWorkout, type HrProfile, type IntervalsCredentials } from '../sync/intervals';
import { autoBackup } from '../data/backup';
import { credentials } from '../sync/syncService';
import { fitnessFromRides, fitnessOn, fmtDate, plannedOn, weekStart } from './derived';
import { plannedLoad, FAMILIES, family, NUMBERS_NOW, onScale, scaleNow, USUAL_RATIO, withNumbers, type MetricFamily, type NumbersSet, type PlannedScoring, type PlanScale } from '../engine/metrics';
import { effectiveReady, ratioFrom } from '../data/metrics';
import { riderStc } from '../data/thresholds';
import type { AppData } from './store';
import { alreadyOnDay, findWorkout, getCurrentEquipment, loadAppData, notify, readyMade } from './store';
import { sameSessionName } from '../engine/units';
import { isExtra, projectFitness } from './week';
import { shown } from '../player/shown';
import { ask } from './ask';

/** The plan in force: what was asked for, and the fitness line it expected. */
export interface ActivePlan {
  updatedAt?: string;
  /**
   * Which family of metrics the plan's budgets, projection and required fitness are in, and the rider's own ratio
   * between the two (Effective fitness over conventional) when the plan first needed it (Build 1, Stage 1, 22 Dec 2026).
   * Absent: a plan from before, or from a copy of Antogo from before, always conventional. The stored figures are never
   * rewritten: planIn restates them in the family that leads, so changing the setting and back leaves the plan exactly
   * as it was, and a copy of Antogo on an older version still reads a plan it built rightly. The re-check runs on the
   * plan's own scale (replan), so neither the update nor the setting moves a session.
   */
  metrics?: PlanMetrics;
  /** The priority its event was built for (25 Dec 2026). Absent: A, as every plan was built until then, whatever the rider had chosen: it is checked again so, and only the rider building it again changes it. */
  builtFor?: Priority;
  /** The day its weeks were built again from the rider's fitness after a long break (26 Dec 2026). Its checks go by the weeks from then on. */
  restarted?: string;
  /** Sessions from before that day whose change the rider has neither accepted nor turned down: they are still offered, and the checks do not hold to them. */
  restartLeft?: string[];
  /** The days, and the kind of session, on which the rider turned a change down since: for two weeks no other change is offered there. */
  restartKept?: string[];
  /** The day the rider turned down building the weeks again. It is not offered for two weeks from then. */
  restartDeclined?: string;
  /** Built with two easy days after its B event (26 Dec 2026). Absent: without them, and it stays so until the rider builds it again. */
  easyAfter?: true;
  /** How long its event was expected to take when it was built. */
  eventMinutes?: number;
  id: string;
  name: string;
  goal: Goal;
  availability: Availability;
  masters: boolean;
  start: string;             // first day the plan covers (its first session is on or after this)
  goalDate: string;          // last day the plan covers
  requiredCtl: number;
  projection: Fitness[];
  appliedAt: string;
  lastCheck?: string;
  /** Days the rider is away; the plan places nothing on them, and a week mostly away is kept light. */
  away?: AwayRange[];
  /** The plan's weeks as built (phase and planned load), for the timeline and the calendar's recovery-week shading. Plans applied before this was kept have none. */
  weeks?: PlanWeekSummary[];
  /** What decided the quality sessions when the plan was made; a re-check keeps them unless these move (Batch 6, C3). Plans made before have none until their first re-check. */
  qualityScores?: QualityScores;
  /**
   * "What your data say" as the plan was built on it (22 Nov 2026, brief Part B3): saved when the plan is built and
   * again whenever an edit rebuilds it, never by the daily re-check. Travels with the plan to the rider's other
   * devices and into the backup. A plan built before this has none until it is worked out once afterwards (B5).
   */
  findings?: PlanFindings;
  /**
   * What held the rider back when the plan was built, strongest first (25 Dec 2026). A re-check goes by it and not by what
   * holds the rider back today, so that reading more of the rider's rides is no reason to change a session already placed;
   * a new plan, or an edit of this one, goes by today's. Absent: a plan from before, checked again as it always was
   * (AS_BEFORE).
   */
  limiters?: Limiter[];
}

/** `scoring`: how the plan's rides were scored when it was built (Stage 2). Absent: by their steps, as every plan before was; it is checked again that way, so the new scoring moves none of its sessions.
 *  `numbers`: which set of Antogo's fixed numbers it was built on (23 Dec 2026). Absent: the first, as every plan built from 22 Dec until the correction was; it is checked again with
 *  those, so the correction neither moves a session nor suggests a change. Only the rider building it again (a new plan, or an edit of this one) puts it on the corrected set. */
export interface PlanMetrics { family: MetricFamily; ratio?: number; scoring?: 'simulated'; numbers?: NumbersSet;
  /** Built since the rides for short days joined every plan's choices (24 Dec 2026). Absent: checked again without them, so none of its sessions is offered a change for that. */ shortDays?: boolean }
/** The family a plan's figures are in. Undefined for one this version does not know: such a plan is shown, never re-checked. */
export function planFamily(p: Pick<ActivePlan, 'metrics'>): MetricFamily | undefined {
  if (!p.metrics) return 'conventional';
  if (p.metrics.scoring && p.metrics.scoring !== 'simulated') return undefined;
  if (p.metrics.numbers && p.metrics.numbers > NUMBERS_NOW) return undefined;
  return FAMILIES.includes(p.metrics.family) ? p.metrics.family : undefined;
}
/** A plan's goal as the plan was built for it: its event with the priority that was used, which for a plan from before 25 Dec 2026 is A. */
/** The last day a plan has anything on: its goal's day, or the second easy day after a B event. */
export const lastDayOf = (p: Pick<ActivePlan, 'goalDate' | 'easyAfter'>): string => (p.easyAfter ? addDays(p.goalDate, B_EASY_AFTER) : p.goalDate);
export const builtGoal = (p: Pick<ActivePlan, 'goal' | 'builtFor'>): Goal => (p.goal.kind === 'event' ? { ...p.goal, priority: p.builtFor ?? 'A' } : p.goal);
/** The scale a plan is checked again on: its own family, and its rides scored as they were when it was built. */
export const ownScale = (p: Pick<ActivePlan, 'metrics'>): PlanScale => ({ family: planFamily(p) ?? 'conventional', scoring: p.metrics?.scoring ?? 'steps', numbers: p.metrics?.numbers ?? 1, ...(p.metrics?.shortDays ? { shortDays: true } : {}) });
/**
 * The scale a plan is built again on when the rider edits it: its own, with the corrected fixed numbers (23 Dec 2026).
 * The edit works out every week afresh, and the rider sees what it changes, so this is where a plan from before the
 * correction gets its full recovery and taper weeks back. A plan scored by its steps stays wholly as it was built.
 * The rides added for short days stay as they were for it, in or out: an edit to a day away brings no swap of its own
 * for them (24 Dec 2026).
 */
export const rebuildScale = (p: Pick<ActivePlan, 'metrics'>): PlanScale => { const s = ownScale(p); return s.scoring === 'steps' ? s : { ...s, numbers: NUMBERS_NOW }; };
/** Sessions placed before plans kept a scale were measured this way. */
const AS_BUILT: PlanScale = { family: 'conventional', scoring: 'steps' };
const scoringMark = (s: PlannedScoring): Pick<PlanMetrics, 'scoring'> => (s === 'simulated' ? { scoring: s } : {});
/** How much a figure on the plan's scale is multiplied by to be on another. */
export function planScale(p: Pick<ActivePlan, 'metrics'>, to: MetricFamily = family()): number {
  const from = planFamily(p), ratio = p.metrics?.ratio || USUAL_RATIO;
  return !from || from === to ? 1 : to === 'effective' ? ratio : 1 / ratio;
}
/** A plan with its budgets, projection and required fitness restated in the family that leads, for showing. Never saved. */
export function planIn(p: ActivePlan, to: MetricFamily = family()): ActivePlan {
  const k = planScale(p, to);
  return k === 1 ? p : {
    ...p, requiredCtl: Math.round(p.requiredCtl * k), projection: scaleFitness(p.projection ?? [], k),
    ...(p.weeks ? { weeks: p.weeks.map((w) => ({ ...w, ...(w.budget != null ? { budget: Math.round(w.budget * k) } : {}) })) } : {}),
  };
}
const scaleFitness = (line: Fitness[], k: number): Fitness[] => line.map((f) => ({ date: f.date, ctl: round1(f.ctl * k), atl: round1(f.atl * k), tsb: round1(f.tsb * k) }));
const round1 = (x: number) => Math.round(x * 10) / 10;

type PlanRequestKeep = { scores: QualityScores; byWeek: Record<string, SessionType[]> };

export interface PlanWeekSummary { /** A recovery or taper week given less than its usual share when the plan was built (planner PlanWeek). */ eased?: number; /** A taper week built without the FTP check that was due (planner PlanWeek). */ noCheck?: boolean; start: string; phase: PlanPhase; label: string; tss: number; /** The week in one sentence, as the plan built it (30 Oct 2026). */ summary?: string;
  /** The week's load budget as the plan set it; a re-check keeps it while fitness is on the plan's line (30 Oct 2026). */ budget?: number }

/** Every plan on the calendar, oldest first. Plans never overlap in time. */
export async function getPlans(): Promise<ActivePlan[]> {
  await migrateLegacyPlans();
  const valid = await dropGhostPlans((await db.plans.toArray()).filter((p) => p.goal && p.availability?.equipment));
  const recovered = await recoverPlans(valid);
  return (await withRatios([...valid, ...recovered])).sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * A plan that has no ratio yet gets the rider's own, once every past ride on this device has its Effective figures. Kept
 * with the plan so every device restates it alike. Written by the device, not the rider: it outranks no change of theirs.
 */
async function withRatios(plans: ActivePlan[]): Promise<ActivePlan[]> {
  if (!plans.some((p) => !p.metrics?.ratio) || !(await effectiveReady())) return plans;
  const ratio = ratioFrom(await db.rides.toArray());
  const out: ActivePlan[] = [];
  for (const p of plans) {
    if (p.metrics?.ratio) { out.push(p); continue; }
    const metrics: PlanMetrics = { family: 'conventional', ...p.metrics, ratio };
    // Added to the plan as it is stored now, never the copy read above.
    await deviceMade('plans', [p.id], () => db.plans.update(p.id, { metrics }));
    out.push({ ...p, metrics });
  }
  return out;
}

/**
 * Plans never overlap. A plan that overlaps another and has nothing at all on
 * the calendar is a ghost (a deleted plan brought back by an older device) and
 * is removed; the removal travels to the other devices.
 */
async function dropGhostPlans(plans: ActivePlan[]): Promise<ActivePlan[]> {
  if (plans.length < 2) return plans;
  const owners = new Set((await db.planned.toArray()).map((p) => p.planId).filter(Boolean));
  const overlaps = (a: ActivePlan, b: ActivePlan) => a.id !== b.id && a.start <= lastDayOf(b) && b.start <= lastDayOf(a);
  const ghosts = plans.filter((p) => !owners.has(p.id) && plans.some((q) => overlaps(p, q) && owners.has(q.id)));
  for (const g of ghosts) await db.plans.delete(g.id);
  return plans.filter((p) => !ghosts.includes(p));
}

/** Save one plan. Each plan is its own record, so a device can only add, change or remove a plan, never replace the whole set. */
export async function putPlan(plan: ActivePlan): Promise<void> { await db.plans.put(plan); }

/** Remove one plan; the deletion travels to the other devices. */
export async function deletePlan(id: string): Promise<void> { await db.plans.delete(id); }

/** Give a plan a new name, here and on its sessions (so a rebuilt plan keeps it). */
export async function renamePlan(id: string, name: string): Promise<void> {
  if (await inOneStep(() => giveName(id, name))) notify();
}
/** The writes of a rename, for a step that makes other changes too. */
export async function giveName(id: string, name: string): Promise<boolean> {
  const n = name.trim();
  const p = await db.plans.get(id);
  if (!p || !n) return false;
  await putPlan({ ...p, name: n });
  const sessions = await db.planned.filter((x) => x.planId === id).toArray();
  for (const x of sessions) await db.planned.update(x.id, { planName: n });
  return true;
}

/**
 * Plans used to live in one list under the `plans` setting (and before that a
 * single `activePlan`). Any entry there that the table lacks, and that was not
 * deleted since, is copied in, unstamped, so a real record from another device
 * always wins over it. The old setting is left alone: older builds still read it.
 */
async function migrateLegacyPlans(): Promise<void> {
  const list = (await getSetting<ActivePlan[] | null>('plans', null)) ?? [];
  const old = await getSetting<ActivePlan | null>('activePlan', null);
  const legacy = [...list, ...(old && old.goal && old.availability?.equipment ? [{ ...old, name: old.name || defaultPlanName(old.goal) }] : [])];
  if (!legacy.length) return;
  const toCopy: ActivePlan[] = [];
  for (const p of legacy) {
    if (!p?.id || (await db.plans.get(p.id)) || (await db.tombstones.get(`plans:${p.id}`))) continue;
    const { updatedAt: _u, ...rest } = p;
    toCopy.push(rest as ActivePlan);
  }
  if (toCopy.length) await untracked(() => db.plans.bulkPut(toCopy));
}

/**
 * Sessions still to come that a plan put on the calendar, whose plan record is
 * missing. The plan is rebuilt from the sessions (their stored plan name, else
 * the last plan request) and saved, so the other devices get it back too.
 * Never before this device has finished a round of sync with the others (the
 * record may simply not have arrived yet), and never for a plan that was
 * deleted on purpose; a cancelled plan also leaves nothing to come.
 */
async function recoverPlans(plans: ActivePlan[]): Promise<ActivePlan[]> {
  const known = new Set(plans.map((p) => p.id));
  const t = today();
  const all = await db.planned.toArray();
  const candidates = [...new Set(all.filter((p) => p.planId && !known.has(p.planId) && p.date >= t && p.status !== 'completed').map((p) => p.planId!))];
  if (!candidates.length) return [];
  const synced = !!(await getSetting<{ last?: string } | null>('deviceSync', null))?.last;
  if (!synced && (await credentials())) return [];
  const orphanIds: string[] = [];
  for (const id of candidates) if (!(await db.tombstones.get(`plans:${id}`))) orphanIds.push(id);
  if (!orphanIds.length) return [];
  const workouts = await db.workouts.toArray();
  const sessionTss = (p: PlannedWorkout) => { const w = findWorkout(workouts, p.workoutId); return w ? plannedTss(w, p) : 0; };
  const req = await getSetting<{ goal: Goal; availability: Availability; masters: boolean } | null>('planRequest', null);
  const out: ActivePlan[] = [];
  for (const id of orphanIds) {
    const sessions = all.filter((p) => p.planId === id).sort((a, b) => a.date.localeCompare(b.date));
    const start = sessions[0].date;
    const last = sessions[sessions.length - 1].date;
    const goal: Goal = req?.goal ?? { kind: 'general', weeks: Math.max(1, Math.round((Date.parse(last) - Date.parse(start)) / (7 * 864e5)) + 1) };
    const availability: Availability = req?.availability?.equipment ? req.availability : { hours: [0, 0, 0, 0, 0, 0, 0], outdoor: [false, false, false, false, false, false, false], noBike: [false, false, false, false, false, false, false], equipment: ['bodyweight'], pins: [] };
    // The easy days after a B event are its plan's, and not its goal's day.
    const easyAfter = goal.kind === 'event' && last > goal.date && last <= addDays(goal.date, B_EASY_AFTER), goalDate = goal.kind === 'event' && (goal.date > last || easyAfter) ? goal.date : last;
    const byWeek = new Map<string, PlanWeekSummary>();
    for (const s of sessions) {
      const ws = weekStart(s.date);
      if (!byWeek.has(ws)) {
        const label = s.note ?? '';
        const phase = (['recovery', 'taper', 'peak', 'build', 'base'] as PlanPhase[]).find((ph) => label.toLowerCase().startsWith(ph)) ?? 'base';
        byWeek.set(ws, { start: ws, phase, label, tss: 0 });
      }
      byWeek.get(ws)!.tss += sessionTss(s);
    }
    const name = sessions.find((s) => s.planName)?.planName ?? defaultPlanName(goal);
    const plan: ActivePlan = { id, name, goal, availability, masters: req?.masters ?? true, start, goalDate, ...(goal.kind === 'event' ? { builtFor: sessions.some((s) => /^taper/i.test(s.note ?? '')) ? 'A' as const : priorityOf(goal) } : {}), ...(easyAfter ? { easyAfter: true as const } : {}), requiredCtl: 0, projection: [], appliedAt: new Date().toISOString(), lastCheck: t, weeks: [...byWeek.values()], metrics: { family: family(), scoring: 'simulated', ...(sessions.some((s) => SHORT_DAYS.has(s.workoutId)) ? { shortDays: true } : {}) } };
    // A plan being placed at this moment has its sessions on the calendar a little before its record: the record that has
    // arrived meanwhile is the plan, and is never replaced by one rebuilt from its sessions (22 Dec 2026).
    out.push(await db.transaction('rw', db.plans, async () => { const have = await db.plans.get(id); if (have) return have; await db.plans.put(plan); return plan; }));
  }
  return out;
}

/** Today's "What your data say", as the page shows it and as a plan keeps it, with whether recent rides are still being read, scored or worked out from their recordings. */
export async function currentFindings(data: AppData): Promise<PlanFindings> {
  const bests = await readBests(), t = today(), from = addDays(t, -BESTS_DAYS);
  const settling = !allRead(data.rides, bests.record ?? [], t) || data.rides.some((r) => r.date >= from && (r.source === 'file' ? rideLoad(r) == null && r.tssBasis !== 'waiting' && !r.notTraining : wantsStream(r)));
  return { ...findingsOf(assess({ today: t, profile: data.profile as Profile, rides: data.rides, wellness: data.wellness, planned: data.planned, ...bests })), ...(settling ? { settling: true as const } : {}) };
}

/**
 * B5 (22 Nov 2026): a plan built before plans kept their findings gets them once, worked out from the history as it
 * stood on the day it started (the day it was built is not on record), marked as worked out afterwards, and saved
 * so it travels like any other. The history this device holds starts at its oldest synced activity or morning.
 */
export async function ensureFindings(data: AppData, plan: ActivePlan): Promise<ActivePlan> {
  if (plan.findings) return plan;
  const dates = [...data.ridesAll.map((r) => r.date), ...data.wellness.map((w) => w.date)];
  const from = dates.reduce((m, d) => (d < m ? d : m), today());
  const findings = findingsAsOf({ profile: data.profile as Profile, rides: data.rides, wellness: data.wellness, planned: data.planned }, plan.start, from);
  const next = { ...plan, findings };
  // Worked out by this device, not a change by the rider: it never outranks one made to the plan elsewhere (10 Dec 2026).
  await deviceMade('plans', [plan.id], () => putPlan(next));
  return next;
}

/** The plan that covers today, else the next one to start, else null. */
export async function getActivePlan(given?: ActivePlan[]): Promise<ActivePlan | null> {
  const plans = given ?? await getPlans();
  const t = today();
  // Should two ever cover today, the one with sessions on the calendar is the plan in force.
  const counts = new Map<string, number>();
  for (const p of await db.planned.toArray()) if (p.planId) counts.set(p.planId, (counts.get(p.planId) ?? 0) + 1);
  const covering = plans.filter((p) => p.start <= t && p.goalDate >= t).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  return covering[0] ?? plans.find((p) => p.start > t) ?? null;
}

export function defaultPlanName(goal: Goal): string {
  if (goal.kind === 'event') return goal.name || 'Event plan';
  return { ftp: 'FTP block', vo2max: 'VO2max block', endurance: 'Endurance block', weight: 'Weight block', general: 'General fitness' }[goal.kind] ?? 'Training plan';
}

const named = (d: string) => fmtDate(d, { month: 'short', day: 'numeric' });
/** The name the app fills in for a plan the rider has not named: what it is for, and its dates. */
export const datedPlanName = (goal: Goal, from: string, to: string): string => `${defaultPlanName(goal)}, ${named(from)} to ${named(to)}`;
/** That name for a plan given other dates, or another event's name (25 Dec 2026): a plan moved to April 3 was still "Club Century, Dec 26 to Mar 20". Undefined for a name the rider typed. */
export function redatedName(plan: Pick<ActivePlan, 'name' | 'goal' | 'goalDate'>, goal: Goal, to: string, from?: string): string | undefined {
  const head = `${defaultPlanName(plan.goal)}, `, tail = ` to ${named(plan.goalDate)}`;
  if (!plan.name.startsWith(head) || !plan.name.endsWith(tail)) return undefined;
  const next = `${defaultPlanName(goal)}, ${from ? named(from) : plan.name.slice(head.length, -tail.length)} to ${named(to)}`;
  return next === plan.name ? undefined : next;
}

/** The plan whose event is on this day: the Calendar shows it there, though it is no session (24 Dec 2026). */
export const eventOn = (plans: ActivePlan[], date: string): ActivePlan | undefined => plans.find((p) => p.goal.kind === 'event' && p.goal.date === date);
export const eventName = (p: ActivePlan): string => (p.goal.kind === 'event' && p.goal.name) || p.name;
/** What stands under an event's name on the Calendar: what the day is to its plan. */
export const eventNote = (p: ActivePlan): string => (priorityOf(builtGoal(p)) === 'C' ? 'Event · hard training in your plan' : 'Event · the day your plan leads to');
/** A day with nothing on it in the days that ease for a plan's event (the week before an A event, three days before a B event and two after it, none before a C): rest, and said to be. */
export const restBefore = (plans: ActivePlan[], planned: Array<{ date: string }>, date: string): boolean =>
  plans.some((p) => p.goal.kind === 'event' && ((p.easyAfter && date > p.goal.date && date <= lastDayOf(p)) || date < p.goal.date && date >= addDays(p.goal.date, -{ A: 6, B: B_EASE_DAYS, C: 0 }[priorityOf(builtGoal(p))]) && date >= p.start)) && !planned.some((x) => x.date === date);

/** The plan whose dates collide with [start, end], if any. */
export function overlapping(plans: ActivePlan[], start: string, end: string, exceptId?: string): ActivePlan | undefined {
  return plans.find((p) => p.id !== exceptId && p.start <= end && lastDayOf(p) >= start);
}

/** What holds the rider back as it was worked out before Antogo read the best efforts of every ride itself (25 Dec 2026): from what Intervals.icu sends, if anything. */
const AS_BEFORE = 'as before';
/** What a placed plan is checked again against. */
const heldBackOf = (p: Pick<ActivePlan, 'limiters'>): Limiter[] | typeof AS_BEFORE => p.limiters ?? AS_BEFORE;

export async function buildPlan(data: AppData, goal: Goal, availability: Availability, masters: boolean, startDate?: string, endDate?: string, away?: AwayRange[], layout?: Array<{ start: string; phase: PlanPhase; budget?: number }>, keepQuality?: PlanRequestKeep, keepBudgets = false, scale: PlanScale = scaleNow(), heldBack?: Limiter[] | typeof AS_BEFORE, easyAfter?: boolean): Promise<Plan> {
  const profile = data.profile as Profile;
  const bests = await bestsForPlan(data);
  // Once the rider's STC is measured, the plan proposes no ride that asks too much of it (engine/stcRule).
  const stc = (await riderStc(profile))?.stc;
  // On the scale asked for: the family that leads for a new plan, the plan's own for one already placed. From here on
  // nothing waits, so nothing else is worked out on it.
  const testMinutes = Math.round(shown(findWorkout([], 'lib-ramp')!, profile).seconds / 60);   // the sentence about it only: the planner's sums are its own
  return onScale(scale, () => {
    const seen = { today: today(), profile, rides: data.rides, wellness: data.wellness, planned: data.planned }, now = assess({ ...seen, ...bests });
    const assessment = heldBack ? { ...now, limiters: heldBack === AS_BEFORE ? assess({ ...seen, powerCurve: bests.powerCurve }).limiters : heldBack } : now;
    const longs = data.rides.filter((r) => r.sport === 'ride' && r.seconds >= 7200 && r.averageSpeedMs);
    const longRideKmh = longs.length ? (longs.reduce((s, r) => s + (r.averageSpeedMs ?? 0), 0) / longs.length) * 3.6 : undefined;
    const notBefore = startDate && startDate > today() ? startDate : today();
    const start = weekStart(notBefore);
    // Re-planning a block already under way: keep its end date, so only the remaining weeks are regenerated.
    const g: Goal = goal.kind !== 'event' && endDate ? { ...goal, weeks: Math.max(1, Math.round((Date.parse(endDate) - Date.parse(start) + 864e5) / (7 * 864e5))) } : goal;
    // Re-checking a plan already under way: its own weeks and phases, from its first week; only the sessions are fitted again.
    if (layout?.length) {
      // What was actually done this week, so the days left respond to it: everything before today, and
      // anything today that was not a planned session (a planned one done today is already in the plan).
      const t = today(), wk = weekStart(t);
      // A ride added by hand today (an extra workout on the trainer, say) is not in the plan, so it counts as extra load.
      const doneToday = new Set(data.planned.filter((p) => p.date === t && p.status === 'completed' && p.planId).map((p) => p.activityId));
      // Riding before the plan's first day was not in the plan's week when it was placed, so it is not "extra" now.
      const from = startDate && startDate > wk ? startDate : wk;
      const done = data.rides.filter((r) => r.date >= from && (r.date < t || (r.date === t && !doneToday.has(r.id))))
        .map((r) => ({ date: r.date, tss: rideLoad(r) ?? 0, seconds: r.seconds, intensity: rideIntensity(r, profile.lthr, rideLadders(profile)), kind: r.sport }));
      // The plan's sessions from its first day until today stand as they are (the steady re-check, 30 Oct 2026).
      const planStart = startDate && startDate < t ? startDate : undefined;
      return generatePlan({ start: layout[0].start, notBefore: t, goal, availability, basis: profile.basis, masters, profile, assessment, longRideKmh, away, layout, done, easyAfter: !!easyAfter, ...(stc ? { stc } : {}), ownWorkouts: ownWorkouts(data.mine), keepQuality, keepBudgets, recentPicks: recentPicks(data, t), onCalendar: upcomingPlanIds(data, t),
        doneToday: data.planned.filter((p) => p.planId && p.date === t && p.status === 'completed').map((p) => findWorkout(data.mine, p.workoutId)?.kind).filter((k): k is SessionKind => !!k),
        planStart: startDate, pastSessions: planStart ? pastPlanSessions(data, planStart, t) : [] });
    }
    return generatePlan({ start, notBefore, goal: g, availability, basis: profile.basis, masters, profile, assessment, longRideKmh, away, testMinutes, ...(stc ? { stc } : {}), ownWorkouts: ownWorkouts(data.mine), recentPicks: recentPicks(data, notBefore) });
  });
}

/** The plan's sessions on the calendar from its first day until a date, as the planner's sessions (for the week under way). */
export function pastPlanSessions(data: AppData, from: string, before: string): PlannedSession[] {
  const out: PlannedSession[] = [];
  const HARD = ['tempo', 'sweetspot', 'threshold', 'vo2max', 'anaerobic'];
  for (const p of data.planned) {
    if (!p.planId || p.date < from || p.date >= before) continue;
    const w = findWorkout(data.mine, p.workoutId);   // an old Upperville already ridden is Clarke's Gap here: the calendar is read so (data/uppervilleMove)
    if (!w) continue;
    const c = contribution(w);
    const type = w.kind !== 'ride' ? w.kind : w.family === 'test' ? 'test' : /openers/i.test(`${w.name} ${w.subtitle ?? ''}`) ? 'openers' : HARD.includes(w.family) ? w.family : w.family === 'recovery' ? 'recovery' : 'endurance';   // the shopper tells the long ride by its reason and its day
    out.push({ date: p.date, kind: w.kind, type: type as PlannedSession['type'], workout: w, seconds: Math.round(c.minutes * 60), tss: Math.round(c.tss), reason: p.reason ?? '', ...(p.status !== 'completed' ? { missed: true } : {}) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The plan's sessions still to come on the calendar, as Library ids, so a re-check keeps them where nothing has changed. */
function upcomingPlanIds(data: AppData, from: string): Array<{ date: string; id: string }> {
  const out: Array<{ date: string; id: string }> = [];
  for (const p of data.planned) {
    if (!p.planId || p.date < from || p.status === 'completed') continue;
    const w = findWorkout(data.mine, p.workoutId);
    if (w) out.push({ date: p.date, id: w.libraryId ?? w.id });
  }
  return out;
}

/** What was on the calendar in the three weeks before this week, as Library ids, so the plan does not repeat it straight away. */
function recentPicks(data: AppData, before: string): Array<{ date: string; id: string }> {
  const from = addDays(weekStart(before), -21);
  const out: Array<{ date: string; id: string }> = [];
  for (const p of data.planned) {
    if (p.date >= before || p.date < from) continue;
    const w = findWorkout(data.mine, p.workoutId);
    if (w) out.push({ date: p.date, id: w.libraryId ?? w.id });
  }
  return out;
}

/**
 * A re-check projects from today; the days before it keep the line the plan
 * had, so the chart on the plan page stays whole and "fitness against the
 * plan's line" compares with what was planned, not with a line redrawn today.
 */
export function mergeProjection(previous: Fitness[] | undefined, next: Fitness[]): Fitness[] {
  const first = next[0]?.date;
  if (!previous?.length || !first) return next;
  return [...previous.filter((f) => f.date < first), ...next];
}

/**
 * The plan's weeks and phases as it was laid out. Plans saved since the 19 Oct
 * build keep them; for an older one they are worked out once from the plan's
 * own first week and saved, so every later re-check uses the same layout.
 */
async function planLayout(data: AppData, active: ActivePlan): Promise<Array<{ start: string; phase: PlanPhase; budget?: number }>> {
  const all = await wholeLayout(data, active), from = active.restarted && weekStart(active.restarted);
  return from ? all.filter((w) => w.start >= from) : all;
}
/** The first day of the weeks a plan is checked on: its own, or that of the weeks built after a long break. */
const checkedFrom = (p: ActivePlan): string => (p.restarted && p.restarted > p.start ? p.restarted : p.start);
async function wholeLayout(data: AppData, active: ActivePlan): Promise<Array<{ start: string; phase: PlanPhase; budget?: number }>> {
  if (active.weeks?.length && active.weeks.some((w) => w.budget != null)) return active.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.budget, ...(w.eased ? { eased: w.eased } : {}), ...(w.noCheck ? { noCheck: true } : {}) }));
  // A plan saved before its weeks (19 Oct) or its budgets (30 Oct) were kept: worked out once from the plan's own first
  // day, as it was placed, and saved, so every later re-check uses the same layout and budgets.
  const first = weekStart(active.start);
  const weeksTo = Math.max(1, Math.round((Date.parse(active.goalDate) - Date.parse(first) + 864e5) / (7 * 864e5)));
  const g: Goal = active.goal.kind === 'event' ? builtGoal(active) : { ...active.goal, weeks: weeksTo };
  const profile = data.profile as Profile;
  const bests = await readBests();
  const original = onScale(ownScale(active), () => generatePlan({ start: first, notBefore: active.start, goal: g, availability: active.availability, basis: profile.basis, masters: active.masters, profile, away: active.away,
    assessment: assess({ today: today(), profile, rides: data.rides, wellness: data.wellness, planned: data.planned, ...bests }) }));
  const budgetOf = new Map(original.weeks.map((w) => [w.start, w.eased ? Math.round(w.targetTss / w.eased) : w.targetTss]));   // as it was placed: before a week could be eased
  const weeks: PlanWeekSummary[] = active.weeks?.length
    ? active.weeks.map((w) => ({ ...w, budget: budgetOf.get(w.start) }))
    : original.weeks.map((w) => ({ start: w.start, phase: w.phase, label: w.label, tss: Math.round(w.tss), budget: w.targetTss }));
  await putPlan({ ...active, weeks });
  return weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.budget }));
}

/**
 * Put a plan on the calendar from today. Sessions already there that the new
 * plan keeps (same date, kind and name) are left alone, so a ride already on
 * the Garmin is not deleted and re-sent for nothing.
 *
 * The calendar, the workouts and the plan change in one step (data/oneStep).
 */
export async function applyPlan(...given: Parameters<typeof planChange>): Promise<{ added: number; removed: number; kept: number }> {
  const change = await planChange(...given);
  const out = await inOneStep(change.write);
  await changed(change.c, true);
  return out;
}

/** After a change to the calendar: the screens, the other devices, and the copies of sessions it took off that are still at the service. */
export async function changed(c: IntervalsCredentials | null, plan = false): Promise<void> {
  notify();
  if (c && plan) void autoBackup(c, true);
  await finishLeaving(c).catch(() => undefined);   // tried again at the next start
}

/** What the sessions of the days after a B event carry in place of a week's name. */
export const AFTER_LABEL = 'After the event';

/** Everything applyPlan reads and works out, and `write`, which makes the change within one step and waits for nothing else. */
export async function planChange(data: AppData, plan: Plan, goal: Goal, availability: Availability, masters: boolean, accept?: Set<string>, opts: { name?: string; planId?: string; away?: AwayRange[]; /** Built or rebuilt by the rider: keep today's findings with it (B3). */ saveFindings?: boolean; /** The weeks ahead built again after a long break: the changes the rider has neither accepted nor turned down. */ restart?: Change[]; /** What else is written in the same step, once the plan is. */ also?: (plan: ActivePlan) => Promise<unknown> } = {}): Promise<{ c: IntervalsCredentials | null; write: () => Promise<{ added: number; removed: number; kept: number }> }> {
  const from = today();
  const profile = data.profile as Profile;
  const plans = await getPlans();
  const existingPlan = opts.planId ? plans.find((p) => p.id === opts.planId) : undefined;
  const planId = existingPlan?.id ?? newId();
  const name = opts.name?.trim() || existingPlan?.name || defaultPlanName(goal);
  const planStart = plan.weeks[0]?.sessions[0]?.date ?? plan.weeks[0]?.start ?? from;
  // The plan is kept on the scale it was worked out on; what is left of an earlier plan on another scale joins it there.
  const planScaleNow = plan.family ?? 'conventional';
  const metrics: PlanMetrics = { family: planScaleNow, ...scoringMark(plan.scoring ?? 'steps'), ...(plan.numbers ? { numbers: plan.numbers } : {}), ...(plan.shortDays ? { shortDays: true } : {}), ratio: existingPlan?.metrics?.ratio ?? ((await effectiveReady()) ? ratioFrom(data.rides) : undefined) };
  // Only this plan's own sessions are replaced; anything added by hand, or by another plan, stays.
  const future = data.planned.filter((p) => p.date >= from && p.status !== 'completed' && (existingPlan ? p.planId === planId : (p.planId ? p.planId === planId : isPlanSession(p, data) && !plans.length)));
  const incoming = [...plan.weeks.flatMap((w) => w.sessions.map((s) => ({ s, label: w.label }))), ...(plan.after ?? []).map((s) => ({ s, label: AFTER_LABEL }))].filter((x) => x.s.date >= from);
  const key = (date: string, kind: string) => `${date}|${kind}`;
  const sig = (date: string, kind: string, name: string) => `${date}|${kind}|${name}`;
  // Which date-and-kind slots may change. Without an explicit list, every slot the rider has not edited.
  const edited = new Set<string>();
  for (const p of future) {
    const w = findWorkout(data.mine, p.workoutId);
    if (!w) continue;
    if (p.userEdited) edited.add(key(p.date, w.kind));
    if (p.movedFrom) edited.add(key(p.movedFrom, w.kind));
  }
  // A session done early sits on the day it was done; its planned day is not refilled (13 Nov 2026).
  for (const p of data.planned) {
    const w = p.status === 'completed' && p.plannedFor && p.plannedFor >= from ? findWorkout(data.mine, p.workoutId) : undefined;
    if (w) edited.add(key(p.plannedFor!, w.kind));
  }
  const allowed = (k: string) => (accept ? accept.has(k) : !edited.has(k));
  const keep = new Map<string, true>();
  const existing = new Map<string, typeof future[number]>();
  for (const p of future) {
    const w = findWorkout(data.mine, p.workoutId);
    if (w) existing.set(sig(p.date, w.kind, w.name), p);
  }
  const c = await credentials();
  let kept = 0;
  const reasons: Array<{ id: string; reason?: string }> = [], off: PlannedWorkout[] = [];
  const toAdd: Array<{ s: typeof incoming[number]['s']; label: string }> = [];
  for (const item of incoming) {
    const k = sig(item.s.date, item.s.kind, item.s.workout.name);
    if (existing.has(k) && !keep.has(k)) {
      keep.set(k, true); kept++;
      const p = existing.get(k)!;
      if (p.reason !== item.s.reason) reasons.push({ id: p.id, reason: item.s.reason });   // the same session, kept: its reason follows the plan
    }
    else if (allowed(key(item.s.date, item.s.kind))) toAdd.push(item);
  }
  const open = new Set((opts.restart ?? []).flatMap(changeKeys)), left: string[] = [];
  for (const [k, p] of existing) {
    if (keep.has(k)) continue;
    const w = findWorkout(data.mine, p.workoutId);
    if (w && !allowed(key(p.date, w.kind))) { kept++; if (open.has(key(p.date, w.kind)) || existingPlan?.restartLeft?.includes(p.id)) left.push(p.id); continue; }   // the rider's own edit, or a change they declined
    off.push(p);
  }
  const newWeeks: PlanWeekSummary[] = plan.weeks.map((w) => ({ start: w.start, phase: w.phase, label: w.label, tss: Math.round(w.tss), budget: w.targetTss, ...(w.eased ? { eased: w.eased } : {}), ...(w.noCheck ? { noCheck: true } : {}), ...(w.summary ? { summary: w.summary.replace(/^Week \d+: /, '') } : {}) }));
  const was = existingPlan && planIn(existingPlan, planScaleNow);
  const weeks = [...(was?.weeks ?? []).filter((w) => w.start < (newWeeks[0]?.start ?? '9999')), ...newWeeks];
  const active: ActivePlan = { id: planId, metrics, ...(plan.priority ? { builtFor: plan.priority, eventMinutes: Math.round(plan.demand.eventHours * 60) } : {}), ...(plan.after ? { easyAfter: true as const } : {}), name, goal, availability, masters, away: opts.away ?? existingPlan?.away, start: existingPlan?.start ?? planStart, goalDate: plan.goalDate, requiredCtl: plan.requiredCtl, projection: mergeProjection(was?.projection, plan.projection), appliedAt: new Date().toISOString(), lastCheck: from, weeks, ...(opts.restart ? { restarted: from } : existingPlan?.restarted ? { restarted: existingPlan.restarted } : {}), ...(left.length && !opts.saveFindings ? { restartLeft: left } : {}), ...(existingPlan?.restartKept && !opts.saveFindings && !opts.restart ? { restartKept: existingPlan.restartKept } : {}), qualityScores: (opts.saveFindings || opts.restart ? undefined : existingPlan?.qualityScores) ?? plan.qualityScores, ...(existingPlan && !opts.saveFindings ? (existingPlan.limiters ? { limiters: existingPlan.limiters } : {}) : { limiters: plan.limiters }),
    ...(opts.saveFindings ? { findings: await currentFindings(data) } : existingPlan?.findings ? { findings: existingPlan.findings } : {}) };
  const write = async () => {
    for (const r of reasons) await db.planned.update(r.id, { reason: r.reason });
    await noteLeaving(c, off);
    for (const p of off) await db.planned.delete(p.id);
    const rows: PlannedWorkout[] = [];
    for (const x of toAdd) rows.push({ id: newId(), date: x.s.date, workoutId: await storeSessionWorkout(x.s.workout), basis: profile.basis, status: 'planned' as const, note: x.label, planId, planName: name, reason: x.s.reason });
    await db.planned.bulkAdd(rows);
    await pruneOrphanWorkouts();
    await putPlan(active);
    await opts.also?.(active);
    return { added: toAdd.length, removed: off.length, kept };
  };
  return { c, write };
}

/** The rider's own saved workouts, offered to the planner alongside the Library; never the entries Part B created (B2.6 retires them). */
export const ownWorkouts = (all: Workout[]) => all.filter((w) => w.source === 'mine' && !isCreatedByPlan(w));
/** A workout Part B (23 Oct 2026) added to the Library for a plan, before B2 stopped plans creating workouts. */
const isCreatedByPlan = (w: Workout) => w.id.startsWith('lib-gen-');

/**
 * Batch 6, B4 and B2 (23 Oct 2026): sessions a plan put on the calendar before
 * plans were built from the Library are generated ("Long Endurance 3:00",
 * "Easy walk 30 min with a 22 lb pack"). Each is pointed at its nearest Library
 * workout, the one the plan now picks, so the calendar carries names from day
 * one and the first re-check finds nothing to change. Only sessions still to
 * come, made by a plan and not edited or moved by the rider; strength is
 * built by the plan and stays. A session already on the Garmin is re-pointed
 * only when the Library workout is still the same session by the re-check's
 * rule (so the watch's copy still matches); otherwise it stays, and the
 * re-check offers the change, which re-sends it when accepted. Runs at start-up
 * after the walk re-target (A6); idempotent.
 *
 * Done by the device, not by the rider (10 Dec 2026): each change is saved as one (see deviceMade), so a device that
 * opens late, before a change the rider made elsewhere has reached it, cannot take that change back. The workout it
 * points to has the same id on every device that does this, so two devices doing it agree.
 */
export async function nameRideSessions(): Promise<number> {
  const t = today();
  const planned = (await db.planned.toArray()).filter((p) => p.planId && !p.userEdited && !p.movedFrom && p.status !== 'completed' && p.date >= t);
  if (!planned.length) return 0;
  const workouts = await db.workouts.toArray();
  const byId = new Map(workouts.map((w) => [w.id, w]));
  const own = ownWorkouts(workouts);
  const equipment = (await getSetting<{ availability?: { equipment?: Equipment[] } } | null>('planRequest', null))?.availability?.equipment;
  let n = 0;
  const left = new Set<string>();
  for (const p of planned) {
    const w = byId.get(p.workoutId);
    if (!w || w.source !== 'generated' || w.kind === 'strength') continue;
    const lib = onScale(AS_BUILT, () => snap(w, { basis: p.basis, extra: own, equipment }));
    if (!lib) continue;
    if (w.kind !== 'ride' && sameSessionName(lib.name, w.name)) continue;                      // already the Library's session, as its own copy
    if (p.status === 'sent' && !onScale(AS_BUILT, () => sameWithin(w, lib))) continue;                     // the watch's copy would no longer match
    const workoutId = await storeSessionWorkout(lib, `gen-named-${p.id}`);
    await deviceMade('planned', [p.id], () => db.planned.update(p.id, { workoutId }));
    left.add(w.id);
    n++;
  }
  if (n) { await letGoQuietly(left); notify(); }
  return n;
}

/** The same, on a day still to do. */
const isOldUpperville = (p: PlannedWorkout, t: string): boolean => gaveOldUpperville(p) && p.date >= t && p.status !== 'completed' && !p.activityId;

/**
 * 23 Dec 2026: Upperville was missing its set, and was step for step the steady ride Clarke's Gap, so plans used it as
 * an easy long day. Corrected, it holds an hour of sweet spot. A calendar entry names its Library ride by id, so each
 * day still to come that a plan gave the old Upperville is pointed at Clarke's Gap: the same ride under its other name.
 * Nothing else about the entry changes, its copy on the Garmin included, which has the same steps. Entries the rider
 * chose, and done ones, are left alone.
 *
 * Looked for at every start, with no marker that could hide an entry arriving later from a backup or from a device on an
 * older version; an entry changes once. Done by the device, not by the rider (see deviceMade): it never outranks a
 * change made elsewhere, and two devices doing it write the same.
 */
export async function keepEasyDaysEasy(): Promise<number> {
  const t = today();
  let n = 0;
  for (const { id } of (await db.planned.where('workoutId').equals(UPPERVILLE).toArray()).filter((p) => isOldUpperville(p, t))) {
    await deviceMade('planned', [id], () => db.transaction('rw', db.planned, async () => {
      const now = await db.planned.get(id);
      if (now && isOldUpperville(now, t)) { await db.planned.update(id, { workoutId: CLARKES_GAP }); n++; }
    }));
  }
  if (n) notify();
  return n;
}

/** Still to do, today or later, and holding a Library ride that has been retired. */
const holdsRetired = (p: PlannedWorkout, t: string): boolean => idNow(p.workoutId) !== p.workoutId && p.date >= t && p.status !== 'completed' && !p.activityId;

/**
 * 24 Dec 2026: Fort Hunt became a ride of twenty minutes. Each entry still to come that holds the old one is pointed at
 * Reston, the same thirty minutes: the plan's and the rider's own alike, since both chose thirty easy minutes. Everything
 * else about the entry stays, its copy on the Garmin included. The new Fort Hunt has an id of its own, so one added since
 * is never touched. Looked for at every start and done by the device, as keepEasyDaysEasy is.
 */
export async function keepRetiredRides(): Promise<number> {
  const t = today();
  let n = 0;
  for (const { id } of (await db.planned.where('workoutId').anyOf(Object.keys(RETIRED_RIDES)).toArray()).filter((p) => holdsRetired(p, t))) {
    await deviceMade('planned', [id], () => db.transaction('rw', db.planned, async () => {
      const now = await db.planned.get(id);
      if (now && holdsRetired(now, t)) { await db.planned.update(id, { workoutId: idNow(now.workoutId) }); n++; }
    }));
  }
  if (n) notify();
  return n;
}

/**
 * Batch 6, B2.6: Part B briefly let a plan add a workout to the Library when
 * nothing there was close enough (ids "lib-gen-…"). B2 stopped that. Every
 * session still to come that uses one is pointed at its nearest Library
 * workout, and an entry no calendar entry uses any more is deleted. A done
 * session keeps what it was planned against (its record and verdict depend on
 * it), so an entry a done session uses is kept. Sent copies on the Garmin are
 * left alone. Idempotent. Done by the device, not by the rider (10 Dec 2026, see
 * nameRideSessions): never outranks a change the rider made elsewhere, and what
 * it lets go is let go on this device only.
 */
export async function retireCreatedWorkouts(): Promise<number> {
  const workouts = await db.workouts.toArray();
  const created = workouts.filter(isCreatedByPlan);
  if (!created.length) return 0;
  const own = ownWorkouts(workouts);
  const byId = new Map(created.map((w) => [w.id, w]));
  const planned = await db.planned.toArray();
  const equipment = (await getSetting<{ availability?: { equipment?: Equipment[] } } | null>('planRequest', null))?.availability?.equipment;
  let n = 0;
  for (const p of planned) {
    const w = byId.get(p.workoutId);
    if (!w || p.status === 'completed') continue;
    const lib = onScale(AS_BUILT, () => snap(w, { basis: p.basis, extra: own, equipment }));
    if (!lib) continue;
    const workoutId = await storeSessionWorkout(lib, `gen-retired-${p.id}`);
    await deviceMade('planned', [p.id], () => db.planned.update(p.id, { workoutId }));
    n++;
  }
  const used = new Set((await db.planned.toArray()).map((p) => p.workoutId));
  const unused = created.filter((w) => !used.has(w.id)).map((w) => w.id);
  if (unused.length) await deviceMade('workouts', unused, () => db.workouts.bulkDelete(unused));
  if (n || unused.length) notify();
  return n;
}

/**
 * Where a plan session's workout lives: a Library ride and the rider's own
 * workouts are used by id, never copied; a ready-made walk, run or mobility
 * routine is stored as its own copy (as when it is added by hand, so the entry
 * keeps what was chosen if the equipment changes); strength, and a ride with no
 * Library candidate at all (B2.3), are stored as generated. Nothing is ever
 * added to the Library (Batch 6, B2). `copyId`: the id the copy takes, for a
 * device's one-time job, so that every device doing the same job makes the same
 * copy (10 Dec 2026); otherwise a new one.
 */
export async function storeSessionWorkout(w: Workout, copyId?: string): Promise<string> {
  if (w.source === 'mine' || (w.source === 'library' && w.kind === 'ride')) return w.id;
  if (w.source === 'library' && copyId) { await deviceMade('workouts', [copyId], () => db.workouts.put({ ...w, id: copyId, source: 'generated', libraryId: w.libraryId ?? w.id })); return copyId; }
  if (w.source === 'library') { const id = `gen-${newId()}`; await db.workouts.put({ ...w, id, source: 'generated', libraryId: w.libraryId ?? w.id }); return id; }
  await db.workouts.put(w);
  return w.id;
}

/**
 * Send a calendar entry to the Garmin (through Intervals.icu). An entry already
 * sent has its old event deleted first, so "Send again" replaces the copy on
 * the Garmin with the current version instead of adding a second one.
 */
export async function sendPlanned(c: IntervalsCredentials, p: PlannedWorkout, w: Workout, profile?: HrProfile, choice?: Partial<SendChoice>): Promise<{ id: number; version?: 'road' | 'trainer'; sent: SendChoice }> {
  // What goes (10 Nov 2026 evening): chosen when sent. Without a choice, a sent entry goes again as the Garmin has it
  // (a re-send after new numbers); an unsent one with the rider's default targets and the plan's version for that day.
  const plans = await getPlans();
  const me = await riderProfile();
  const preferred = me?.basis ?? p.basis;
  // Step 6 (11 Nov 2026): "by breathing" goes only where the learned watts cover the ride; otherwise the usual way.
  const full = (profile && 'ftp' in profile && profile.ftp ? profile : me) as Profile | undefined;
  const table = await getSetting<BreathPowerTable>(BREATH_TABLE, {});
  const breathOk = canSendByBreath(w, full, table);
  const base = p.status === 'sent' ? onGarmin(p, w, plans) : sendDefault(p, w, preferred, plans, !!me?.preferBreath && breathOk);
  const two = hasTwoVersions(w);
  // A version the rider picked, not the one a send starts on, is where the next send for this kind of day starts.
  if (two && choice?.where && choice.where !== defaultWhere(p, w, plans)) { const r = remembering(p, plans, choice.where); setRemembered(r); await setSetting(REMEMBERED, r); }
  const asked = choice?.basis ?? base.basis;
  const sent: SendChoice = {
    basis: asked === 'breath' ? (breathOk ? 'breath' : basisFor(w, preferred)) : w.bases.includes(asked) ? asked : basisFor(w, asked),
    where: two ? (choice?.where ?? base.where ?? defaultWhere(p, w, plans)) : sendDefault(p, w, preferred, plans).where,
  };
  if (p.icuEventId) { try { await deleteEvent(c, p.icuEventId); } catch { /* already gone: harmless */ } }
  const byBreath = sent.basis === 'breath';
  const targets: Basis = byBreath ? 'power' : (sent.basis as Basis);
  // Every step carries its breathing target in its text for a rider with breathing zones (Step 6), whichever way it goes.
  const shaped = w.kind === 'ride' ? shapedForSend(w, sent.basis, full, table, sent.where).workout : w;
  const id = await sendWorkout(c, shaped, p.date, targets, profile ?? full, sent.where);
  // The one record kept: how it went. The entry's own setting follows it, so a ride from the Garmin is judged by its targets.
  await db.planned.update(p.id, { status: 'sent', icuEventId: id, sentOn: today(), basis: targets, sentBasis: targets, sentBreath: byBreath || undefined, where: sent.where, sentWhere: sent.where });
  return { id, version: sent.where ? (sent.where === 'outdoor' ? 'road' : 'trainer') : undefined, sent };
}

/**
 * Batch 6, A6 and A7 (23 Oct 2026): walks the plan put on the calendar in the
 * old "zone 2" band become easy walks, and runs still written as shares of max
 * heart rate get foot-table bands. Runs at every start-up, after the merge with
 * the other devices; it is idempotent (a converted session never qualifies
 * again), so a device that has already received another device's conversion
 * does nothing, and no version marker can hide a session that still needs it.
 *
 * Only sessions still to come: a workout any done session uses is history and
 * is left alone. A walk the rider added or edited is theirs and is left alone.
 * A converted session already on the Garmin is sent again, replacing the old
 * copy; without Intervals.icu credentials on this device such a session waits
 * for a device that has them. If the re-send fails, the session goes back to
 * unsent so the Calendar's "Send N to Garmin" picks it up.
 *
 * The conversion is done by the device, not by the rider (10 Dec 2026): it is saved as one (see deviceMade), so it
 * never outranks a change the rider made to the walk or run elsewhere. A re-send is an action taken in Intervals.icu
 * (the old copy deleted there, a new one made), which every device must learn of: it is saved as a change made now.
 */
export async function retargetFootSessions(c: IntervalsCredentials | null): Promise<{ walks: number; runs: number; resent: number; failed: number }> {
  const out = { walks: 0, runs: 0, resent: 0, failed: 0 };
  const profile = await riderProfile();
  const planned = await db.planned.toArray();
  const t = today();
  const usedByDone = new Set(planned.filter((p) => p.status === 'completed').map((p) => p.workoutId));
  const workouts = new Map((await db.workouts.toArray()).map((w) => [w.id, w]));
  const byWorkout = new Map<string, PlannedWorkout[]>();
  for (const p of planned) if (p.status !== 'completed' && p.date >= t) byWorkout.set(p.workoutId, [...(byWorkout.get(p.workoutId) ?? []), p]);
  const toResend: Array<{ p: PlannedWorkout; w: Workout }> = [];
  for (const [id, entries] of byWorkout) {
    const w = workouts.get(id);
    if (!w || usedByDone.has(id)) continue;
    if (w.kind === 'walk' && !entries.every((p) => p.planId && !p.userEdited)) continue;
    // A session on the Garmin is only converted where it can be sent again.
    if (!c && entries.some((p) => p.status === 'sent' && p.icuEventId)) continue;
    const next = retargetWorkout(w, profile ?? undefined);
    if (!next) continue;
    await deviceMade('workouts', [next.id], () => db.workouts.put(next));
    if (w.kind === 'walk') out.walks += entries.length; else out.runs += entries.length;
    for (const p of entries) if (p.status === 'sent' && p.icuEventId) toResend.push({ p, w: next });
  }
  if (c) for (const { p, w } of toResend) {
    try { await sendPlanned(c, p, w, profile ?? undefined); out.resent++; }
    catch {
      try { await deleteEvent(c, p.icuEventId!); } catch { /* already gone */ }
      await db.planned.update(p.id, { status: 'planned', icuEventId: undefined });
      out.failed++;
    }
  }
  if (out.walks || out.runs) {
    await setSetting('retargetLog', { at: new Date().toISOString(), ...out });
    notify();
  }
  return out;
}

/**
 * Replace what is planned on a date with another workout of any kind. The old
 * entry's slot, date and plan membership are kept; if it was already on the
 * Garmin the old event is removed and the new one waits to be sent.
 */
export async function replacePlanned(p: PlannedWorkout, w: Workout, basis: Basis, o: { /** The rider is offered Undo: the workout replaced is kept until that has passed (undoWindowPassed). */ undoable?: boolean } = {}): Promise<'replaced' | 'already'> {
  const c = await credentials();
  const out = await inOneStep(async () => { const r = await swapWorkout(c, p, w, basis); if (r === 'replaced' && !o.undoable) await pruneOrphanWorkouts(); return r; });
  if (out === 'replaced') await changed(c);
  return out;
}
/** The writes of a replacement, for a step that makes other changes too. */
export async function swapWorkout(c: IntervalsCredentials | null, p: PlannedWorkout, w: Workout, basis: Basis): Promise<'replaced' | 'already'> {
  // Replacing with a workout that is already another entry on that day would make a duplicate (Batch 10 B).
  if (await alreadyOnDay(w, p.date, p.id)) return 'already';
  await noteLeaving(c, [p]);
  let workoutId = w.id;
  if (w.source === 'library' && w.kind !== 'ride') { workoutId = `gen-${newId()}`; await db.workouts.put({ ...w, id: workoutId, source: 'generated', libraryId: w.libraryId ?? w.id }); }
  await db.planned.put({ ...p, workoutId, basis: w.bases.includes(basis) ? basis : w.bases[0], status: 'planned', icuEventId: undefined, activityId: undefined, userEdited: p.planId ? true : p.userEdited, replacedAt: new Date().toISOString(),
    // What a coach said of the session before is not about this one. A plan's own sentence is told apart as it is shown (engine/rideReason).
    ...(p.reason && !isPlansOwn(p.reason) ? { reason: chosenReason(w.kind) } : {}) });
  return 'replaced';
}

/**
 * A move or a replacement taken back (24 Dec 2026): the entry is as it was, and the change back is the newer one, so the
 * rider's other devices take it too. A session that had been sent came off the other service when it moved: its move can
 * be taken back too, and it then waits to be sent again, as the message about the move says. A replacement of one is not
 * offered Undo. Nothing is done when the entry has changed again since.
 */
export const undoable = (before: PlannedWorkout, changed: 'moved' | 'replaced'): boolean => before.status !== 'completed' && (changed === 'moved' || (!before.icuEventId && before.status !== 'sent'));
export async function putBack(before: PlannedWorkout, changed: 'moved' | 'replaced'): Promise<boolean> {
  const done = await inOneStep(() => putBackIn(before, changed));
  if (done) notify();
  return done;
}
async function putBackIn(before: PlannedWorkout, changed: 'moved' | 'replaced'): Promise<boolean> {
  const now = await db.planned.get(before.id);
  if (!now || now.status === 'completed' || now.icuEventId || (changed === 'moved' ? now.workoutId !== before.workoutId : now.date !== before.date)) return false;
  const { updatedAt: _stamp, icuEventId: _event, ...was } = before as PlannedWorkout & { updatedAt?: string };
  await db.planned.put({ ...was, status: was.status === 'sent' ? 'planned' : was.status, [changed === 'moved' ? 'movedAt' : 'replacedAt']: new Date().toISOString() });
  await pruneOrphanWorkouts();
  return true;
}

/**
 * Take a session off the calendar, after the rider confirms. Anything sent to
 * Intervals.icu (and so the Garmin) comes off there too; a completed session's
 * recording stays, only the calendar entry goes. Returns false if the rider
 * said no.
 */
/**
 * Delete one of the rider's own workouts: it comes off every calendar day it is
 * on, and each of those that was sent to the Garmin comes off Intervals.icu
 * too. Done sessions keep their recording; only the calendar entry goes. Asks first.
 */
export async function deleteWorkoutEverywhere(w: Pick<Workout, 'id' | 'name'>): Promise<boolean> {
  const entries = await db.planned.where('workoutId').equals(w.id).toArray();
  const sent = entries.filter((p) => p.icuEventId && p.status !== 'completed');
  const where = entries.length ? ` It comes off ${entries.length === 1 ? 'the calendar day it is on' : `the ${entries.length} calendar days it is on`}${sent.length ? `, and off Intervals.icu and your devices for the ${sent.length === 1 ? 'one' : sent.length} not yet done` : ''}.` : '';
  if (!await ask(`Delete ${w.name}?${where}`, { ok: 'Delete' })) return false;
  const c = sent.length ? await credentials() : null;
  await inOneStep(async () => {
    await noteLeaving(c, sent);
    await db.planned.bulkDelete(entries.map((p) => p.id));
    await db.workouts.delete(w.id);
  });
  await changed(c);
  return true;
}

export async function removePlanned(id: string, mine: Workout[]): Promise<boolean> {
  const p = await db.planned.get(id);
  if (!p) return false;
  const w = findWorkout(mine, p.workoutId);
  const what = `${w?.name ?? 'this session'} from ${fmtDate(p.date)}`;
  const also = p.status === 'completed' ? ' The recording stays in your activities; only the calendar entry goes.' : p.icuEventId ? ' It will also be removed from Intervals.icu and your devices.' : '';
  if (!await ask(`Remove ${what}?${also}`, { ok: 'Remove' })) return false;
  const c = p.icuEventId && p.status !== 'completed' ? await credentials() : null;
  await inOneStep(async () => { await noteLeaving(c, [p]); await db.planned.delete(id); });
  // The workout a plan made for it is kept for as long as Undo is offered (undoRemoval).
  setTimeout(() => void pruneOrphanWorkouts().catch(() => undefined), 6000);
  await changed(c);
  return true;
}

/**
 * A removal taken back (25 Dec 2026): the entry is as it was. Its deletion may already have reached the rider's other
 * devices, where a deleted entry stays deleted, so it is marked as put back after that, as a restore from a backup
 * marks what it brings back. One that had been sent waits to be sent again. Nothing is done when the entry is there.
 */
export async function undoRemoval(before: PlannedWorkout, w?: Workout): Promise<boolean> {
  const done = await inOneStep(() => undoRemovalIn(before, w));
  if (done) notify();
  return done;
}
async function undoRemovalIn(before: PlannedWorkout, w?: Workout): Promise<boolean> {
  if (await db.planned.get(before.id)) return false;
  // A workout made for it that something else has let go meanwhile comes back with it.
  if (w?.source === 'generated' && !await db.workouts.get(w.id)) { await db.workouts.put({ ...w, restoredAt: new Date().toISOString() } as Workout); await db.tombstones.delete(`workouts:${w.id}`); }
  const { updatedAt: _stamp, ...was } = before as PlannedWorkout & { updatedAt?: string };
  const offService = !!was.icuEventId && was.status !== 'completed';
  await db.planned.put({ ...was, ...(offService ? { status: 'planned', icuEventId: undefined } : {}), restoredAt: new Date().toISOString() } as PlannedWorkout);
  await db.tombstones.delete(`planned:${before.id}`);
  return true;
}

/**
 * Move a planned session to another date. A session already on the Garmin
 * comes off it and waits to be sent again; a missed one moved to today or
 * later is to do again.
 */
export async function movePlanned(p: PlannedWorkout, date: string): Promise<void> {
  if (date === p.date) return;
  const c = await credentials();
  await inOneStep(() => putOnDay(c, p, date));
  await changed(c);
}
/** The writes of a move, for a step that makes other changes too. */
export async function putOnDay(c: IntervalsCredentials | null, p: PlannedWorkout, date: string): Promise<void> {
  await noteLeaving(c, [p]);
  const status = p.status === 'sent' || (p.status === 'missed' && date >= today()) ? 'planned' : p.status;
  await db.planned.put({ ...p, date, status, icuEventId: undefined, userEdited: p.planId ? true : p.userEdited, movedFrom: p.movedFrom ?? p.date, movedAt: new Date().toISOString() });
}

/**
 * Did a plan put this on the calendar? Entries from before plans had ids (18 Oct 2026) carry none, but every one has the
 * plan's name for its week as its note ("Base 1") and points at a generated session. The workout alone is not enough
 * (23 Dec 2026): a strength, mobility, walk or run session the rider adds from the Library is also kept as a generated
 * copy, and placing a first plan took it off the calendar. Nothing added by hand has a note.
 */
export function isPlanSession(p: Pick<PlannedWorkout, 'planId' | 'workoutId' | 'note'>, data: AppData): boolean {
  if (p.planId) return true;
  return !!p.note && findWorkout(data.mine, p.workoutId)?.source === 'generated';
}

/** Re-run the planner from today and explain the differences. */
export async function replan(data: AppData): Promise<Replan | null> {
  const active = await getActivePlan();
  if (!active) return null;
  if (active.goal.kind === 'event' && active.goal.date <= today()) return null;
  // On the plan's own scale, whichever family leads, so the change of metrics moves nothing. A plan on a scale this
  // version does not know, or on Effective figures this device has not finished working out, is left alone.
  const known = planFamily(active), scale = ownScale(active);
  if (!known || (known === 'effective' && !(await effectiveReady()))) return null;
  const layout = await planLayout(data, active);
  const workouts = calendarWorkouts(data), leftOver = new Set(active.restartLeft ?? []);
  // The planner is not told of sessions whose change after a long break is still open: it would hold to them.
  const seen: AppData = leftOver.size ? { ...data, planned: data.planned.filter((p) => !leftOver.has(p.id)) } : data;
  // Batch 6, C3: the quality sessions already on the calendar, by plan week, and the scores they were chosen with.
  // A plan made before the scores were kept gets them now, from today's data, so from here on it holds steady.
  const byWeek: Record<string, SessionType[]> = {};
  for (const p of seen.planned) {
    if (p.planId !== active.id || p.status === 'completed' || p.date < today()) continue;
    const w = workouts.get(p.workoutId);
    if (!w || w.kind !== 'ride' || !QUALITY_FAMILIES.has(w.family)) continue;
    const wk = layout.find((l) => p.date >= l.start && p.date < addDays(l.start, 7))?.start;
    if (wk) (byWeek[wk] ??= []).push(w.family as SessionType);
  }
  let scores = active.qualityScores;
  if (!scores) {
    scores = (await buildPlan(data, builtGoal(active), active.availability, active.masters, active.start, active.goalDate, active.away, layout, undefined, false, scale, heldBackOf(active))).qualityScores;
    const next: ActivePlan = { ...active, qualityScores: scores };
    await deviceMade('plans', [active.id], () => putPlan(next));
  }
  // The steady re-check (30 Oct 2026): while fitness is on the plan's line (within 3 points), each week keeps the
  // budget the plan set; off the line, the climb is worked out again from today's fitness, as before.
  const [fitNow, fitPlanned, onLine] = onScale(scale, () => {
    const now = fitnessOn(fitnessFromRides(data.rides), today())?.ctl ?? 0, planned = plannedFitness(data, active, today());
    return [now, planned, planned == null || Math.abs(now - planned) <= fixedNumbers().fitness.offLine] as const;
  });
  // After a long break the weeks ahead are built as a new plan's are, from today's fitness; the rider is asked (26 Dec 2026).
  const restart = !onLine && longFrom(active.restartDeclined) && onScale(scale, () => longBreak({ now: fitNow, planned: fitPlanned, then: fitnessWhenDrawn(data, active) }));
  const plan = restart
    ? await buildPlan(data, builtGoal(active), active.availability, active.masters, today(), active.goalDate, active.away, undefined, undefined, false, scale, heldBackOf(active))
    : await buildPlan(seen, builtGoal(active), active.availability, active.masters, checkedFrom(active), active.goalDate, active.away, layout, { scores, byWeek }, onLine, scale, heldBackOf(active), active.easyAfter);
  if (restart && !active.easyAfter) delete plan.after;
  const mine = data.planned.filter((p) => !p.planId || p.planId === active.id);   // this plan's sessions and hand-added ones; other plans are left alone
  const review = onScale(scale, () => reviewLastWeek(mine, workouts, data.rides));
  const rejected = await rejectedSigs();
  const wished = new Set(active.restartKept && active.restarted && today() < addDays(active.restarted, NEAR_DAYS) ? active.restartKept : []);
  // From today: days already gone are history (done or missed), the days left respond to them.
  const all = onScale(scale, () => diffPlan(mine, workouts, plan, today(), { offLine: onLine || fitPlanned == null ? undefined : fitNow < fitPlanned ? -1 : 1 })).filter((c) => c.date <= active.goalDate && !rejected.has(changeSig(c)) && !changeKeys(c).some((x) => wished.has(x)));
  // Batch 6, C2: the next two weeks' changes, and later ones only with a cause; the rest wait their turn.
  const { now: changes, later } = restart ? { now: all, later: [] as Change[] } : onScale(scale, () => splitByHorizon(all, review, fitNow, fitPlanned, today()));
  // What the rider and the coach read is in the family that leads: the same gap, restated.
  const k = planScale(active);
  const fitnessNow = k === 1 ? fitNow : fitnessOn(fitnessFromRides(data.rides), today())?.ctl ?? 0;
  const fitnessPlanned = fitPlanned == null ? undefined : k === 1 ? fitPlanned : fitnessNow - (fitNow - fitPlanned) * k;
  // What the rider reads as last week is the week Activities, the Calendar and Insights call last week: the calendar's (24
  // Dec 2026). What makes the re-check show later changes stays the seven days up to today, which hold this week's misses too.
  const thisWeek = weekStart(today()), from = addDays(thisWeek, -7), inPlan = data.planned.some((p) => p.planId && p.date >= from && p.date < thisWeek);
  const shownReview = reviewLastWeek(mine.filter((p) => !isExtra(p, inPlan)), workouts, data.rides, thisWeek, from);
  const last = fitnessOn(fitnessFromRides(data.rides), today());
  const line = last ? projectFitness(last, data.planned, data.mine, active.goalDate, data.profile) : [], taper = judgedOn(builtGoal(active), layout);
  const projected = (line.find((f) => f.date === taper) ?? line[line.length - 1])?.ctl;
  // Said of the changes really shown, whichever they are (24 Dec 2026).
  const secondsOf = (w: Workout) => workoutStats(w.blocks).seconds;
  const ridesAhead = mine.filter((p) => p.date >= today() && p.status !== 'completed').map((p) => ({ date: p.date, w: workouts.get(p.workoutId) })).filter((x): x is { date: string; w: Workout } => x.w?.kind === 'ride');
  const explain = (shown: Change[]): string[] => {
    const slots = new Set(shown.filter((c) => c.kind === 'ride').flatMap(changeKeys));
    const after = [...ridesAhead.filter((x) => !slots.has(`${x.date}|ride`)).map((x) => secondsOf(x.w)), ...plan.weeks.flatMap((w) => w.sessions).filter((s) => s.kind === 'ride' && slots.has(`${s.date}|ride`)).map((s) => secondsOf(s.workout))];
    return withNumbers(scale.numbers ?? 1, () => summarize({ review: shownReview, changes: shown, fitnessNow, fitnessPlanned, projected, required: active.requiredCtl * k, tapers: !taper ? false : layout.some((w) => w.phase === 'taper') ? true : 'days', fix: plan.fix, scale: k,
      longest: [Math.max(0, ...ridesAhead.map((x) => secondsOf(x.w))), Math.max(0, ...after)] }));
  };
  if (restart) {
    const slotsOf = (cs: Change[]) => new Set(cs.filter((c) => c.before).flatMap(changeKeys));
    const ahead = mine.filter((p) => p.date >= today() && p.date <= active.goalDate && p.status !== 'completed').map((p) => ({ p, w: workouts.get(p.workoutId) })), isOwn = (p: PlannedWorkout) => !p.planId || !!p.userEdited || !!p.movedFrom;
    const hard = ahead.filter((x) => x.w?.kind === 'ride' && QUALITY_FAMILIES.has(x.w.family) && !isOwn(x.p)), own = ahead.filter((x) => isOwn(x.p)).length;
    const easy = (ws: Array<{ start: string; phase: PlanPhase }>) => ws.filter((w) => addDays(w.start, 7) > today() && w.phase === 'recovery').map((w) => w.start).join(), recoveryMoves = easy(layout) !== easy(plan.weeks);
    const said = (shown: Change[]): string[] => { const off = slotsOf(shown), go = hard.filter((x) => off.has(`${x.p.date}|ride`)).length; const [first, ...more] = explain(shown); return [first, ...restartWords({ hardGo: go, hardStay: hard.length - go, own, recoveryMoves }), ...more]; };
    return { review: shownReview, plan, changes, later, restart: true, summary: said(changes), explain: said, recent: await recentLines(data, active, mine, workouts), fitnessNow, fitnessPlanned, scale: k, projected };
  }
  return { review: shownReview, plan, changes, later, summary: explain(changes), explain, recent: await recentLines(data, active, mine, workouts), fitnessNow, fitnessPlanned, scale: k, projected };
}

/** Whether the rider has not lately turned down building the weeks again after a break. */
const longFrom = (declined?: string): boolean => !declined || today() >= addDays(declined, NEAR_DAYS);
/** The rider's fitness on the day the plan's line was drawn: when it was placed, or a change to it last accepted. */
function fitnessWhenDrawn(data: AppData, active: ActivePlan): number | undefined {
  const day = active.appliedAt ? isoDate(new Date(active.appliedAt)) : active.projection?.[0]?.date;
  return day ? fitnessOn(fitnessFromRides(data.rides, day), day)?.ctl ?? 0 : undefined;
}

/** Yesterday against its plan, and a test missed in the last two weeks whose number still needs it. */
async function recentLines(data: AppData, active: ActivePlan, mine: PlannedWorkout[], workouts: Map<string, Workout>): Promise<DayLine[]> {
  const t = today(), y = addDays(t, -1), out = active.start <= y ? reviewDay(mine, workouts, data.rides, y) : [];
  const test = missedTest(mine, workouts, t);
  if (test && test.planned.date >= active.start) {
    const a = assess({ today: t, profile: data.profile as Profile, rides: data.rides, wellness: data.wellness, planned: data.planned, ...(await readBests()) });
    if (a.ftpStatus.value !== 'fresh' || a.ftpStatus.confidence === 'none' || !knownLthr(data.profile as Profile)) {
      const line: DayLine = { date: test.planned.date, text: missedTestWords(test), notable: true, plannedId: test.planned.id };
      return [line, ...out.filter((x) => x.plannedId !== test.planned.id)];
    }
  }
  return out;
}

/**
 * Cancel the plan in force: everything it put on the calendar from today on
 * that has not been done comes off, including from Intervals.icu and the Garmin.
 * Completed sessions stay as history.
 */
export async function cancelPlan(data: AppData, planId?: string): Promise<{ removed: number; undo: () => Promise<boolean> }> {
  const from = today();
  const plans = await getPlans();
  const target = planId ? plans.find((p) => p.id === planId) : await getActivePlan();
  const future = data.planned.filter((p) => p.date >= from && p.status !== 'completed' && (target ? p.planId === target.id : isPlanSession(p, data)));
  const c = await credentials();
  const stored = target && await db.plans.get(target.id), sessions = (await db.planned.bulkGet(future.map((p) => p.id))).filter((p): p is PlannedWorkout => !!p);
  const copies = (await db.workouts.bulkGet([...new Set(sessions.map((p) => p.workoutId))])).filter((w): w is Workout => !!w);
  await inOneStep(async () => {
    await noteLeaving(c, future);
    for (const p of future) await db.planned.delete(p.id);
    if (target) await deletePlan(target.id);
    await pruneOrphanWorkouts();
  });
  await changed(c);
  /**
   * The plan and its sessions as they were (24 Dec 2026), marked as restored, so that the rider's other devices take them
   * back too. One that had been sent waits to be sent again. Refused when another plan has taken those days since.
   */
  const undo = async (): Promise<boolean> => {
    if (stored && overlapping(await getPlans(), stored.start, lastDayOf(stored), stored.id)) return false;
    const restoredAt = new Date().toISOString(), back = <T extends object>(r: T): T => { const { updatedAt: _u, ...rest } = r as T & { updatedAt?: string }; return { ...rest, restoredAt } as unknown as T; };
    await inOneStep(async () => {
      const gone = await db.workouts.bulkGet(copies.map((w) => w.id));
      for (const w of copies.filter((_, i) => !gone[i])) await db.workouts.put(back(w));
      if (stored) await db.plans.put(back(stored));
      for (const p of sessions) { const { icuEventId: _e, ...rest } = p; await db.planned.put(back({ ...rest, status: p.status === 'sent' ? 'planned' : p.status } as PlannedWorkout)); }
      await db.tombstones.bulkDelete([...(stored ? [`plans:${stored.id}`] : []), ...sessions.map((p) => `planned:${p.id}`), ...copies.map((w) => `workouts:${w.id}`)]);
    });
    notify();
    return true;
  };
  return { removed: future.length, undo };
}

/** The workout behind every session on the calendar, a Library ride's as well as the rider's own and the plan's copies. */
function calendarWorkouts(data: AppData): Map<string, Workout> {
  const out = new Map(data.mine.map((w) => [w.id, w]));
  for (const p of data.planned) { const w = findWorkout(data.mine, p.workoutId); if (w) out.set(w.id, w); }
  return out;
}

export interface PlanEdit { goal: Goal; availability: Availability; masters: boolean; away: AwayRange[]; startDate: string; endDate: string }
/**
 * A plan built again with the rider's edits, and what that changes on the calendar (24 Dec 2026).
 *
 * Every session to come is looked up, Library rides too: until then the Library's rides were not found, so the list held
 * only additions, and the rides on a day now set to rest stayed. While the goal, its dates and the recovery rhythm are as
 * they were, the weeks keep their phases, so a recovery week under way stays one. The plan is then checked again on paper,
 * as tomorrow's re-check will check it, until that check finds nothing to change: what is placed is what it would keep.
 */
export async function rebuildPlan(data: AppData, plan: ActivePlan, e: PlanEdit): Promise<{ built: Plan; changes: Change[]; stay: PlannedWorkout[] }> {
  const t = today(), upcoming = plan.start > t, scale = rebuildScale(plan), workouts = calendarWorkouts(data), goal = e.goal;
  const start = upcoming ? e.startDate : checkedFrom(plan), end = goal.kind === 'event' ? undefined : e.endDate;
  const sameWeeks = !upcoming && JSON.stringify(goal) === JSON.stringify(plan.goal) && (goal.kind !== 'event' || priorityOf(goal) === priorityOf(builtGoal(plan))) && e.masters === plan.masters && (goal.kind === 'event' || e.endDate === plan.goalDate);
  const shape = sameWeeks ? (await planLayout(data, plan)).map((w) => ({ start: w.start, phase: w.phase })) : undefined;
  let built = await buildPlan(data, goal, e.availability, e.masters, start, end, e.away, shape, undefined, false, scale, undefined, true);
  const mine = data.planned.filter((p) => !p.planId || p.planId === plan.id), ownToCome = (p: PlannedWorkout) => p.planId === plan.id && p.date >= t && p.status !== 'completed';
  // A session added by hand is never taken off by an edit, and it does not keep the plan's own session on its day either.
  const slotOf = (p: PlannedWorkout) => `${p.date}|${workouts.get(p.workoutId)?.kind}`, ownSlots = new Set(mine.filter((p) => p.planId).map(slotOf));
  const changesOf = (to: Plan) => onScale(scale, () => diffPlan(mine.filter((p) => p.planId || !ownSlots.has(slotOf(p))), workouts, to, t, { includeEdited: true })).filter((c) => !(c.userAdded && c.note === 'removed'));
  let changes = changesOf(built);
  for (let pass = 0; pass < 6 && !upcoming; pass++) {
    // The calendar as it will be: what changes is the new plan's, and all else is what is there now.
    const slots = new Set(changes.filter((c) => !c.userEdited).flatMap(changeKeys)), copies: Workout[] = [];
    const placed = [...built.weeks.flatMap((w) => w.sessions), ...(built.after ?? [])].filter((s) => s.date >= t && slots.has(`${s.date}|${s.kind}`)).map((s, i): PlannedWorkout => {
      const w = s.workout.kind === 'ride' ? s.workout : { ...s.workout, id: `paper-${pass}-${i}`, source: 'generated' as const, libraryId: s.workout.libraryId ?? s.workout.id };
      if (w !== s.workout) copies.push(w);
      return { id: `paper-${pass}-${i}`, date: s.date, workoutId: w.id, basis: (data.profile as Profile).basis, status: 'planned', planId: plan.id, reason: s.reason };
    });
    const paper: AppData = { ...data, planned: [...data.planned.filter((p) => !ownToCome(p) || !slots.has(slotOf(p))), ...placed], mine: [...data.mine, ...copies] }, first = built.weeks[0]?.start ?? '9999';
    const layout = [...(plan.weeks ?? []).filter((w) => w.start < first && (!plan.restarted || w.start >= weekStart(plan.restarted))).map((w) => ({ start: w.start, phase: w.phase, budget: w.budget, eased: w.eased, noCheck: w.noCheck })), ...built.weeks.map((w) => ({ start: w.start, phase: w.phase, budget: w.targetTss, eased: w.eased, noCheck: w.noCheck }))];
    const byWeek: Record<string, SessionType[]> = {}, onPaper = calendarWorkouts(paper);
    for (const p of paper.planned.filter(ownToCome)) { const w = onPaper.get(p.workoutId), wk = layout.find((l) => p.date >= l.start && p.date < addDays(l.start, 7))?.start; if (wk && w?.kind === 'ride' && QUALITY_FAMILIES.has(w.family)) (byWeek[wk] ??= []).push(w.family as SessionType); }
    const again = await buildPlan(paper, goal, e.availability, e.masters, start, built.goalDate, e.away, layout, { scores: built.qualityScores, byWeek }, true, scale, built.limiters, true);
    if (!onScale(scale, () => diffPlan(paper.planned.filter((p) => !p.planId || p.planId === plan.id), onPaper, again, t)).length) break;
    built = again; changes = changesOf(built);
  }
  const rest = (d: string) => { const k = new Date(d + 'T00:00:00').getDay(); return !(e.availability.hours[k] > 0) || (e.availability.pins ?? []).some((p) => p.dow === k && p.kind === 'rest'); };
  return { built, changes, stay: mine.filter((p) => p.date >= t && p.date <= addDays(built.goalDate, built.after ? B_EASY_AFTER : 0) && p.status !== 'completed' && (p.userEdited || !p.planId) && rest(p.date)).sort((a, b) => a.date.localeCompare(b.date)) };
}

/** What the rider is told of the sessions of their own that an edit leaves on days now set to rest. */
export function stayWords(stay: PlannedWorkout[]): string {
  if (!stay.length) return '';
  const days = stay.slice(0, 3).map((p) => fmtDate(p.date, { weekday: 'long', month: 'long', day: 'numeric' })), n = stay.length;
  return `${n === 1 ? 'One session that you added or changed yourself stays' : `${n} sessions that you added or changed yourself stay`} on ${n === 1 ? 'a day' : 'days'} now set to rest: ${days.join('; ')}${n > 3 ? `; and ${n - 3} more` : ''}. Remove ${n === 1 ? 'it' : 'them'} from the Calendar if you do not want ${n === 1 ? 'it' : 'them'}.`;
}

/**
 * Generated workouts (from a plan or a ready-made session) that nothing on the
 * calendar points at any more are just clutter in storage; drop them. Hand-built
 * and library workouts are never touched.
 */
export async function pruneOrphanWorkouts(): Promise<number> {
  const used = new Set((await db.planned.toArray()).map((p) => p.workoutId));
  const orphans = (await db.workouts.where('source').equals('generated').toArray()).filter((w) => !used.has(w.id));
  if (orphans.length) await db.workouts.bulkDelete(orphans.map((w) => w.id));
  return orphans.length;
}

/**
 * The workouts a device's one-time job stopped using, let go on this device only (10 Dec 2026): those a plan made
 * that no calendar entry here uses any more. No marker goes to the other devices, since a session there may still use
 * one (the rider changed it there, and the change wins over the job's): a device deletes what it alone has finished with.
 */
async function letGoQuietly(ids: Set<string>): Promise<void> {
  if (!ids.size) return;
  const used = new Set((await db.planned.toArray()).map((p) => p.workoutId));
  const gone = (await db.workouts.bulkGet([...ids])).filter((w): w is Workout => !!w && w.source === 'generated' && !used.has(w.id)).map((w) => w.id);
  if (gone.length) await deviceMade('workouts', gone, () => db.workouts.bulkDelete(gone));
}

export async function markChecked(): Promise<void> {
  const a = await getActivePlan();
  if (!a) return;
  // Bookkeeping, not an edit: it must not make this device's copy of the plan look newer than a
  // change (or a deletion) made on another device.
  await untracked(() => db.plans.put({ ...a, lastCheck: today() }));
}


/**
 * Before 1 Nov 2026 the coach's verdicts on the plan's changes were kept here (local to one device).
 * The coach's judgment (`coachJudgment`, judgeService) replaces them; the key stays only so the old
 * setting is never sent between devices.
 */
export const RECHECK_KEY = 'coachRecheck';

export interface Recommended {
  changes: Change[];
  /** The coach's sentence on each recommended change, by its signature. Empty when the list is the app's own. */
  reasons: Map<string, string>;
  status: 'ready' | 'waiting';
  /** True when the coach chose the list. */
  byCoach: boolean;
  reason?: string;
  /** The app's own view of today, when it calls for less than the plan (24 Dec 2026): the readiness line says the same. */
  stance?: import('../coach/judge').Stance;
  /** The coach's changes behind the rows, by signature: accepting one makes it on the calendar (judgeService.applyJudged). */
  judged?: Map<string, import('../coach/judge').ResolvedChange>;
}

/** The app's own list, when the coach is off or did not answer in time: same heading, no coach in it. */
export const ownRecommendation = (check: Replan | null): Recommended => ({ changes: check?.changes ?? [], reasons: new Map(), status: 'ready', byCoach: false });

/** How long a list waits for the coach before showing the app's own. */
export const COACH_WAIT_MS = 10_000;

/** A promise, or null after `ms`: the coach's answer, or nothing if it takes too long. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

const EVENT_WORDS: Record<string, string> = { century: 'a century', 'gran-fondo': 'a gran fondo', climbing: 'a climbing event', 'time-trial': 'a time trial', 'group-ride': 'a group ride', 'multi-day': 'a multi-day event', other: 'an event' };

/** The plan's goal in words, for the coach. */
export function goalWords(goal: Goal, builtFor?: Priority, easyAfter = false): string {
  switch (goal.kind) {
    case 'event': return `${goal.name || 'an event'} on ${goal.date} (${EVENT_WORDS[goal.eventType] ?? 'an event'}${goal.distanceKm ? `, ${Math.round(goal.distanceKm)} km` : ''}; ${priorityForCoach(goal, builtFor, easyAfter)})`;
    case 'ftp': return goal.targetWatts > 0 ? `raise FTP to ${goal.targetWatts} W in ${goal.weeks} weeks` : `raise FTP in ${goal.weeks} weeks`;
    case 'vo2max': return `raise VO2max over ${goal.weeks} weeks`;
    case 'endurance': return `ride ${goal.targetHours} h comfortably within ${goal.weeks} weeks`;
    case 'weight': return `lose weight${goal.targetKg ? ` to ${goal.targetKg} kg` : ''} over ${goal.weeks} weeks`;
    default: return `general fitness over ${goal.weeks} weeks`;
  }
}

/** The plan in the coach's head: its name, goal, this week's phase and the days left. */
export function coachPlan(active: ActivePlan | null, date: string): CoachPlan | undefined {
  if (!active || date > active.goalDate) return undefined;
  const weeks = [...(active.weeks ?? [])].sort((a, b) => a.start.localeCompare(b.start));
  const week = weeks.filter((w) => w.start <= date).pop();
  const days = Math.round((new Date(active.goalDate + 'T00:00:00').getTime() - new Date(date + 'T00:00:00').getTime()) / 86_400_000);
  return {
    name: active.name, goal: goalWords(active.goal, active.builtFor, active.easyAfter),
    phase: week?.label, recoveryWeek: week?.phase === 'recovery',
    daysToGo: Math.max(0, days), eventName: active.goal.kind === 'event' ? active.goal.name || undefined : undefined,
  };
}

/** Tomorrow's sessions, one line each: what they are, not whether they are done. */
export function tomorrowLines(data: AppData, date: string): string[] {
  const next = addDays(date, 1);
  return plannedOn(data.planned, next).map((p) => { const w = findWorkout(data.mine, p.workoutId); return w ? describeSession({ planned: p, workout: w }, false, data.profile ?? undefined).replace(/\.$/, '') : undefined; }).filter((x): x is string => !!x);
}

/** Total training load of each of the last four weeks, oldest first (this week so far last). */
export function recentWeeks(data: AppData, date: string): number[] {
  return weeklyLoad(data.rides, addDays(weekStart(date), -21), date, (d) => weekStart(d)).slice(-4).map((w) => w.total);
}

/** A proposed change in words for the coach: "2026-10-23 ride: add Oatlands", never "added  → Oatlands". The date and kind key the coach's verdict. */
export function changeWords(c: Change): string {
  const b = `${c.before}${c.beforeSub ? ` (${c.beforeSub})` : ''}`, a = `${c.after}${c.afterSub ? ` (${c.afterSub})` : ''}`;
  const what = c.note === 'moved' ? `move ${a} here from ${c.movedFrom}${c.before !== c.after ? ` (it was ${b} there)` : ''}` : c.note === 'added' ? `add ${a}` : c.note === 'removed' ? `remove ${b}` : `replace ${b} with ${a}${c.note && c.note !== 'changed' ? ` (${c.note})` : ''}`;
  return `${c.date} ${c.kind}: ${what}${c.userEdited || c.userAdded ? ' [the rider changed this day by hand; offered, not pre-selected]' : ''}`;
}

/** One suggested change, exactly: the same swap on the same day is the same suggestion. */
export const changeSig = (c: Change) => `${c.date}|${c.kind}|${c.before ?? ''}>${c.after ?? ''}`;

/** Suggestions the rider turned down; each is forgotten once its day has passed. */
export async function rejectedSigs(): Promise<Set<string>> {
  const t = today();
  // One turned down under a ride's former name is still turned down. As it was stored it counts too: a ride since retired left its name to a new one.
  const now = (s: string) => { const [, day, before, after] = /^([^|]*\|[^|]*\|)([^>]*)>(.*)$/.exec(s) ?? []; return day == null ? s : `${day}${nameNow(before, libraryById)}>${nameNow(after, libraryById)}`; };
  return new Set((await getSetting<string[]>('replanRejected', [])).filter((s) => s.slice(0, 10) >= t).flatMap((s) => [s, now(s)]));
}

/** Turn suggestions down: they disappear and are not offered again. A different suggestion for the same day still can be. */
export async function rejectChanges(changes: Change[], check?: Pick<Replan, 'restart' | 'changes'> | null): Promise<void> {
  const active = check !== undefined ? await getActivePlan() : null, slots = new Set(changes.flatMap(changeKeys)), gone = new Set(changes.map(changeSig));
  await inOneStep(async () => {
    const keep = [...(await rejectedSigs())];
    await setSetting('replanRejected', [...new Set([...keep, ...changes.map(changeSig)])]);
    const p = active && await db.plans.get(active.id);
    if (!p) return;
    // Building the weeks again after a long break, turned down whole: the plan stays as it is, and is checked as before.
    if (check?.restart && check.changes.every((c) => gone.has(changeSig(c)))) await putPlan({ ...p, restartDeclined: today() });
    // Turned down one by one after some were accepted: those sessions are the rider's wish now, and the checks hold to them.
    else if (p.restarted) {
      const all = await db.workouts.toArray(), left: string[] = [];
      for (const x of (await db.planned.bulkGet(p.restartLeft ?? [])).filter((x): x is PlannedWorkout => !!x)) if (!slots.has(`${x.date}|${findWorkout(all, x.workoutId)?.kind}`)) left.push(x.id);
      const { restartLeft: _was, ...rest } = p;
      await putPlan({ ...rest, ...(left.length ? { restartLeft: left } : {}), restartKept: [...new Set([...(p.restartKept ?? []), ...slots])] });
    }
  });
}

/** The rider's day notes from the last `days` days, newest first, one line each, for the coach. */
export function recentNoteLines(notes: { date: string; text?: string; badWellness?: boolean }[], date: string, days: number): string[] {
  const from = addDays(date, -days);
  return notes
    .filter((n) => n.date >= from && n.date <= date && (n.text || n.badWellness))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((n) => `${n.date}: ${[n.text, n.badWellness ? 'wellness for this day set aside as wrong' : ''].filter(Boolean).join(' — ')}`);
}

/** The calendar as it is now in storage, for a re-check right after the plan changed (the screen's copy updates a moment later). */
export async function freshData(data: AppData): Promise<AppData> {
  const [planned, mine] = await Promise.all([db.planned.toArray(), db.workouts.toArray()]);
  return { ...data, planned: asPlacedThen(planned), mine };
}

/** The planned load of one workout: a ride from its steps, anything else from its estimate. */
export const plannedTss = (w: Workout, entry?: PlannedWorkout): number => plannedLoad(entry ? rideOn(entry, w) : w);

/** A strength session the planner built before 30 Oct 2026 ("Strength A: legs and trunk"), or one of the Library's old level copies ("Build B: …"). */
const OLD_STRENGTH = /^(Strength|Foundation|Build|Maintain|Light) ([AB]): /;

/** The level an old strength session was built at, from its name or its first exercise's sets and reps. */
function oldDose(w: Workout): StrengthDose {
  const m = OLD_STRENGTH.exec(w.name);
  const word = m?.[1].toLowerCase();
  if (word && word !== 'strength') return word as StrengthDose;
  const e = (w.exercises ?? []).find((x) => x.sets && x.reps);
  if (!e) return 'maintain';
  if (e.sets! >= 4) return 'build';
  if (e.sets === 3) return 'foundation';
  return /10/.test(e.reps ?? '') ? 'light' : 'maintain';
}

export interface LibraryMove { date: string; from: string; to: string; sent: boolean }

/**
 * 30 Oct 2026 (the plan engine, 2D): strength sessions a plan put on the calendar before plans were built
 * from the Library ("Strength A: legs and trunk") are replaced by the Library session the plan would pick
 * for that week: the same focus (A legs, B upper body) and level, of the quality the week asks for. Date,
 * plan and sent status are kept; a session already on the Garmin is sent again, replacing the old copy
 * (without Intervals.icu credentials on this device such a session waits for a device that has them).
 * Done sessions and sessions added by hand are left alone. Idempotent: a replaced session carries its
 * Library id and never qualifies again. `dryRun` lists what would change and changes nothing.
 * Done by the device, not by the rider (10 Dec 2026, see nameRideSessions); a re-send, an action taken in
 * Intervals.icu, is saved as a change made now (see retargetFootSessions).
 */
export async function moveSessionsToLibrary(opts: { dryRun?: boolean } = {}): Promise<{ moves: LibraryMove[]; resent: number; failed: number }> {
  const out = { moves: [] as LibraryMove[], resent: 0, failed: 0 };
  const t = today();
  const planned = (await db.planned.toArray()).filter((p) => p.planId && p.status !== 'completed' && p.date >= t);
  if (!planned.length) return out;
  const workouts = new Map((await db.workouts.toArray()).map((w) => [w.id, w]));
  const old = planned.filter((p) => { const w = workouts.get(p.workoutId); return !!w && w.kind === 'strength' && !w.libraryId && !w.strength && OLD_STRENGTH.test(w.name); });
  if (!old.length) return out;
  const c = await credentials();
  const data = await loadAppData();
  const plans = await getPlans();
  // The quality each week asks for, from the plan as it would be built today; heavy when it cannot be worked out.
  const qualityOf = new Map<string, StrengthQuality>();
  for (const plan of plans) {
    try {
      const layout = await planLayout(data, plan);
      const built = await buildPlan(data, builtGoal(plan), plan.availability, plan.masters, plan.start, plan.goalDate, plan.away, layout, undefined, false, ownScale(plan), heldBackOf(plan));
      for (const w of built.weeks) if (w.needs) qualityOf.set(`${plan.id}|${w.start}`, w.needs.strength.quality);
    } catch { /* heavy, below */ }
  }
  const equipmentOf = (planId: string) => plans.find((x) => x.id === planId)?.availability.equipment ?? getCurrentEquipment();
  const usedInWeek = new Map<string, Set<string>>();
  const left = new Set<string>();
  for (const p of old.sort((a, b) => a.date.localeCompare(b.date))) {
    const w = workouts.get(p.workoutId)!;
    if (p.status === 'sent' && p.icuEventId && !c) continue;   // waits for a device that can send it again
    const ws = weekStart(p.date);
    const focus = OLD_STRENGTH.exec(w.name)?.[2] === 'B' ? 'upper' : 'legs';
    const dose = oldDose(w);
    const quality = qualityOf.get(`${p.planId}|${ws}`) ?? 'heavy';
    const eq = equipmentOf(p.planId!);
    const avoid = usedInWeek.get(ws) ?? new Set<string>();
    const lib = pickStrength(readyMade(eq).filter((x) => x.kind === 'strength' && x.strength), eq, quality, focus, dose, avoid);
    if (!lib) continue;
    avoid.add(lib.id); usedInWeek.set(ws, avoid);
    out.moves.push({ date: p.date, from: w.name, to: `${lib.name} (${lib.subtitle ?? ''})`, sent: p.status === 'sent' });
    if (opts.dryRun) continue;
    const reason = strengthReason(lib.strength!.quality, lib.strength!.focus, dose, !!lib.strength!.needs.length);
    const workoutId = await storeSessionWorkout(lib, `gen-library-${p.id}`);
    await deviceMade('planned', [p.id], () => db.planned.update(p.id, { workoutId, reason }));
    left.add(w.id);
    if (p.status === 'sent' && p.icuEventId && c) {
      const profile = await riderProfile();
      try { await sendPlanned(c, { ...p, workoutId }, (await db.workouts.get(workoutId))!, profile ?? undefined); out.resent++; }
      catch {
        try { await deleteEvent(c, p.icuEventId); } catch { /* already gone */ }
        await db.planned.update(p.id, { status: 'planned', icuEventId: undefined });
        out.failed++;
      }
    }
  }
  if (!opts.dryRun && out.moves.length) {
    await letGoQuietly(left);
    await setSetting('libraryMoveLog', { at: new Date().toISOString(), ...out });
    notify();
  }
  return out;
}

/** A reason for a ride from what it is, for a calendar entry the plan's rebuild does not match by name. */
function rideReason(w: Workout, longest: boolean): string | undefined {
  const m = Math.round(workoutStats(w.blocks).seconds / 60);
  switch (w.family) {
    case 'endurance': return longest && m >= 90 ? `The long ride: ${hoursWords(m)}. ${longHow(w)}` : easyReason(w);
    case 'recovery': return /openers/i.test(`${w.name} ${w.subtitle ?? ''}`) ? 'Openers: short efforts that wake the legs without adding fatigue.' : easyReason(w);
    case 'tempo': return 'Tempo: brisk but sustainable, the pace of a strong group ride.';
    case 'sweetspot': return 'Sweet spot: just under FTP, the most fitness per minute.';
    case 'threshold': return 'Threshold work: efforts at FTP, which raise it directly.';
    case 'vo2max': return 'VO2max work: hard efforts above FTP that lift the ceiling.';
    case 'anaerobic': return 'Short, sharp efforts well above FTP: the power to attack and bridge.';
    case 'test': return 'A test: it sets the numbers every target is built on.';
    default: return undefined;
  }
}

/**
 * 30 Oct 2026: plans placed before reasons were stored have none on their sessions. Once, each session
 * still to come gets the reason the plan gives it today when the plan, rebuilt, has the same session that
 * day; a ride it doesn't match gets a sentence from what the ride is. Sessions that already have a reason
 * are left alone. Done by the device, not by the rider (10 Dec 2026, see deviceMade): a reason filled here never
 * outranks a change the rider made to the session elsewhere.
 */
export async function fillPlanReasons(): Promise<number> {
  if (await getSetting<boolean>('planReasonsFilled', false)) return 0;
  const t = today();
  const plans = await getPlans();
  const planned = (await db.planned.toArray()).filter((p) => p.planId && !p.reason && p.status !== 'completed' && p.date >= t);
  if (!planned.length || !plans.length) { await setSetting('planReasonsFilled', true); return 0; }
  const data = await loadAppData();
  let n = 0;
  for (const plan of plans) {
    const mine = planned.filter((p) => p.planId === plan.id);
    if (!mine.length) continue;
    const reasons = new Map<string, string>();
    try {
      const layout = await planLayout(data, plan);
      const built = await buildPlan(data, builtGoal(plan), plan.availability, plan.masters, plan.start, plan.goalDate, plan.away, layout, undefined, false, ownScale(plan), heldBackOf(plan));
      for (const w of built.weeks) for (const s of w.sessions) reasons.set(`${s.date}|${s.workout.libraryId ?? s.workout.id}`, s.reason);
    } catch { /* fall back to the ride's own sentence below */ }
    for (const p of mine) {
      const w = findWorkout(data.mine, p.workoutId);
      if (!w) continue;
      let reason = reasons.get(`${p.date}|${w.libraryId ?? w.id}`);
      if (!reason && w.kind === 'ride') {
        const week = data.planned.filter((x) => weekStart(x.date) === weekStart(p.date)).map((x) => findWorkout(data.mine, x.workoutId)).filter((x): x is Workout => x?.kind === 'ride');
        const longest = Math.max(...week.map((x) => workoutStats(x.blocks).seconds));
        reason = rideReason(w, workoutStats(w.blocks).seconds >= longest);
      }
      if (reason) { const r = reason; await deviceMade('planned', [p.id], () => db.planned.update(p.id, { reason: r })); n++; }
    }
  }
  await setSetting('planReasonsFilled', true);
  if (n) notify();
  return n;
}

/**
 * Where the plan's line puts fitness on a date, measured from where the rider actually was the day the plan was
 * placed (30 Oct 2026). Plans placed mid-week before then drew their line from the Monday, a few points under the
 * rider; measuring the climb rather than the level keeps that from reading as "off the line".
 */
export function plannedFitness(data: AppData, active: ActivePlan, date: string): number | undefined {
  const proj = active.projection ?? [];
  const at = proj.find((f) => f.date === date)?.ctl;
  if (at == null) return undefined;
  // The day it was placed where the rider is: the stamp is in universal time, and an evening in America is the next day there (24 Dec 2026).
  const placed = active.appliedAt ? isoDate(new Date(active.appliedAt)) : undefined;
  const base = placed ? proj.find((f) => f.date === placed)?.ctl : undefined;
  const actualThen = placed ? fitnessOn(fitnessFromRides(data.rides, placed), placed)?.ctl : undefined;
  return base != null && actualThen != null ? at - base + actualThen : at;
}
