/**
 * Part A5 (4 Nov 2026): the highest heart rate seen in the rider's activities
 * of the last 12 months, as a 30-second mean (a single beat's spike from a
 * strap is not a heart rate anyone held). Read from each ride's record in the
 * power-curve cache and from the ride player's recordings on this computer.
 * The figure Antogo uses is never below the max-heart-rate setting.
 */
import { useEffect, useState } from 'preact/hooks';
import { db } from '../data/db';
import { addDays, today } from '../engine/load';
import { bestMean } from '../engine/rampJudge';
import { knownFtp, knownLthr, knownMaxHr } from '../engine/known';
import { maxHrOffer, type HeartEffort } from '../engine/maxHr';
import { practiceEdit, practiceTest } from '../engine/practice';
import { CURVE_SECONDS } from '../engine/progress';
import type { Profile } from '../engine/types';
import { testResultKey, type TestResult } from '../player/tests';

export interface MaxHrSeen { bpm: number; date: string }

export async function maxHrSeen(): Promise<MaxHrSeen | undefined> {
  const from = addDays(today(), -365);
  let top: MaxHrSeen | undefined;
  const take = (bpm: number | undefined, date: string) => { if (bpm && bpm > 0 && (!top || bpm > top.bpm)) top = { bpm: Math.round(bpm), date }; };
  // Never from a ride still being ridden, nor from a practice ride, whose heart rate is a made-up rider's (24 Dec 2026).
  const practice = new Set((await db.activityEdits.filter(practiceEdit).toArray()).map((e) => e.id));
  for (const c of await db.powerCurves.where('date').aboveOrEqual(from).toArray()) if (!practice.has(c.id)) take(c.hr30, c.date);
  for (const r of await db.recordings.toArray()) {
    if (r.date < from || r.status === 'discarded' || r.status === 'recording' || r.simulated) continue;
    take(bestMean(r.samples.map((x) => x.t), r.samples.map((x) => x.hr), -Infinity, Infinity, 30), r.date);
  }
  return top;
}

/**
 * The maximum heart rate to offer this rider, from the last 12 months' finished rides with a hard, sustained effort in
 * them (engine/maxHr). Undefined when there is none, or none above the one they have.
 */
export async function maxHrFound(p: Profile, declined = 0): Promise<{ bpm: number; date: string } | undefined> {
  const from = addDays(today(), -365), i5 = CURVE_SECONDS.indexOf(300);
  const practice = new Set((await db.activityEdits.filter(practiceEdit).toArray()).map((e) => e.id));
  const tests = new Map((await db.settings.where('key').startsWith(testResultKey('')).toArray()).map((s) => [s.key.slice(testResultKey('').length), s.value as TestResult]));
  const allOut = (t?: TestResult) => !practiceTest(t) && (t?.judge?.allOut === 'yes' || t?.judge?.allOut === 'probably');
  const efforts: HeartEffort[] = [];
  for (const c of await db.powerCurves.where('date').aboveOrEqual(from).toArray()) {
    if (!c.hr30 || practice.has(c.id)) continue;
    const ftp = c.ftpAtBuild || knownFtp(p);
    efforts.push({ date: c.date, hr30: c.hr30, ...(c.w?.[i5] ? { best5: c.w[i5] } : {}), ...(ftp ? { ftp } : {}), ...(allOut(tests.get(c.id)) ? { allOutTest: true } : {}) });
  }
  for (const r of await db.recordings.toArray()) {
    if (r.date < from || r.simulated || r.status === 'discarded' || r.status === 'recording' || !allOut(r.test)) continue;
    const hr30 = bestMean(r.samples.map((x) => x.t), r.samples.map((x) => x.hr), -Infinity, Infinity, 30);
    if (hr30) efforts.push({ date: r.date, hr30, allOutTest: true });
  }
  return maxHrOffer({ efforts, known: knownMaxHr(p), lthr: knownLthr(p), declined });
}

/** The highest heart rate Antogo reads against: the setting, or the highest seen when that is higher. */
export const maxHrInUse = (setting: number, seen?: MaxHrSeen): number => Math.max(setting || 0, seen?.bpm ?? 0);

export function useMaxHrSeen(): MaxHrSeen | undefined | null {
  const [v, setV] = useState<MaxHrSeen | undefined | null>(null);
  useEffect(() => { let alive = true; void maxHrSeen().then((x) => { if (alive) setV(x); }); return () => { alive = false; }; }, []);
  return v;
}

/**
 * Part A3: the FTP recent riding shows, only when the critical-power fit through the rider's best 2 to 30
 * minutes of the last eight weeks passes its own check (never the single-effort floor), with enough rides.
 */
export async function ridingFitFtp(exceptId?: string, exceptDays: string[] = []): Promise<number | undefined> {
  const { fitCp, FIT_SECONDS } = await import('../engine/cpFit');
  const { CURVE_SECONDS } = await import('../engine/progress');
  const { EVIDENCE_WEEKS, THIN_RIDES } = await import('../engine/thresholdEvidence');
  const from = addDays(today(), -EVIDENCE_WEEKS * 7);
  // The test's own ride is not a witness to itself.
  const curves = (await db.powerCurves.where('date').aboveOrEqual(from).toArray()).filter((c) => c.id !== exceptId && !exceptDays.includes(c.date));
  if (curves.length < THIN_RIDES) return undefined;
  const efforts = FIT_SECONDS.map((seconds) => { const i = CURVE_SECONDS.indexOf(seconds); return { seconds, watts: Math.max(0, ...curves.map((c) => c.w[i] ?? 0)) }; });
  const fit = fitCp(efforts);
  return fit?.ok ? fit.ftp : undefined;
}

/** Everything a ramp is read against (Part A): the settings, the highest heart rate seen, and the riding's trustworthy FTP. */
export async function rampContextFor(p: { ftp: number; lthr: number; maxHr: number }, testActivityId?: string): Promise<import('../player/tests').RampContext> {
  const [seen, cpFtp] = await Promise.all([maxHrSeen(), ridingFitFtp(testActivityId)]);
  return { ftp: p.ftp, lthr: p.lthr, maxHr: p.maxHr, learnedMaxHr: seen?.bpm, cpFtp };
}
