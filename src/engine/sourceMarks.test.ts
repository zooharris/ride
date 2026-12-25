import { describe, expect, it } from 'vitest';
import { SOURCE_CHANGED, sourceChangeDays, sourceChangedWords } from './sourceMarks';
import { Measures } from './measures';
import type { Profile, Wellness } from './types';

/** Where a reading's source changed, for the Lab's large charts as for Today's lines (15 Dec 2026). */
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const W = (n: number, from: Record<string, string>, v: Partial<Wellness> = {}): Wellness => ({ date: day(n), hrv: 50, restingHr: 50, ...v, from } as Wellness);

describe('a change of source', () => {
  it('is the first day a reading came from another source than the reading before it', () => {
    const w = [W(3, { hrv: 'garmin' }), W(1, { hrv: 'intervals' }), W(2, { hrv: 'intervals' }), W(4, {}), W(5, { hrv: 'garmin' }), W(6, { hrv: 'intervals' })];
    expect(sourceChangeDays(w, 'hrv')).toEqual([day(3), day(6)]);
    expect(sourceChangeDays(w, 'restingHr')).toEqual([]);
  });
  it('counts only days the measure has a reading', () => {
    const w = [W(1, { hrv: 'a' }), W(2, { hrv: 'b' }), W(3, { hrv: 'a' })];
    expect(sourceChangeDays(w, 'hrv', (d) => d !== day(2))).toEqual([]);
  });
  it('is said in the same words as on Today', () => {
    expect(SOURCE_CHANGED).toBe('its source changed');
    expect(sourceChangedWords('HRV', [day(3)], (d) => d.slice(5))).toBe('HRV: its source changed on 12-03');
    expect(sourceChangedWords(undefined, [], (d) => d)).toBe('');
  });
  it('is known to the measures the Lab draws, by the kind of reading each is read from', () => {
    const wellness = [W(1, { hrv: 'intervals', sleep: 'garmin' }, { sleepSeconds: 25000 }), W(2, { hrv: 'garmin', sleep: 'garmin' }, { sleepSeconds: 26000 }), W(3, { hrv: 'garmin', sleep: 'health:Oura' }, { sleepSeconds: 27000 })];
    const M = new Measures({ rides: [], wellness, series: [], profile: { ftp: 200, lthr: 160, maxHr: 185 } as Profile, today: day(3), weekStartOf: (d) => d, weightUnit: 'kg', distUnit: 'km' });
    expect(M.sourceChanges('hrv')).toEqual([day(2)]);
    expect(M.sourceChanges('sleep')).toEqual([day(3)]);
    expect(M.sourceChanges('sleepScore')).toEqual([]);          // no sleep score on any day
    expect(M.sourceChanges('fitness')).toEqual([]);             // not a reading from a source
  });
});
