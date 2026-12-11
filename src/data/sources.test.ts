import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getSetting, setSetting } from './db';
import {
  autoOrder, chooseSource, CHOICES, ensureReadings, healthSource, inUse, mergeReadings, pickOn, plainDays, rankOf, resolveDay, sourceName,
  sourceRows, takeReadings, withoutHealth, type Reading, type SourceChoices,
} from './sources';
import { oneHrvSource, readiness } from '../engine/readiness';
import type { Wellness } from '../engine/types';

/** Sources (11 Dec 2026): which one Antogo trusts for each reading, and Automatic's rule. */
const r = (date: string, source: string, values: Partial<Wellness>): Reading => ({ id: `${date}|${source}`, date, source, values });
const T = '2026-12-11';

describe('Automatic', () => {
  it('prefers the copy straight from the maker over one that passed through a go-between, and a reading with no source last', () => {
    expect(rankOf('garmin')).toBeGreaterThan(rankOf('intervals'));
    expect(rankOf(healthSource('Apple Watch'))).toBeGreaterThan(rankOf(healthSource('Connect')));
    expect(rankOf(healthSource('Connect'))).toBeLessThan(rankOf('garmin'));
    expect(rankOf('unrecorded')).toBeLessThan(rankOf('intervals'));
    const day = [r(T, 'intervals', { hrv: 50, restingHr: 48 }), r(T, 'garmin', { hrv: 52 }), r(T, healthSource('Connect'), { restingHr: 47 }), r(T, 'unrecorded', { weightKg: 70 })];
    const w = resolveDay(T, day, null, autoOrder(day, T))!;
    // HRV from Garmin's key beats the same reading through Intervals.icu.
    expect(w.hrv).toBe(52); expect(w.from!.hrv).toBe('garmin');
    // Resting heart rate: Intervals.icu and Garmin's own app through Apple Health are both go-betweens; neither is Garmin's key.
    expect([48, 47]).toContain(w.restingHr);
    // A reading whose source was not recorded still counts when nothing else has it.
    expect(w.weightKg).toBe(70); expect(w.from!.weight).toBe('unrecorded');
  });

  it('an Apple Watch reading in Apple Health is the maker’s own copy', () => {
    const day = [r(T, 'intervals', { sleepSeconds: 25000 }), r(T, healthSource('Apple Watch'), { sleepSeconds: 26000 })];
    const w = resolveDay(T, day, null, autoOrder(day, T))!;
    expect(w.sleepSeconds).toBe(26000);
    expect(sourceName(healthSource('Apple Watch'))).toBe('Apple Health: Apple Watch');
  });

  it('takes a kind’s fields together, from one source', () => {
    const day = [r(T, 'garmin', { sleepSeconds: 27000 }), r(T, 'intervals', { sleepSeconds: 26000, sleepScore: 80 })];
    const w = resolveDay(T, day, null, autoOrder(day, T))!;
    expect(w.sleepSeconds).toBe(27000);
    expect(w.sleepScore).toBeUndefined();
  });
});

describe('a choice', () => {
  it('applies from its day on; the days before keep what they had', () => {
    const c: SourceChoices = { changes: [{ kind: 'restingHr', to: 'intervals', on: '2026-12-10', at: '2026-12-10T08:00:00Z' }] };
    expect(pickOn(c, 'restingHr', '2026-12-09')).toBe('auto');
    expect(pickOn(c, 'restingHr', '2026-12-10')).toBe('intervals');
    const all = [r('2026-12-09', 'garmin', { restingHr: 45 }), r('2026-12-09', 'intervals', { restingHr: 46 }), r('2026-12-10', 'garmin', { restingHr: 44 }), r('2026-12-10', 'intervals', { restingHr: 47 })];
    const order = autoOrder(all, T);
    expect(resolveDay('2026-12-09', all.filter((x) => x.date === '2026-12-09'), c, order)!.restingHr).toBe(45);
    expect(resolveDay('2026-12-10', all.filter((x) => x.date === '2026-12-10'), c, order)!.restingHr).toBe(47);
  });

  it('a chosen source that has nothing that day leaves the day without that reading, rather than mixing in another', () => {
    const c: SourceChoices = { changes: [{ kind: 'weight', to: 'garmin', on: '2026-01-01', at: '2026-01-01T00:00:00Z' }] };
    const day = [r(T, 'intervals', { weightKg: 70 })];
    expect(resolveDay(T, day, c, autoOrder(day, T))).toBeUndefined();
  });
});

