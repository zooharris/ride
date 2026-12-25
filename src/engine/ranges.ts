/**
 * Every power target is a range (Build 2, Stage A, 23 Dec 2026). This file is the one place that says how wide a target
 * is, what a ride's trainer version and road version are, and what a rider sees for each step in watts.
 *
 * HOW A STEP IS WRITTEN
 * A step is written once, as its TRAINER range: `intensity` to `intensityHigh`, shares of FTP. An easy step is written
 * as a ceiling ("up to 55%"): `noFloor`, with `intensityHigh` the ceiling and `intensity` (and `mid`) the easy effort
 * the trainer holds and the load counts. A sprint of 15 seconds or less is `allOut`. The kind of effort is never written:
 * it follows from the middle of the range (kindOf), so the two can never disagree.
 *
 * The ROAD version is worked out from that by rule (rideVersion): the same middle with the road's wider range for that
 * kind of effort, and neighboring steps whose road ranges would overlap joined into one. A ride the rule does not suit
 * carries its own road version, written out in full, in `Workout.road`.
 *
 * WHAT A RIDER SEES
 * rideVersion(ride, where, ftp) gives the ride as that rider sees it: every step a range, with `watts` added. Every
 * screen, every file and Cockpit take their targets from there and nowhere else. It never changes what is stored: a
 * single number a rider typed, or a ride in an older form, stays as it was and is only shown as a range.
 */
import type { Workout, WorkoutBlock, WorkoutStep } from './types';

/** The two versions of a ride. The road one is stored as 'outdoor', the word calendar entries have used since 10 Nov 2026. */
export type Where = 'outdoor' | 'trainer';
export const WHERE_NAME: Record<Where, string> = { outdoor: 'Road', trainer: 'Trainer' };

export type EffortKind = 'recovery' | 'endurance' | 'tempo' | 'sweetspot' | 'threshold' | 'vo2max' | 'above';
/** The highest middle each kind of effort has, as a share of FTP; anything higher is above VO2max. */
const KIND_TOPS: Array<[EffortKind, number]> = [['recovery', 0.55], ['endurance', 0.75], ['tempo', 0.88], ['sweetspot', 0.95], ['threshold', 1.05], ['vo2max', 1.2]];
const EPS = 1e-6;

/** The kind of effort, by the middle of its range. */
export function kindOf(middle: number): EffortKind {
  for (const [k, top] of KIND_TOPS) if (middle <= top + EPS) return k;
  return 'above';
}

/** Easy riding is "up to" this, with no floor. */
export const EASY_TOP = 0.55;
/** An easy step in the older form that reached a little higher ("50–60%") is easy riding too, "up to 55%"; one that reaches past this is a range. */
const EASY_TOP_MOST = 0.6;
/** The longest an effort can be and still be all out. A longer one has a range. */
export const ALL_OUT_MAX_S = 15;
/** No range is narrower than this, in watts, whatever the rider's FTP. */
export const LEAST_WATTS: Record<Where, number> = { trainer: 15, outdoor: 20 };
/** Two neighboring efforts are different when their middles are at least this far apart (and their ranges apart), as a share of FTP. */
export const REAL_STEP = 0.1;
/** ...or when their cadence differs by at least this, in rpm. */
export const REAL_CADENCE = 10;

const WIDTH: Record<EffortKind, Record<Where, number>> = {
  recovery: { trainer: 0, outdoor: 0 },
  endurance: { trainer: 0.12, outdoor: 0.18 },
  tempo: { trainer: 0.08, outdoor: 0.12 },
  sweetspot: { trainer: 0.06, outdoor: 0.1 },
  threshold: { trainer: 0.06, outdoor: 0.1 },
  vo2max: { trainer: 0.08, outdoor: 0.12 },
  above: { trainer: 0.12, outdoor: 0.18 },
};
/** An effort above threshold and under a minute: too short to settle on a number. */
const SHORT_WIDTH: Record<Where, number> = { trainer: 0.15, outdoor: 0.2 };
const SHORT_S = 60;

/** How wide a range is for a kind of effort of this length, as a share of FTP. 0 for easy riding, which has a ceiling instead. */
export function widthOf(kind: EffortKind, seconds: number, where: Where): number {
  return (kind === 'vo2max' || kind === 'above') && seconds < SHORT_S ? SHORT_WIDTH[where] : WIDTH[kind][where];
}

