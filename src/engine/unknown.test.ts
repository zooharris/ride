import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../cycling/library/workouts';
import type { Profile } from '../cycling/engine/types';
import { numbersFrom, type Shared } from '../link';
import { Recorder, summarise, toRecord } from './recorder';
import { figuresOf } from './figures';
import { BY_FEEL, EXAMPLE, onlyKnownReadings, numberWords } from './unknown';
import { WorkoutRun } from './workoutRun';
import { hrTops, powerTops, setOwnZones } from './zones';
import { scaleTop } from './scales';
import { FIELDS } from './fields';
import { defaults, loadSettings, saveSettings } from '../settings';
import { sampleWatchLive } from '../watch/preview';
import { readErgMrc } from '../files/workoutFiles';
import { encodeFit } from '../export/fit';
import { readFit, num } from '../files/fitRead';
import { hub } from '../hub';

/** A number the rider does not know is never made up (24 Dec 2026). */
const none = { ftp: 0, maxHr: 0, lthr: 0, weightKg: 0 };
const store = new Map<string, string>();
const g = globalThis as { localStorage?: unknown };
beforeEach(() => { store.clear(); g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) }; });
afterEach(() => { delete g.localStorage; setOwnZones({}); });

const ridden = (cfg = none) => {
  const rec = new Recorder({ ...cfg, autoPause: false }), T0 = 1_800_000_000_000;
  rec.start(T0);
  for (let i = 0; i <= 300; i++) { rec.reading(T0 + i * 1000, { power: 200, hr: 150, cad: 90 }); rec.fix(T0 + i * 1000, { lat: 45 + i * 7e-5, lon: 7, acc: 5, spd: 8 }); }
  return { rec, live: rec.live(T0 + 300_000) };
};

describe('a new rider', () => {
  it('starts with no numbers', () => { expect(defaults()).toMatchObject(none); expect(loadSettings()).toMatchObject(none); });
  it('sees the watts and beats, and nothing that rests on a number not known', () => {
    const { rec, live } = ridden();
    expect(live.p3).toBe(200); expect(live.hr).toBe(150); expect(live.np).toBeCloseTo(200);
    for (const k of ['intensity', 'pctFtp', 'pZone', 'load', 'eIntensity', 'eLoad', 'lapIntensity', 'lapLoad', 'lapEIntensity', 'lapELoad', 'hrPct', 'hrZone', 'wkg'] as const) expect(live[k], k).toBeUndefined();
    expect(summarise(rec).load).toBeUndefined();
    for (const fam of ['effective', 'conventional'] as const) { const f = figuresOf(toRecord(rec), fam); expect(f.power).toBeCloseTo(200); expect([f.intensity, f.load]).toEqual([undefined, undefined]); }
  });
  it('has a ride file that names no FTP, where one who knows theirs has it', () => {
    const ftpIn = (cfg?: typeof none) => num(readFit(encodeFit(toRecord(ridden(cfg).rec))).find((m) => m.global === 18)!, 45);
    expect(ftpIn()).toBeUndefined(); expect(ftpIn({ ...none, ftp: 250 })).toBe(250);
  });
  it('has no zones, from the maximum heart rate alone neither, and dials that still have a scale', () => {
    expect([powerTops(0), hrTops(0)]).toEqual([[], []]);
    expect(ridden({ ...none, maxHr: 185 }).live).toMatchObject({ hrZone: undefined, hrPct: expect.closeTo(81.08, 1) });
    expect(ridden({ ...none, lthr: 160 }).live).toMatchObject({ hrZone: 3, hrPct: undefined });
    for (const k of ['pw', 'hr'] as const) expect(scaleTop(k, { ftp: 0, maxHr: 0 })).toBeGreaterThanOrEqual(180);
  });
});

