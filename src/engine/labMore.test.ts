import { describe, expect, it } from 'vitest';
import { dayKindName, monthlyBests, sessionKind, weeklyGain } from './labMore';
import type { Ride } from './types';

const ride = (o: Partial<Ride>): Ride => ({ id: 'a', date: '2026-05-04', startTime: '', name: 'r', type: 'Ride', sport: 'ride', seconds: 5400, ...o } as Ride);
const z = (...min: number[]) => min.map((m) => m * 60);

describe('the kind of a session', () => {
  it('names a ride for the hardest work it held a real amount of', () => {
    expect(sessionKind(ride({ powerZoneSeconds: z(10, 60, 10, 5, 1, 0, 0) }))).toBe('endurance');
    expect(sessionKind(ride({ powerZoneSeconds: z(10, 30, 35, 5, 1, 0, 0) }))).toBe('tempo');
    expect(sessionKind(ride({ powerZoneSeconds: z(10, 30, 35, 16, 1, 0, 0) }))).toBe('threshold');
    expect(sessionKind(ride({ powerZoneSeconds: z(10, 30, 5, 16, 9, 1, 0) }))).toBe('vo2');
    expect(sessionKind(ride({ seconds: 3600, powerZoneSeconds: z(20, 30, 2, 2, 2, 4.5, 2) }))).toBe('sprint');
  });
  it('does not call a long road ride a sprint day for the surges it gathered (29 Nov 2026)', () => {
    // Three hours, mostly endurance, with four minutes above VO2max over hills and out of junctions: 2% of the ride.
    expect(sessionKind(ride({ seconds: 10800, powerZoneSeconds: z(40, 110, 15, 6, 4, 3, 1) }))).toBe('endurance');
    // Two hours on rolling roads with six minutes of hard starts and hills (5%) is still an endurance ride (30 Nov 2026).
    expect(sessionKind(ride({ seconds: 7200, powerZoneSeconds: z(20, 75, 12, 5, 2, 4, 2) }))).toBe('endurance');
    // A sprint session is brief by design: it is known by the workout the calendar ties it to.
    expect(sessionKind(ride({ seconds: 3600, powerZoneSeconds: z(25, 28, 2, 1, 0, 3, 1) }), 'anaerobic')).toBe('sprint');
    expect(sessionKind(ride({ seconds: 3600, powerZoneSeconds: z(25, 28, 2, 1, 0, 3, 1) }))).toBe('endurance');
    // And a planned endurance ride with a few hard minutes in it is an endurance ride.
    expect(sessionKind(ride({ seconds: 5400, powerZoneSeconds: z(10, 50, 10, 5, 3, 9, 3) }), 'endurance')).toBe('endurance');
    // Eight minutes at VO2max in a four-hour ride (3%) do not make it a VO2max day either.
    expect(sessionKind(ride({ seconds: 14400, powerZoneSeconds: z(60, 150, 15, 6, 8, 1, 0) }))).toBe('endurance');
  });
  it('calls a short, easy ride recovery, and a long easy one endurance', () => {
    expect(sessionKind(ride({ seconds: 2400, powerZoneSeconds: z(30, 10) }))).toBe('recovery');
    expect(sessionKind(ride({ seconds: 7200, powerZoneSeconds: z(80, 40) }))).toBe('endurance');
  });
  it('sorts by heart rate when there is no power, and says other when there is neither', () => {
    expect(sessionKind(ride({ hrZoneSeconds: z(10, 30, 5, 20, 2) }))).toBe('threshold');
    expect(sessionKind(ride({}))).toBe('other');
  });
  it('keeps runs, strength and walks as themselves', () => {
    expect(sessionKind(ride({ sport: 'run' }))).toBe('run');
    expect(sessionKind(ride({ sport: 'strength' }))).toBe('strength');
  });
  it('names a day for its heaviest session', () => {
    expect(dayKindName([ride({ tss: 20, sport: 'strength' }), ride({ tss: 90, powerZoneSeconds: z(5, 30, 5, 20) })])).toBe('threshold');
    expect(dayKindName([])).toBeUndefined();
  });
});

describe('the best of each month', () => {
  it('keeps each month\'s best and marks records, never the first month', () => {
    const c = (date: string, w: number) => ({ id: date, date, w: [w] });
    const m = monthlyBests([c('2026-01-03', 300), c('2026-01-20', 310), c('2026-02-02', 305), c('2026-03-09', 320)], 0);
    expect(m.map((x) => x.best)).toEqual([310, 305, 320]);
    expect(m.map((x) => x.record)).toEqual([false, false, true]);
  });
});

describe('fitness gained each week', () => {
  it('is the last day of the week against the day before it began', () => {
    const series = Array.from({ length: 21 }, (_, k) => ({ date: `2026-05-${String(k + 1).padStart(2, '0')}`, ctl: 50 + k, atl: 0, tsb: 0 }));
    const g = weeklyGain(series, '2026-05-04', '2026-05-17', (d) => d <= '2026-05-10' ? '2026-05-04' : '2026-05-11');
    expect(g).toEqual([{ start: '2026-05-04', gain: 7 }, { start: '2026-05-11', gain: 7 }]);
  });
});

describe('the best of each week or month, for the Records chart', () => {
  const c = (id: string, date: string, v: number) => ({ id, date, w: [v] });
  const month = (d: string) => d.slice(0, 7);
  it('keeps the best of each span and marks the spans in which a record was set', async () => {
    const { spanBests } = await import('./labMore');
    const by = spanBests([c('a', '2026-01-05', 200), c('b', '2026-01-20', 210), c('c', '2026-02-03', 205), c('d', '2026-03-02', 220), c('e', '2026-03-20', 215)], 0, month);
    expect([...by.values()].map((b) => [b.key, b.best, b.record, b.id])).toEqual([['2026-01', 210, false, 'b'], ['2026-02', 205, false, 'c'], ['2026-03', 220, true, 'd']]);
  });
  it('a span stays a record when a later ride in it is higher still, and when a lower ride follows', async () => {
    const { spanBests } = await import('./labMore');
    const by = spanBests([c('a', '2026-01-05', 200), c('b', '2026-02-01', 210), c('c', '2026-02-10', 230), c('d', '2026-02-20', 190)], 0, month);
    expect(by.get('2026-02')).toMatchObject({ best: 230, record: true, id: 'c' });
  });
});
