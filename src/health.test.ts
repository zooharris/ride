import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getSetting, setSetting } from './data/db';
import {
  fitFromHealth, HEALTH_PROGRESS, HEALTH_READ, HEALTH_SAVE, healthSession, readHealth, removeHealthReadings, saveSession, sessionDue, turnReadOn, turnSaveOn,
  writerName, type HealthPort, type HealthReadReply, type HealthWorkoutDetail, type HealthWorkoutSummary,
} from './health';
import { readActivityFile } from './import/readers';
import { addActivity } from './import/importer';
import { encodeFitActivity } from './export/activityFiles';
import type { Recording } from './player/types';
import type { Ride } from './engine/types';
import { MemoryFolder } from './data/folder/store';
import { healthPass } from './data/folderHealth';
import { ridesPass } from './data/folderRides';

/**
 * Apple Health in Antogo (11 Dec 2026), with a stand-in for the iPhone's own side: off until turned on, Apple's prompt
 * only then, readings kept with their writer, one ride one record, and a session written once.
 */
(globalThis as { navigator?: unknown }).navigator ??= { userAgent: 'test' };

const DAY = '2026-12-10';
const at = (hh: number, mm = 0) => new Date(`${DAY}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`).getTime();
const ride = (uuid: string, o: Partial<HealthWorkoutSummary> = {}): HealthWorkoutSummary => ({ uuid, start: at(7), end: at(8), seconds: 3600, kind: 'cycling', distanceM: 30000, energyKcal: 700, avgHr: 140, writer: 'Apple Watch', ...o });
const detail: HealthWorkoutDetail = { found: true, hr: Array.from({ length: 360 }, (_, i) => [at(7) + i * 10000, 130 + (i % 20)] as [number, number]), route: [[at(7), 38.9, -77.4, 100], [at(7, 30), 38.95, -77.35, 110], [at(8), 39.0, -77.3, 105]], pauses: [] };

class Port implements HealthPort {
  asked = 0; askedSave = 0; reads: Array<{ from: number; to: number }> = []; details: string[] = []; saved: string[] = [];
  reply: HealthReadReply = { days: [], workouts: [] };
  saveAnswer: { saved: boolean; why?: string } = { saved: true };
  async healthState() { return { available: true, read: this.asked ? 'asked' as const : 'notAsked' as const, save: 'notAsked' as const }; }
  async healthAllowRead() { this.asked++; return { asked: true, available: true }; }
  async healthRead(o: { from: number; to: number }) { this.reads.push(o); return this.reply; }
  async healthWorkout(o: { uuid: string }) { this.details.push(o.uuid); return detail; }
  async healthAllowSave() { this.askedSave++; return { allowed: 'allowed' as const }; }
  async healthSave(o: { ride: string }) { this.saved.push(o.ride); return this.saveAnswer; }
}

beforeEach(async () => { await db.delete(); await db.open(); await db.profile.put({ id: 'me', name: 'Sam', ftp: 250, lthr: 160, maxHr: 185, restingHr: 50, weightKg: 70, basis: 'power', masters: false, units: 'metric', rideDays: [], hoursPerWeek: 6 } as never); });

