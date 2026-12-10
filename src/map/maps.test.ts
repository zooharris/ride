import 'fake-indexeddb/auto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mapStyle } from '../cockpit/map/style';
import { boundsOf, fitZoom, padFor, PICTURE, pictureFrame, pictureSizeFor, placeIn, worldX, worldY } from './frame';
import { antogoStyle, mapLook, MAP_HOST, MAP_ORIGIN } from './look';
import { DRAWER_OPTIONS, fingerprint, pictureKey, pictureStore, trim, UNNAMED } from './pictures';

const ROOT = join(__dirname, '..', '..');
// Written in two parts so this file is not itself a mention of the old address.
const OLD_HOST = ['tile', 'openstreetmap', 'org'].join('.');

const loop: Array<[number, number]> = Array.from({ length: 60 }, (_, i) => [40 + 0.03 * Math.sin((i / 59) * 2 * Math.PI), -100 + 0.05 * Math.cos((i / 59) * 2 * Math.PI)]);
const northSouth: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => [40 + i * 0.004, -100 + 0.0004 * Math.sin(i)]);
const eastWest: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => [40 + 0.0003 * Math.sin(i), -100 + i * 0.006]);
// The boxes the pictures are shown in: month cells (phone and laptop), list rows, and Today's picture (phone and wide).
const BOXES: Array<[number, number]> = [[46, 34], [120, 56], [190, 56], [88, 52], [96, 56], [340, 150], [760, 150]];

describe('the map service', () => {
  it('nothing in the app, its shells or its build asks the old map servers for anything (9 Dec 2026)', () => {
    const roots = ['src', 'desktop', 'scripts', 'public', 'journeys', 'shots', 'ios/App/App', 'index.html', 'vite.config.ts', 'capacitor.config.json', 'package.json', ...(existsSync(join(ROOT, 'dist')) ? ['dist'] : [])];
    const text = /\.(tsx?|mjs|cjs|js|json|html|css|plist|webmanifest|txt|swift)$/;
    const walk = (p: string): string[] => (statSync(p).isDirectory() ? readdirSync(p).flatMap((n) => walk(join(p, n))) : text.test(p) ? [p] : []);
    const found = roots.map((r) => join(ROOT, r)).filter(existsSync).flatMap(walk).filter((f) => readFileSync(f, 'utf8').includes(OLD_HOST));
    expect(found.map((f) => f.slice(ROOT.length + 1))).toEqual([]);
  });
  it('every map draws from OpenFreeMap: its tiles and its lettering, in both looks and both uses', () => {
    for (const look of [mapLook('dark'), mapLook('light')]) for (const use of [{}, { thumb: true }]) {
      const s = mapStyle(look, use);
      expect(JSON.stringify(s.sources)).toContain(`https://${MAP_HOST}/`);
      expect(s.glyphs).toContain(`https://${MAP_HOST}/`);
      expect(JSON.stringify(s)).not.toContain(OLD_HOST);
    }
  });
  it('a build for riders takes its maps from OpenFreeMap, as Cockpit\'s style has them (only the journeys\' own build is pointed elsewhere)', () => {
    expect(MAP_ORIGIN).toBe(`https://${MAP_HOST}`);
    for (const look of [mapLook('dark'), mapLook('light')]) for (const use of [{}, { thumb: true }]) expect(antogoStyle(look, use)).toEqual(mapStyle(look, use));
  });
  it("Antogo's day look takes Cockpit's Day map, and its night look the Night map; never Black or Red night", () => {
    expect(mapLook('light')).toBe('day');
    expect(mapLook('dark')).toBe('night');
  });
});

