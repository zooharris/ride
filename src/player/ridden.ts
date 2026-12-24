/**
 * What was really ridden of a workout, for the player's screens (24 Dec 2026): which parts were skipped, how a step is
 * counted, and how heart rate has moved. Pure, so it is tested.
 */
import type { Sample } from './types';
import type { TimelineStep } from './timeline';

/** The parts of the workout jumped over, in seconds of the workout: where one second ridden is not followed by the next. */
export function skippedSpans(samples: Pick<Sample, 'p'>[], position?: number): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [];
  let at = 0;
  for (const s of samples) {
    if (s.p == null) return [];
    if (s.p > at + 1) out.push({ from: at, to: s.p });
    at = Math.max(at, s.p + 1);
  }
  // A step skipped this moment: the ride's place has moved on, and no second has been ridden there yet.
  if (samples.length && position != null && position > at + 1) out.push({ from: at, to: position });
  return out;
}

/** Whether most of a step was skipped. */
export const wasSkipped = (step: Pick<TimelineStep, 'start' | 'end'>, spans: Array<{ from: number; to: number }>): boolean =>
  spans.reduce((n, x) => n + Math.max(0, Math.min(step.end, x.to) - Math.max(step.start, x.from)), 0) > (step.end - step.start) / 2;

/** The readings between skips, so that no line is drawn across a part nobody rode. */
export function runs<T extends Pick<Sample, 'p'>>(samples: T[]): T[][] {
  const out: T[][] = [];
  samples.forEach((s, i) => {
    const before = samples[i - 1];
    if (!before || (s.p != null && before.p != null && s.p > before.p + 2)) out.push([s]); else out[out.length - 1].push(s);
  });
  return out;
}

/**
 * "Step 2 of 12", "Before the ramp" or "Ramp step 3". A ramp test goes on until the rider stops, so until then it has no number of steps:
 * the player lays out far more than anyone rides, and used to count them ("Step 1 of 62").
 */
export function stepCaption(step: TimelineStep, tl: TimelineStep[]): string {
  if (step.ramp) return `Ramp step ${step.ramp}`;
  if (tl[tl.length - 1]?.rampOpen) return 'Before the ramp';
  return `Step ${step.index + 1} of ${tl.length}${step.setNote ? ` · ${step.setNote}` : ''}`;
}

const END_S = 15;
/**
 * How heart rate has moved over the last ten minutes, or over the ride so far: the average of the newest fifteen seconds
 * against that of the first fifteen of the same time. Undefined with under a minute to go on. (It used to give the change
 * of the last two minutes, by two single readings, under the words "Last 10 minutes".)
 */
export function heartMove(samples: Pick<Sample, 'hr'>[]): { minutes: number; change: number; words: string } | undefined {
  const span = samples.slice(-600);
  const hr = (xs: Pick<Sample, 'hr'>[]) => { const ys = xs.map((s) => s.hr).filter((x): x is number => x != null && x > 0); return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : undefined; };
  if (span.length < 60) return undefined;
  const a = hr(span.slice(0, END_S)), b = hr(span.slice(-END_S));
  if (a == null || b == null) return undefined;
  const minutes = Math.floor(span.length / 60), change = Math.round(b - a);
  const ago = minutes === 1 ? 'a minute ago' : `${minutes} minutes ago`;
  return { minutes, change, words: Math.abs(change) < 2 ? `About the same as ${ago}` : `${Math.abs(change)} bpm ${change > 0 ? 'higher' : 'lower'} than ${ago}` };
}