describe('reading', () => {
  it('is off for everyone, and Apple is asked only when the rider turns it on', async () => {
    const port = new Port();
    expect(await getSetting(HEALTH_READ, false)).toBe(false);
    expect((await readHealth(port)).ran).toBe(false);
    expect(port.asked).toBe(0);
    expect(port.reads).toHaveLength(0);
    port.reply = { days: [{ date: DAY, writer: "Sam's Apple Watch", values: { restingHr: 48, hrv: 41, sleepSeconds: 27000 } }, { date: DAY, writer: 'Health', values: { weightKg: 71.2 } }], workouts: [] };
    expect((await turnReadOn(port)).on).toBe(true);
    expect(port.asked).toBe(1);
    await readHealth(port);
    const w = (await db.wellness.get(DAY))!;
    expect(w.restingHr).toBe(48);
    expect(w.from!.restingHr).toBe('health:Apple Watch');
    expect(w.from!.weight).toBe('health:Health');
    // The rider's own name for their watch is never shown.
    expect(writerName("Sam's Apple Watch")).toBe('Apple Watch');
  });

  it('reads only what is new since the last read, and says plainly when the phone was locked', async () => {
    const port = new Port();
    await setSetting(HEALTH_READ, true);
    await readHealth(port, at(9));
    await readHealth(port, at(9) + 86400000);
    expect(port.reads[1].from).toBeGreaterThan(port.reads[0].from + 600 * 86400000);
    port.reply = { locked: true, days: [], workouts: [] };
    expect((await readHealth(port, at(9) + 2 * 86400000)).locked).toBe(true);
    expect((await getSetting<{ locked?: string } | null>(HEALTH_PROGRESS, null))!.locked).toBeTruthy();
  });

  it('one ride, one record: Cockpit’s and the player’s own are left to their routes; a match by time adds only what is missing', async () => {
    const port = new Port();
    await setSetting(HEALTH_READ, true);
    await db.rides.put({ id: 'i1', date: DAY, startTime: `${DAY}T07:00:30`, name: 'Morning Ride', type: 'Ride', sport: 'ride', seconds: 3590, elapsedSeconds: 3600 } as Ride);
    port.reply = { days: [], workouts: [
      ride('w-cockpit', { start: at(12), end: at(13), file: '1234-abcd.fit', recordedBy: 'Antogo Cockpit' }),
      ride('w-player', { start: at(15), end: at(16), recordedBy: 'Antogo', rideId: 'rec1' }),
      ride('w-match'),
      ride('w-new', { start: at(18), end: at(19) }),
      ride('w-swim', { start: at(20), end: at(21), kind: 'other' }),
    ] };
    const r = await readHealth(port);
    expect(r).toMatchObject({ added: 1, matched: 1 });
    expect(port.details).toEqual(['w-new']);
    const rides = await db.rides.toArray();
    expect(rides).toHaveLength(2);
    expect((await db.rides.get('i1'))!).toMatchObject({ calories: 700, averageHr: 140 });
    const added = rides.find((x) => x.id !== 'i1')!;
    expect(added).toMatchObject({ health: 'Apple Watch', device: 'Apple Watch', sport: 'ride', source: 'file' });
    expect((await db.files.get(added.id))!.health).toBe('Apple Watch');
    // Read again: nothing twice.
    await readHealth(port);
    expect(await db.rides.count()).toBe(2);
  });

  it('a ride that arrives by two routes is kept once: the device’s own file takes the place of the Health copy', async () => {
    const port = new Port();
    await setSetting(HEALTH_READ, true);
    port.reply = { days: [], workouts: [ride('w1')] };
    await readHealth(port);
    const [h] = await db.rides.toArray();
    expect(h.health).toBe('Apple Watch');
    // The same ride's file from the rider's own device (here made the same way, without Health's mark).
    const fit = encodeFitActivity({ ...h, health: undefined, startTime: `${DAY}T07:00:00` } as Ride, { time: Array.from({ length: 3600 }, (_, i) => i), watts: Array.from({ length: 3600 }, () => 200), heartrate: Array.from({ length: 3600 }, () => 140) });
    const parsed = await readActivityFile('a.fit', fit);
    expect(await addActivity(parsed as never, fit, (await db.profile.get('me')) as never)).toBe('already');
    const rides = await db.rides.toArray();
    expect(rides).toHaveLength(1);
    expect(rides[0].id).toBe(h.id);
    expect(rides[0].health).toBeUndefined();
    expect((await db.files.get(h.id))!.health).toBeUndefined();
  });

  it('a file made from a workout reads back as that workout', async () => {
    const bytes = fitFromHealth(ride('x'), detail)!;
    const p = await readActivityFile('h.fit', bytes);
    expect(p && p !== 'not-activity' && p.startUnix).toBe(at(7) / 1000);
    expect(p && p !== 'not-activity' && p.elapsedS).toBeGreaterThanOrEqual(3599);
    expect(p && p !== 'not-activity' && p.streams?.heartrate?.some((v) => v >= 130)).toBe(true);
  });

  it('turned off, what was read stays; the rider can take it all away', async () => {
    const port = new Port();
    await setSetting(HEALTH_READ, true);
    port.reply = { days: [{ date: DAY, writer: 'Apple Watch', values: { restingHr: 48 } }], workouts: [ride('w1')] };
    await readHealth(port);
    expect(await removeHealthReadings()).toEqual({ days: 1, activities: 1 });
    expect(await db.wellness.get(DAY)).toBeUndefined();
    expect(await db.rides.count()).toBe(0);
  });

  it('through the folder: never in rides/, which an older Antogo reads; in health/, to another device on this version', async () => {
    const port = new Port();
    const folder = new MemoryFolder();
    await setSetting('deviceId', 'iPhone-aaaa');
    await setSetting(HEALTH_READ, true);
    port.reply = { days: [], workouts: [ride('w1')] };
    await readHealth(port);
    await ridesPass(folder);
    expect([...folder.files.keys()].filter((k) => k.startsWith('rides/'))).toEqual([]);
    expect((await healthPass(folder)).put).toBe(1);
    expect([...folder.files.keys()].some((k) => k === 'health/iPhone-aaaa.json')).toBe(true);
    // The Mac.
    const profile = await db.profile.get('me');
    await db.delete(); await db.open(); await db.profile.put(profile!); await setSetting('deviceId', 'Mac-bbbb');
    expect((await healthPass(folder)).taken).toBe(1);
    expect((await db.rides.toArray())[0].health).toBe('Apple Watch');
    expect((await healthPass(folder)).taken).toBe(0);
  });
});