describe('the small map pictures', () => {
  it('the map that draws them keeps what it drew, so the picture read from it is never empty (MapLibre 5 takes this among canvasContextAttributes)', () => {
    expect(DRAWER_OPTIONS.canvasContextAttributes.preserveDrawingBuffer).toBe(true);
    expect('preserveDrawingBuffer' in DRAWER_OPTIONS).toBe(false);
    // MapLibre reads it from there: the option's place in the engine itself.
    const engine = readFileSync(join(ROOT, 'node_modules/maplibre-gl/dist/maplibre-gl-dev.js'), 'utf8');
    expect(engine).toMatch(/canvasContextAttributes: \{[^}]*preserveDrawingBuffer: false/);
  });
  it('a ride fits its box with room around it, whatever its shape', () => {
    for (const route of [loop, northSouth, eastWest]) for (const [w, h] of BOXES) {
      const at = placeIn({ lng: 0, lat: 0, zoom: 0, w: 0, h: 0 }, boundsOf(route), route, w, h);
      const pad = padFor(w, h) - 0.5;
      for (const [x, y] of at.points) { expect(x).toBeGreaterThanOrEqual(pad); expect(x).toBeLessThanOrEqual(w - pad); expect(y).toBeGreaterThanOrEqual(pad); expect(y).toBeLessThanOrEqual(h - pad); }
    }
  });
  it('one picture fills every box it is shown in, centered on the ride', () => {
    for (const route of [loop, northSouth, eastWest]) for (const [w, h] of BOXES) {
      const b = boundsOf(route), size = pictureSizeFor(h), frame = pictureFrame(b, size);
      const at = placeIn(frame, b, route, w, h);
      // The picture's middle is the ride's middle, and the box's.
      expect(at.left + at.width / 2).toBeCloseTo(w / 2, 4);
      expect(at.top + at.height / 2).toBeCloseTo(h / 2, 4);
      // It covers the box, but for a hair at the edges of the widest boxes.
      expect(at.left).toBeLessThanOrEqual(1);
      expect(at.top).toBeLessThanOrEqual(1);
      expect(at.left + at.width).toBeGreaterThanOrEqual(w - 1);
      expect(at.top + at.height).toBeGreaterThanOrEqual(h - 1);
      // And is never drawn bigger than a picture may be kept.
      expect(frame.w).toBeLessThanOrEqual(PICTURE[size].max[0]);
      expect(frame.h).toBeLessThanOrEqual(PICTURE[size].max[1]);
    }
  });
  it('a picture is shown near the scale it was drawn at, so streets keep their weight', () => {
    for (const route of [loop, northSouth, eastWest]) for (const [w, h] of BOXES.filter(([, h]) => h >= 52)) {
      const b = boundsOf(route), frame = pictureFrame(b, pictureSizeFor(h));
      const s = 2 ** (fitZoom(b, w, h) - frame.zoom);
      expect(s).toBeGreaterThan(0.4);
      expect(s).toBeLessThan(2.6);
    }
  });
  it('a tiny ride is not drawn closer than street level, nor a ride across a country further out than its region', () => {
    const tiny: Array<[number, number]> = [[40, -100], [40.00001, -100.00001]];
    expect(fitZoom(boundsOf(tiny), 96, 56)).toBe(PICTURE.maxZoom);
    const huge: Array<[number, number]> = [[30, -120], [48, -70]];
    expect(fitZoom(boundsOf(huge), 96, 56)).toBeGreaterThanOrEqual(PICTURE.minZoom);
  });
  it('carry no names: the only names in the quiet style are the ones the pictures hide', () => {
    for (const look of [mapLook('dark'), mapLook('light')]) {
      const named = mapStyle(look, { thumb: true }).layers.filter((l) => l.type === 'symbol').map((l) => l.id).sort();
      expect(named).toEqual([...UNNAMED].sort());
    }
  });
  it("Today's picture is the large one; the calendar's and the lists' the small one", () => {
    expect(pictureSizeFor(150)).toBe('large');
    for (const h of [34, 52, 56]) expect(pictureSizeFor(h)).toBe('small');
  });
  it('a picture is kept per ride, look and size, and a corrected route is drawn again', () => {
    expect(pictureKey('i1', 'day', 'small')).not.toBe(pictureKey('i1', 'night', 'small'));
    expect(fingerprint(loop)).toBe(fingerprint(loop.map(([a, b]) => [a, b] as [number, number])));
    expect(fingerprint(loop)).not.toBe(fingerprint([...loop.slice(0, -1), [40.1, -100.1]]));
  });
  it('the world arithmetic is the map engine\'s own (512 points at zoom 0)', () => {
    expect(worldX(-180, 0)).toBe(0);
    expect(worldX(180, 0)).toBe(512);
    expect(worldY(0, 1)).toBeCloseTo(512, 6);
  });
});

describe('the store of kept pictures', () => {
  it('stays under its cap, the pictures not looked at for longest going first, and keeps only the last two weeks of large ones', async () => {
    const s = await pictureStore();
    await s.pictures.clear(); await s.sizes.clear();
    const v = (await import('./pictures')).PICTURES_VERSION;
    const put = async (key: string, bytes: number, seen: number) => { await s.sizes.put({ key, v: `x.${v}`, bytes, seen }); await s.pictures.put({ key, v: `x.${v}`, fp: '', frame: { lng: 0, lat: 0, zoom: 0, w: 0, h: 0 }, data: new ArrayBuffer(8), type: 'image/jpeg' }); };
    for (let i = 0; i < 20; i++) await put(`r${i}|day|large`, 1000, 1000 + i);
    for (let i = 0; i < 30; i++) await put(`r${i}|night|small`, 100, 2000 + i);
    // Under the cap: only the oldest large ones go.
    let total = await trim(s, 1_000_000);
    let keys = (await s.sizes.toCollection().primaryKeys()) as string[];
    expect(keys.filter((k) => k.endsWith('|large')).length).toBe(14);
    expect(keys).not.toContain('r0|day|large');
    expect(keys).toContain('r19|day|large');
    expect(total).toBe(14 * 1000 + 30 * 100);
    // Over a cap: the least recently seen go first, down to nine tenths of it.
    total = await trim(s, 10_000);
    keys = (await s.sizes.toCollection().primaryKeys()) as string[];
    expect(total).toBeLessThanOrEqual(9000);
    expect(keys).toContain('r29|night|small');
    expect(keys).not.toContain('r6|day|large');
    expect(await s.pictures.count()).toBe(keys.length);
  });
});