/** The middle of a step's target: what the trainer holds, what planned load counts, and what says the kind of effort. */
export function middleOf(s: Pick<WorkoutStep, 'intensity' | 'intensityHigh' | 'mid'>): number {
  return s.mid ?? (s.intensityHigh ? (s.intensity + s.intensityHigh) / 2 : s.intensity);
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const topOf = (s: WorkoutStep) => s.intensityHigh ?? s.intensity;

/** Whether a step is easy riding, which is shown as a ceiling: its middle is at 55% or below and it does not reach past 60%. */
export function isEasy(s: WorkoutStep): boolean {
  return !s.allOut && (!!s.noFloor || (middleOf(s) <= EASY_TOP + EPS && topOf(s) <= EASY_TOP_MOST + EPS));
}

/** The end of a warm-up and the cool-down, by name: never an effort of the ride, and never joined to one. */
const OPENS_OR_CLOSES = /^(warm|cool|primer)/i;
/** A step that asks for something: not easy riding, not all out, not part of the warm-up or cool-down. */
export function isWorkStep(s: WorkoutStep): boolean {
  return !s.allOut && !isEasy(s) && !OPENS_OR_CLOSES.test(s.label ?? '');
}

/**
 * One step as a range for this version. `typed`: a range the rider typed themselves is kept on the trainer exactly as
 * they typed it; everything else narrower than its kind's width is widened about its middle. A range already wide
 * enough is left alone.
 */
function ranged(s: WorkoutStep, where: Where, typed: boolean): WorkoutStep {
  if (s.allOut) return s;
  const mid = middleOf(s);
  // Easy riding is "up to 55%"; only what a rider typed themselves keeps a higher place, and a ceiling they typed its own.
  if (isEasy(s)) return { ...s, noFloor: true, intensity: s.noFloor ? s.intensity : r3(mid), intensityHigh: typed && s.noFloor ? topOf(s) : typed || mid > EASY_TOP + EPS ? Math.max(EASY_TOP, topOf(s)) : EASY_TOP, mid };
  const lo = s.intensity, hi = topOf(s), w = widthOf(kindOf(mid), s.seconds, where);
  if (hi - lo >= w - EPS || (typed && where === 'trainer' && hi > lo)) return { ...s, mid };
  return { ...s, intensity: r3(mid - w / 2), intensityHigh: r3(mid + w / 2), mid };
}

/** Whether two ranges share more than an edge. */
export const overlap = (a: WorkoutStep, b: WorkoutStep): boolean => topOf(a) > (b.noFloor ? 0 : b.intensity) + EPS && topOf(b) > (a.noFloor ? 0 : a.intensity) + EPS;

/** What a rider turns at when a step names no cadence: near enough for asking whether the next step's is a change. */
const OWN_CADENCE = 90;
/** Whether two steps ask for a different cadence: ten rpm or more apart, a step that names none counting as about 90. */
export function cadenceDiffers(a: WorkoutStep, b: WorkoutStep): boolean {
  return Math.abs((a.cadence ?? OWN_CADENCE) - (b.cadence ?? OWN_CADENCE)) >= REAL_CADENCE;
}

/** What a joined effort is called when its parts have different names ("Under" and "Over"): the kind of effort it is now. */
const JOINED_NAME: Record<EffortKind, string> = { recovery: 'Easy', endurance: 'Endurance', tempo: 'Tempo', sweetspot: 'Sweet spot', threshold: 'Threshold', vo2max: 'VO2max', above: 'Hard effort' };

/** Two neighboring steps as one, at their average, in the range that average calls for. */
function joined(a: WorkoutStep, b: WorkoutStep, where: Where): WorkoutStep {
  const seconds = a.seconds + b.seconds;
  const mid = (middleOf(a) * a.seconds + middleOf(b) * b.seconds) / seconds;
  const head = (s: WorkoutStep) => (s.label ?? '').split(/[,:(]| \d+ of \d+/)[0].trim();
  const w = widthOf(kindOf(mid), seconds, where);
  return {
    kind: 'step', seconds, intensity: r3(mid - w / 2), intensityHigh: r3(mid + w / 2), mid,
    label: head(a) === head(b) ? head(a) || undefined : JOINED_NAME[kindOf(mid)],
    // Two cadences close enough to join are kept as their average, so a low-cadence climb stays one.
    ...(a.cadence && b.cadence ? { cadence: Math.round((a.cadence * a.seconds + b.cadence * b.seconds) / seconds) } : {}),
    cues: [{ at: 0, text: 'One steady effort. Your average is what counts, so let the road move it a little.', kind: 'focus' }],
  };
}
const joins = (a: WorkoutStep, b: WorkoutStep): boolean => isWorkStep(a) && isWorkStep(b) && !cadenceDiffers(a, b) && overlap(a, b);

/** A run of steps with every overlapping neighboring pair joined, the closest pair first, until none overlaps. */
function joinRun(steps: WorkoutStep[], where: Where): WorkoutStep[] {
  const out = [...steps];
  for (;;) {
    let at = -1, near = Infinity;
    for (let i = 0; i + 1 < out.length; i++) {
      if (!joins(out[i], out[i + 1])) continue;
      const d = Math.abs(middleOf(out[i]) - middleOf(out[i + 1]));
      if (d < near - EPS) { near = d; at = i; }
    }
    if (at < 0) return out;
    out.splice(at, 2, joined(out[at], out[at + 1], where));
  }
}

/** A repeated set written out in full, each round with the cues meant for it. */
function unrolled(b: Extract<WorkoutBlock, { kind: 'repeat' }>): WorkoutStep[] {
  return Array.from({ length: b.times }, (_, i) => b.steps.map((s): WorkoutStep => ({
    ...s, label: s.label ?? b.label,
    ...(s.cues ? { cues: s.cues.filter((c) => c.rep == null || c.rep === i + 1 || (c.rep === 'last' && i === b.times - 1)).map(({ rep: _rep, ...c }) => c) } : {}),
  }))).flat();
}

/** The road's joins, through a ride's blocks. A set stays a set unless a join crosses its edge; then it is written out. */
function joinBlocks(blocks: WorkoutBlock[], where: Where): WorkoutBlock[] {
  let bs: WorkoutBlock[] = blocks.map((b) => (b.kind === 'step' ? b : { ...b, steps: joinRun(b.steps, where) }));
  const first = (b: WorkoutBlock) => (b.kind === 'step' ? b : b.steps[0]);
  const last = (b: WorkoutBlock) => (b.kind === 'step' ? b : b.steps[b.steps.length - 1]);
  for (;;) {
    const i = bs.findIndex((b, k) => b.kind === 'repeat' && b.steps.length > 0
      && ((b.times > 1 && joins(last(b), first(b))) || (k > 0 && joins(last(bs[k - 1]), first(b))) || (k + 1 < bs.length && joins(last(b), first(bs[k + 1])))));
    if (i >= 0) { bs = [...bs.slice(0, i), ...unrolled(bs[i] as Extract<WorkoutBlock, { kind: 'repeat' }>), ...bs.slice(i + 1)]; continue; }
    const out: WorkoutBlock[] = [];
    let run: WorkoutStep[] = [];
    for (const b of bs) { if (b.kind === 'step') run.push(b); else { out.push(...joinRun(run, where), b); run = []; } }
    out.push(...joinRun(run, where));
    if (out.length === bs.length) return out;
    bs = out;
  }
}

const mapSteps = (blocks: WorkoutBlock[], f: (s: WorkoutStep) => WorkoutStep): WorkoutBlock[] => blocks.map((b) => (b.kind === 'repeat' ? { ...b, steps: b.steps.map(f) } : f(b)));
const flat = (blocks: WorkoutBlock[]): WorkoutStep[] => blocks.flatMap((b) => (b.kind === 'repeat' ? Array.from({ length: b.times }, () => b.steps).flat() : [b]));
const levelKey = (s: WorkoutStep) => `${s.intensity}|${topOf(s)}|${s.noFloor ? 1 : 0}|${r3(middleOf(s))}`;

/**
 * Each step's range in this rider's whole watts, by the rule for the least width:
 *  1. A range is at least 15 W wide on the trainer and 20 W on the road, widened about its middle.
 *  2. A ceiling ("up to") is never moved: it has no width.
 *  3. Where that widening would make two neighbors cross that did not cross before, both keep their width and are moved
 *     apart by the same amount until they touch; beside a ceiling, only the range moves. The same target is moved by the
 *     same amount wherever it comes in the ride, so an effort reads the same in every round of a set.
 *  4. The middle a step was written at stays inside its range, the neighbors taking more of the move where they can. (With several efforts close together at a low FTP there may be no room
 *     for that on the road, where the least width is 20 W; there a step is judged on its average, and nothing is held at
 *     the middle.)
 * The middle the trainer holds, and planned load, do not move.
 */
export function withWatts(blocks: WorkoutBlock[], ftp: number, where: Where): WorkoutBlock[] {
  if (!(ftp > 0)) return blocks;
  const levels = new Map<string, { lo: number; hi: number; held: number; ceiling: boolean }>();
  const steps = flat(blocks).filter((s) => !s.allOut);
  for (const s of steps) {
    const k = levelKey(s);
    if (levels.has(k)) continue;
    const held = Math.round(middleOf(s) * ftp);
    // An upper limit is rounded down, as the zone table is (zones, topOf): "up to 55%" of 230 is 126 W, the top of zone 1, never 127 (24 Dec 2026).
    if (s.noFloor) { levels.set(k, { lo: 0, hi: Math.floor(topOf(s) * ftp + 1e-6), held, ceiling: true }); continue; }
    const asIs = Math.round(topOf(s) * ftp) - Math.round(s.intensity * ftp);
    if (asIs >= LEAST_WATTS[where]) { levels.set(k, { lo: Math.round(s.intensity * ftp), hi: Math.round(topOf(s) * ftp), held, ceiling: false }); continue; }
    const lo = Math.max(0, Math.round(middleOf(s) * ftp - LEAST_WATTS[where] / 2));
    levels.set(k, { lo, hi: lo + LEAST_WATTS[where], held, ceiling: false });
  }
  // Which target sits below which, among neighbors whose ranges are apart in shares of FTP.
  const pairs = new Map<string, [string, string]>();
  const all = flat(blocks);
  for (let i = 0; i + 1 < all.length; i++) {
    const a = all[i], b = all[i + 1];
    if (a.allOut || b.allOut || overlap(a, b) || levelKey(a) === levelKey(b)) continue;
    const [low, high] = topOf(a) <= topOf(b) ? [a, b] : [b, a];
    pairs.set(`${levelKey(low)}>${levelKey(high)}`, [levelKey(low), levelKey(high)]);
  }
  for (let pass = 0, moved = true; moved && pass < 2000; pass++) {
    moved = false;
    for (const [l, h] of pairs.values()) {
      const low = levels.get(l)!, high = levels.get(h)!, over = low.hi - high.lo;
      if (over <= 0 || high.ceiling) continue;
      moved = true;
      const down = low.ceiling ? 0 : Math.floor(over / 2), up = over - down;
      low.lo -= down; low.hi -= down; high.lo += up; high.hi += up;
    }
  }
  // Rule 4: how low and how high each range may start for every middle to stay inside; then each as near as that allows to where rule 3 put it.
  const order = [...levels.keys()].sort((a, b) => levels.get(a)!.held - levels.get(b)!.held);
  const wide = (k: string) => levels.get(k)!.hi - levels.get(k)!.lo;
  const below = (k: string) => [...pairs.values()].filter(([, h]) => h === k).map(([l]) => l);
  const above = (k: string) => [...pairs.values()].filter(([l]) => l === k).map(([, h]) => h);
  const from = new Map<string, number>(), upTo = new Map<string, number>();
  for (const k of order) { const l = levels.get(k)!; from.set(k, l.ceiling ? 0 : Math.max(l.held - wide(k), ...below(k).map((b) => (from.get(b) ?? 0) + wide(b)))); }
  for (const k of [...order].reverse()) { const l = levels.get(k)!; upTo.set(k, l.ceiling ? 0 : Math.min(l.held, ...above(k).map((a) => (upTo.get(a) ?? Infinity) - wide(k)))); }
  if (order.every((k) => levels.get(k)!.ceiling || from.get(k)! <= upTo.get(k)!)) for (const k of order) {
    const l = levels.get(k)!, w = wide(k);
    if (l.ceiling) continue;
    l.lo = Math.min(upTo.get(k)!, Math.max(l.lo, from.get(k)!, ...below(k).map((b) => levels.get(b)!.hi)));
    l.hi = l.lo + w;
  }
  return mapSteps(blocks, (s) => { const l = s.allOut ? undefined : levels.get(levelKey(s)); return l ? { ...s, watts: [l.lo, l.hi] } : s; });
}

/** A test ridden to set watts (the ramp test, the STC test, Breathing Steps): its steps are one number, held by the trainer. */
export const setWatts = (w: Pick<Workout, 'trainerOnly' | 'test'>): boolean => !!w.trainerOnly || w.test === 'ramp' || w.test === 'stc';

/** The shortest effort a test takes a number from when its name does not say so. */
const MEASURED_LEAST_S = 15 * 60;
/**
 * The effort a test measures (24 Dec 2026): the 20-minute FTP tests' twenty minutes and the threshold heart-rate test's
 * thirty. The rider rides it as hard as they can hold evenly, so nothing may hold them to a number: a trainer holding the
 * present FTP would give the present FTP back. It goes by what the step is, not by its name alone, so a test keeps it
 * when it is reworded. The ramp test, the STC test and Breathing Steps are ridden to set watts by design.
 */
export function isMeasured(w: Pick<Workout, 'family' | 'trainerOnly' | 'test'>, s: Pick<WorkoutStep, 'label' | 'allOut' | 'seconds' | 'intensity' | 'intensityHigh' | 'mid'>): boolean {
  return w.family === 'test' && !setWatts(w) && !s.allOut && (/^test\b/i.test(s.label ?? '') || (s.seconds >= MEASURED_LEAST_S && middleOf(s) >= 0.9));
}

/** The shortest a stretch of riding can be for heart rate to follow it: the length the heart-rate player steers from (player/hrControl). */
export const HR_LEAST_S = 180;
/**
 * Which steps have no target in beats per minute (24 Dec 2026), by the rule the Library was built to (library/guide.test,
 * 6): under three minutes, unless the step is a small change inside a longer block, its neighbors within ten points of
 * FTP. A shorter one is over before heart rate has answered it.
 */
function withoutBpm(blocks: WorkoutBlock[]): Set<WorkoutStep> {
  const all = flat(blocks), alone = new Map<WorkoutStep, number>();
  for (let i = 0; i < all.length;) {
    let k = i, seconds = all[i].seconds;
    if (!all[i].allOut) while (k + 1 < all.length && !all[k + 1].allOut && Math.abs(middleOf(all[k + 1]) - middleOf(all[k])) <= REAL_STEP + EPS) seconds += all[++k].seconds;
    // A repeated step is met once a round, and goes by most of them: the last rest of a set can run on into easy riding.
    if (!all[i].allOut) for (let j = i; j <= k; j++) alone.set(all[j], (alone.get(all[j]) ?? 0) + (seconds < HR_LEAST_S ? 1 : -1));
    i = k + 1;
  }
  return new Set([...alone].filter(([s, n]) => n > 0 && s.seconds < HR_LEAST_S).map(([s]) => s));
}
/** What is true of each step of a ride as shown beside its range: the effort a test measures, and a step heart rate cannot follow. */
function withMarks(w: Workout, blocks: WorkoutBlock[]): WorkoutBlock[] {
  const none = withoutBpm(blocks);
  return mapSteps(blocks, (s) => {
    const letGo = isMeasured(w, s), noBpm = none.has(s);
    return letGo || noBpm ? { ...s, ...(letGo ? { letGo } : {}), ...(noBpm ? { noBpm } : {}) } : s;
  });
}

/** A ride as shown: which version, and for which FTP. Only ever in memory; a ride is saved as it was written. */
export interface RideShown { where: Where; ftp: number }
const kept = new WeakMap<Workout, Map<string, Workout>>();
const writtenAs = new WeakMap<Workout, Workout>();

/** The ride as it is stored, from any version of it. */
export const asWritten = (w: Workout): Workout => writtenAs.get(w) ?? w;

/**
 * The ride as this rider sees it, in one version: every power target a range (or a ceiling, or all out), with its watts
 * when the FTP is known. Kept for as long as the ride is, so asking again costs nothing. Anything but a ride comes back
 * as it is.
 */
export function rideVersion(w: Workout, where: Where, ftp = 0): Workout {
  if (w.kind !== 'ride') return w;
  if (w.shown?.where === where && w.shown.ftp === ftp) return w;
  const own = asWritten(w);
  // A version changed since it was made (the rider's AI rewrote its cues): what was changed is the ride to go by.
  if (w.shown && own === w) return where === w.shown.where ? { ...w, blocks: withWatts(w.blocks, ftp, where), shown: { where, ftp } } : w;
  const key = `${where}|${ftp}`;
  const had = kept.get(own)?.get(key);
  if (had) return had;
  let blocks: WorkoutBlock[];
  if (setWatts(own)) blocks = withWatts(mapSteps(own.blocks, (s) => (s.allOut || s.intensityHigh ? ranged(s, 'trainer', true) : { ...rangedAlways(s), single: true })), ftp, 'trainer');
  else {
    const typed = own.source === 'mine';
    // The effort a test measures has no target, so the range it is written with is only a guide, the same on the road.
    blocks = mapSteps(where === 'outdoor' && own.road ? own.road : own.blocks, (s) => (s.intensityHigh && isMeasured(own, s) ? { ...s, mid: middleOf(s), guide: true } : ranged(s, where, typed)));
    if (where === 'outdoor' && !own.road) blocks = mapSteps(joinBlocks(blocks, where), roadCues);
    blocks = withWatts(blocks, ftp, where);
  }
  blocks = withMarks(own, blocks);
  const out: Workout = { ...own, blocks, shown: { where, ftp } };
  writtenAs.set(out, own);
  if (!kept.has(own)) kept.set(own, new Map());
  const m = kept.get(own)!;
  if (m.size > 6) m.clear();
  m.set(key, out);
  return out;
}

/** A step's cues as the road version says them. */
const roadCues = (s: WorkoutStep): WorkoutStep => (s.cues?.some((c) => c.road) ? { ...s, cues: s.cues.map(({ road, ...c }) => (road ? { ...c, text: road } : c)) } : s);

/** A test's set watts, with the range it is judged in: easy steps too, since the trainer holds exactly this. */
function rangedAlways(s: WorkoutStep): WorkoutStep {
  const mid = middleOf(s), w = widthOf(kindOf(Math.max(mid, 0.56)), s.seconds, 'trainer');
  return { ...s, intensity: r3(Math.max(0, mid - w / 2)), intensityHigh: r3(mid + w / 2), mid };
}

/** Whether the road version has the same steps as the trainer's, only wider: nothing joined, and none written by hand. */
export function sameStepsOnRoad(w: Workout): boolean {
  return !w.road && flat(rideVersion(w, 'outdoor').blocks).length === flat(asWritten(w).blocks).length;
}

/** One step on its own as a range, for a place that has no ride around it (a row in the builder). */
export function stepShown(s: WorkoutStep, ftp: number, where: Where = 'trainer'): WorkoutStep {
  if (s.watts || (s.mid != null && !(ftp > 0))) return s;
  return withWatts([ranged(s, where, true)], ftp, where)[0] as WorkoutStep;
}

/** The low and high a file holds for a step, as shares of FTP: the rider's own watts turned back into shares where they are known. */
export function fileShares(s: WorkoutStep, ftp: number): { lo: number; hi: number } {
  return s.watts && ftp > 0 ? { lo: s.watts[0] / ftp, hi: s.watts[1] / ftp } : { lo: s.intensity, hi: topOf(s) };
}

/**
 * The same in the whole percents a file or Intervals.icu holds. Rounding both ends can lose most of a percent, which for
 * a light rider would take a range under the least width; the end that was rounded inward is then moved out by one.
 */
export function filePercents(s: WorkoutStep, ftp: number): { lo: number; hi: number } {
  const f = fileShares(s, ftp);
  let lo = Math.round(f.lo * 100), hi = Math.round(f.hi * 100);
  if (s.watts && !s.noFloor && ((hi - lo) * ftp) / 100 < Math.min(LEAST_WATTS.outdoor, s.watts[1] - s.watts[0]) - EPS) {
    if (lo - f.lo * 100 > f.hi * 100 - hi) lo--; else hi++;
  }
  return { lo, hi };
}
