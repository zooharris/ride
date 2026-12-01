import type { PowerCurve } from '../data/db';
import { CURVE_SECONDS } from './progress';
import { repeatGroups, type RepeatGroup } from './compareRides';
import type { Ride } from './types';
import { EARLY_SECONDS, LINE_MIN, NEAR, type SteadyPoint } from './zoneCheck';

/**
 * "Have I improved?", answered (approved by Todd from the mockups, 30 Nov 2026). The period chosen is set against the
 * same length of time before it, on four kinds of evidence, each like for like:
 *
 *  - the power the rider can hold (the average of their three best rides at each length);
 *  - what the same work costs (heart rate at the same power, from steady riding only);
 *  - how they last (the best 20 minutes after an hour's worth of work, as a share of the best 20 minutes before it);
 *  - the same thing done again (watts per heartbeat on repeated workouts and rides alike).
 *
 * A change counts only when it is larger than the rider's own figures could produce by chance: "counts beyond" is
 * worked from how much their own efforts vary and how many there are, with a small stated floor for what a power
 * meter or a heart strap can tell apart. Too few efforts reads "not enough to say"; nothing is guessed, and nothing
 * here is shaped around one rider.
 */

export type Reading = 'up' | 'same' | 'down' | 'mixed' | 'few';
export type LineKey = 'power' | 'cost' | 'last' | 'repeat';

/** General rules, stated on the page. */
export const IMPROVED = {
  /** The lengths of effort judged, in seconds, and the one shown on the line when it can be judged. */
  lengths: [5, 60, 300, 1200, 3600], shown: 1200,
  /** The best rides averaged at each length, and how many of the best give the spread. */
  best: 3, spreadOf: 5,
  /** The smallest change that counts whatever the spread: a power meter's accuracy, a beat, a point, a percent. */
  floorPower: 0.015, floorBeats: 1, floorPoints: 1, floorRepeat: 1,
  /** The fewest steady efforts, long rides and repeats in each period before a line is judged. */
  minEfforts: 5, minLong: 3, minRepeats: 3,
};

export interface Sample { v: number; id: string; date: string; /** Cost: the power held. */ watts?: number; /** Cost: the heart rate as measured, before it is set to the common power. */ hr?: number }
export interface LengthRead { seconds: number; before?: number; now?: number; change?: number; beyond?: number; reading: Reading; nBefore: number; nNow: number }
export interface ImprovedLine {
  key: LineKey;
  reading: Reading;
  before?: number; now?: number;
  /** now minus before, in the line's own unit. */
  change?: number;
  /** The size a change must pass to count. */
  beyond?: number;
  /** Efforts (or rides, or repeats) behind each side. */
  nBefore: number; nNow: number;
  samplesBefore: Sample[]; samplesNow: Sample[];
  /** Power: each length. */
  lengths?: LengthRead[];
  /** Power: the length shown on the line. Cost: the power the heart rates are set to. */
  at?: number;
  /** Cost: the beats added for each watt, shared by both periods. */
  slope?: number;
  /** Cost: the range of power the efforts cover. */
  span?: [number, number];
  /** Repeats: each repeated thing with an attempt in both periods, and its change in percent. */
  groups?: Array<{ group: RepeatGroup; change: number; nBefore: number; nNow: number }>;
  /** Rides behind the line, newest first. */
  rideIds: string[];
}

const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
const sd = (xs: number[]) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(xs.reduce((t, x) => t + (x - m) ** 2, 0) / (xs.length - 1)); };
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** The change in the average of two sets that chance alone would rarely exceed: twice the standard error of the difference. */
const chance = (a: number[], b: number[]) => {
  const na = a.length, nb = b.length;
  const pooled = Math.sqrt((((na - 1) * sd(a) ** 2) + ((nb - 1) * sd(b) ** 2)) / Math.max(1, na + nb - 2));
  return 2 * pooled * Math.sqrt(1 / na + 1 / nb);
};
const read = (change: number, beyond: number, higherIsBetter: boolean): Reading => (Math.abs(change) <= beyond ? 'same' : (change > 0) === higherIsBetter ? 'up' : 'down');
const within = (d: string, from: string, to: string) => d >= from && d <= to;

/** The period before: the same number of days, ending the day before `from`. */
export function periodBefore(from: string, to: string): { from: string; to: string } {
  const day = 86400000, a = Date.parse(from + 'T00:00:00Z'), b = Date.parse(to + 'T00:00:00Z');
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(a - (b - a) - day), to: iso(a - day) };
}

