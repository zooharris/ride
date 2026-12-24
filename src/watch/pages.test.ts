import { describe, expect, it } from 'vitest';
import { FIELDS } from '../engine/fields';
import type { Live } from '../engine/recorder';
import { loadSettings } from '../settings';
import { DIAG_GAP_MS, diagWords, rideEnd, stepDiag, watchFrame, type FrameInput } from './frame';
import { WATCH_FIELDS, WATCH_KINDS, WATCH_LEFT_OUT, WATCH_PAGES, addWatchPage, hideWatchPage, moveWatchPage, removeWatchPage, setWatchField, startingWatchPages, tidyWatchPages, watchFieldValues, watchPagesShown } from './pages';
import { readFileSync } from 'node:fs';
import { metresBetween, nearbyLines, tilePoint, tilesAround } from './roads';

const live = (p: Partial<Live> = {}): Live => ({ state: 'recording', moving: true, dist: 12000, lapDist: 0, movSecs: 1800, elapsed: 1900, lapSecs: 0, lapN: 1, asc: 0, desc: 0, ...p });

describe(`the watch's pages (item 2)`, () => {
  it('starts a new rider with a sensible set they need never change', () => {
    const s = startingWatchPages();
    expect(s.map((p) => p.kind)).toEqual(['key', 'workout', 'turn', 'map', 'four', 'music']);
    expect(tidyWatchPages(undefined)).toEqual(s);
    for (const p of s) expect(p.fields).toHaveLength(WATCH_KINDS[p.kind].fields);
  });

  it('holds at most eight pages and four fields a page', () => {
    let list = startingWatchPages();
    for (let i = 0; i < 6; i++) list = addWatchPage(list, 'four', `x${i}`);
    expect(list).toHaveLength(WATCH_PAGES.maxPages);
    expect(addWatchPage(list, 'one', 'y')).toBe(list);
    expect(Math.max(...Object.values(WATCH_KINDS).map((k) => k.fields))).toBeLessThanOrEqual(WATCH_PAGES.maxFields);
    const tidy = tidyWatchPages([{ id: 'a', kind: 'four', fields: ['p3', 'hr', 'spd', 'cad', 'dist', 'asc'] }, ...Array.from({ length: 10 }, (_, i) => ({ id: `b${i}`, kind: 'one' as const, fields: [] }))]);
    expect(tidy).toHaveLength(8);
    expect(tidy[0].fields).toHaveLength(4);
  });

  it(`uses the phone's own fields, by the same names, leaving out only pictures and sentences`, () => {
    expect(WATCH_FIELDS.length).toBe(FIELDS.length - Object.keys(WATCH_LEFT_OUT).length);
    const names = WATCH_FIELDS.map((f) => f.label);
    for (const n of ['Weighted power', 'Intensity', 'Training load']) expect(names).toContain(n);
    expect(setWatchField(startingWatchPages(), 'w-key', 0, 'rtNext')).toEqual(startingWatchPages());
  });

  it('stays in step: a field chosen on the watch and one chosen on the phone change the same list', () => {
    const fromWatch = setWatchField(startingWatchPages(), 'w-four', 2, 'if');
    const fromPhone = setWatchField(startingWatchPages(), 'w-four', 2, 'if');
    expect(fromWatch).toEqual(fromPhone);
    expect(fromWatch.find((p) => p.id === 'w-four')?.fields[2]).toBe('if');
    expect(setWatchField(fromWatch, 'w-four', 9, 'hr')).toEqual(fromWatch);
  });

  it('hides, moves and removes pages, never leaving the watch without numbers', () => {
    let list = hideWatchPage(startingWatchPages(), 'w-music', true);
    expect(list.find((p) => p.id === 'w-music')?.hidden).toBe(true);
    list = moveWatchPage(list, 'w-four', -3);
    expect(list.map((p) => p.id)).toEqual(['w-key', 'w-four', 'w-workout', 'w-turn', 'w-map', 'w-music']);
    list = moveWatchPage(list, 'w-four', 1);
    expect(list[2].id).toBe('w-four');
    list = removeWatchPage(list, 'w-four');
    expect(removeWatchPage(list, 'w-key')).toBe(list);
    expect(hideWatchPage(list, 'w-key', true)).toBe(list);
  });

  it('shows the workout page only while a workout runs and the next turn only on a route', () => {
    const kinds = (o: { workout: boolean; route: boolean }) => watchPagesShown(startingWatchPages(), o).map((p) => p.kind);
    expect(kinds({ workout: false, route: false })).toEqual(['key', 'map', 'four', 'music']);
    expect(kinds({ workout: true, route: true })).toEqual(['key', 'workout', 'turn', 'map', 'four', 'music']);
  });

  it('writes each field as the phone does: its name, text and unit, and its short caption', () => {
    const s = { ...loadSettings(), units: 'imperial' as const };
    const v = watchFieldValues(startingWatchPages(), live({ p3: 218.4, np: 231.2, hr: 142, spd: 8.2, cad: 88 }), s);
    expect(v.p3).toEqual(['Power · 3 s', '218', 'W', 'Power · 3 s']);
    expect(v.np[0]).toBe('Weighted power');
    expect(v.np[3]).toBe('Wtd power');
    expect(v.dist[2]).toBe('mi');
  });

  it(`feeds every page and the map in the frame, the same with the screens awake or (as the phone's own side resends it) asleep`, () => {
    const i: FrameInput = { now: 1, seq: 1, live: live(), practice: false, imperial: true, offRoute: false, vehicles: [], pages: [{ id: 'w-map', kind: 'map', f: [] }], values: { hr: ['Heart rate', '142', 'bpm', 'HR'] }, pos: [38.95, -77.35, 90], routeId: 'r1', pointer: [38.9, -77.3] };
    const f = watchFrame(i);
    expect(f).toMatchObject({ wp: [{ id: 'w-map', kind: 'map', f: [] }], fv: { hr: ['Heart rate', '142', 'bpm', 'HR'] }, pos: [38.95, -77.35, 90], rid: 'r1', ptr: [38.9, -77.3], mv: true });
  });
});

