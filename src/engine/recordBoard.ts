/**
 * Records as a scoreboard (approved by Todd from the mockups, 29 Nov 2026, night). The page was power only, and tried
 * to answer three questions with one chart. Now every record is one line: what it is, each time it was reached (a
 * ride, or a week or month), and from those the rider's record, their best in the period chosen, and how the best of
 * each week or month has moved. Four groups: power, rides, weeks and months, heart rate. Running is not part of it.
 *
 * Stated general rules, written on the page:
 * - distance, climbing and speed count outdoor rides only (a trainer's are estimates); indoor top speed is listed apart;
 * - the fastest ride is the average speed of a whole outdoor ride of FAST_RIDE_M or more;
 * - top speed is the fastest speed held for TOP_SPEED_SECONDS, which leaves a GPS jump out.
 */
import { metricNames, midSentence, rideLoad } from './metrics';
import type { Ride } from './types';
import { CURVE_SECONDS } from './progress';
import { RECORD_EFFORTS } from './progressMore';
import { spanBests, type SpanBest } from './labMore';

export type RecordGroup = 'power' | 'rides' | 'weeks' | 'heart';
export type RecordUnit = 'W' | 'distance' | 'time' | 'climb' | 'speed' | 'load' | 'kJ' | 'bpm' | 'days';
export interface RecordPoint { date: string; value: number; /** The ride that set it; none for a week, a month or a run of days. */ id?: string }
export interface RecordLine { key: string; group: RecordGroup; label: string; sub?: string; unit: RecordUnit; points: RecordPoint[] }

export const GROUP_NAME: Record<RecordGroup, string> = { power: 'Power', rides: 'Rides', weeks: 'Weeks and months', heart: 'Heart rate' };
/** The shortest outdoor ride whose average speed counts as a "fastest ride": 20 miles. */
export const FAST_RIDE_M = 32187;
/** Top speed is the fastest speed held this long. */
export const TOP_SPEED_SECONDS = 3;

const indoors = (r: Ride) => /virtual|indoor|trainer/i.test(r.type ?? '');

/** The fastest speed held for TOP_SPEED_SECONDS, in metres a second: a single wild reading, as a GPS jump is, cannot set it. */
export function topSpeed(time: number[], velocity: Array<number | null | undefined>): number | undefined {
  let best = 0;
  for (let i = 0, lo = 0; i < time.length; i++) {
    while (time[i] - time[lo] > TOP_SPEED_SECONDS - 1) lo++;
    if (time[i] - time[lo] < TOP_SPEED_SECONDS - 1) continue;      // not yet a full stretch (or a gap in the recording)
    let min = Infinity;
    for (let k = lo; k <= i; k++) { const v = velocity[k]; min = v != null && v > 0 ? Math.min(min, v) : 0; }
    if (min > best) best = min;
  }
  return best > 0 ? Math.round(best * 100) / 100 : undefined;
}

type Curve = { id: string; date: string; w?: number[]; hrc?: number[]; vmax?: number };

