/**
 * The rules every Library ride keeps, in its trainer version and its road version (Build 2, 23 Dec 2026). The owner's
 * decisions of 23 Dec, as a check: guardRide lists what a ride breaks, and library/guard.test runs it on them all.
 *
 *  1. Every power target is a range, "up to 55%", or all out; never a single number.
 *  2. A range is at least as wide as its kind of effort needs, and at most twice that (engine/ranges widthOf).
 *  3. "Up to" is for easy riding only, and easy riding is always "up to", with the easy effort it is ridden at (`mid`).
 *  4. All out is for 15 seconds or less.
 *  5. A change from one effort to the next is a real one (realChange). A cue does not make it one.
 *  6. The ranges of two neighboring efforts do not overlap; the same range twice, for a change of cadence, is allowed.
 *  7. No step has no length, and a road version written by hand lasts as long as the trainer version.
 *  8. In watts, for any FTP from 120 to 450: at least 15 wide on the trainer and 20 on the road, neighbors never cross,
 *     and on the trainer the middle it holds is inside the range shown.
 */
import type { Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { ALL_OUT_MAX_S, cadenceDiffers, EASY_TOP, isWorkStep, kindOf, LEAST_WATTS, middleOf, overlap, REAL_STEP, rideVersion, setWatts, widthOf, withWatts, type Where } from '../engine/ranges';
import { flattenSteps, formatDuration, workoutSeconds } from '../engine/workout';

export type Rule = 'single number' | 'too narrow' | 'too wide' | 'easy step with a floor' | '"up to" not 55%' | 'all out too long' | 'not a real change' | 'ranges overlap' | 'no length' | 'versions differ in length' | 'watts';
export interface Problem { version: Where; rule: Rule; what: string }
export interface Guarded { problems: Problem[]; /** Joins that change nothing but are not between two efforts: into, inside or out of easy riding, the warm-up or the cool-down. Worth merging, never a failure. */ notes: string[] }

const EPS = 1e-6;
const top = (s: WorkoutStep) => s.intensityHigh ?? s.intensity;
const written = (s: WorkoutStep) => (s.allOut ? 'all out' : s.noFloor ? `up to ${Math.round(top(s) * 1000) / 10}%` : s.intensityHigh ? `${Math.round(s.intensity * 1000) / 10}–${Math.round(s.intensityHigh * 1000) / 10}%` : `${Math.round(s.intensity * 1000) / 10}%`);
const say = (s: WorkoutStep) => `${s.label ?? 'step'} ${formatDuration(s.seconds)} ${written(s)}${s.cadence ? ` ${s.cadence} rpm` : ''}`;

/** Whether two neighboring efforts ask for something different: a different kind of effort, a different cadence, or ranges apart with their middles ten points of FTP apart. */
export function realChange(a: WorkoutStep, b: WorkoutStep): boolean {
  if (!!a.allOut !== !!b.allOut) return true;
  if (cadenceDiffers(a, b)) return true;
  if (kindOf(middleOf(a)) !== kindOf(middleOf(b))) return true;
  return !overlap(a, b) && Math.abs(middleOf(a) - middleOf(b)) >= REAL_STEP - EPS;
}

const once = (blocks: WorkoutBlock[]): WorkoutStep[] => blocks.flatMap((b) => (b.kind === 'step' ? [b] : b.steps));

function checkVersion(blocks: WorkoutBlock[], version: Where, out: Guarded): void {
  const add = (rule: Rule, what: string) => out.problems.push({ version, rule, what });
  for (const s of once(blocks)) {
    if (!(s.seconds > 0)) add('no length', say(s));
    if (s.allOut) { if (s.seconds > ALL_OUT_MAX_S) add('all out too long', say(s)); continue; }
    if (!s.noFloor && !(s.intensityHigh && s.intensityHigh > s.intensity)) { add('single number', say(s)); continue; }
    const mid = middleOf(s), kind = kindOf(mid);
    if (s.noFloor) { if (Math.abs(top(s) - EASY_TOP) > EPS || mid > EASY_TOP + EPS || s.mid == null || Math.abs(s.mid - s.intensity) > EPS) add('"up to" not 55%', `${say(s)}${s.mid == null ? ', without the easy effort it is ridden at' : ''}`); continue; }
    if (kind === 'recovery') { add('easy step with a floor', say(s)); continue; }
    const w = widthOf(kind, s.seconds, version), has = s.intensityHigh! - s.intensity;
    if (has < w - 0.0015) add('too narrow', `${say(s)}: ${Math.round(has * 1000) / 10} points, ${kind} needs ${w * 100}`);
    if (has > 2 * w + EPS) add('too wide', `${say(s)}: ${Math.round(has * 1000) / 10} points, ${kind} allows ${w * 200}`);
  }
  const flat = flattenSteps(blocks), seen = new Set<string>();
  for (let i = 0; i + 1 < flat.length; i++) {
    const a = flat[i], b = flat[i + 1], key = `${say(a)} → ${say(b)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const efforts = isWorkStep(a) && isWorkStep(b);
    if (!realChange(a, b)) { if (efforts) add('not a real change', key); else out.notes.push(key); }
    const same = Math.abs(a.intensity - b.intensity) < EPS && Math.abs(top(a) - top(b)) < EPS;
    if (efforts && !same && overlap(a, b)) add('ranges overlap', key);
  }
}

/** Every FTP looked at for rule 8. */
export const GUARD_FTPS = Array.from({ length: 34 }, (_, i) => 120 + i * 10);

function checkWatts(shown: Workout, version: Where, out: Guarded): void {
  for (const ftp of GUARD_FTPS) {
    const steps = flattenSteps(withWatts(shown.blocks, ftp, version));
    const bad = steps.find((s, i) => {
      if (s.allOut) return false;
      if (!s.watts) return true;
      const [lo, hi] = s.watts, held = Math.round(middleOf(s) * ftp);
      if (!s.noFloor && hi - lo < LEAST_WATTS[version]) return true;
      if (version === 'trainer' && (held < lo || held > hi)) return true;
      const next = steps[i + 1];
      if (!next?.watts || overlap(s, next)) return false;
      const [under, over] = top(s) <= top(next) ? [s, next] : [next, s];
      return under.watts![1] > over.watts![0];
    });
    if (bad) { out.problems.push({ version, rule: 'watts', what: `at an FTP of ${ftp} W: ${say(bad)} is shown as ${bad.watts?.join('–')} W` }); return; }
  }
}

/**
 * What a ride breaks. The trainer version is checked as it is written, and so is a road version written by hand; a road
 * version worked out by rule is checked as it comes out.
 */
export function guardRide(w: Workout): Guarded {
  const out: Guarded = { problems: [], notes: [] };
  if (w.kind !== 'ride' || setWatts(w)) return out;
  checkVersion(w.blocks, 'trainer', out);
  checkVersion(w.road ?? rideVersion(w, 'outdoor').blocks, 'outdoor', out);
  if (w.road && workoutSeconds(w.road) !== workoutSeconds(w.blocks)) out.problems.push({ version: 'outdoor', rule: 'versions differ in length', what: `${formatDuration(workoutSeconds(w.road))} on the road, ${formatDuration(workoutSeconds(w.blocks))} on the trainer` });
  checkWatts(rideVersion(w, 'trainer'), 'trainer', out);
  checkWatts(rideVersion(w, 'outdoor'), 'outdoor', out);
  return out;
}

