import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PlannedWorkout } from '../engine/types';
import { demandOn } from './stcService';
import { db, setSetting } from '../data/db';
import { readStc, refreshThresholds, riderStc, writeStc } from '../data/thresholds';
import { buildPacket } from '../coach/packet';
import { judgeSystem, STC_RULES } from '../coach/judge';
import { addDays, today } from '../engine/load';
import { fastShare, withStc } from '../engine/stc';
import { isProposed, PLAN_STC_MOST, shownShare } from '../engine/stcRule';
import { availabilityOf } from '../engine/sweep';
import type { Profile, Workout } from '../engine/types';
import { ADDED_FOR_STC, SHORT_DAYS } from '../library/batch3';
import { NOT_PROPOSED } from '../library/batch4';
import { LIBRARY, libraryById } from '../library/workouts';
import { allWorkouts, loadAppData } from './store';
import { applyPlan, buildPlan, getActivePlan, ownScale, rebuildScale, replan } from './planService';
import { judgeInputs } from './judgeService';
import { shown } from '../player/shown';
import { demandOf, placedAbove, proposes, replaceList } from './stcService';

/** Where the app proposes a ride (Build 2, Stage C, 24 Dec 2026): the plan, the Replace list and the coach, with and without a measured STC. */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const T = today();
const P = { name: 'Pat Example', ftp: 200, lthr: 166, maxHr: 186, restingHr: 50, weightKg: 75, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 8 } as unknown as Profile;
const measure = async (joules = 7000, back = 0.45) => {
  await writeStc(withStc(await readStc(), { from: addDays(T, -1), value: joules, source: 'stc', lo: joules, hi: joules, back, fast: fastShare(back, 100, 200), rest: 100, ftp: 200, ftpLo: 195, ftpHi: 205, tested: addDays(T, -1), rampDate: addDays(T, -5), rampFtp: 200 }));
  await refreshThresholds();
};
const AV = availabilityOf(9, 5, ['bodyweight'], { walk: false, run: false });
const GOAL = { kind: 'vo2max' as const, weeks: 8 };

beforeEach(async () => {
  await db.delete(); await db.open();
  await db.profile.put({ ...P, id: 'me' } as never);
  await setSetting('effectiveReady', true);
  await refreshThresholds();
});

describe('the plan', () => {
  it('reads the rider\'s STC once it is measured, and gives no ride above the limit', async () => {
    const data = await loadAppData();
    const rides = async () => (await buildPlan(data, GOAL, AV, false)).weeks.flatMap((w) => w.sessions).filter((s) => s.kind === 'ride').map((s) => s.workout);
    const before = await rides();
    await measure();
    const r = (await riderStc(data.profile))!, over = (w: Workout) => (shownShare(w, r) ?? 0) > PLAN_STC_MOST;
    expect(before.some(over)).toBe(true); expect(before.some((w) => ADDED_FOR_STC.has(w.id))).toBe(false);
    const after = await rides();
    expect(after.some(over)).toBe(false); expect(after.some((w) => ADDED_FOR_STC.has(w.id))).toBe(true);
    for (const w of after) if (w.family !== 'test') expect(shownShare(w, r)).toBe(Math.round(demandOf(w, data.profile!)!.peak * 100) / 100);
  }, 30_000);
  it('one placed before the test keeps its sessions: the re-check offers no change because of it', async () => {
    let data = await loadAppData();
    await applyPlan(data, await buildPlan(data, GOAL, AV, false), GOAL, AV, false);
    data = await loadAppData();
    const offered = async () => { const r = (await replan(data))!; return [...r.changes, ...(r.later ?? [])]; };
    const before = await offered(), active = await getActivePlan();
    await measure();
    const r = (await riderStc(data.profile))!;
    const over = data.planned.filter((p) => { const w = libraryById(p.workoutId); return w && (shownShare(w, r) ?? 0) > PLAN_STC_MOST; });
    expect(over.length).toBeGreaterThan(0);
    const after = await offered();
    expect((await getActivePlan())!.id).toBe(active!.id);
    expect(after.filter((c) => c.kind === 'ride' && over.some((p) => p.date === c.date) && !before.some((b) => b.date === c.date))).toEqual([]);
  }, 30_000);
});