function powerLine(curves: PowerCurve[], now: [string, string], before: [string, string]): ImprovedLine {
  const lengths: LengthRead[] = IMPROVED.lengths.map((seconds) => {
    const i = CURVE_SECONDS.indexOf(seconds);
    const top = (p: [string, string]) => curves.filter((c) => within(c.date, p[0], p[1]) && (c.w[i] ?? 0) > 0).map((c) => c.w[i]).sort((x, y) => y - x);
    const b = top(before), n = top(now);
    const out: LengthRead = { seconds, reading: 'few', nBefore: b.length, nNow: n.length };
    if (b.length < IMPROVED.best || n.length < IMPROVED.best) return out;
    out.before = mean(b.slice(0, IMPROVED.best)); out.now = mean(n.slice(0, IMPROVED.best));
    out.change = out.now - out.before;
    out.beyond = Math.max(IMPROVED.floorPower * out.before, sd(b.slice(0, IMPROVED.spreadOf)));
    out.reading = read(out.change, out.beyond, true);
    return out;
  });
  const judged = lengths.filter((l) => l.reading !== 'few');
  const ups = judged.filter((l) => l.reading === 'up').length, downs = judged.filter((l) => l.reading === 'down').length;
  const shown = judged.find((l) => l.seconds === IMPROVED.shown) ?? judged[judged.length - 1];
  const ids = (p: [string, string]) => curves.filter((c) => within(c.date, p[0], p[1]) && c.w.some((v) => v > 0)).map((c) => ({ v: 0, id: c.id, date: c.date }));
  const sb = ids(before), sn = ids(now);
  return {
    key: 'power', reading: !judged.length ? 'few' : ups && downs ? 'mixed' : ups ? 'up' : downs ? 'down' : 'same',
    before: shown?.before, now: shown?.now, change: shown?.change, beyond: shown?.beyond, at: shown?.seconds,
    nBefore: sb.length, nNow: sn.length, samplesBefore: sb, samplesNow: sn, lengths,
    rideIds: [...sn].sort((a, b) => b.date.localeCompare(a.date)).map((s) => s.id),
  };
}

function costLine(curves: PowerCurve[], now: [string, string], before: [string, string]): ImprovedLine {
  const points = (p: [string, string]) => curves.filter((c) => within(c.date, p[0], p[1])).flatMap((c) => (c.steady ?? []).filter((s) => s[2] < EARLY_SECONDS && s[0] > 0 && s[1] > 0).map((s): SteadyPoint => ({ watts: s[0], hr: s[1], at: s[2], len: s[3], id: c.id, date: c.date })));
  let b = points(before), n = points(now);
  const out: ImprovedLine = { key: 'cost', reading: 'few', nBefore: b.length, nNow: n.length, samplesBefore: [], samplesNow: [], rideIds: [] };
  if (!b.length || !n.length) return out;
  const at = Math.round(median([...b, ...n].map((p) => p.watts)) / 5) * 5;
  // One slope for both periods, so the two are compared at the same power. It is the median of the slopes between
  // pairs of efforts within the same period (a pair across the two would carry the very change being measured).
  // Without enough pairs spread over power to find it, only efforts close to that power are used, as they stand.
  const pairs: number[] = [];
  for (const ps of [b, n]) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const dw = ps[j].watts - ps[i].watts; if (Math.abs(dw) >= 10) pairs.push((ps[j].hr - ps[i].hr) / dw); }
  const found = pairs.length >= LINE_MIN && median(pairs) > 0;
  const slope = found ? median(pairs) : 0;
  if (!found) { const near = (p: SteadyPoint) => Math.abs(p.watts - at) <= NEAR * at; b = b.filter(near); n = n.filter(near); }
  const set = (ps: SteadyPoint[]): Sample[] => ps.map((p) => ({ v: p.hr - slope * (p.watts - at), id: p.id!, date: p.date!, watts: p.watts, hr: p.hr }));
  out.samplesBefore = set(b); out.samplesNow = set(n); out.nBefore = b.length; out.nNow = n.length;
  out.at = at; out.slope = slope;
  const ws = [...b, ...n].map((p) => p.watts);
  if (ws.length) out.span = [Math.min(...ws), Math.max(...ws)];
  out.rideIds = [...new Set([...n].sort((x, y) => y.date!.localeCompare(x.date!)).map((p) => p.id!))];
  if (b.length < IMPROVED.minEfforts || n.length < IMPROVED.minEfforts) return out;
  const vb = out.samplesBefore.map((s) => s.v), vn = out.samplesNow.map((s) => s.v);
  out.before = mean(vb); out.now = mean(vn); out.change = out.now - out.before;
  out.beyond = Math.max(IMPROVED.floorBeats, chance(vb, vn));
  out.reading = read(out.change, out.beyond, false);
  return out;
}

/**
 * Late power as a share of fresh power, this period against the one before, at 20 minutes (the "How you last" line) or
 * at 5 (the Durability page, which reads both with the one rule so the two pages never disagree).
 */
