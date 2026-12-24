import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MemoryFolder } from '../cycling/data/folder/store';
import { effectivePower, joinPower, loadOf, weightedPower } from '../cycling/engine/ridePower';
import type { Profile, WorkoutBlock } from '../cycling/engine/types';
import { workoutStats } from '../cycling/engine/workout';
import { encodeFit } from '../export/fit';
import { readFit } from '../files/fitRead';
import { readRideFile } from '../files/rideFile';
import { readWorkoutFile } from '../files/workoutFiles';
import { numbersFrom, readShared } from '../link';
import { ADD_PAGE, LAYOUTS, TEMPLATES, applyLayout, defaults, ledField, loadSettings, saveSettings } from '../settings';
import { readSetup, setupBody, withSetup } from '../setupBackup';
import { startingWatchPages, tidyWatchPages, watchFieldValues } from '../watch/pages';
import { FIELDS, field, fieldsIn, looksFor } from './fields';
import { figuresOf, metricsOf, withEffective } from './figures';
import { Recorder, normPower, powerSums, summarise, toRecord, type RideRecord } from './recorder';

/** Antogo's metrics and the conventional ones in Cockpit (Build 1, Stage 4). A made-up rider. */
const cfg = { ftp: 250, maxHr: 180, weightKg: 75, autoPause: true };
const T0 = 1_700_000_000_000;
const uneven = (i: number) => (i % 120 < 60 ? 300 : 150);
function ridden(secs: number, laps: number[] = [], watts: (i: number) => number = uneven): Recorder {
  const r = new Recorder(cfg);
  r.start(T0);
  for (let i = 1; i <= secs; i++) { r.reading(T0 + i * 1000, { power: watts(i), cad: 90, wheelSpd: 9 }); if (laps.includes(i)) r.markLap(T0 + i * 1000); }
  r.advanceTo(T0 + secs * 1000);
  return r;
}
const s = { ...defaults(), ftp: 250 };
const show = (id: string, r: Recorder, secs: number) => { const f = field(id), v = f.value(r.live(T0 + secs * 1000), s); return v == null ? undefined : f.text(v, s); };

describe('the fields of both families', () => {
  it('the ids riders\' pages were saved with keep their meaning, and each new field has its own', () => {
    expect(['np', 'if', 'load', 'lapNp'].map((id) => field(id).label)).toEqual(['Weighted power', 'Intensity', 'Training load', 'Lap weighted power']);
    expect(['ep', 'ei', 'el', 'lapEp', 'lapEi', 'lapEl', 'lastLapEp', 'lapIf', 'lapLoad', 'lastLapNp'].map((id) => field(id).label)).toEqual(
      ['Effective Power', 'Effective Intensity', 'Effective Load', 'Lap Effective Power', 'Lap Effective Intensity', 'Lap Effective Load', 'Last lap Effective Power', 'Lap intensity', 'Lap training load', 'Last lap weighted power']);
    const power = fieldsIn('Power').map((f) => f.id);
    for (const id of ['np', 'if', 'load', 'ep', 'ei', 'el', 'lapEp', 'lapIf', 'lapLoad']) expect(power).toContain(id);
  });
  it('live, the ride\'s and the lap\'s are the finished ones', () => {
    const r = ridden(1500, [500]), l = r.live(T0 + 1500_000), lapNow = { ...r.lap }, done = r.laps[0];
    const lapEp = effectivePower(powerSums(lapNow))!, lapNp = normPower(lapNow)!;
    expect([l.lapEp, l.lapEIntensity, l.lapELoad]).toEqual([lapEp, lapEp / 250, loadOf(lapNow.movSecs, lapEp, 250)]);
    expect([l.lapNp, l.lapIntensity, l.lapLoad]).toEqual([lapNp, lapNp / 250, loadOf(lapNow.movSecs, lapNp, 250)]);
    expect([l.lastLapEp, l.lastLapNp]).toEqual([effectivePower(powerSums(done)), normPower(done)]);
    r.stop(T0 + 1500_000);
    const m = summarise(r);
    expect([l.ep, l.eIntensity, l.eLoad]).toEqual([m.ep, m.eIntensity, m.eLoad]);
    expect([l.np, l.intensity, l.load]).toEqual([m.np, m.intensity, m.load]);
    expect(m.ep!).toBeLessThan(m.np!);
  });
  it('a lap takes the running delay in from the ride; it never starts again', () => {
    // Hard, then a lap marked, then easy: the lap's first second still carries what came before.
    const r = ridden(301, [300], (i) => (i <= 300 ? 300 : 100));
    expect(r.live(T0 + 301_000).lapEp!).toBeGreaterThan(290);
  });
  it('two laps joined are the stretch they cover, and a lap undone is as if never marked', () => {
    const r = ridden(900, [400]), plain = ridden(900), whole = joinPower(powerSums(r.laps[0]), powerSums(r.lap));
    expect(effectivePower(whole)).toBeCloseTo(plain.live(T0 + 900_000).ep!, 9); expect(weightedPower(whole)).toBeCloseTo(plain.live(T0 + 900_000).np!, 9);
    r.undoLap(T0 + 900_000);
    const a = r.live(T0 + 900_000), b = plain.live(T0 + 900_000);
    for (const k of ['lapEp', 'lapEIntensity', 'lapELoad', 'lapNp', 'lapIntensity', 'lapLoad'] as const) expect(a[k], k).toBeCloseTo(b[k]!, 9);
    expect([a.lastLapEp, a.lastLapNp]).toEqual([undefined, undefined]);
  });
  it('read as a rider sees them; empty with no power', () => {
    const r = ridden(1500, [500]);
    expect(show('ep', r, 1500)).toMatch(/^2\d\d$/); expect(show('ei', r, 1500)).toMatch(/^0\.\d\d$/); expect(show('el', r, 1500)).toMatch(/^\d+$/);
    const none = new Recorder(cfg); none.start(T0); none.reading(T0 + 1000, { hr: 120 });
    for (const id of ['ep', 'ei', 'el', 'lapEp', 'lapEi', 'lapEl', 'lapIf', 'lapLoad', 'lastLapEp', 'lastLapNp']) expect(show(id, none, 60), id).toBeUndefined();
  });
  it('a rider with no folder types an FTP, and all three work from it', () => {
    const r = ridden(1500);
    r.cfg = { ...cfg, ftp: 200 };
    const l = r.live(T0 + 1500_000);
    expect(l.eIntensity).toBeCloseTo(l.ep! / 200, 9); expect(l.eLoad).toBeCloseTo((1500 * (Math.round(l.ep!) / 200) ** 2) / 36, 6);
  });
});

