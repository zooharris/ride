import { describe, expect, it } from 'vitest';
import { FAST_RIDE_M, boardRow, lineHistory, recordLines, topSpeed } from './recordBoard';
import { CURVE_SECONDS } from './progress';
import type { Ride } from './types';

const ride = (id: string, date: string, o: Partial<Ride> = {}): Ride => ({ id, date, startTime: `${date}T08:00:00`, name: id, type: 'Ride', sport: 'ride', seconds: 3600, ...o } as Ride);
const week = (d: string) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
const line = (lines: ReturnType<typeof recordLines>, key: string) => lines.find((l) => l.key === key);

describe('top speed, with a GPS jump left out', () => {
  it('is the fastest speed held for three seconds', () => {
    const time = Array.from({ length: 60 }, (_, i) => i), v: number[] = time.map((i) => (i >= 20 && i < 25 ? 15 : 8));
    expect(topSpeed(time, v)).toBe(15);
    v[40] = 60;                                      // one wild second
    expect(topSpeed(time, v)).toBe(15);
    v[41] = 60;                                      // two: still not three
    expect(topSpeed(time, v)).toBe(15);
  });
  it('is nothing with no speed, and does not bridge a gap in the recording', () => {
    expect(topSpeed([0, 1, 2], [0, 0, 0])).toBeUndefined();
    expect(topSpeed([0, 1, 60, 61], [20, 20, 20, 20])).toBeUndefined();
  });
});

describe('the record lines a rider has', () => {
  const rides = [
    ride('a', '2026-03-02', { distanceM: 80000, elevationM: 900, averageSpeedMs: 7.5, tss: 150, workKj: 1800, maxHr: 171 }),
    ride('b', '2026-03-03', { distanceM: 40000, elevationM: 300, averageSpeedMs: 8.4, tss: 90, maxHr: 168 }),
    ride('c', '2026-03-04', { distanceM: 20000, averageSpeedMs: 9.9, tss: 40 }),                       // too short to be a fastest ride
    ride('z', '2026-03-10', { type: 'VirtualRide', distanceM: 120000, elevationM: 2000, averageSpeedMs: 11, tss: 60, seconds: 7200 }),
    ride('car', '2026-03-11', { distanceM: 300000, averageSpeedMs: 25, notTraining: 'drive' }),
  ];
  const w = (v: number) => CURVE_SECONDS.map((s) => (s === 1200 ? v : 0));
  const curves = [{ id: 'a', date: '2026-03-02', w: w(210), hrc: w(150), vmax: 16.2 }, { id: 'b', date: '2026-03-03', w: w(220), vmax: 14 }, { id: 'z', date: '2026-03-10', w: w(230), vmax: 19 }];
  const lines = recordLines(rides, curves, week);
  it('counts distance, climbing and speed outdoors only, and lists indoor top speed apart', () => {
    expect(Math.max(...line(lines, 'dist')!.points.map((p) => p.value))).toBe(80000);
    expect(Math.max(...line(lines, 'climb')!.points.map((p) => p.value))).toBe(900);
    expect(line(lines, 'vout')!.points.map((p) => p.id)).toEqual(['a', 'b']);
    expect(line(lines, 'vin')!.points.map((p) => p.id)).toEqual(['z']);
    expect(line(lines, 'time')!.points.some((p) => p.id === 'z')).toBe(true);        // time counts a trainer ride
  });
  it('takes the fastest ride only from rides of 20 miles or more, and never a drive', () => {
    expect(line(lines, 'fast')!.points.map((p) => p.id)).toEqual(['a', 'b']);
    expect(FAST_RIDE_M).toBeGreaterThan(32000);
    expect(lines.every((l) => l.points.every((p) => p.id !== 'car'))).toBe(true);
  });
  it('leaves out a line the rider has nothing for', () => {
    expect(line(lines, 'p5')).toBeUndefined();
    expect(line(lines, 'p1200')!.points.length).toBe(3);
    expect(line(lines, 'h1200')!.points.length).toBe(1);
  });
  it('adds weeks and months up, and finds the longest run of days', () => {
    expect(line(lines, 'wdist')!.points).toEqual([{ date: '2026-03-02', value: 140000 }]);
    expect(line(lines, 'mtime')!.points[0]).toEqual({ date: '2026-03-01', value: 3600 * 3 + 7200 });
    expect(line(lines, 'streak')!.points).toEqual([{ date: '2026-03-04', value: 3 }]);
  });
});

describe('a line of the scoreboard, and its history', () => {
  const l = { key: 'p1200', group: 'power' as const, label: '20 min', unit: 'W' as const, points: [{ date: '2025-06-01', value: 230, id: 'old' }, { date: '2026-09-10', value: 221, id: 's' }, { date: '2026-11-29', value: 225, id: 'n' }] };
  it('sets the record beside the best in the period', () => {
    const r = boardRow(l, '2026-06-01', '2026-11-30', '2025-01-01');
    expect(r.record.id).toBe('old'); expect(r.period!.id).toBe('n'); expect(r.share).toBeCloseTo(225 / 230); expect(r.isNew).toBe(false);
  });
  it('calls it new only when the record was set in the period and there was history before', () => {
    const top = { ...l, points: [...l.points, { date: '2026-11-30', value: 240, id: 'x' }] };
    expect(boardRow(top, '2026-06-01', '2026-11-30', '2025-01-01').isNew).toBe(true);
    // Matching an old record is not a new one.
    expect(boardRow({ ...l, points: [...l.points, { date: '2026-11-30', value: 230, id: 'tie' }] }, '2026-06-01', '2026-11-30', '2025-01-01').isNew).toBe(false);
    expect(boardRow(top, '2026-06-01', '2026-11-30', '2026-06-01').isNew).toBe(false);
    expect(boardRow(l, '2027-01-01', '2027-02-01', '2025-01-01').period).toBeUndefined();
  });
  it('gives the best of each month, marking the months that set a record', () => {
    const h = lineHistory({ ...l, points: [...l.points, { date: '2026-11-30', value: 240, id: 'x' }] }, (d) => d.slice(0, 7));
    expect(h.get('2026-09')).toMatchObject({ best: 221, record: false });
    expect(h.get('2026-11')).toMatchObject({ best: 240, record: true, id: 'x' });
  });
});