describe('saving sessions ridden in Antogo’s player', () => {
  const rec = (o: Partial<Recording> = {}): Recording => ({
    id: 'rec1', status: 'saved', localId: 'local-1', startedAt: `${DAY}T07:00:00`, startMs: at(7), date: DAY, name: 'Sweet spot', basis: 'power', ftp: 250, lthr: 160,
    samples: Array.from({ length: 600 }, (_, t) => ({ t, w: 200, hr: 140, cad: 90, spd: 30 })), laps: [], events: [{ t: 100, type: 'pause' }, { t: 130, type: 'resume' }], timerSeconds: 570, distanceM: 5000, savedMs: 0, ...o,
  });

  it('is off for everyone, and Apple is asked only when the rider turns it on', async () => {
    const port = new Port();
    await db.recordings.put(rec());
    expect(await saveSession('rec1', port)).toBe('skipped');
    expect(port.askedSave).toBe(0);
    expect((await turnSaveOn(port)).on).toBe(true);
    expect(port.askedSave).toBe(1);
    expect(await getSetting(HEALTH_SAVE, false)).toBe(true);
  });

  it('writes a saved session once, marked as Antogo’s; never a discarded or simulated one', async () => {
    const port = new Port();
    await setSetting(HEALTH_SAVE, true);
    await db.recordings.bulkPut([rec(), rec({ id: 'gone', status: 'discarded' }), rec({ id: 'sim', simulated: true })]);
    expect(await saveSession('rec1', port)).toBe('saved');
    expect(await saveSession('rec1', port)).toBe('skipped');
    expect(await saveSession('gone', port)).toBe('skipped');
    expect(await saveSession('sim', port)).toBe('skipped');
    expect(port.saved).toHaveLength(1);
    const s = JSON.parse(port.saved[0]);
    expect(s).toMatchObject({ id: 'rec1', kind: 'cycling', recordedBy: 'Antogo', pauses: [[at(7) + 100000, at(7) + 130000]] });
    expect(s.power.length).toBeGreaterThan(100);
    expect(s.energyKcal).toBeGreaterThan(0);
  });

  it('if writing fails, the session is kept and can be tried again', async () => {
    const port = new Port();
    await setSetting(HEALTH_SAVE, true);
    await db.recordings.put(rec());
    port.saveAnswer = { saved: false, why: 'Apple Health did not take it.' };
    expect(await saveSession('rec1', port)).toBe('failed');
    expect((await db.recordings.get('rec1'))!.health).toMatchObject({ ok: false });
    port.saveAnswer = { saved: true };
    expect(await saveSession('rec1', port)).toBe('saved');
  });

  it('the session as written: every second of power, heart rate every five', () => {
    const s = healthSession(rec());
    expect(s.hr.length).toBe(120);
    expect(sessionDue(rec({ samples: [] }), true)).toBe(false);
  });
});
