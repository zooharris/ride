/**
 * A workout's steps, listed the way the workout is built (board 262, Todd 6 Dec): a repeated set gets a heading with
 * its count, its steps sit under it against a line, and whatever comes after the set stands outside it. Cockpit never
 * folds steps together by itself: the list follows the workout's own blocks, so it is right for every workout.
 */
import type { Workout } from '../cycling/engine/types';
import type { TimelineStep } from '../cycling/player/timeline';

/** One entry of the list: a single step, or a repeated set with the steps of one time round. */
export type StepEntry =
  | { kind: 'step'; s: TimelineStep }
  | { kind: 'set'; label: string; times: number; perRound: number; steps: TimelineStep[]; first: number; size: number };

/**
 * The list's entries, from the workout's blocks matched one for one against its timeline. A set done once is listed as
 * plain steps. If the two ever disagree (a ramp test, whose steps are made as it is ridden), every step is listed plainly
 * in riding order, which is never wrong.
 */
export function stepEntries(workout: Workout, tl: TimelineStep[]): StepEntry[] {
  const plain = (): StepEntry[] => tl.map((s) => ({ kind: 'step', s }));
  if (workout.test === 'ramp') return plain();
  const out: StepEntry[] = [];
  let i = 0;
  for (const b of workout.blocks) {
    if (b.kind === 'step') { if (!tl[i]) return plain(); out.push({ kind: 'step', s: tl[i++] }); continue; }
    const size = b.steps.length, times = Math.max(1, b.times);
    if (i + size * times > tl.length) return plain();
    if (times === 1) { for (let k = 0; k < size; k++) out.push({ kind: 'step', s: tl[i + k] }); i += size; continue; }
    const steps = tl.slice(i, i + size);
    out.push({ kind: 'set', label: b.label || 'Set', times, perRound: steps.reduce((t, s) => t + s.seconds, 0), steps, first: i, size });
    i += size * times;
  }
  return i === tl.length ? out : plain();
}

/** A step's length as a rider reads it: "45 s", "3 min", "2:30 min", "1 h 05". */
export const stepLength = (secs: number): string => {
  const s = Math.round(secs);
  if (s < 60) return `${s} s`;
  if (s >= 3600) { const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; }
  return s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s / 60} min`;
};

/** Where the rider is, for marking the list while riding: the timeline index of the step being ridden. */
type State = 'done' | 'now' | '';

/**
 * The list. `band` gives a step's target in words; `colour` its swatch. With `now` (while riding), finished steps are
 * dimmed, the current one is marked with its time left, and a set says which time round the rider is on.
 */
export function StepList({ workout, tl, band, colour, now, left }: { workout: Workout; tl: TimelineStep[]; band: (s: TimelineStep) => string; colour: (s: TimelineStep) => string; now?: number; left?: string }) {
  const entries = stepEntries(workout, tl);
  const state = (index: number): State => (now == null ? '' : index < now ? 'done' : index === now ? 'now' : '');
  const row = (s: TimelineStep, index: number, inSet: boolean) => {
    const st = state(index);
    return (
      <div class={`sl-row${inSet ? ' in-set' : ''}${st ? ` ${st}` : ''}`}>
        <i style={{ background: colour(s) }} />
        <div class="sl-words"><b>{s.name}</b>{s.cadence ? <span>{s.cadence} rpm</span> : null}{st === 'now' && left ? <em>now · {left} left</em> : null}</div>
        <span class="sl-len">{stepLength(s.seconds)}</span>
        <b class="sl-target">{band(s)}</b>
      </div>
    );
  };
  return (
    <div class="step-list">
      {entries.map((e) => {
        if (e.kind === 'step') return row(e.s, e.s.index, false);
        // While riding inside a set, its steps are shown for the time round the rider is on.
        const inside = now != null && now >= e.first && now < e.first + e.size * e.times;
        const round = inside ? Math.floor((now! - e.first) / e.size) : now != null && now >= e.first + e.size * e.times ? e.times - 1 : 0;
        const allDone = now != null && now >= e.first + e.size * e.times;
        return (
          <div class={`sl-set${allDone ? ' done' : ''}`}>
            <div class="sl-head"><b>{e.label} × {e.times}</b><span> · {stepLength(e.perRound)} each{inside ? ` · ${/^set\b/i.test(e.label) ? '' : 'set '}${round + 1} of ${e.times}` : ''}</span></div>
            <div class="sl-body">{e.steps.map((s, j) => row(s, e.first + round * e.size + j, true))}</div>
          </div>
        );
      })}
    </div>
  );
}
