/**
 * The STC test around the ride itself (Build 1, Stage 3): which ramp test it is set from and why it can't be ridden yet;
 * what "Use these" changes; and what the rider's rides may raise since. All of it stays on the rider's devices, except
 * the FTP itself, which goes where a changed FTP always has.
 */
import { useEffect, useState } from 'preact/hooks';
import { db, riderProfile } from '../data/db';
import { readStc, refreshThresholds, writeStc } from '../data/thresholds';
import { knownFtp, markMine } from '../engine/known';
import { practiceTest } from '../engine/practice';
import { addDays, today } from '../engine/load';
import { withoutEntry } from '../engine/thresholdHistory';
import { getThresholdCtx } from '../engine/thresholdCtx';
import { lastVerified, stcDemand, stcOf, stcOn, withStc, type Demand, type Stc, type StcEntry, type StcHistory, type Stretch } from '../engine/stc';
import type { PlannedWorkout } from '../engine/types';
import type { Profile, Workout } from '../engine/types';
import { asWritten, rideVersion, type Where } from '../engine/ranges';
import { whereFor } from '../library/sendWhere';
import { isProposed, mayPropose, withinStc } from '../engine/stcRule';
import { EFFORT_SHARE, nextShare, practiceRamp, RAMP_FRESH_DAYS, rampStretches, type StcFound, type StcSetup } from '../player/stcTest';
import { rampPowerKey, stcResultKey, testResultKey, type TestResult } from '../player/tests';
import { cachedRecording, recordingOf } from '../sync/ownService';
import { startChangeOver } from '../sync/syncService';
import { ridingFitFtp } from './maxHrSeen';
import { applyNumbers } from './testService';
import { notify } from './store';

interface Ridden { date: string; rideId?: string; recId?: string; result: TestResult; simulated?: boolean }

