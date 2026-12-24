import type { Workout, WorkoutBlock, WorkoutStep } from '../engine/types';
import { kindOf, middleOf } from '../engine/ranges';

type Cue = NonNullable<WorkoutStep['cues']>[number];

/**
 * In-ride cues for the Library's first 96 rides (10 Nov 2026, Part C batch 2), so every Library ride speaks in
 * the player. Written from each step's own effort and length, and only where a step has none: a ride's
 * hand-written cues always win. The words are general coaching, never a rider's number.
 */
const LABELLED: Array<[RegExp, string]> = [
  [/^warm/i, 'Ease in. Ride very gently and let your legs warm up.'],
  [/^pickup/i, 'A short pickup. Lift the pace, then settle back.'],
  [/^burst/i, 'Burst! Short and hard.'],
  [/^surge/i, 'A hard push. Keep it even until it ends.'],
  [/^hard start/i, 'Start hard to bring your breathing up, then settle.'],
  [/^sprint/i, 'Sprint! As hard as you can until it ends.'],
  [/^(blow out|hard five minutes)/i, 'Five hard minutes, so the test does not come as a shock.'],
  [/^high cadence|^spin-up/i, 'Spin it up: a quick cadence at an easy effort. Smooth, no bouncing.'],
  [/^climb/i, 'A climb. Seated, steady pressure to the top.'],
  [/^finish/i, 'The finish. Hold it to the end.'],
  [/^test, lap/i, 'The test. As hard as you can hold evenly to the end. Press lap at ten minutes.'],
  [/^test/i, 'The test. As hard as you can hold evenly to the end.'],
  [/^step \d|^stage \d/i, 'A step up. Hold it steady until the next one.'],
  [/^zone 2 for the rest|^zone 2 home/i, 'Zone 2 for the rest of the ride. Steady and easy.'],
  [/^tempo finish/i, 'Tempo to finish. Steady pressure.'],
  [/^tempo in the (bunch|group)/i, 'Tempo in the group. Stay near the front and ride smoothly.'],
];

function byEffort(s: WorkoutStep, afterWork: boolean, first: boolean, last: boolean): string {
  // By the kind of effort, which goes by the middle of the range, so a wider range never changes what is said.
  const kind = kindOf(middleOf(s));
  if (kind === 'recovery') {
    if (first) return 'Ease in. Ride very gently and let your legs warm up.';
    if (last) return 'The main part is done. Pedal easily to the end.';
    return afterWork ? 'Recover. Pedal easily and let your breathing settle.' : 'Easy. Keep the legs turning lightly.';
  }
  if (kind === 'endurance') return first ? 'Ease in at zone 2.' : 'Zone 2. Steady, and easy enough to talk.';
  if (kind === 'tempo') return 'Tempo: steady pressure, breathing deeper but controlled.';
  if (kind === 'sweetspot') return 'Sweet spot: firm, but an effort you can keep up. Relax your shoulders.';
  if (kind === 'threshold') return s.seconds < 120 ? 'A short hard effort. Lift the pace and hold it.' : 'Threshold: hard and steady. Settle in, and do not start too fast.';
  if (kind === 'vo2max') return s.seconds < 60 ? 'A short, hard effort. Go.' : 'VO2max: breathing hard. Hold it even; do not start too fast.';
  return s.seconds <= 20 ? 'Very hard and very short. Go.' : 'Very hard. Start strongly and keep it even.';
}

const isWork = (s: WorkoutStep) => !['recovery', 'endurance'].includes(kindOf(middleOf(s)));

function cuesFor(s: WorkoutStep, afterWork: boolean, first: boolean, last: boolean, inRepeat: number, more = false): Cue[] {
  const label = s.label ?? '';
  const text = LABELLED.find(([re]) => re.test(label))?.[1] ?? byEffort(s, afterWork, first, last);
  const out: Cue[] = [{ at: 0, text }];
  if (isWork(s) && s.seconds >= 8 * 60) out.push({ at: -60, text: 'Last minute. Hold it to the end.' });
  if (isWork(s) && inRepeat >= 3 && s.seconds >= 60) out.push({ at: 0, text: more ? 'The last of this set. The same effort as the others.' : 'The last one. Finish it as well as the first.', rep: 'last' });
  return out;
}

/** The ride with a cue on every step that had none. */
export function withAutoCues(w: Workout): Workout {
  if (w.kind !== 'ride') return w;
  const n = w.blocks.length;
  let prevWork = false;
  const blocks: WorkoutBlock[] = w.blocks.map((b, bi) => {
    if (b.kind === 'step') {
      const s = b.cues?.length ? b : { ...b, cues: cuesFor(b, prevWork, bi === 0, bi === n - 1, 0) };
      prevWork = isWork(b);
      return s;
    }
    // "The last one" is said only when no more hard riding follows the set.
    const more = w.blocks.slice(bi + 1).some((x) => (x.kind === 'step' ? [x] : x.steps).some((y) => isWork(y) && !/^(warm|cool)/i.test(y.label ?? '')));
    // Inside a repeat, the step before the first is the set's last step (from the second round on).
    const steps = b.steps.map((s, si) => {
      const before = si > 0 ? b.steps[si - 1] : b.steps[b.steps.length - 1];
      const afterWork = si > 0 ? isWork(before) : prevWork || (b.times > 1 && isWork(before));
      // "The last one" goes on the set's last hard step only, so an over-under says it once.
      const lastWork = b.steps.map(isWork).lastIndexOf(true);
      return s.cues?.length ? s : { ...s, cues: cuesFor(s, afterWork, false, false, si === lastWork ? b.times : 0, more) };
    });
    prevWork = isWork(b.steps[b.steps.length - 1]);
    return { ...b, steps };
  });
  return { ...w, blocks };
}
