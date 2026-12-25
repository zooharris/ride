// Losing the radar is never "clear" (24 Dec 2026). The whole path is run: what the phone's own side hands over, the
// decoders, the state of the radar, the tones, the watch's frame. "Clear behind" follows only a real report from a
// connected radar that no vehicle remains.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hub } from './hub';
import { RADAR_TONES, RADAR } from './engine/radarMoments';
import { RADAR_FULL, RADAR_STREAM } from './sources/radar';
import { watchFrame } from './watch/frame';

const T0 = 1_800_000_000_000, ID = 'radar-1';
const store = new Map<string, string>();
const g = globalThis as { localStorage?: unknown };
const b64 = (b: number[]) => btoa(String.fromCharCode(...b));
interface Inside { take(e: unknown): void; poll(): Promise<void>; sound: { notes(n: Array<{ hz: number }>): void; say(s: string): void }; watchInput(now: number): Parameters<typeof watchFrame>[0]; live: { rdCount?: number; rdEta?: number } }
let hub: Hub, x: Inside, heard: string[], n = 0;
const toneName = (notes: Array<{ hz: number }>) => Object.entries(RADAR_TONES).find(([, v]) => v.map((q) => q[0]).join() === notes.map((q) => q.hz).join())?.[0] ?? 'other';

const plain = (dists: number[], t = Date.now(), id = ID) => x.take({ k: 'ble', id, c: RADAR_STREAM, t, d: b64([n++ & 0xff, ...dists.flatMap((d, i) => [0x81 + i, d, 0])]) });
const link = (on: boolean, t = Date.now()) => x.take({ k: 'link', id: ID, on, t });
const pass = async (ms: number, each?: () => void) => { for (let i = 0; i < ms; i += 250) { vi.setSystemTime(Date.now() + 250); each?.(); await x.poll(); } };
const moment = () => hub.moment.moment as string;
const frame = () => watchFrame({ ...x.watchInput(Date.now()), now: Date.now(), seq: 1 });
/** A car coming up at 10 m/s, reported four times a second, until the page says `want`. */
const until = async (want: string) => { let d = want === 'spotted' ? 200 : 140; for (let i = 0; i < 60 && moment() !== want; i++) { d = Math.max(2, d - 2.5); await pass(250, () => plain([Math.round(d)])); } expect(moment()).toBe(want); };

beforeEach(() => {
  store.clear(); g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
  vi.useFakeTimers(); vi.setSystemTime(T0);
  hub = new Hub(); x = hub as unknown as Inside; heard = [];
  x.sound.notes = (notes) => { heard.push(toneName(notes)); }; x.sound.say = (s) => { heard.push(s); };
  hub.settings = { ...hub.settings, radarSound: true, radarVoice: true, sensors: [{ id: ID, name: 'Rear radar', kinds: ['radar'] }] };
  hub.rec.start(T0); link(true);
});
afterEach(() => { vi.useRealTimers(); delete g.localStorage; });
const neverClear = () => { expect(moment()).not.toBe('clear'); expect(heard).not.toContain('clear'); };