/** Every test of a kind with a kept result, newest first: from the player's recordings here, and the kept results of rides. */
async function testsRidden(kind: 'ramp' | 'stc'): Promise<Ridden[]> {
  const prefix = (kind === 'stc' ? stcResultKey : testResultKey)('');
  const out: Ridden[] = [], seen = new Set<string>();
  for (const r of await db.recordings.filter((x) => x.test?.kind === kind && x.status !== 'discarded').toArray()) {
    out.push({ date: r.date, recId: r.id, rideId: r.activityId ?? r.localId, result: r.test!, simulated: r.simulated || r.test!.simulated });
    for (const id of [r.activityId, r.localId]) if (id) seen.add(id);
  }
  for (const s of await db.settings.where('key').startsWith(prefix).toArray()) {
    const id = s.key.slice(prefix.length), result = s.value as TestResult;
    if (seen.has(id) || result?.kind !== kind) continue;
    const ride = await db.rides.get(id);
    if (ride) out.push({ date: ride.date, rideId: id, result, simulated: result.simulated });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** A ramp test's power, to the moment it ended: as kept with it, or read again from its recording. */
export async function rampPowerOf(t: Pick<Ridden, 'rideId' | 'recId' | 'result'>): Promise<Stretch[] | undefined> {
  if (t.rideId) { const kept = (await db.settings.get(rampPowerKey(t.rideId)))?.value as Stretch[] | undefined; if (kept?.length) return kept; }
  const rec = t.recId ? await db.recordings.get(t.recId) : undefined;
  if (rec?.samples.length) return rampStretches(rec.samples.filter((s) => (s.p ?? 0) < (rec.rampEndAt ?? Infinity)).map((s) => s.w));
  const s = t.rideId ? (await recordingOf(t.rideId).catch(() => undefined)) ?? (await cachedRecording(t.rideId)) : undefined;
  if (!s?.watts?.length) return undefined;
  const to = t.result.endedAt ?? Infinity, t0 = s.time[0] ?? 0;
  const watts = s.watts.filter((_, i) => s.time[i] - t0 < to);
  return watts.length >= 300 ? rampStretches(watts) : undefined;
}

/** Whether the STC test can be ridden now, and what it is set from; or the plain reason it can't. */
export type StcGate =
  | { ok: true; setup: StcSetup }
  | { ok: false; why: 'none' | 'old' | 'today' | 'practice' | 'lost' | 'tomorrow' | 'new-ramp'; /** The day of the ramp test the reason is about. */ date?: string };

const rampsUpTo = async (on: string) => (await testsRidden('ramp')).filter((t) => t.result.ftpEstimate && !t.result.fromStreams && t.date <= on);
export async function stcGate(on = today()): Promise<StcGate> {
  const all = await rampsUpTo(on), ramps = all.filter((t) => !t.simulated);
  const from = addDays(on, -RAMP_FRESH_DAYS);
  const ramp = ramps.find((t) => t.date < on && t.date >= from);
  if (!ramp) return ramps[0] ? { ok: false, why: ramps[0].date === on ? 'today' : 'old', date: ramps[0].date } : all[0] ? { ok: false, why: 'practice', date: all[0].date } : { ok: false, why: 'none' };
  const last = (await testsRidden('stc')).find((t) => !t.result.stc?.practice && t.result.stc?.outcome !== 'unridden');
  if (last?.date === on) return { ok: false, why: 'tomorrow' };
  // After a test that could not be measured from, the same ramp test sets a different wattage.
  const was = last?.result.stc, same = was && was.rampDate === ramp.date && was.rampFtp === ramp.result.ftpEstimate;
  const share = same ? nextShare(was.share, was.outcome) : EFFORT_SHARE;
  if (same && ['long', 'short', 'close'].includes(was.outcome) && share === was.share) return { ok: false, why: 'new-ramp', date: ramp.date };
  const power = await rampPowerOf(ramp);
  if (!power?.length) return { ok: false, why: 'lost', date: ramp.date };
  return { ok: true, setup: { rampDate: ramp.date, ...(ramp.rideId ? { rampId: ramp.rideId } : {}), rampFtp: ramp.result.ftpEstimate!, ramp: power, share } };
}
export function useStcGate(on: boolean, stamp?: unknown): StcGate | undefined {
  const [g, setG] = useState<StcGate | undefined>(undefined);
  useEffect(() => { let alive = true; if (on) void stcGate().then((x) => { if (alive) setG(x); }); return () => { alive = false; }; }, [on, stamp]);
  return g;
}
export function usePracticeSetup(on: boolean, profile: Profile): StcSetup | undefined {
  const [s, setS] = useState<StcSetup | undefined>(undefined);
  useEffect(() => { let alive = true; if (on) void practiceSetup(profile).then((x) => { if (alive) setS(x); }); return () => { alive = false; }; }, [on]);
  return on ? s : undefined;
}
/**
 * A practice run on the simulated trainer: set from a ramp test practiced there on an earlier day, or, with none, from a
 * made-up rider's. Its result is marked as practice.
 */
export async function practiceSetup(profile: Profile, on = today()): Promise<StcSetup> {
  const had = (await rampsUpTo(on)).find((t) => t.simulated && t.date < on && t.date >= addDays(on, -RAMP_FRESH_DAYS)), power = had && await rampPowerOf(had);
  if (had && power?.length) return { rampDate: had.date, rampFtp: had.result.ftpEstimate!, ramp: power, share: EFFORT_SHARE, practice: true };
  const r = practiceRamp(knownFtp(profile) ?? 200);
  return { rampDate: today(), rampFtp: r.ftp, ramp: r.ramp, share: EFFORT_SHARE, practice: true };
}

// ---------- the rider's numbers ----------

/** The rider's STC now, for the screens: held with the other thresholds, so it is read without waiting. */
export const stcNow = (): StcEntry | undefined => stcOn(getThresholdCtx()?.stc, today());
export const stcInUse = (): Stc | undefined => stcOf(stcNow(), getThresholdCtx()?.stc);
/** Whether the app may propose a ride to this rider (engine/stcRule), for the screens. */
export function proposes(w: Workout, p: Profile | undefined | null, where?: Where): boolean {
  const stc = stcInUse(), ftp = p ? knownFtp(p) : undefined;
  return mayPropose(w, stc && ftp ? { ftp, stc } : undefined, where);
}

const aboveStc = (w: Workout, p: Profile, where?: Where): boolean => { const stc = stcInUse(), ftp = knownFtp(p); return !!stc && !!ftp && !withinStc(w, { ftp, stc }, where); };

/** Added to the STC demand explanation of a ride still to come on the calendar that the plan would not offer now (the owner's choice, 24 Dec 2026); '' for any other. */
export const placedAbove = (w: Workout, p: Profile, where?: Where): string => (aboveStc(w, p, where) ? ' Your plan placed this ride before your STC was measured, or you chose it yourself. It stays unless you change it.' : '');

/**
 * The Library as the Replace list proposes it (24 Dec 2026): for a rider whose STC is measured, without the Library rides
 * that would use too much of it. A rider who looks for one (a search, or their favorites and recent rides) finds it, and
 * their own workouts are always there: the rule is about what the app proposes, not what a rider may ride. The rides of
 * batch 4, which the app does not propose yet, are found the same way.
 */
export function replaceList(all: Workout[], p: Profile | undefined | null, looking: boolean, /** The session it replaces: its day says which version is ridden. */ entry?: PlannedWorkout): Workout[] {
  if (looking) return all;
  return stcInUse() ? all.filter((w) => w.source === 'mine' || proposes(w, p, entry && whereFor(entry, w))) : all.filter(isProposed);
}

const demands = new Map<string, Demand | undefined>();
/**
 * What a ride would ask of the rider's STC, or nothing for a rider without one, a test, and rides without power: at the
 * middle of its ranges, which is what the word on screen says, or at the top of them, for the plan. In the trainer's
 * version unless the ride given is in the road's.
 */
export function demandOf(w: Workout, p: Profile, at: 'middle' | 'top' = 'middle'): Demand | undefined {
  const stc = stcInUse(), ftp = knownFtp(p);
  if (!stc || !ftp || w.kind !== 'ride' || w.family === 'test' || !w.bases.includes('power')) return undefined;
  const ride = rideVersion(w, w.shown?.where ?? 'trainer', ftp);
  const key = `${at}:${ride.shown?.where}:${ftp}:${stc.joules}:${stc.fast}:${w.id}:${JSON.stringify(ride.blocks)}`;
  if (!demands.has(key)) { if (demands.size > 2000) demands.clear(); demands.set(key, stcDemand(ride.blocks, ftp, stc, at)); }
  return demands.get(key);
}

/**
 * STC demand as a ride's page says it (24 Dec 2026): in the version its day is ridden in, which is what the plan's rule
 * goes by; with no day known, the trainer's. `on` names that version where the other would be another word.
 */
export function demandOn(w: Workout, p: Profile, day?: Where): { d: Demand; where: Where; on: string } | undefined {
  const where = day ?? 'trainer', ftp = knownFtp(p) ?? 0, own = asWritten(w), of = (x: Where) => demandOf(rideVersion(own, x, ftp), p);
  const d = of(where), other = of(where === 'trainer' ? 'outdoor' : 'trainer');
  return d && { d, where, on: other && other.word !== d.word ? (where === 'trainer' ? ' on the trainer' : ' on the road') : '' };
}

/** "Use these": the FTP verified, the STC and the recovery, from the day of the test. */
export async function takeStcTest(f: StcFound, day = today()): Promise<{ ok: boolean; text: string }> {
  const p = await riderProfile();
  if (!p || f.outcome !== 'ok' || !f.ftp || !f.stc) return { ok: false, text: 'There is nothing to use from this test.' };
  const rideFtp = await ridingFitFtp(undefined, [day]);
  await writeStc(withStc(await readStc(), {
    from: day, value: f.stc, source: 'stc', lo: f.stcLo!, hi: f.stcHi!, ...(f.back != null ? { back: f.back, fast: f.fast, rest: f.easy } : {}),
    ftp: f.ftp, ftpLo: f.ftpLo!, ftpHi: f.ftpHi!, tested: day, rampDate: f.rampDate, rampFtp: f.rampFtp, ...(rideFtp ? { rideFtp } : {}), ...(f.practice ? { practice: true as const } : {}),
  }));
  await refreshThresholds();
  const { unsure } = markMine(p, ['ftp']);
  return applyNumbers({ ftp: f.ftp, ftpSetOn: day, unsure }, `FTP ${f.ftp} W`, { from: 'stc', note: f.practice ? 'Practice STC test' : 'STC test', on: day, tested: day });
}
/** Back to the FTP the last STC test verified, or to the ramp test's: zones, and everything that reads FTP, follow. */
export async function takeVerified(e: StcEntry): Promise<{ ok: boolean; text: string }> {
  return applyNumbers({ ftp: e.ftp }, `FTP ${e.ftp} W`, { from: 'stc', note: 'STC test', tested: e.tested });
}
export async function takeRampFtp(ftp: number): Promise<{ ok: boolean; text: string }> {
  return applyNumbers({ ftp }, `FTP ${ftp} W`, { from: 'test', note: 'Ramp Test' });
}
/**
 * The latest ramp test's FTP: the one the STC test was set from, unless a later one has been ridden. A practice STC test
 * is set from a made-up rider's ramp test, whose figure is never the rider's: then only a ramp test of their own counts.
 */
export async function latestRampFtp(h: StcHistory | undefined): Promise<number | undefined> {
  const v = lastVerified(h);
  const t = (await testsRidden('ramp')).find((x) => x.result.ftpEstimate && !x.simulated);
  const practiced = !!v && (!!v.practice || (await testsRidden('stc')).some((x) => x.date === v.tested && practiceTest(x.result) && x.result.stc?.rampFtp === v.rampFtp));
  if (practiced) return t?.result.ftpEstimate;
  return t && v && t.date > v.rampDate ? t.result.ftpEstimate : v?.rampFtp ?? t?.result.ftpEstimate;
}
export async function lastStcTestDay(): Promise<string | undefined> {
  return (await testsRidden('stc')).find((t) => !t.result.stc?.practice && t.result.stc?.outcome === 'ok')?.date;
}

/** The STC raised to what a ride showed, from that ride's day. The rest of the last test stands. */
export async function raiseStc(joules: number, day: string): Promise<void> {
  const h = await readStc(), e = stcOn(h, today());
  if (!e) return;
  await changeStc(withStc(h, { ...e, at: undefined, from: day, value: joules, source: 'rides', lo: joules, hi: Math.max(e.hi, joules) }));
}
export async function removeStc(from: string): Promise<void> { await changeStc(withoutEntry(await readStc(), from) as StcHistory); }
async function changeStc(h: StcHistory): Promise<void> {
  await writeStc(h);
  await refreshThresholds();
  notify();
  void startChangeOver().catch(() => {});
}
/** The day's ride-based FTP is not known on the day of every test (too few hard rides): the first one after it stands in. */
export async function noteRideFtp(v: StcEntry, ftp: number): Promise<void> {
  const h = await readStc();
  const e = h?.entries.find((x) => x.from === v.from);
  if (h && e && !e.rideFtp) await writeStc({ ...h, entries: h.entries.map((x) => (x === e ? { ...x, rideFtp: ftp } : x)) });
}

/** The STC history as this device holds it, for the pages. */
export function useStc(stamp?: unknown): StcHistory | undefined | null {
  const [h, setH] = useState<StcHistory | undefined | null>(null);
  useEffect(() => { let alive = true; void readStc().then((x) => { if (alive) setH(x); }); return () => { alive = false; }; }, [stamp]);
  return h;
}