describe('ride time, auto-pause and diagnostics', () => {
  it(`tells the watch whether the rider is moving, so its ride time stops with the phone's at an auto-pause`, () => {
    const base = { now: 1, seq: 1, practice: false, imperial: true, offRoute: false, vehicles: [] };
    expect(watchFrame({ ...base, live: live({ moving: false }) }).mv).toBe(false);
    expect(watchFrame({ ...base, live: live({ state: 'idle' }) }).mv).toBeUndefined();
  });

  it(`counts the screens' pauses during a ride, and the longest`, () => {
    let d = { n: 0, s: 0 };
    d = stepDiag(d, 1000, 1000 + DIAG_GAP_MS, true);
    expect(d).toEqual({ n: 0, s: 0 });
    d = stepDiag(d, 1000, 1000 + 190_000, true);
    d = stepDiag(d, 1000, 1000 + 5_000, true);
    d = stepDiag(d, 1000, 1000 + 60_000, false);
    expect(d).toEqual({ n: 2, s: 190 });
    expect(diagWords(d)).toBe("Cockpit's screens were paused 2 times during this ride; the longest pause was 3 min 10 s");
    expect(diagWords({ n: 0, s: 0 })).toMatch(/never paused/);
  });
});

describe('the end of a ride on the watch (board 16)', () => {
  it('leaves out what the ride has no data for', () => {
    const e = rideEnd({ summary: { secs: 4000, movSecs: 3900, dist: 30000, asc: 0, pAvg: undefined, hrAvg: 138 } }, { at: 5, how: 'saved', imperial: true });
    expect(e).toEqual({ at: 5, how: 'saved', im: true, rt: 3900, d: 30000, hr: 138 });
    expect(rideEnd({ summary: { secs: 10, movSecs: 0, dist: 0, asc: 0 } }, { at: 1, how: 'discarded', imperial: false })).toEqual({ at: 1, how: 'discarded', im: false, rt: 0 });
  });
});

