import type { CueKind, WorkoutBlock, WorkoutStep } from '../engine/types';
import { EASY_TOP, kindOf, widthOf, type Where } from '../engine/ranges';
import { ALL_OUT_STANDIN } from './trains';

/**
 * How a Library ride is written (Build 2, Stage B, 24 Dec 2026). An effort is written by its length and the MIDDLE of its
 * target, as a share of FTP; the range stored about that middle is as wide as its kind of effort needs (engine/ranges
 * widthOf), so no ride states a width and none can be too narrow. Easy riding is "up to 55%", ridden at 50%. A sprint is
 * all out, and lasts 15 seconds or less.
 *
 * Choosing middles, so a change from one effort to the next is a real one (library/guard):
 *  - Next to each other, two efforts need ranges that do not touch and middles ten points apart, or another kind of
 *    effort; or the same middle at a cadence ten rpm away.
 *  - The road's ranges are wider and are joined where they overlap, so to stay two efforts on a road they must be further
 *    apart: 10 points for sweet spot beside threshold, 11 for either beside tempo or VO2max, 12 for tempo beside tempo or
 *    VO2max beside VO2max, 15 for zone 2 beside tempo. A ride that cannot be written so has a `road` version of its own.
 */

export type Cue = { at: number; text: string; rep?: number | 'last'; kind?: CueKind; road?: string };
export type Opts = { label?: string; cadence?: number; cues?: Cue[] };

/** What easy riding is ridden at: what the trainer holds and planned load counts. */
export const EASY = 0.5;
export const m = (minutes: number) => Math.round(minutes * 60);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Easy riding: up to 55% of FTP, ridden at 50%. */
export const easySecs = (seconds: number, o: Opts = {}): WorkoutStep => ({ kind: 'step', seconds, intensity: EASY, intensityHigh: EASY_TOP, noFloor: true, mid: EASY, ...o });
/** An effort by its seconds and the middle of its target. Anything at 55% or below is easy riding. */
export function secs(seconds: number, middle: number, o: Opts = {}, where: Where = 'trainer'): WorkoutStep {
  if (middle <= EASY_TOP) return easySecs(seconds, o);
  const half = widthOf(kindOf(middle), seconds, where) / 2;
  return { kind: 'step', seconds, intensity: r3(middle - half), intensityHigh: r3(middle + half), ...o };
}
/**
 * The middle of the range both 20-minute FTP tests give (the owner, 24 Dec 2026): 102 to 108% of FTP. FTP is 95% of the
 * average, so a rider whose FTP is right averages about 105%. It is a guide, never a target.
 */
export const TWENTY_MINUTE_GUIDE = 1.05;
/**
 * What is said during the twenty minutes of both FTP tests. The trainer lets go for them: held at a share of the FTP the
 * rider already has, their average, and so the result, could only be that share again (24 Dec 2026).
 */
export const TWENTY_MINUTE_CUES: Cue[] = [
  { at: 0, text: 'The test: the highest power you can hold evenly for the whole 20 minutes.' },
  { at: 20, text: 'The trainer has let go. Set the power yourself, with your gears.', road: 'Set the power yourself, and keep it even from the start.' },
  { at: 75, text: 'If your FTP is right, the power you can hold is about 102 to 108% of it.' },
  { at: 600, text: 'Halfway. Keep the power where it is.' },
  { at: -60, text: 'Last minute. Hold it to the end.' },
];
/** An effort by its minutes and the middle of its target. */
export const st = (minutes: number, middle: number, o: Opts = {}): WorkoutStep => secs(m(minutes), middle, o);
/** The same with the road's wider range, for a road version written by hand. */
export const onRoad = (minutes: number, middle: number, o: Opts = {}): WorkoutStep => secs(m(minutes), middle, o, 'outdoor');
/** A range wider than its kind needs, where the step is meant to move through it: a warm-up. */
export const span = (minutes: number, lo: number, hi: number, o: Opts = {}): WorkoutStep => ({ kind: 'step', seconds: m(minutes), intensity: lo, intensityHigh: hi, ...o });
/** A sprint: no target. The stand-in is for load estimates only. */
export const allOut = (seconds: number, label: string, cues: Cue[]): WorkoutStep => ({ kind: 'step', seconds, intensity: ALL_OUT_STANDIN, allOut: true, label, cues });