describe('the rides for short days (24 Dec 2026)', () => {
  // Three weekday evenings of 45 minutes, two of them outdoors.
  const SHORT = { ...AV, hours: [1.5, 0.75, 0.75, 0.75, 0, 0, 2.5], outdoor: [true, true, true, false, false, false, true] }, FTP = { kind: 'ftp' as const, weeks: 8, targetWatts: 215 };
  const place = async (old: boolean) => {
    const data = await loadAppData(), scale = { family: 'conventional' as const, scoring: 'simulated' as const, numbers: 2 as const, ...(old ? {} : { shortDays: true }) };
    await applyPlan(data, await buildPlan(data, FTP, SHORT, false, undefined, undefined, undefined, undefined, undefined, false, scale), FTP, SHORT, false);
    const after = await loadAppData(), active = (await getActivePlan())!, check = (await replan(after))!;
    return { ids: after.planned.map((p) => p.workoutId), active, offered: [...check.changes, ...(check.later ?? [])].filter((c) => c.kind === 'ride'), fits: check.plan };
  };
  it('are in a plan built now, which is marked so, keeps them, and is offered no other ride the next moment', async () => {
    const { ids, active, offered } = await place(false);
    expect(ids.some((x) => SHORT_DAYS.has(x))).toBe(true);
    expect(active.metrics?.shortDays).toBe(true); expect(ownScale(active).shortDays).toBe(true);
    expect(offered).toEqual([]);
  }, 30_000);
  it('are never offered to a plan placed before them, whether it is checked again or edited', async () => {
    const { ids, active, offered, fits } = await place(true);
    expect(ids.some((x) => SHORT_DAYS.has(x))).toBe(false);
    expect(active.metrics?.shortDays).toBeUndefined(); expect(ownScale(active).shortDays).toBeUndefined(); expect(rebuildScale(active).shortDays).toBeUndefined();
    expect(offered).toEqual([]);
    expect(fits.weeks.flatMap((w) => w.sessions).some((s) => SHORT_DAYS.has(s.workout.id))).toBe(false);
  }, 30_000);
});

describe('the Ramp Test’s figures (24 Dec 2026)', () => {
  it('are the ones on its card where the coach is told of it', async () => {
    const data = await loadAppData(), s = shown(libraryById('lib-ramp')!, data.profile);
    await db.planned.put({ id: 'r', date: T, workoutId: 'lib-ramp', basis: 'power', status: 'planned' } as never);
    const text = buildPacket((await judgeInputs(await loadAppData())).packet);
    expect([Math.round(s.seconds / 60), s.load]).not.toEqual([30, 39]);
    expect(text).toMatch(new RegExp(`${libraryById('lib-ramp')!.name}.* ${Math.round(s.seconds / 60)} min · planned load ${s.load} `));
  });
  it('and in the sentence that says no day can hold it', async () => {
    await db.profile.put({ ...P, unsure: { ftp: {} }, id: 'me' } as never);
    const av = { ...AV, hours: AV.hours.map((h) => (h ? 0.25 : 0)), equipment: ['bodyweight', 'trainer'] as never };
    const plan = await buildPlan(await loadAppData(), GOAL, av, false);
    expect(plan.decisions.join(' ')).toContain('no day in your week has the 25 minutes it takes');
  });
});