describe('a workout with no number to set its targets from', () => {
  const w = LIBRARY.find((x) => x.kind === 'ride' && !x.test && !x.trainerOnly && x.bases.includes('power') && x.bases.includes('hr'))!;
  it('but the Ramp Test keeps its own watts, as in Antogo: it is how an FTP is found', () => {
    const run = new WorkoutRun(LIBRARY.find((w) => w.test === 'ramp')!, { ...none, restingHr: 0, name: '', units: 'imperial' } as Profile, 'power');
    expect(run.timeline.slice(0, 3).map((s) => run.band(s).text)).toEqual(['60 W', '100 W', '120 W']);
  });
  it('is ridden by feel: no target, no judgment; and each basis needs only its own number', () => {
    const p = (o: object) => ({ name: '', ...none, restingHr: 0, units: 'metric', ...o }) as Profile;
    for (const b of ['power', 'hr'] as const) {
      const n = new WorkoutRun(w, p({}), b).at(10, 150)!;
      expect(n.band).toEqual({ low: 0, high: 0, mid: 0, text: BY_FEEL });
      expect([n.against, n.standing, n.tone]).toEqual([undefined, undefined, undefined]);
    }
    expect(new WorkoutRun(w, p({ ftp: 250 }), 'power').at(10)!.band.high).toBeGreaterThan(0);
    expect(new WorkoutRun(w, p({ lthr: 160 }), 'hr').at(10)!.band.text).toMatch(/\d bpm/);
  });
  it('a file in watts alone is refused, in plain words, until the FTP is known', () => {
    const erg = '[COURSE HEADER]\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 150\n5 150\n5 250\n10 250\n[END COURSE DATA]';
    expect(() => readErgMrc(erg, 'x.erg', 0)).toThrow(/FTP is not known yet/);
    expect(readErgMrc(erg, 'x.erg', 250).workout.blocks).toHaveLength(2);
  });
});

describe('numbers from Antogo', () => {
  const p = { name: 'R', ftp: 185, lthr: 162, maxHr: 180, restingHr: 55, weightKg: 75, units: 'metric', unsure: { ftp: {}, lthr: {}, maxHr: { estimate: 'from your age' }, weightKg: {} } } as unknown as Profile;
  it('a stand-in kept in the record is never read; Antogo\'s own estimate is', () => {
    expect(numbersFrom(p)).toMatchObject({ ftp: undefined, lthr: undefined, weightKg: undefined, maxHr: 180, powerTops: undefined, hrTops: undefined });
    hub.settings = { ...defaults(), numbers: 'cycling', ftp: 230, lthr: 150 };
    hub.shared = { profile: p } as Shared;
    (hub as unknown as { applyShared(): void }).applyShared();
    expect(hub.settings).toMatchObject({ ftp: 0, lthr: 0, weightKg: 0, maxHr: 180 });
    expect(hub.profile()).toMatchObject({ ftp: 0, lthr: 0, weightKg: 0, maxHr: 180 });
    hub.shared = undefined;
  });
});

describe('a rider set up before 24 Dec 2026', () => {
  const kept = (o: object) => { store.set('antogoRideSettings', JSON.stringify({ version: 3, units: 'metric', ...o })); return loadSettings(); };
  it('loses the numbers filled in for them, and only those', () => {
    expect(kept({ ftp: 200, maxHr: 180, lthr: 162, weightKg: 75 })).toMatchObject(none);
    expect(kept({ ftp: 200, maxHr: 180, lthr: 162, weightKg: 81 })).toMatchObject({ ...none, weightKg: 81 });
    expect(kept({ ftp: 232, maxHr: 180, lthr: 162, weightKg: 75 })).toMatchObject({ ftp: 232, maxHr: 180, lthr: 162, weightKg: 75 });
    expect(kept({ ftp: 251, maxHr: 187, lthr: 158, weightKg: 80, numbers: 'cycling', hand: { ftp: 200, maxHr: 180, lthr: 162, weightKg: 75, units: 'metric' } })).toMatchObject({ ftp: 251, hand: none });
  });
  it('one with a maximum and no threshold is not given a threshold', () => expect(kept({ ftp: 232, maxHr: 185, weightKg: 75 })).toMatchObject({ maxHr: 185, lthr: 0 }));
  it('and the same figures typed since are kept', () => { saveSettings({ ...defaults(), ftp: 200, maxHr: 180, lthr: 162, weightKg: 75 }); expect(loadSettings()).toMatchObject({ ftp: 200, maxHr: 180, lthr: 162, weightKg: 75 }); });
});

describe('words and previews', () => {
  it('says a number or that it is not known yet', () => expect([numberWords(251, 'W'), numberWords(0, 'W'), numberWords(80.25, 'kg', 1)]).toEqual(['251 W', 'not known yet', '80.3 kg']));
  it('a page\'s preview leaves empty what a ride would leave empty', () => {
    const l = sampleWatchLive(none);
    expect(l.power).toBeCloseTo(EXAMPLE.ftp * 0.93);
    const s = { ...defaults() };
    for (const id of ['if', 'ei', 'el', 'pctFtp', 'pZone', 'load', 'wkg', 'hrPct', 'hrZone']) expect(FIELDS.find((f) => f.id === id)!.value(l, s), id).toBeUndefined();
    const known = { ftp: 250, maxHr: 185, lthr: 165, weightKg: 70 };
    expect(onlyKnownReadings(sampleWatchLive(known), known).pZone).toBe(4);
  });
});