/** Every record line the rider has anything for, in the order shown. */
export function recordLines(rides: Ride[], curves: Curve[], weekStartOf: (d: string) => string): RecordLine[] {
  const out: RecordLine[] = [];
  const add = (l: RecordLine) => { l.points = l.points.filter((p) => p.value > 0).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); if (l.points.length) out.push(l); };
  const bike = rides.filter((r) => r.sport === 'ride' && !r.notTraining && !r.log), outside = bike.filter((r) => !indoors(r));
  const kind = new Map(bike.map((r) => [r.id, indoors(r)]));
  const of = (list: Ride[], get: (r: Ride) => number | undefined): RecordPoint[] => list.map((r) => ({ date: r.date, value: get(r) ?? 0, id: r.id }));

  // Power: the best at six lengths of effort.
  for (const e of RECORD_EFFORTS) add({ key: `p${e.seconds}`, group: 'power', label: e.label, unit: 'W', points: curves.map((c) => ({ date: c.date, value: c.w?.[e.idx] ?? 0, id: c.id })) });

  // Rides.
  add({ key: 'dist', group: 'rides', label: 'Longest ride', sub: 'by distance, outdoors', unit: 'distance', points: of(outside, (r) => r.distanceM) });
  add({ key: 'time', group: 'rides', label: 'Longest ride', sub: 'by time', unit: 'time', points: of(bike, (r) => r.seconds) });
  add({ key: 'climb', group: 'rides', label: 'Most climbing', sub: 'in one ride, outdoors', unit: 'climb', points: of(outside, (r) => r.elevationM) });
  add({ key: 'fast', group: 'rides', label: 'Fastest ride', sub: 'average, outdoors', unit: 'speed', points: of(outside.filter((r) => (r.distanceM ?? 0) >= FAST_RIDE_M), (r) => r.averageSpeedMs) });
  add({ key: 'vout', group: 'rides', label: 'Top speed', sub: `outdoors, held ${TOP_SPEED_SECONDS} s`, unit: 'speed', points: curves.filter((c) => kind.get(c.id) === false).map((c) => ({ date: c.date, value: c.vmax ?? 0, id: c.id })) });
  add({ key: 'vin', group: 'rides', label: 'Top speed', sub: 'indoors', unit: 'speed', points: curves.filter((c) => kind.get(c.id) === true).map((c) => ({ date: c.date, value: c.vmax ?? 0, id: c.id })) });
  add({ key: 'load', group: 'rides', label: `Biggest ${midSentence(metricNames().load)}`, sub: 'in one ride', unit: 'load', points: of(bike, (r) => rideLoad(r)) });
  add({ key: 'work', group: 'rides', label: 'Most work', sub: 'in one ride', unit: 'kJ', points: of(bike, (r) => r.workKj) });

  // Weeks and months: riding added up, each week or month a point on its first day.
  const sums = (keyOf: (d: string) => string, list: Ride[], get: (r: Ride) => number | undefined): RecordPoint[] => {
    const by = new Map<string, number>();
    for (const r of list) by.set(keyOf(r.date), (by.get(keyOf(r.date)) ?? 0) + (get(r) ?? 0));
    return [...by].map(([date, value]) => ({ date, value }));
  };
  const month = (d: string) => `${d.slice(0, 7)}-01`;
  add({ key: 'wtime', group: 'weeks', label: 'Biggest week', sub: 'by riding time', unit: 'time', points: sums(weekStartOf, bike, (r) => r.seconds) });
  add({ key: 'wdist', group: 'weeks', label: 'Biggest week', sub: 'by distance, outdoors', unit: 'distance', points: sums(weekStartOf, outside, (r) => r.distanceM) });
  add({ key: 'wclimb', group: 'weeks', label: 'Biggest week', sub: 'by climbing, outdoors', unit: 'climb', points: sums(weekStartOf, outside, (r) => r.elevationM) });
  add({ key: 'wload', group: 'weeks', label: 'Biggest week', sub: `by ${midSentence(metricNames().load)}`, unit: 'load', points: sums(weekStartOf, bike, (r) => rideLoad(r)) });
  add({ key: 'mtime', group: 'weeks', label: 'Biggest month', sub: 'by riding time', unit: 'time', points: sums(month, bike, (r) => r.seconds) });
  add({ key: 'mdist', group: 'weeks', label: 'Biggest month', sub: 'by distance, outdoors', unit: 'distance', points: sums(month, outside, (r) => r.distanceM) });
  // The longest run of days in a row with a ride: each run a point on its last day.
  const days = [...new Set(bike.map((r) => r.date))].sort(), runs: RecordPoint[] = [];
  let n = 0;
  days.forEach((d, i) => {
    const next = days[i + 1], gap = next ? Math.round((Date.parse(`${next}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 864e5) : 0;
    n += 1;
    if (gap !== 1) { if (n >= 2) runs.push({ date: d, value: n }); n = 0; }
  });
  add({ key: 'streak', group: 'weeks', label: 'Days in a row', sub: 'with a ride', unit: 'days', points: runs });

  // Heart rate: the highest held at four lengths, and the highest reached.
  for (const s of [60, 300, 1200, 3600]) { const idx = CURVE_SECONDS.indexOf(s); add({ key: `h${s}`, group: 'heart', label: `${s / 60} min`, sub: 'highest heart rate held', unit: 'bpm', points: curves.map((c) => ({ date: c.date, value: c.hrc?.[idx] ?? 0, id: c.id })) }); }
  add({ key: 'hmax', group: 'heart', label: 'Highest reached', sub: 'in one ride', unit: 'bpm', points: of(bike, (r) => r.maxHr) });
  return out;
}

export interface BoardRow { line: RecordLine; record: RecordPoint; period?: RecordPoint; /** The period's best as a share of the record. */ share?: number; /** The record was set in the period, with history before it. */ isNew: boolean }

/** One line of the scoreboard: the record, the best in the period, and how close. A tie goes to the earlier date, so matching an old record is not a new one. */
export function boardRow(line: RecordLine, from: string, to: string, historyStart: string): BoardRow {
  const best = (list: RecordPoint[]) => list.reduce<RecordPoint | undefined>((b, p) => (!b || p.value > b.value ? p : b), undefined);
  const record = best(line.points.filter((p) => p.date <= to)) ?? line.points[0];
  const period = best(line.points.filter((p) => p.date >= from && p.date <= to));
  return { line, record, period, share: period ? period.value / record.value : undefined, isNew: !!period && record.date >= from && historyStart < from };
}

/** The best of each week or month for one line, with the weeks or months in which a record was set marked. */
export function lineHistory(line: RecordLine, keyOf: (date: string) => string): Map<string, SpanBest> {
  return spanBests(line.points.map((p) => ({ id: p.id ?? '', date: p.date, w: [p.value] })), 0, keyOf);
}
