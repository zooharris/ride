import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_PROFILE } from './db';
import { addActivity } from '../import/importer';
import { readActivityFile, type ParsedActivity } from '../import/readers';
import { startChangeOver } from '../sync/syncService';
import { setThresholdCtx } from '../engine/thresholdCtx';
import { setFamily } from '../engine/metrics';
import { fitnessFromRides } from '../ui/derived';
import { setFix } from '../sync/records';
import type { Ride } from '../engine/types';

/** Rides brought in from .gpx and .tcx files before stops were left out of their moving time are put right once (23 Dec 2026). */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };
const START = Date.parse('2026-11-10T09:00:00Z'), RIDDEN = 7200, STOP = 1200;
/** Two hours a point a second, with a stop of twenty minutes in the middle. */
const pts = Array.from({ length: RIDDEN }, (_, i) => (i < RIDDEN / 2 ? i : i + STOP));
const iso = (t: number) => new Date(START + t * 1000).toISOString();
const gpx = (o: { w?: boolean; hr?: boolean } = {}) => `<gpx><trk><type>cycling</type><trkseg>${pts.map((t, i) => `<trkpt lat="${(38 + i * 0.00007).toFixed(6)}" lon="-77"><time>${iso(t)}</time><extensions>${o.w ? '<power>180</power>' : ''}${o.hr ? '<hr>140</hr>' : ''}</extensions></trkpt>`).join('')}</trkseg></trk></gpx>`;
const tcx = (lap: number) => `<TrainingCenterDatabase><Activity Sport="Biking"><Lap StartTime="${iso(0)}"><TotalTimeSeconds>${lap}</TotalTimeSeconds><DistanceMeters>56000</DistanceMeters><Track>${pts.map((t) => `<Trackpoint><Time>${iso(t)}</Time><HeartRateBpm><Value>140</Value></HeartRateBpm><Extensions><Watts>180</Watts></Extensions></Trackpoint>`).join('')}</Track></Lap></Activity></TrainingCenterDatabase>`;
const bytes = (s: string) => new TextEncoder().encode(s);
const p0 = { ...DEFAULT_PROFILE, ftp: 250, lthr: 160, ftpSetOn: '2020-01-01', id: 'me' as const };

/** Brought in as the version before read it, and worked out by it. */
async function before(text: string): Promise<Ride> {
  const now = (await readActivityFile('a', bytes(text))) as ParsedActivity;
  const { movingBefore, ...rest } = now;
  const r = await addActivity({ ...rest, movingS: movingBefore ? movingBefore.s : now.movingS }, bytes(text), p0) as Ride;
  await db.own.update(r.id, { v: 5 });
  return (await db.rides.get(r.id))!;
}
beforeEach(async () => { setThresholdCtx(undefined); setFamily('conventional'); await db.delete(); await db.open(); await db.profile.put(p0 as never); await startChangeOver(); });

describe('a past ride from a file that does not record its timer', () => {
  it('.gpx with power: moving time, load in both families and average speed leave the stop out; nothing else moves', async () => {
    const was = await before(gpx({ w: true, hr: true })), file = (await db.files.get(was.id))!.bytes;
    expect(was.seconds).toBe(RIDDEN + STOP - 1);
    expect(await startChangeOver()).toBe(1);
    const r = (await db.rides.get(was.id))!;
    expect(r).toMatchObject({ seconds: RIDDEN - 1, movingSeconds: RIDDEN - 1, elapsedSeconds: was.elapsedSeconds });
    expect([was.tss, r.tss, was.effectiveLoad, r.effectiveLoad]).toEqual([121, 104, 121, 104]);
    expect(r.averageSpeedMs! / was.averageSpeedMs!).toBeCloseTo(8399 / 7199, 6);
    const same = (x: Ride) => { const { seconds: _a, movingSeconds: _b, tss: _c, effectiveLoad: _d, averageSpeedMs: _e, ...rest } = x; return rest; };
    expect(same(r)).toEqual(same(was));
    expect((await db.files.get(was.id))!.bytes).toEqual(file);
    // Fitness is worked out from the loads, so it follows.
    const ctl = (x: Ride) => fitnessFromRides([x]).find((f) => f.date === x.date)!.ctl;
    expect(ctl(r)).toBeLessThan(ctl(was));
    expect(await startChangeOver()).toBe(0);                                    // once
  });
  it('heart rate only: the load follows the time, at the zones it was scored with, though the zones have changed since', async () => {
    const was = await before(gpx({ hr: true }));
    expect(was.tssBasis).toBe('heart-rate');
    await db.profile.update('me', { hrZoneMode: 'abs', hrZoneTops: [122, 138, 150, 158, 170, 178] } as never);
    await startChangeOver();
    const r = (await db.rides.get(was.id))!;
    expect(r.tss).toBe(Math.round(was.tss! * 7199 / 8399));
    expect(r.hrZoneSeconds).toEqual(was.hrZoneSeconds);
  });
  it('neither power nor heart rate: the estimate follows the time', async () => {
    const was = await before(gpx());
    await startChangeOver();
    expect([was.tss, (await db.rides.get(was.id))!.tss]).toEqual([105, 90]);
  });
  it('.tcx: lap times that leave the stop out stand, and ones that hold it are put right', async () => {
    const good = await before(tcx(RIDDEN));
    expect(await startChangeOver()).toBe(0);
    expect(await db.rides.get(good.id)).toEqual(good);
    await db.rides.clear(); await db.files.clear(); await db.own.clear();
    const held = await before(tcx(RIDDEN + STOP));
    expect(held.seconds).toBe(8400);
    await startChangeOver();
    expect(await db.rides.get(held.id)).toMatchObject({ seconds: 7200, elapsedSeconds: held.elapsedSeconds });
  });
  it('a moving time from anywhere else is never touched', async () => {
    const was = await before(gpx({ w: true }));
    for (const o of [{ source: undefined }, { movingSeconds: 8000, seconds: 8000, tss: 115 }]) {
      const mine = { ...was, ...o } as Ride;
      await db.rides.put(mine); await db.own.update(was.id, { v: 5 });
      await startChangeOver();
      expect(await db.rides.get(was.id)).toMatchObject({ seconds: mine.seconds, tss: mine.tss });
    }
  });
  it('one the rider trimmed, or left out of training load, keeps that; the trim undone, the whole has the right time', async () => {
    const was = await before(gpx({ w: true, hr: true }));
    await setFix(was, { trim: { from: 0, to: 1800 } });
    const cut = (await db.rides.get(was.id))!;
    // As the version before left it: the whole recording's totals set aside with the stop in them.
    await db.rides.put({ ...cut, setAside: { ...cut.setAside, whole: { ...cut.setAside!.whole, seconds: was.seconds, movingSeconds: undefined } } }); await db.own.update(was.id, { v: 5 });
    await startChangeOver();
    expect(await db.rides.get(was.id)).toMatchObject({ seconds: cut.seconds, tss: cut.tss, distanceM: cut.distanceM });
    await setFix(was, { trim: undefined });
    expect(await db.rides.get(was.id)).toMatchObject({ seconds: 7199, tss: 104 });
  });
  it('left out of training load, it still counts nothing, and what it would have counted is put right', async () => {
    const was = await before(gpx({ hr: true }));
    await db.activityEdits.put({ id: was.id, date: was.date, excluded: true });
    await db.rides.put({ ...was, uncountedTss: was.tss, tss: 0 });
    await startChangeOver();
    expect(await db.rides.get(was.id)).toMatchObject({ tss: 0, uncountedTss: Math.round(was.tss! * 7199 / 8399) });
  });
});
