import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from './db';
import { readStc, refreshThresholds, riderStc, writeStc } from './thresholds';
import { addDays, today } from '../engine/load';
import { fastShare, withStc } from '../engine/stc';
import { PLAN_STC_MOST, shownShare } from '../engine/stcRule';
import { availabilityOf } from '../engine/sweep';
import type { Profile } from '../engine/types';
import { LIBRARY, libraryById } from '../library/workouts';
import { dayJudgment } from '../ui/judgeService';
import { applyPlan, buildPlan } from '../ui/planService';
import { loadAppData } from '../ui/store';

/** The app's own suggestion for a lighter day keeps to the 75% rule (24 Dec 2026: until now only read in the code). A made-up rider. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today(), P = { name: 'Pat Example', ftp: 200, lthr: 166, maxHr: 186, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as unknown as Profile;
const measure = async () => {
  await writeStc(withStc(await readStc(), { from: addDays(T, -1), value: 7000, source: 'stc', lo: 7000, hi: 7000, back: 0.45, fast: fastShare(0.45, 100, 200), rest: 100, ftp: 200, ftpLo: 195, ftpHi: 205, tested: addDays(T, -1), rampDate: addDays(T, -5), rampFtp: 200 }));
  await refreshThresholds();
};
/** Today's ride, and a morning somewhat below the rider's normal. */
const morning = async (hrv: number, id: string) => {
  await db.wellness.clear(); await db.planned.clear();
  await db.wellness.bulkPut(Array.from({ length: 28 }, (_, i) => ({ date: addDays(T, -1 - i), hrv: 40 + (i % 3), restingHr: 52 + (i % 2), sleepSeconds: 7 * 3600 + (i % 4) * 600 })) as never);
  await db.wellness.put({ date: T, hrv, restingHr: 54, sleepSeconds: 6.7 * 3600 } as never);
  await db.planned.put({ id: 'p', date: T, workoutId: id, basis: 'power', status: 'planned' } as never);
  return (await dayJudgment(await loadAppData()))!;
};
beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ ...P, id: 'me' } as never); await setSetting('effectiveReady', true); await refreshThresholds();
  const data = await loadAppData(), av = { ...availabilityOf(9, 5, ['bodyweight'], { walk: false, run: false }), hours: Array(7).fill(2), outdoor: Array(7).fill(false) };
  await applyPlan(data, await buildPlan(data, { kind: 'vo2max', weeks: 6 }, av, false), { kind: 'vo2max', weeks: 6 }, av, false);
});

describe('a lighter day', () => {
  it('without a measured STC it can offer any ride of the kind below; with one, never a ride above 75%', async () => {
    let hrv = 40; const hard = LIBRARY.filter((w) => w.family === 'anaerobic').slice(0, 14).map((w) => w.id);
    while (hrv > 28 && (await morning(hrv, hard[0])).stance !== 'lighter') hrv -= 0.5;
    const offered = async () => { const out: string[] = []; for (const id of hard) { const j = await morning(hrv, id); expect(j.stance).toBe('lighter'); for (const c of j.changes) if (c.workoutId) out.push(c.workoutId); } return out; };
    const before = await offered(); await measure();
    const r = (await riderStc(P))!, over = (id: string) => (shownShare(libraryById(id)!, r) ?? 0) > PLAN_STC_MOST, after = await offered();
    expect(before.length).toBeGreaterThan(5); expect(before.some(over)).toBe(true);
    expect(after.length).toBeGreaterThan(5); expect(after.filter(over)).toEqual([]);
  }, 120_000);
  it('an easy day never moves a ride above 75% to another day; without a measured STC it does', async () => {
    const id = 'trail-vo2-4x4'; let hrv = 38;
    while (hrv > 20 && (await morning(hrv, id)).stance !== 'easy') hrv -= 0.5;
    const moved = async () => (await morning(hrv, id)).changes.some((c) => c.action === 'move');
    expect(await moved()).toBe(new Date(`${T}T12:00:00`).getDay() !== 0);   // on a Sunday the week has no later day
    await measure(); expect(await moved()).toBe(false);
  }, 120_000);
});