describe('which figures lead', () => {
  const ids = (b: Array<{ field?: string }>) => b.map((x) => x.field).filter(Boolean);
  it('Antogo\'s, until the rider chooses otherwise', () => {
    expect(metricsOf(defaults())).toBe('effective'); expect(metricsOf({ metrics: 'conventional' })).toBe('conventional');
  });
  it('the ready-made pages have the fields of the family that leads, and only the six with such a figure differ', () => {
    const differ = TEMPLATES.filter((t) => ids(t.make('effective')).join() !== ids(t.make('conventional')).join()).map((t) => t.name);
    expect(differ).toEqual(['Ring', 'Flight deck', 'Ride chart', 'Power', 'Power, in full', 'Laps']);
    expect(ids(TEMPLATES.find((t) => t.name === 'Flight deck')!.make('effective'))).toEqual(['p3', 'hr', 'spd', 'cad', 'grade', 'ep', 'ei', 'dist']);
    expect(ids(TEMPLATES.find((t) => t.name === 'Laps')!.make('effective'))).toContain('lapEp');
    for (const t of TEMPLATES) for (const b of t.make('effective')) if (b.kind === 'field') { expect(FIELDS.some((f) => f.id === b.field), b.field).toBe(true); expect(looksFor(field(b.field), b.size)).toContain(b.look); }
    expect(ADD_PAGE).toContain('Flight deck');
  });
  it('places a page has nothing for are filled from the family that leads', () => {
    const none = { id: 'p', name: 'x', blocks: [] }, twelve = { id: 'x', name: 'x', places: Array.from({ length: 12 }, () => ['field', 'S']) as typeof LAYOUTS[number]['places'] };
    expect(ids(applyLayout(none, twelve, () => ['number'], false, 'effective').blocks)).toContain('ep');
    expect(ids(applyLayout(none, twelve, () => ['number'], false, 'conventional').blocks)).toContain('np');
  });
  it('a rider\'s saved pages are never changed by the update or by the choice', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    try {
      const pages = [{ id: 'a', name: 'Mine', blocks: TEMPLATES.find((t) => t.name === 'Power')!.make('conventional') }, { id: 'b', name: 'Laps', blocks: TEMPLATES.find((t) => t.name === 'Laps')!.make('conventional') }];
      const watchPages = [{ id: 'w', kind: 'four' as const, fields: ['np', 'if', 'load', 'lapNp'] }];
      store.set('antogoRideSettings', JSON.stringify({ version: 3, ftp: 250, pages, profileId: 'r', profiles: [{ id: 'r', name: 'Road', pages, watchPages }] }));
      const now = loadSettings();
      expect(metricsOf(now)).toBe('effective'); expect(now.pages).toEqual(pages);
      saveSettings({ ...now, metrics: 'conventional' }); expect(loadSettings().pages).toEqual(pages);
      saveSettings({ ...now, metrics: 'effective' });
      const again = loadSettings();
      expect(again.pages).toEqual(pages); expect(tidyWatchPages(again.profiles[0].watchPages, 'effective')).toEqual(watchPages);
    } finally { delete (globalThis as { localStorage?: unknown }).localStorage; }
  });
  it('the watch\'s starting four fields follow the choice until the rider changes a page', () => {
    const four = (f: 'effective' | 'conventional') => tidyWatchPages(undefined, f).find((p) => p.id === 'w-four')!.fields;
    expect(four('effective')).toEqual(['ep', 'hr', 'cad', 'dist']); expect(four('conventional')).toEqual(['np', 'hr', 'cad', 'dist']);
    const v = watchFieldValues(startingWatchPages('effective'), ridden(600).live(T0 + 600_000), s);
    expect(v.ep[0]).toBe('Effective Power'); expect(v.ep[2]).toBe('W'); expect(v.ep[3]).toBe('Eff. power');
    // The watch's own sample pictures show the starting page a new rider has.
    expect(readFileSync('ios/App/Watch/Pictures.swift', 'utf8')).toContain('"id": "w-four", "kind": "four", "f": ["ep", "hr", "cad", "dist"]');
  });
  it('travels in Cockpit\'s own setup file, and an older setup leaves this phone\'s choice alone', () => {
    expect(withSetup(readSetup(setupBody('a', 'Phone', { ...defaults(), metrics: 'conventional' }))!).metrics).toBe('conventional');
    expect('metrics' in withSetup(readSetup(setupBody('a', 'Phone', defaults()))!)).toBe(false);
    expect(ledField('hr', 'effective')).toBe('hr');
  });
  it('a planned workout is scored by riding it through, in the family that leads; what kind it is does not change with it', () => {
    const blocks: WorkoutBlock[] = [{ kind: 'step', seconds: 600, intensity: 0.5 }, { kind: 'repeat', times: 5, steps: [{ kind: 'step', seconds: 180, intensity: 1.15 }, { kind: 'step', seconds: 180, intensity: 0.5 }] }, { kind: 'step', seconds: 600, intensity: 0.5 }];
    const c = workoutStats(blocks, 'conventional'), e = workoutStats(blocks, 'effective');
    expect(c.tss).toBeGreaterThan(e.tss); expect(e.tss).toBeGreaterThan(20);
    const zwo = new TextEncoder().encode('<workout_file><name>x</name><workout><SteadyState Duration="1800" Power="0.85"/><SteadyState Duration="600" Power="0.5"/><SteadyState Duration="1800" Power="0.85"/></workout></workout_file>');
    expect(readWorkoutFile('x.zwo', zwo, { ftp: 250, lthr: 160, maxHr: 180 } as Profile).workout.family).toBe('sweetspot');
  });
});

