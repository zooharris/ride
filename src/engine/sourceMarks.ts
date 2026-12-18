import type { Wellness } from './types';

/**
 * Where a reading's source changed (Sources, 11 Dec 2026): Today's small lines mark the day with a thin dotted upright
 * line, and so do the Lab's large charts (15 Dec 2026), in the same way and the same words.
 */
export const SOURCE_CHANGED = 'its source changed';
/** The dotted upright line's look, the same everywhere it is drawn. */
export const SOURCE_MARK = { stroke: 'var(--ink-3)', width: 1, dash: '2 2' } as const;

/** Which kind of reading in Sources each measure is read from (data/sources' kinds). */
export const SOURCE_KIND_OF: Record<string, string> = {
  hrv: 'hrv', restingHr: 'restingHr', sleep: 'sleep', sleepScore: 'sleep', sleepingHr: 'sleep', respiration: 'respiration', spo2: 'spO2', weight: 'weight', bodyFat: 'weight',
};

/**
 * The days a kind of reading came from another source than the reading before it, in date order. `has` limits it to
 * the days the measure has a reading (a day can hold another reading of the same kind but not this one).
 */
export function sourceChangeDays(wellness: Wellness[], kind: string, has: (date: string) => boolean = () => true): string[] {
  const out: string[] = [];
  let prev: string | undefined;
  for (const w of [...wellness].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const f = w.from?.[kind];
    if (!f || !has(w.date)) continue;
    if (prev && f !== prev) out.push(w.date);
    prev = f;
  }
  return out;
}

/** "HRV: its source changed on Dec 8" for a chart's description; empty when none. */
export const sourceChangedWords = (name: string | undefined, days: string[], day: (d: string) => string): string =>
  days.length ? `${name ? `${name}: ` : ''}${SOURCE_CHANGED} on ${days.map(day).join(', ')}` : '';