const EASE_IN = 'Ease in. Ride gently and let your legs warm up before the pace goes up.';
/** The usual warm-up: one step that rises gently through its range. */
export const warm = (minutes: number, o: Opts = {}): WorkoutStep => span(minutes, 0.5, 0.65, { label: 'Warm up', cues: [{ at: 0, text: EASE_IN }], ...o });
/** The same on the road. */
export const warmOnRoad = (minutes: number, o: Opts = {}): WorkoutStep => span(minutes, 0.485, 0.665, { label: 'Warm up', cues: [{ at: 0, text: EASE_IN }], ...o });
/**
 * The warm-up before work above threshold (the ride design guide: ten minutes or more, with a minute near threshold): easy
 * riding, a minute of tempo, a minute at threshold and two easy. It lasts as long as the plain one it takes the place of.
 */
export const warmFirm = (minutes: number, road = false): WorkoutStep[] => [
  (road ? warmOnRoad : warm)(minutes - 4),
  (road ? onRoad : st)(1, 0.83, { label: 'Warm up, building', cues: [{ at: 0, text: 'Build up to tempo for a minute. Your breathing gets deeper but stays under control.' }] }),
  (road ? onRoad : st)(1, 0.95, { label: 'Warm up, firmer', cues: [{ at: 0, text: 'One firm minute, near threshold, so that the first hard effort is less of a shock.' }] }),
  easy(2, { cues: [{ at: 0, text: 'Easy for two minutes. The harder riding starts next.' }] }),
];

/** The cool-down. It stays a step of its own after the last recovery: it asks for the same easy riding, and says the work is over. */
export const cool = (minutes: number, text = 'The main part is done. Pedal easily to the end.', o: Opts = {}): WorkoutStep => easySecs(m(minutes), { label: 'Cool down', cues: [{ at: 0, text }], ...o });
export const z2 = (minutes: number, o: Opts = {}): WorkoutStep => st(minutes, 0.66, { label: 'Zone 2', ...o });
export const easy = (minutes: number, o: Opts = {}): WorkoutStep => easySecs(m(minutes), { label: 'Easy', ...o });
export const rep = (times: number, label: string, ...steps: WorkoutStep[]): WorkoutBlock => ({ kind: 'repeat', times, label, steps });

/** A line for the last minute of a step, and one for the last repetition of a set. */
export const lastMinute = (text: string): Cue => ({ at: -60, text });
export const lastRep = (text: string, at = 0): Cue => ({ at, text, rep: 'last' });


const half = (minutes: number) => Math.round((minutes * 60 * 0.6) / 30) * 30;

/**
 * Efforts that build by leg speed: three fifths of each at about 80 rpm, the rest at about 95, at one power. (They used
 * to build by a few watts, which nobody could tell apart.)
 */
export function building(times: number, label: string, minutes: number, middle: number, rest: WorkoutStep, cues?: Cue[]): WorkoutBlock {
  const a = half(minutes), b = m(minutes) - a;
  return rep(times, label,
    secs(a, middle, { label: `${label}, settle`, cadence: 80, cues: cues ?? [{ at: 0, text: 'Settle in at about 80 rpm: smooth, steady pressure.', kind: 'focus' }] }),
    secs(b, middle, { label: `${label}, quicker legs`, cadence: 95, cues: [{ at: 0, text: 'Same effort, quicker legs: shift to an easier gear and lift to about 95 rpm.', kind: 'focus' }, { at: -Math.min(60, Math.round(b / 3)), text: 'Nearly there. Hold it to the end.', kind: 'hard', rep: 'last' }] }),
    rest);
}
export const WHY_BUILDING = 'The target stays the same through each effort. You start at about 80 rpm and move up to about 95 rpm for the last part, so you practice pedaling quickly when your legs are already working hard.';