describe('HRV measured two ways', () => {
  it('never puts Apple Watch’s SDNN on one line with RMSSD from others', () => {
    const all = [r('2026-12-09', 'garmin', { hrv: 50 }), r('2026-12-10', healthSource('Apple Watch'), { hrv: 38 }), r(T, 'garmin', { hrv: 51 }), r(T, healthSource('Apple Watch'), { hrv: 40 })];
    const order = autoOrder(all, T);
    // Automatic leads with a maker's own copy; both are, so the one with more recent days; Garmin by name on a tie.
    const days = ['2026-12-09', '2026-12-10', T].map((d) => resolveDay(d, all.filter((x) => x.date === d), null, order));
    const measures = new Set(days.filter((w) => w?.hrv != null).map((w) => w!.from!.hrv.startsWith('health:') ? 'sdnn' : 'rmssd'));
    expect(measures.size).toBe(1);
    // Choosing Apple Health: every HRV on the line is then Apple Watch's, the earlier Garmin days left without one.
    const c: SourceChoices = { changes: [{ kind: 'hrv', to: healthSource('Apple Watch'), on: '2026-12-10', at: 'x' }] };
    const after = ['2026-12-09', '2026-12-10', T].map((d) => resolveDay(d, all.filter((x) => x.date === d), c, order));
    expect(after.map((w) => w?.hrv)).toEqual([undefined, 38, 40]);
  });

  it('readiness keeps a baseline for each source', () => {
    const base: Wellness[] = Array.from({ length: 20 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, hrv: i < 10 ? 80 : 40, from: { hrv: i < 10 ? 'intervals' : 'garmin' } }));
    const one = oneHrvSource({ date: T, hrv: 40, from: { hrv: 'garmin' } }, base);
    expect(one.filter((w) => w.hrv != null).every((w) => w.from!.hrv === 'garmin')).toBe(true);
    // On Garmin's own baseline this morning is normal; on the mixed one it would look far below.
    const r1 = readiness({ date: T, hrv: 40, from: { hrv: 'garmin' } }, base, 0);
    expect(r1.drivers.find((d) => d.name === 'HRV')?.effect).toBe('flat');
  });
});

describe('stored readings', () => {
  beforeEach(async () => { await db.delete(); await db.open(); });

  it('readings already stored get their source from what is known, and nothing changes on screen', async () => {
    await db.wellness.bulkPut([{ date: '2026-12-01', hrv: 50, restingHr: 48 }, { date: T, weightKg: 71 }]);
    await setSetting('garminProgress', { supplied: { [T]: ['weightKg'] } });
    await ensureReadings();
    const rs = await db.readings.toArray();
    expect(rs.find((x) => x.date === T)!.source).toBe('garmin');
    expect(rs.find((x) => x.date === '2026-12-01')!.source).toBe('unrecorded');
    const w = await db.wellness.get('2026-12-01');
    expect(w!.hrv).toBe(50); expect(w!.from!.hrv).toBe('unrecorded');
  });

  it('a reading from a better source takes the day; the earlier one is kept, and comes back when chosen', async () => {
    await takeReadings('intervals', [{ date: T, hrv: 50 }]);
    expect((await db.wellness.get(T))!.hrv).toBe(50);
    await takeReadings('garmin', [{ date: T, hrv: 55 }]);
    expect((await db.wellness.get(T))!.hrv).toBe(55);
    await chooseSource('hrv', 'intervals', T);
    expect((await db.wellness.get(T))!.hrv).toBe(50);
    expect(((await getSetting<SourceChoices | null>(CHOICES, null))!.changes)).toHaveLength(1);
  });

  it('a day from an older copy of Antogo that only echoes this device’s own readings adds nothing', async () => {
    await takeReadings('garmin', [{ date: T, hrv: 55 }]);
    await takeReadings('unrecorded', [{ date: T, hrv: 55, restingHr: 47 }], { echo: true });
    const un = await db.readings.get(`${T}|unrecorded`);
    expect(un!.values).toEqual({ restingHr: 47 });
  });

  it('another device’s readings add only what this device lacks', async () => {
    await takeReadings('garmin', [{ date: T, hrv: 55 }]);
    await mergeReadings([r(T, 'garmin', { hrv: 99, restingHr: 46 })]);
    expect((await db.readings.get(`${T}|garmin`))!.values).toEqual({ hrv: 55, restingHr: 46 });
  });

  it('what an older copy of Antogo may read holds nothing from Apple Health and no marks', async () => {
    await takeReadings(healthSource('Apple Watch'), [{ date: T, restingHr: 50, spO2: 97 }]);
    await takeReadings('intervals', [{ date: T, restingHr: 52 }]);
    expect((await db.wellness.get(T))!.restingHr).toBe(50);
    const plain = await plainDays();
    expect(plain).toEqual([{ date: T, restingHr: 52 }]);
    const wh = withoutHealth((await db.wellness.get(T))!);
    expect(wh.restingHr).toBeUndefined(); expect(wh.spO2).toBeUndefined();
  });

  it('Sources lists one, two and three sources for a reading, and only those that hold it', async () => {
    await takeReadings('intervals', [{ date: T, restingHr: 52 }]);
    let rows = await sourceRows();
    expect(rows.find((x) => x.kind === 'restingHr')!.available.map((a) => a.id)).toEqual(['intervals']);
    expect(rows.find((x) => x.kind === 'hrv')!.available).toEqual([]);
    await takeReadings('garmin', [{ date: T, restingHr: 50 }]);
    await takeReadings(healthSource('Apple Watch'), [{ date: '2026-12-10', restingHr: 49 }]);
    rows = await sourceRows();
    const rhr = rows.find((x) => x.kind === 'restingHr')!;
    expect(rhr.available.map((a) => a.id)).toEqual(['garmin', healthSource('Apple Watch'), 'intervals']);
    expect(rhr.using).toBe('garmin');
    expect(rhr.pick).toBe('auto');
  });

  it('inUse follows the choice, or Automatic', () => {
    const all = [r(T, 'intervals', { weightKg: 70 }), r(T, 'garmin', { weightKg: 71 })];
    expect(inUse('weight', all, null, { today: T })).toBe('garmin');
    expect(inUse('weight', all, { changes: [{ kind: 'weight', to: 'intervals', on: T, at: 'x' }] }, { today: T })).toBe('intervals');
  });
});
