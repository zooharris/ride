/**
 * The breathing strap's day-to-day offset (Step 3 Part 2, 2A, 31 Oct 2026).
 * How tight the strap sits shifts its reading a few percent from day to day.
 * Antogo learns the rider's normal ventilation at each effort from their rides,
 * and, early in a ride, how far today's reading sits from it, so that later
 * steps (breathing zones, riding by breathing) can correct before judging.
 * Nothing here is shown on a screen. Pure.
 *
 * Breathing reaches these functions through breathingOf (breathFreeze), so a
 * frozen stretch is never learned from.
 */
import { BANDS, SKIP_SECONDS } from './hrPower';
import { addDays } from './load';
import { isPlaceholder } from './breathThresholds';

/** A band needs this much riding in one ride to count. */
export const VE_BAND_FLOOR = 180;
/** The normal is learned from the last 12 weeks. */
export const NORMAL_DAYS = 84;
/** A band of the normal is used for today's offset only with this much riding behind it. */
export const NORMAL_BAND_SECONDS = 600;
/** Today's offset: steady riding after the first 4 minutes, 6 minutes of it. */
export const OFFSET_SKIP = 240;
export const OFFSET_SECONDS = 360;
export const OFFSET_CLAMP: [number, number] = [0.85, 1.15];

export interface VeAtPower { lo: number; hi: number; seconds: number; ve: number }
/** Step 2c (7 Nov 2026): one fine band's breathing on one ride (medians, seconds-weighted); shares of the FTP the ride was read against. */
export interface BreathAtPower { lo: number; hi: number; seconds: number; ve: number; br?: number; tv?: number; hr?: number }

/** Step 2c: the fine bands, 5% of FTP wide from 45% to 115% (14). */
export const FINE_BANDS: Array<[number, number]> = Array.from({ length: 14 }, (_, k) => [Math.round((0.45 + k * 0.05) * 100) / 100, Math.round((0.5 + k * 0.05) * 100) / 100]);
/** Step 2c: a fine band needs this much riding in one ride to count. */
export const FINE_BAND_FLOOR = 120;
/** Breathing answers the legs about half a minute late: each second is judged by the average power of the 30 seconds to it. */
export const STEADY_SECONDS = 30;
/**
 * A second is steady when that half-minute average has moved less than this share of FTP from the half-minute before.
 * A tenth, not a twentieth (1 Dec 2026, evening): on the road the half-minute average itself wanders by more than a
 * twentieth of FTP while a rider holds one effort, and at a twentieth a rider's real rides kept about a quarter of
 * their riding and many rides nothing at all. A tenth still leaves out the surge, the hill's start and the easing off.
 */
export const STEADY_MOVE = 0.1;
/** Breathing against heart rate: slices this many beats wide, and steady when the half-minute average heart rate has moved less than STEADY_BEATS. */
export const HR_SLICE = 5;
export const STEADY_BEATS = 3;
export interface BreathAtHr { lo: number; hi: number; seconds: number; ve: number; br?: number; watts?: number }

/** The average of `vals` over the STEADY_SECONDS up to each sample (by the clock, so gaps and uneven recording are honoured). */
function trailing(time: number[], vals: number[], n: number): Float64Array {
  const out = new Float64Array(n);
  let sum = 0, cnt = 0, j = 0;
  for (let i = 0; i < n; i++) {
    const v = vals[i];
    if (ok(v) && v >= 0) { sum += v; cnt++; }
    while (j < i && time[i] - time[j] >= STEADY_SECONDS) { const q = vals[j]; if (ok(q) && q >= 0) { sum -= q; cnt--; } j++; }
    out[i] = cnt > 0 && time[i] - time[j] >= STEADY_SECONDS * 0.6 ? sum / cnt : NaN;
  }
  return out;
}
/** The value of a trailing average STEADY_SECONDS before sample i. */
function before(time: number[], avg: Float64Array, i: number, from: { k: number }): number {
  while (from.k < i && time[i] - time[from.k + 1] >= STEADY_SECONDS) from.k++;
  return time[i] - time[from.k] >= STEADY_SECONDS ? avg[from.k] : NaN;
}

/**
 * Step 2c (7 Nov 2026): median ventilation, breathing rate, breath size and heart rate in each 5% band of FTP,
 * after the first 10 minutes, the strap's placeholder readings left out. Breathing reaches here through
 * breathingOf, so frozen stretches are already cut. Ventilation and breath size are as the strap read them (the
 * day's offset is applied when the history is read); breathing rate needs none.
 *
 * Steady riding (1 Dec 2026): a second used to count only once the power of that very second had sat inside one 5%
 * band for 30 seconds, which power on the road almost never does, so a rider's outdoor rides gave nothing at all. Now
 * each second is placed by the average power of the half-minute to it (what the breathing is answering), and counts
 * when that average has moved less than STEADY_MOVE of FTP from the half-minute before: riding that is holding, not
 * surging or easing.
 */
