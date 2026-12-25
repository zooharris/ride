import { renderIntervalsText, stepZone } from '../engine/workout';
import type { Ladders } from '../engine/zones';
import { stepName } from '../player/timeline';
import type { Basis, Workout, WorkoutStep } from '../engine/types';

/**
 * What is sent to a bike computer or watch, in words a rider can read (24 Dec 2026). The page showed the text the sending
 * writes for another machine ("- Recover 5m 10-55%"). Every range here is read back from that same text, so the words
 * can never say something other than what is sent; a step sent with no lower limit is "up to".
 */
export interface SentStep { name: string; time: string; target: string }
export interface SentGroup { times: number; name?: string; steps: SentStep[] }

/** "5 minutes", "1 minute 30 seconds", "1 hour 10 minutes". */
export function lengthWords(length: number): string {
  const sec = Math.round(length);
  const n = (v: number, one: string) => (v ? `${v} ${one}${v === 1 ? '' : 's'}` : '');
  return [n(Math.floor(sec / 3600), 'hour'), n(Math.floor((sec % 3600) / 60), 'minute'), n(sec % 60, 'second')].filter(Boolean).join(' ') || '0 seconds';
}

export function sentGroups(w: Workout, targets: Basis, ladders: Ladders): SentGroup[] {
  const of = targets === 'power' ? 'FTP' : 'threshold heart rate';
  const one = (st: WorkoutStep, set?: string): SentStep => {
    const line = renderIntervalsText({ ...w, blocks: [{ ...st, kind: 'step' }] } as Workout, targets, ladders);
    // The last one on the line: a step's own name can hold a percentage too.
    const range = [...line.matchAll(/(\d+)(?:-(\d+))?%/g)].pop();
    const target = st.allOut ? 'all out, with no target' : !range ? 'no target' : st.noFloor ? `up to ${range[2] ?? range[1]}% of ${of}` : range[2] ? `${range[1]}–${range[2]}% of ${of}` : `${range[1]}% of ${of}`;
    return { name: stepName(st, stepZone(st, ladders.power), set), time: lengthWords(st.seconds), target: `${target}${st.cadence ? `, ${st.cadence} rpm` : ''}` };
  };
  const out: SentGroup[] = [];
  for (const b of w.blocks) {
    if (b.kind === 'step') { const last = out[out.length - 1]; if (last?.times === 1) last.steps.push(one(b)); else out.push({ times: 1, steps: [one(b)] }); }
    else out.push({ times: b.times, name: b.label, steps: b.steps.map((s) => one(s, b.label ?? 'Set')) });
  }
  return out;
}