describe('rides saved before Cockpit kept Effective Power', () => {
  const old = (r: RideRecord): RideRecord => { const { ep: _a, eIntensity: _b, eLoad: _c, ...summary } = r.summary; return { ...r, id: `${r.id}-old`, summary, laps: r.laps.map(({ pw2: _d, ...l }) => l) }; };
  const stops = () => {
    const r = new Recorder(cfg); let t = T0; r.start(t);
    for (let i = 0; i < 2400; i++) { t += 1000; if (i === 700) r.pause(t); if (i === 760) r.resume(t); if (i === 1000) r.markLap(t); const still = i >= 1500 && i < 1560; r.reading(t, { power: still ? 0 : uneven(i), cad: still ? 0 : 90, wheelSpd: still ? 0 : 9 }); }
    r.stop(t + 1000); return toRecord(r);
  };
  it('have it worked out from their seconds, through a pause, a stop and a lap, exactly as it would have been kept', () => {
    const now = stops(), was = old(now), again = withEffective(was);
    expect(figuresOf(was, 'effective').power).toBeCloseTo(now.summary.ep!, 9); expect(figuresOf(was, 'effective').load).toBeCloseTo(now.summary.eLoad!, 9);
    again.laps.forEach((l, i) => expect(l.pw2).toBeCloseTo(now.laps[i].pw2!, 4));
    expect(figuresOf(was, 'conventional')).toEqual({ power: was.summary.np, intensity: was.summary.intensity, load: was.summary.load });
    expect(encodeFit(was)).toEqual(encodeFit(now));
  });
  it('and from their two totals once their detail has been cleared, said so; a ride with no power has none', () => {
    const now = stops(), bare = { ...old(now), id: 'bare', samples: { t: [], lat: [], lon: [], alt: [], dist: [], spd: [], pw: [], hr: [], cad: [], mov: [] } };
    const x = figuresOf(bare, 'effective');
    expect(x.fromTotals).toBe(true); expect(x.power!).toBeCloseTo(now.summary.pAvg! * (now.summary.np! / now.summary.pAvg!) ** 0.338, 9);
    const none = new Recorder(cfg); none.start(T0); for (let i = 1; i < 100; i++) none.reading(T0 + i * 1000, { hr: 120, wheelSpd: 8 }); none.stop(T0 + 100_000);
    expect(figuresOf(toRecord(none), 'effective').power).toBeUndefined();
  });
});