export function breathAtPower(time: number[], watts: number[] | undefined, ve: number[] | undefined, br: number[] | undefined, tv: number[] | undefined, hr: number[] | undefined, ftp: number): BreathAtPower[] {
  if (!watts?.length || !ve?.length || ftp <= 0) return [];
  const n = Math.min(time.length, watts.length, ve.length);
  const per = FINE_BANDS.map(() => ({ ve: [] as Array<{ v: number; w: number }>, br: [] as Array<{ v: number; w: number }>, tv: [] as Array<{ v: number; w: number }>, hr: [] as Array<{ v: number; w: number }>, s: 0 }));
  const avg = trailing(time, watts, n), at = { k: 0 };
  for (let i = 0; i < n; i++) {
    const w = avg[i], was = before(time, avg, i, at);
    if (time[i] < SKIP_SECONDS || !(w > 0) || !isFinite(was) || Math.abs(w - was) > STEADY_MOVE * ftp) continue;
    const k = FINE_BANDS.findIndex(([lo, hi]) => w / ftp >= lo && w / ftp < hi);
    if (k < 0) continue;
    const v = ve[i], dt = dtAt(time, i, n);
    if (!ok(v) || v <= 0 || dt <= 0) continue;
    if (isPlaceholder(v, br?.[i], tv?.[i])) continue;
    const b = per[k];
    b.s += dt;
    b.ve.push({ v, w: dt });
    const r = br?.[i], t = tv?.[i], h = hr?.[i];
    if (ok(r) && r > 0) b.br.push({ v: r, w: dt });
    if (ok(t) && t > 0) b.tv.push({ v: t, w: dt });
    if (ok(h) && h > 0) b.hr.push({ v: h, w: dt });
  }
  const r1 = (x: number | undefined) => (x != null ? Math.round(x * 10) / 10 : undefined);
  const r2 = (x: number | undefined) => (x != null ? Math.round(x * 100) / 100 : undefined);
  const out: BreathAtPower[] = [];
  FINE_BANDS.forEach(([lo, hi], k) => {
    const b = per[k];
    if (b.s < FINE_BAND_FLOOR) return;
    const veM = weightedMedian(b.ve);
    if (veM == null) return;
    const brM = weightedMedian(b.br), tvM = weightedMedian(b.tv), hrM = weightedMedian(b.hr);
    out.push({ lo, hi, seconds: Math.round(b.s), ve: r1(veM)!, ...(brM != null ? { br: r1(brM) } : {}), ...(tvM != null ? { tv: r2(tvM) } : {}), ...(hrM != null ? { hr: Math.round(hrM) } : {}) });
  });
  return out;
}

/**
 * Breathing against heart rate (1 Dec 2026), for the rider with no power meter and as a second view for the rider
 * with one: median ventilation and breathing rate in each HR_SLICE of heart rate, after the first 10 minutes, while
 * the half-minute average heart rate is holding (moved less than STEADY_BEATS from the half-minute before). Heart
 * rate lags effort, so this is blurrier than breathing against power; steady riding only keeps the blur small.
 */
export function breathAtHr(time: number[], hr: number[] | undefined, ve: number[] | undefined, br: number[] | undefined, tv: number[] | undefined, watts?: number[]): BreathAtHr[] {
  if (!hr?.length || !ve?.length) return [];
  const n = Math.min(time.length, hr.length, ve.length);
  const avg = trailing(time, hr, n), at = { k: 0 };
  const per = new Map<number, { ve: Array<{ v: number; w: number }>; br: Array<{ v: number; w: number }>; w: Array<{ v: number; w: number }>; s: number }>();
  for (let i = 0; i < n; i++) {
    const h = avg[i], was = before(time, avg, i, at);
    if (time[i] < SKIP_SECONDS || !(h > 0) || !isFinite(was) || Math.abs(h - was) > STEADY_BEATS) continue;
    const v = ve[i], dt = dtAt(time, i, n);
    if (!ok(v) || v <= 0 || dt <= 0 || isPlaceholder(v, br?.[i], tv?.[i])) continue;
    const lo = Math.floor(h / HR_SLICE) * HR_SLICE;
    const b = per.get(lo) ?? { ve: [], br: [], w: [], s: 0 };
    b.s += dt; b.ve.push({ v, w: dt });
    const r = br?.[i], p = watts?.[i];
    if (ok(r) && r > 0) b.br.push({ v: r, w: dt });
    if (ok(p) && p > 0) b.w.push({ v: p, w: dt });
    per.set(lo, b);
  }
  const out: BreathAtHr[] = [];
  for (const [lo, b] of [...per].sort((x, y) => x[0] - y[0])) {
    if (b.s < FINE_BAND_FLOOR) continue;
    const veM = weightedMedian(b.ve); if (veM == null) continue;
    const brM = weightedMedian(b.br), wM = weightedMedian(b.w);
    out.push({ lo, hi: lo + HR_SLICE, seconds: Math.round(b.s), ve: Math.round(veM * 10) / 10, ...(brM != null ? { br: Math.round(brM * 10) / 10 } : {}), ...(wM != null ? { watts: Math.round(wM) } : {}) });
  }
  return out;
}
export interface BreathNormal { ftp: number; bands: Array<{ lo: number; hi: number; ve: number; seconds: number }>; rides: number; updated: string }