describe(`the map's nearby roads (board 9)`, () => {
  it('finds the tiles round the rider and turns tile points into places', () => {
    const tiles = tilesAround(38.95, -77.35, 14, 1200);
    expect(tiles.length).toBeGreaterThanOrEqual(1);
    expect(tiles.length).toBeLessThanOrEqual(9);
    const [x, y] = tiles[Math.floor(tiles.length / 2)];
    const p = tilePoint(x, y, 14, 2048, 2048, 4096);
    expect(metresBetween(p, [38.95, -77.35])).toBeLessThan(4000);
  });

  it('keeps only the parts of roads near the rider, thinned, within the limit', () => {
    const at: [number, number] = [38.95, -77.35];
    const near = Array.from({ length: 50 }, (_, i) => [38.95 + i * 0.0001, -77.35] as [number, number]);
    const far = [[39.5, -77.35], [39.6, -77.35]] as Array<[number, number]>;
    const lines = nearbyLines([near, far], at, { radiusM: 1200, minStepM: 20, maxPoints: 100 });
    expect(lines).toHaveLength(1);
    expect(lines[0].length).toBeLessThan(near.length);
    expect(nearbyLines([near], at, { maxPoints: 3 })).toEqual([]);
  });
});

describe('the watch app, as written, agrees with the phone', () => {
  const swift = ['Check.swift', 'Model.swift'].map((f) => readFileSync(`ios/App/Watch/${f}`, 'utf8')).join('\n');
  it('says the diagnostics in the same words', () => {
    expect(swift).toContain("Cockpit's screens were never paused during this ride");
    expect(swift).toContain('the longest pause was');
  });
  it('falls back to the same starting key numbers before the phone has said', () => {
    expect(swift).toContain('WatchPage(id: "w-key", kind: "key", f: ["p3", "hr", "spd"])');
    expect(startingWatchPages()[0]).toEqual({ id: 'w-key', kind: 'key', fields: ['p3', 'hr', 'spd'] });
  });
});

describe('the watch-face tile (board 17)', () => {
  it('shares one App Group with the watch app, on both sides and in the publishing run', () => {
    const group = 'group.cycling.antogo.ride.watch';
    for (const f of ['ios/App/Watch/Watch.entitlements', 'ios/App/Tile/Tile.entitlements', 'ios/App/Watch/TileState.swift']) expect(readFileSync(f, 'utf8')).toContain(group);
    const publish = readFileSync('.github/workflows/publish.yml', 'utf8');
    expect(publish).toContain('ios/App/Tile/Tile.entitlements');
    expect(publish.indexOf('CockpitTile.appex')).toBeLessThan(publish.indexOf('--entitlements ios/App/Watch/Watch.entitlements'));
    expect(readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8')).toContain('PRODUCT_BUNDLE_IDENTIFIER = cycling.antogo.ride.watchkitapp.tile;');
  });
});

describe('publishing without the tile, when asked', () => {
  it(`takes the tile out of the watch app's build and the App Group out of its entitlements, and nothing else`, async () => {
    // @ts-expect-error a plain script, without types
    const { withoutTile } = await import('../../scripts/withoutTile.mjs');
    const project = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8'), ent = readFileSync('ios/App/Watch/Watch.entitlements', 'utf8');
    const out = withoutTile(project, ent) as { project: string; ent: string };
    expect(project.split('\n').length - out.project.split('\n').length).toBe(2);
    expect(out.project).not.toMatch(/\t{4}[0-9A-F]{24} \/\* Embed Foundation Extensions \*\/,/);
    expect(out.project).toContain('Embed Watch Content');
    expect(out.ent).not.toContain('application-groups');
    expect(out.ent).toContain('com.apple.developer.healthkit');
  });
});
