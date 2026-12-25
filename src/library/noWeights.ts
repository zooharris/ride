import type { Exercise } from '../engine/types';

/**
 * The words of a strength session that needs no equipment (25 Dec 2026, the third tester's fault 21). Its exercises are
 * shared with sessions that have a bench and weights, and carried their words: a rider who had ticked "Bodyweight only" was
 * told to put a foot on the bench and to reach a dumbbell toward the floor. What one does without is said here.
 */
const CUES: Record<string, string> = {
  'Bulgarian split squat': 'Rear foot on a sturdy chair or a step behind you, front shin vertical, lower straight down until the rear knee nearly touches, drive up.',
  'Single-leg Romanian deadlift': 'One foot down, hinge forward and reach your hands toward the floor as the other leg rises behind; keep the hips level.',
  'Step-up onto bench': 'Whole foot on a stair or a solid step, drive up without pushing off the back leg, control the way down.',
  'Walking lunge': 'Take a long step forward, lower until the back knee nearly touches, front shin vertical, and step through into the next.',
  'Russian twist': 'Sit with knees bent, heels down, lean back about 45 degrees with a straight back; turn the chest and hands side to side, knees still.',
  'Low box jump, step down': 'Stand close to a low, solid step, swing the arms and jump up, landing softly with the whole foot. Step down; never jump down. Full rest.',
  'Single-leg squat to a bench': 'Stand in front of a sturdy chair on one leg, the other held forward; sit back to the seat under control, then stand on the one leg without rocking. Use a higher seat to start.',
  'Copenhagen side plank': 'Side plank with the top leg on a sturdy chair and the bottom leg lifted to meet it. Start with the knee on the chair, not the foot; move to the foot when it is easy.',
};
const LOADS: Array<[RegExp, string]> = [
  [/^Moderate: leave (.*?) reps in reserve; learn the movement first$/, 'Slow and controlled: leave $1 reps in reserve; learn the movement first'],
  [/^Heavier: leave (.*)$/, 'Slower on the way down: leave $1'],
  [/^Moderate weight, up fast/, 'Up fast'],
  [/^Build weights, fewer sets: keeps/, 'Fewer sets: keeps'],
  [/^Build weights, moved fast, fewer sets$/, 'Moved fast, fewer sets'],
  [/^Build weights, fewer sets$/, 'Fewer sets'],
  [/; balance before weight$/, '; balance first'],
  [/^Add weight once every rep is steady; slow on the way down$/, 'Every rep steady, and slow on the way down'],
];
export const withoutWeights = (e: Exercise): Exercise => ({ ...e, ...(CUES[e.name] ? { cue: CUES[e.name] } : {}), ...(e.load ? { load: LOADS.reduce((l, [was, is]) => l.replace(was, is), e.load) } : {}) });
/** What the hard kind of strength work is, where it is not a few heavy reps: without weights, or while the movements are learned. */
export const NOT_HEAVY = 'Strength work builds muscle and tendon strength, which riding alone never builds, and which fades fastest with age.';