/** A descending ladder: efforts that get shorter, all at one target, each followed by the same rest. */
export function descending(label: string, lengths: number[], middle: number, rest: WorkoutStep, cues?: Cue[]): WorkoutStep[] {
  const n = lengths.length;
  return lengths.flatMap((min, k): WorkoutStep[] => [
    st(min, middle, { label: `${label} ${k + 1} of ${n}`, cues: k === 0 ? cues ?? [{ at: 0, text: n === 2 ? 'The longer of the two. Settle in.' : 'The longest of the set. Settle in.', kind: 'focus' }]
      : k === n - 1 ? [{ at: 0, text: n === 2 ? 'The shorter one, at the same target. Steady to the end.' : min < lengths[k - 1] ? 'The last and the shortest, at the same target. Steady to the end.' : 'The last one, at the same target. Steady to the end.', kind: 'hard' }]
      : [{ at: 0, text: min < lengths[k - 1] ? 'A little shorter now, at the same target. Keep it smooth.' : 'The same again. Keep it smooth.', kind: 'focus' }] }),
    { ...rest }]);
}
export const WHY_DESCENDING = 'Every effort has the same target. The longest come first, while you are fresh, and the shortest come last, when your legs are tired.';

/** Efforts that open with a minute well above their target, to bring the breathing up. On the road each is one steady effort: a minute is hard to hit there. */
export const fastStarts = (times: number, label: string, minutes: number, rest: WorkoutStep, cues?: Cue[]): WorkoutBlock =>
  rep(times, label,
    st(1, 1.18, { label: `${label}, fast start`, cues: [{ at: 0, text: 'Start hard: one minute well above the main target, to bring your breathing up.', kind: 'focus' }] }),
    st(minutes - 1, 1.075, { label: `${label}, settle`, cues: cues ?? [{ at: 0, text: 'Now settle, and hold this to the end.', kind: 'focus' }] }),
    rest);
export const WHY_FAST_STARTS = 'On the trainer, the first minute of each effort is harder than the rest. It brings your breathing up sooner, so you spend more of the effort breathing hard, which is what this ride is for.';

const WAVES = [
  { min: 25, cadence: 90, label: 'Zone 2', text: 'Easy pace at about 90 rpm. You should be able to talk in full sentences.' },
  { min: 10, cadence: 80, label: 'Zone 2, bigger gear', text: 'The same easy effort in a bigger gear: about 80 rpm. Still easy to talk.' },
  { min: 5, cadence: 100, label: 'Zone 2, quick pedaling', text: 'A lighter gear for five minutes, about 100 rpm. Keep your hips still. The effort does not go up.' },
];
/**
 * A long steady block in waves of cadence: 25, 10 and 5 minutes in turn at about 90, 80 and 100 rpm, at one easy effort.
 * Quick pedaling comes five minutes at a time: a quarter of an hour of it, again and again, is tiring for most riders.
 * A last piece under five minutes joins the one before. `cues` are timed from the start of the block, each said in
 * whichever wave it falls in.
 */
export function waves(minutes: number, middle = 0.657, cues: Cue[] = []): WorkoutStep[] {
  const out: WorkoutStep[] = [];
  for (let from = 0, k = 0; from < minutes; k++) {
    const w = WAVES[k % WAVES.length], left = minutes - from, len = left - w.min > 0 && left - w.min < 5 ? left : Math.min(left, w.min);
    const said = cues.filter((c) => c.at >= from * 60 && c.at < (from + len) * 60).map((c) => ({ ...c, at: c.at - from * 60 }));
    out.push(st(len, middle, { label: w.label, cadence: w.cadence, cues: [{ at: 0, text: w.text, kind: 'focus' }, ...said] }));
    from += len;
  }
  return out;
}
export const WHY_WAVES = 'The effort stays easy from beginning to end. Changing your cadence from time to time gives you something to do, and means your legs do not repeat exactly the same movement for hours.';

/** A set whose last rest runs into the easy or steady riding after it: that rest is written once, as part of what follows. */
export const setThen = (times: number, label: string, effort: (last: boolean) => WorkoutStep, between: WorkoutStep, after: WorkoutStep): WorkoutBlock[] =>
  [rep(times - 1, label, effort(false), between), effort(true), after];