const ok = (v: number | undefined): v is number => typeof v === 'number' && isFinite(v);

/** Seconds a sample stands for: to the next, at most 5 (a pause is not riding). */
const dtAt = (time: number[], i: number, n: number) => (i + 1 < n ? Math.min(5, Math.max(0, time[i + 1] - time[i])) : 1);

function weightedMedian(pairs: Array<{ v: number; w: number }>): number | undefined {
  const xs = pairs.filter((p) => p.w > 0 && ok(p.v)).sort((a, b) => a.v - b.v);
  const total = xs.reduce((s, p) => s + p.w, 0);
  if (!total) return undefined;
  let acc = 0;
  for (const p of xs) { acc += p.w; if (acc >= total / 2) return p.v; }
  return xs[xs.length - 1].v;
}

/** One ride: median ventilation in each power band (shares of FTP), after minute 10; a band under 3 minutes is dropped. */
export function veAtPower(time: number[], watts: number[] | undefined, ve: number[] | undefined, ftp: number): VeAtPower[] {
  if (!watts?.length || !ve?.length || ftp <= 0) return [];
  const n = Math.min(time.length, watts.length, ve.length);
  const per = BANDS.map(() => [] as Array<{ v: number; w: number }>);
  for (let i = 0; i < n; i++) {
    if (time[i] < SKIP_SECONDS) continue;
    const w = watts[i], v = ve[i], dt = dtAt(time, i, n);
    if (!(w > 0) || !ok(v) || v <= 0 || dt <= 0) continue;
    const k = BANDS.findIndex(([lo, hi]) => w / ftp >= lo && w / ftp < hi);
    if (k >= 0) per[k].push({ v, w: dt });
  }
  return BANDS.map(([lo, hi], k) => {
    const seconds = per[k].reduce((s, p) => s + p.w, 0);
    const m = weightedMedian(per[k]);
    return { lo, hi, seconds: Math.round(seconds), ve: m != null ? Math.round(m * 10) / 10 : 0 };
  }).filter((b) => b.seconds >= VE_BAND_FLOOR);
}

/**
 * The rider's normal: for each band, the median of the rides' band medians
 * over the last 12 weeks, weighted by the seconds each ride spent there.
 * Undefined when no ride has breathing.
 */
export function learnNormal(records: Array<{ date: string; veAtPower?: VeAtPower[] }>, ftp: number, today: string): BreathNormal | undefined {
  const from = addDays(today, -NORMAL_DAYS);
  const recent = records.filter((r) => r.date >= from && r.date <= today && r.veAtPower?.length);
  if (!recent.length) return undefined;
  const bands = BANDS.map(([lo, hi]) => {
    const pairs = recent.flatMap((r) => r.veAtPower!.filter((b) => b.lo === lo).map((b) => ({ v: b.ve, w: b.seconds })));
    const ve = weightedMedian(pairs);
    return { lo, hi, ve: ve ?? 0, seconds: pairs.reduce((s, p) => s + p.w, 0) };
  }).filter((b) => b.seconds > 0);
  return { ftp, bands, rides: recent.length, updated: today };
}

/**
 * Today's offset: once the ride has 6 minutes of steady riding after the first
 * 4 (power within ±10% of its 2-minute average) in bands the normal covers
 * with 10 minutes or more, the median of measured ÷ normal over those
 * seconds, clamped to 0.85–1.15. Undefined with less.
 */
export function todayOffset(time: number[], watts: number[] | undefined, ve: number[] | undefined, normal: BreathNormal | undefined, ftp: number): number | undefined {
  if (!normal || !watts?.length || !ve?.length || ftp <= 0) return undefined;
  const usable = normal.bands.filter((b) => b.seconds >= NORMAL_BAND_SECONDS && b.ve > 0);
  if (!usable.length) return undefined;
  const n = Math.min(time.length, watts.length, ve.length);
  // A 2-minute trailing mean of power, kept as a running window.
  let lo = 0, sum = 0, count = 0, have = 0;
  const ratios: Array<{ v: number; w: number }> = [];
  for (let i = 0; i < n; i++) {
    const w = watts[i];
    if (ok(w)) { sum += w; count++; }
    while (time[i] - time[lo] > 120) { if (ok(watts[lo])) { sum -= watts[lo]; count--; } lo++; }
    if (time[i] < OFFSET_SKIP || !count) continue;
    const avg = sum / count;
    const v = ve[i];
    if (!(w > 0) || !ok(v) || v <= 0 || Math.abs(w - avg) > avg * 0.1) continue;
    const band = usable.find((b) => w / ftp >= b.lo && w / ftp < b.hi);
    if (!band) continue;
    const dt = dtAt(time, i, n);
    ratios.push({ v: v / band.ve, w: dt });
    have += dt;
    if (have >= OFFSET_SECONDS) break;
  }
  if (have < OFFSET_SECONDS) return undefined;
  const m = weightedMedian(ratios)!;
  return Math.round(Math.min(OFFSET_CLAMP[1], Math.max(OFFSET_CLAMP[0], m)) * 1000) / 1000;
}