export function lateLine(curves: Array<{ id: string; date: string; late?: { b5?: number; a5?: number; b20?: number; a20?: number } }>, now: [string, string], before: [string, string], effort: 300 | 1200 = 1200): ImprovedLine {
  const fresh = (c: { late?: { b5?: number; b20?: number } }) => (effort === 300 ? c.late?.b5 : c.late?.b20) ?? 0, late = (c: { late?: { a5?: number; a20?: number } }) => (effort === 300 ? c.late?.a5 : c.late?.a20) ?? 0;
  const set = (p: [string, string]): Sample[] => curves.filter((c) => within(c.date, p[0], p[1]) && fresh(c) > 0 && late(c) > 0).map((c) => ({ v: (late(c) / fresh(c)) * 100, id: c.id, date: c.date }));
  const b = set(before), n = set(now);
  const out: ImprovedLine = { key: 'last', reading: 'few', nBefore: b.length, nNow: n.length, samplesBefore: b, samplesNow: n, rideIds: [...n].sort((x, y) => y.date.localeCompare(x.date)).map((s) => s.id) };
  if (b.length < IMPROVED.minLong || n.length < IMPROVED.minLong) return out;
  const vb = b.map((s) => s.v), vn = n.map((s) => s.v);
  out.before = mean(vb); out.now = mean(vn); out.change = out.now - out.before;
  out.beyond = Math.max(IMPROVED.floorPoints, chance(vb, vn));
  out.reading = read(out.change, out.beyond, true);
  return out;
}

const perBeat = (r: Ride) => { const w = r.normalizedPower || r.averagePower || 0; return w > 0 && (r.averageHr ?? 0) > 0 ? w / r.averageHr! : 0; };

function repeatLine(rides: Ride[], links: Map<string, string>, now: [string, string], before: [string, string]): ImprovedLine {
  const groups = repeatGroups(rides.filter((r) => r.sport === 'ride' && r.date >= before[0] && r.date <= now[1]), links).map((group) => {
    const of = (p: [string, string]) => group.rides.filter((r) => within(r.date, p[0], p[1])).map(perBeat).filter((v) => v > 0);
    const b = of(before), n = of(now);
    return b.length && n.length ? { group, change: (mean(n) / mean(b) - 1) * 100, nBefore: b.length, nNow: n.length, b: mean(b), n: mean(n) } : undefined;
  }).filter((g): g is NonNullable<typeof g> => !!g);
  const sample = (which: 'b' | 'n'): Sample[] => groups.map((g) => ({ v: g[which], id: g.group.rides[g.group.rides.length - 1].id, date: g.group.rides[g.group.rides.length - 1].date }));
  const out: ImprovedLine = { key: 'repeat', reading: 'few', nBefore: groups.length, nNow: groups.length, samplesBefore: sample('b'), samplesNow: sample('n'), groups: groups.map(({ group, change, nBefore, nNow }) => ({ group, change, nBefore, nNow })), rideIds: groups.flatMap((g) => g.group.rides.filter((r) => within(r.date, now[0], now[1])).map((r) => r.id)) };
  if (groups.length < IMPROVED.minRepeats) return out;
  const changes = groups.map((g) => g.change);
  out.before = mean(groups.map((g) => g.b)); out.now = mean(groups.map((g) => g.n));
  out.change = mean(changes);
  out.beyond = Math.max(IMPROVED.floorRepeat, (2 * sd(changes)) / Math.sqrt(changes.length));
  out.reading = read(out.change, out.beyond, true);
  return out;
}

export interface Improved { now: { from: string; to: string }; before: { from: string; to: string }; /** False when the history on this device does not reach the period before. */ comparable: boolean; lines: ImprovedLine[]; verdict: 'yes' | 'no' | 'part' | 'same' | 'few' }

/**
 * The answer for the period `from` to `to`. `earliest` is the first day of the rider's history: when the period before
 * would begin ahead of it there is nothing fair to compare with, and every line reads 'few'.
 */
export function improved(rides: Ride[], curves: PowerCurve[], links: Map<string, string>, from: string, to: string, earliest: string): Improved {
  const before = periodBefore(from, to);
  const comparable = before.to >= earliest;
  const n: [string, string] = [from, to], b: [string, string] = [before.from, before.to];
  const lines = [powerLine(curves, n, b), costLine(curves, n, b), lateLine(curves, n, b), repeatLine(rides, links, n, b)];
  if (!comparable) for (const l of lines) l.reading = 'few';
  const judged = lines.filter((l) => l.reading !== 'few');
  const ups = judged.filter((l) => l.reading === 'up' || l.reading === 'mixed').length;
  const downs = judged.filter((l) => l.reading === 'down' || l.reading === 'mixed').length;
  const verdict = !judged.length ? 'few' : ups && downs ? 'part' : ups ? 'yes' : downs ? 'no' : 'same';
  return { now: { from, to }, before, comparable, lines, verdict };
}

/** The cost line's heart rate at any power, for one period: its average at the common power, moved along the shared slope. */
export const costAt = (l: ImprovedLine, which: 'before' | 'now', watts: number) => (l[which] != null && l.at != null ? l[which]! + (l.slope ?? 0) * (watts - l.at) : undefined);