describe('the radar is lost', () => {
  for (const state of ['spotted', 'closing', 'passing']) {
    it(`disconnects while a car is ${state}: "lost" at once, never clear`, async () => {
      await until(state); heard = [];
      link(false);
      expect(moment()).toBe('lost'); expect(hub.vehicles).toEqual([]); expect(hub.radarLost?.word).toMatch(/LOST$/);
      await pass(15_000); neverClear(); expect(heard).toEqual([]); expect(moment()).toBe('lost');
      expect(x.live.rdCount).toBeUndefined(); expect(x.live.rdEta).toBeUndefined();
      expect(frame()).toMatchObject({ rdl: true }); expect(frame().car).toBeUndefined();
    });
    it(`goes silent, still connected, while a car is ${state}: "lost", never clear`, async () => {
      await until(state); heard = [];
      for (let i = 0; i < 80; i++) { await pass(250); neverClear(); }
      expect(moment()).toBe('lost'); expect(hub.vehicles).toEqual([]);
    });
    it(`reports the road empty while a car is ${state}: clear, with its tone, then nothing`, async () => {
      await until(state); heard = [];
      const seen = new Set<string>(); await pass(6000, () => { plain([]); seen.add(moment()); });
      expect(seen).toContain('clear'); expect(heard).toEqual(['clear']); expect(moment()).toBe('none'); expect(hub.radarLost).toBeUndefined();
    });
    it(`the app sleeps while a car is ${state} and comes back to old reports: "lost", with no tone`, async () => {
      await until(state); heard = [];
      const at = Date.now(); vi.setSystemTime(at + 60_000);
      for (let i = 1; i < 8; i++) plain([Math.max(3, 60 - i * 5)], at + i * 250);
      plain([], at + 2000);
      plain([90], at + 30_000);
      await x.poll(); expect(moment()).toBe('lost'); expect(heard).toEqual([]);
    });
  }
  it('the app comes back to one old report that the road was empty: not "clear"', async () => {
    await until('closing'); heard = []; const at = Date.now(); vi.setSystemTime(at + 60_000);
    plain([], at + 500); await pass(3000, neverClear); expect(moment()).toBe('lost'); expect(heard).toEqual([]);
    await pass(250, () => plain([])); expect(moment()).toBe('none'); expect(heard).toEqual([]);
  });
  it('Bluetooth turned off is told as every device gone: "lost"', async () => {
    await until('closing'); x.take({ k: 'link', id: 'other', on: false, t: Date.now() }); expect(moment()).toBe('closing'); link(false); expect(moment()).toBe('lost');
  });
  it('a paused ride with a car behind says lost too', async () => {
    await until('closing'); hub.pause(); link(false); expect(moment()).toBe('lost'); expect(hub.radarLost).toBeDefined();
  });
  it('speed-only packets from the fuller stream are not a report that the road is clear', async () => {
    const car = (along: number) => { const p = (Math.round(along * 10) & 0x1fff) << 11; return [2, 0, 7, 23, p & 255, (p >> 8) & 255, (p >> 16) & 255, 16, 7, -20 & 255, 0x80]; };
    const full = (bytes: number[]) => x.take({ k: 'ble', id: ID, c: RADAR_FULL, t: Date.now(), d: b64(bytes) });
    let d = 60; await pass(1000, () => full(car((d -= 2.5)))); expect(moment()).toBe('closing'); heard = [];
    await pass(6000, () => full([6, 0x80, 5, 0, 0, 0x1e])); neverClear(); expect(moment()).toBe('lost');
    await pass(500, () => full([2, 0])); expect(moment()).toBe('none');
  });
  it('is lost during "Clear behind": the green goes at once', async () => {
    await until('closing'); await pass(1750, () => plain([])); expect(moment()).toBe('clear');
    link(false); expect(moment()).toBe('lost');
  });
  it('is lost with no car in view, after being in use on the ride: said at once, and not before that', async () => {
    await pass(5000, () => plain([])); link(false); expect(moment()).toBe('none'); link(true);
    await pass(35_000, () => plain([])); link(false); expect(moment()).toBe('lost'); expect(hub.radarLost).toBeDefined();
    expect(hub.alerts.some((a) => a.key === `lost:${ID}`)).toBe(false); await pass(15_000); expect(hub.alerts.some((a) => a.key === `lost:${ID}`)).toBe(false);
  });
  it('an idle radar that says nothing is not called lost, but nothing says the road is clear', async () => {
    await pass(1000, () => plain([])); await pass(10_000);
    expect(moment()).toBe('none'); expect(x.live.rdCount).toBeUndefined();
  });
});

describe('the radar comes back', () => {
  it('to an empty road: the notice goes, with no "clear" and no tone', async () => {
    await until('closing'); link(false); await pass(5000); heard = []; link(true);
    await pass(500); expect(moment()).toBe('lost');
    await pass(4000, () => { plain([]); neverClear(); }); expect(moment()).toBe('none'); expect(heard).toEqual([]);
  });
  it('to a new car: that car, not the old one', async () => {
    await until('closing'); link(false); await pass(1000); heard = []; link(true);
    await pass(250, () => plain([180])); expect(moment()).toBe('spotted'); expect(hub.vehicles.map((v) => v.dist)).toEqual([180]);
  });
  it('after both of its streams were heard, no stale car stays', async () => {
    await until('closing'); x.take({ k: 'ble', id: ID, c: RADAR_FULL, t: Date.now(), d: b64([2, 0, 9, 23, 0, 0x20, 3, 16, 7, 0xec, 0x80]) });
    link(false); link(true); await pass(250, () => x.take({ k: 'ble', id: ID, c: RADAR_FULL, t: Date.now(), d: b64([2, 0]) }));
    expect(hub.vehicles).toEqual([]); neverClear();
  });
});

it('a radar the rider forgets is not "lost", and nothing says clear', async () => {
  await until('closing'); heard = []; await hub.forgetSensor(ID); link(false); await pass(3000);
  expect(moment()).toBe('none'); expect(heard).toEqual([]);
});
it('a tap clears the notice; the next loss is told again', async () => {
  await until('closing'); link(false); hub.clearRadarLost(); expect(hub.radarLost).toBeUndefined(); expect(moment()).toBe('lost');
  link(true); await until('closing'); link(false); expect(hub.radarLost).toBeDefined();
});
it('the simulated ride\'s pretend radar follows the same rule', async () => {
  hub.rec.stop(Date.now()); vi.setSystemTime(Math.ceil(Date.now() / 40_000) * 40_000 + 40_000); hub.startRide(true);
  await pass(8000); expect(['closing', 'passing']).toContain(moment()); heard = [];
  hub.practiceQuiet = 'practice-radar'; await pass(5000); expect(moment()).toBe('lost'); neverClear();
  hub.practiceQuiet = undefined; await pass(250); expect(moment()).not.toBe('clear');
});
it('waits no longer than the longest pause seen in a radar\'s own recording, with room to spare', () => { expect(RADAR.silentMs).toBeGreaterThan(725); expect(RADAR.silentMs).toBeLessThanOrEqual(2000); });