describe('the Replace list', () => {
  const lib = LIBRARY.filter((w) => w.kind === 'ride'), own: Workout = { ...libraryById('trail-vo2-4x4')!, id: 'own', source: 'mine' };
  it('is the whole Library without a measured STC, but for the rides not proposed yet, which a rider who looks for one finds', () => {
    expect(replaceList([own, ...lib], P, false)).toEqual([own, ...lib.filter((w) => !NOT_PROPOSED.has(w.id))]);
    expect(replaceList([own, ...lib], P, true)).toEqual([own, ...lib]);
  });
  it('leaves out Library rides above the limit once it is measured, unless the rider is looking for one; never their own', async () => {
    await measure();
    const list = replaceList([own, ...lib], P, false);
    expect(list).toContain(own); expect(list.map((w) => w.id)).not.toContain('trail-vo2-4x4');
    expect(list.filter((w) => w !== own).every((w) => (demandOf(w, P)?.peak ?? 0) < 0.755)).toBe(true);
    expect(replaceList([own, ...lib], P, true)).toHaveLength(lib.length + 1);
  });
  it('on a day outdoors it goes by the road version, and the ride\'s page gives the same figure and says which version it is (24 Dec 2026)', async () => {
    await measure(7000, 0.3);
    const p200 = { ...P, ftp: 200 }, w = lib.find((x) => proposes(x, p200, 'outdoor') && !proposes(x, p200) && x.setting !== 'indoor')!, entry = { id: 'a', date: T, workoutId: w.id, basis: 'power', status: 'planned', where: 'outdoor' } as PlannedWorkout;
    expect(replaceList(lib, p200, false)).not.toContain(w); expect(replaceList(lib, p200, false, entry)).toContain(w);
    const lib0 = demandOn(w, p200)!, road = demandOn(w, p200, 'outdoor')!, indoors = demandOn(w, p200, 'trainer')!;
    expect(lib0.d.peak).toBe(indoors.d.peak); expect(road.d.peak).toBeLessThan(indoors.d.peak);
    expect([lib0.on, road.on]).toEqual([' on the trainer', ' on the road']);
    expect([placedAbove(w, p200, 'outdoor'), placedAbove(w, p200, 'trainer') !== '']).toEqual(['', true]);
    // Said only where the two versions differ in a word, and always the figure the rule goes by.
    for (const x of lib) for (const day of ['trainer', 'outdoor'] as const) {
      const at = demandOn(x, p200, day), other = demandOn(x, p200, day === 'trainer' ? 'outdoor' : 'trainer');
      expect(at?.on === '', x.name).toBe(at ? at.d.word === other!.d.word : false);
      if (at) expect(proposes(x, p200, day), x.name).toBe(isProposed(x) && Math.round(at.d.peak * 100) / 100 <= PLAN_STC_MOST);
    }
  });
  it('another ride suggested for the road, or by heart rate, keeps to the same rule', async () => {
    const hard = libraryById('trail-vo2-4x4')!, added = libraryById('c-vo2-4x2')!;
    expect([proposes(hard, P), proposes(added, P)]).toEqual([true, false]);
    await measure();
    expect([proposes(hard, P), proposes(added, P)]).toEqual([false, true]);
  });
});

describe('a ride above the limit that is on the calendar', () => {
  it('says why it is there, once the STC is measured; a ride within the limit says nothing', async () => {
    const hard = libraryById('trail-vo2-4x4')!, within = libraryById('c-vo2-4x2')!;
    expect([placedAbove(hard, P), placedAbove(within, P)]).toEqual(['', '']);
    await measure();
    expect(placedAbove(hard, P)).toBe(' Your plan placed this ride before your STC was measured, or you chose it yourself. It stays unless you change it.');
    expect(placedAbove(within, P)).toBe('');
  });
});

describe('the coach', () => {
  const packet = async () => { const i = await judgeInputs(await loadAppData()); return { ...i, text: buildPacket(i.packet) }; };
  it('without a measured STC: told what it always was', async () => {
    const { packet: p, check, text } = await packet();
    expect(p.stc).toBeUndefined(); expect(text).not.toMatch(/STC demand/);
    expect(check.workouts.some((w) => ADDED_FOR_STC.has(w.id))).toBe(false); expect(check.workouts.some((w) => w.id === 'lib-vo2-5x3')).toBe(true);
    expect(judgeSystem('I.', 'M.')).not.toMatch(/STC/);
  });
  it('with one: each ride\'s demand as a word and a percentage, none above the limit, and never the STC itself', async () => {
    await measure();
    const { packet: p, check, text } = await packet(), r = (await riderStc(P))!;
    expect(p.stc).toBe(true);
    const rides = p.catalogue.filter((g) => g.label.startsWith('ride')).flatMap((g) => g.items);
    expect(rides.length).toBeGreaterThan(50);
    for (const x of rides) { const w = allWorkouts([]).find((y) => y.id === check.workouts.find((c) => c.ref === x.ref)!.id)!; const s = shownShare(w, r); if (s == null) expect(x.demand).toBeUndefined(); else { expect(s, x.name).toBeLessThanOrEqual(PLAN_STC_MOST); expect(x.demand).toMatch(new RegExp(`^(Low|Moderate|High|Very high), ${Math.round(s * 100)}%$`)); } }
    expect(text).toMatch(/, STC demand (Low|Moderate|High), \d+%\)/);
    expect(text).not.toMatch(/7000|7 kJ|7\.0/);
    // Said to it only then; the rest of its instructions are the same.
    expect(judgeSystem('I.', 'M.', true).replace(STC_RULES, '')).toBe(judgeSystem('I.', 'M.'));
    expect(STC_RULES).toMatch(/not above 75%/); expect(STC_RULES).toMatch(/Never invent a workout/);
  });
});
