import { describe, expect, it } from 'vitest';
import { addDays } from './load';
import { stoppedReadings } from './stoppedReadings';
import type { Wellness } from './types';

const T = '2026-12-01';
const run = (from: string, n: number, w: Partial<Wellness>): Wellness[] => Array.from({ length: n }, (_, i) => ({ date: addDays(from, i), ...w }));
const join = (...lists: Wellness[][]): Wellness[] => { const m = new Map<string, Wellness>(); for (const l of lists) for (const w of l) m.set(w.date, { ...(m.get(w.date) ?? {}), ...w }); return [...m.values()]; };

describe('a reading that has stopped arriving', () => {
  it('is said when it used to come most days, a week has passed, and the others still come', () => {
    const w = join(run('2026-09-01', 92, { restingHr: 52, hrv: 30 }), run('2026-09-01', 55, { avgSleepingHr: 60 }));
    expect(stoppedReadings(w, T)).toEqual([{ field: 'avgSleepingHr', name: 'heart rate asleep', last: '2026-10-25', days: 37 }]);
  });
  it('is not said when everything stopped together (the device is simply not syncing), nor within the first week', () => {
    expect(stoppedReadings(run('2026-09-01', 55, { restingHr: 52, avgSleepingHr: 60 }), T)).toEqual([]);
    const w = join(run('2026-09-01', 92, { restingHr: 52 }), run('2026-09-01', 88, { avgSleepingHr: 60 }));
    expect(stoppedReadings(w, T)).toEqual([]);
  });
  it('is not said of a reading that only ever came now and then, nor long after', () => {
    const now = join(run('2026-09-01', 92, { restingHr: 52 }), [{ date: '2026-10-01', spO2: 96 }, { date: '2026-10-09', spO2: 95 }, { date: '2026-10-20', spO2: 96 }]);
    expect(stoppedReadings(now, T)).toEqual([]);
    const long = join(run('2026-01-01', 335, { restingHr: 52 }), run('2026-01-01', 100, { sleepScore: 80 }));
    expect(stoppedReadings(long, T)).toEqual([]);
  });
});