describe('the ride file', () => {
  it('after Pause, a lap is written where it was pressed: 500 seconds in, after a 300-second pause (it was written at 200)', () => {
    const r = new Recorder(cfg);
    r.start(T0);
    for (let i = 1; i <= 800; i++) {
      if (i === 101) r.pause(T0 + 100_000); if (i === 401) r.resume(T0 + 400_000);
      r.reading(T0 + i * 1000, { power: uneven(i), cad: 90, wheelSpd: 9 });
      if (i === 500) r.markLap(T0 + 500_000);
    }
    r.stop(T0 + 800_000);
    const rec = toRecord(r), bytes = encodeFit(rec), msgs = readFit(bytes), t0 = msgs.find((m) => m.global === 18)!.fields[2] as number;
    const laps = msgs.filter((m) => m.global === 19).map((m) => ({ from: (m.fields[2] as number) - t0, to: (m.fields[253] as number) - t0, elapsed: (m.fields[7] as number) / 1000, moving: (m.fields[8] as number) / 1000 }));
    expect(rec.laps[1].start).toBe(200);
    expect(laps).toEqual([{ from: 0, to: 500, elapsed: 500, moving: 200 }, { from: 500, to: 800, elapsed: 300, moving: 300 }]);
    // Brought back into Cockpit, the lap is in the same place.
    expect(readRideFile(bytes, cfg).laps[0].secs).toBe(200);
  });
  it('holds the conventional figures in the usual places, Intensity among them, whichever family leads', () => {
    const rec = toRecord(ridden(1500, [500])), m = readFit(encodeFit(rec)).find((x) => x.global === 18)!.fields, y = rec.summary;
    expect([m[34], m[35], m[36], m[45]]).toEqual([Math.round(y.np!), Math.round(y.load! * 10), Math.round(y.intensity! * 1000), 250]);
  });
});

describe('Antogo\'s folder', () => {
  it('a profile and settings carrying Antogo\'s newer fields are read as before; the choice of metrics there is not Cockpit\'s', async () => {
    const profile = { name: 'Rider', ftp: 258, lthr: 160, maxHr: 178, restingHr: 50, weightKg: 80, units: 'metric', changed: { ftp: '2026-12-20T00:00:00Z' } };
    const extra = { ...profile, maxHrLearned: 178, ftpSetOn: '2026-12-20', ftpStatus: 'verified', stc: { joules: 14300, fast: 0.35 }, zonesFrom: 'verified', metrics: 'conventional' };
    const read = async (p: object, more: object = {}) => {
      const f = new MemoryFolder();
      f.files.set('antogo-folder.json', JSON.stringify({ app: 'Antogo', layout: 1 }));
      f.files.set('devices/Mac-aaaa.json', JSON.stringify({ device: 'Mac-aaaa', exportedAt: '2026-12-22T10:00:00Z', profile: p, workouts: [], planned: [], tombstones: [], ...more }));
      return readShared(f, '2026-12-22');
    };
    const plain = await read(profile), full = await read(extra, {
      settings: [{ key: 'metrics', value: 'conventional' }, { key: 'stcHistory', value: { entries: [{ from: '2026-12-20', value: 14300, source: 'stc', ftp: 258 }] } }, { key: 'ftpHistory', value: { entries: [{ from: '2026-12-20', value: 258, source: 'stc', tested: '2026-12-20' }] } }],
      planned: [{ id: 't', date: '2026-12-23', workoutId: 'lib-stc', basis: 'power', status: 'planned', updatedAt: '2026-12-22T00:00:00Z' }], stcHistory: { entries: [] },
    });
    expect(numbersFrom(full.profile!)).toEqual(numbersFrom(plain.profile!)); expect(numbersFrom(full.profile!).ftp).toBe(258);
    expect(numbersFrom(full.profile!)).not.toHaveProperty('metrics');
    // The STC test runs on a trainer in Antogo only: it is never offered on the road.
    expect(full.coming).toEqual([]);
  });
});
