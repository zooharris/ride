import { expression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { LayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { THRESHOLDS } from '../engine/thresholds';
import { FIRST_NAME_LAYER, LANDMARK_CLASSES, LINE_PX, NAME_ROADS, ROUTE_INK, lineWidth, mapStyle, nameZoom, tilted, type MapTheme } from './style';

const LOOKS: MapTheme[] = ['night', 'day', 'black', 'red'];
const ids = (theme: MapTheme, use = {}) => mapStyle(theme, use).layers.map((l) => l.id);
const layer = (theme: MapTheme, id: string, use = {}) => mapStyle(theme, use).layers.find((l) => l.id === id) as LayerSpecification & { paint: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown };
/** Evaluate a zoom expression (or a plain number) at a zoom. */
const at = (value: unknown, zoom: number) => {
  if (typeof value === 'number') return value;
  const e = expression.createExpression(value);
  if (e.result !== 'success') throw new Error(JSON.stringify(e.value));
  return e.value.evaluate({ zoom } as never) as number;
};

// The brief's order, bottom to top (1.2, and the notes for its layers). Day adds road edges before the paths.
const ORDER = ['ground', 'homes', 'shops', 'industry', 'civic', 'grass', 'wood', 'park', 'sports', 'water', 'waterway', 'building', 'path', 'cycle', 'small', 'middle', 'main', 'street-name-small', 'street-name-middle', 'street-name-main', 'landmark-dot', 'landmark-name', 'water-name', 'water-name-line', 'place-name'];
const DAY_ORDER = [...ORDER.slice(0, ORDER.indexOf('path')), 'small-edge', 'middle-edge', 'main-edge', ...ORDER.slice(ORDER.indexOf('path'))];

// The brief's table (1.3).
const TABLE: Record<MapTheme, { ground: string; water: string; building: [string, string]; shops: string; civic: string; name: string; landmark: string }> = {
  night: { ground: '#22379a', water: '#1ab4f0', building: ['#4f66d6', '#7288ee'], shops: '#6a3fb8', civic: '#a8742a', name: '#eef2ff', landmark: '#ffd76a' },
  day: { ground: '#f6efe0', water: '#3ea2ff', building: ['#f0a98f', '#d98e74'], shops: '#f0cfe4', civic: '#f8de8a', name: '#243257', landmark: '#b3306a' },
  black: { ground: '#000000', water: '#0f6fd0', building: ['#27398f', '#4a62d8'], shops: '#2c1650', civic: '#4a3208', name: '#ffffff', landmark: '#ffd76a' },
  red: { ground: '#000000', water: '#300404', building: ['#3c0806', '#5a0e0a'], shops: '#1c0202', civic: '#1c0202', name: '#ff6a5d', landmark: '#c23a30' },
};

describe("Antogo's map style", () => {
  it('is a valid map style in every look, live, thumbnail and tilted', () => {
    for (const theme of LOOKS) for (const use of [{}, { thumb: true }, { tilt: true }, { thumb: true, tilt: true }]) expect(validateStyleMin(mapStyle(theme, use)).map((e) => e.message)).toEqual([]);
  });

  it('draws its layers in the brief\'s order in every look', () => {
    for (const theme of LOOKS) expect(ids(theme)).toEqual(theme === 'day' ? DAY_ORDER : ORDER);
  });

  it("uses the brief's colors for ground, water, buildings, shops, civic places, names and landmarks", () => {
    for (const theme of LOOKS) {
      const t = TABLE[theme];
      expect(layer(theme, 'ground').paint['background-color']).toBe(t.ground);
      expect(layer(theme, 'water').paint['fill-color']).toBe(t.water);
      expect(layer(theme, 'waterway').paint['line-color']).toBe(t.water);
      expect([layer(theme, 'building').paint['fill-color'], layer(theme, 'building').paint['fill-outline-color']]).toEqual(t.building);
      expect(layer(theme, 'shops').paint['fill-color']).toBe(t.shops);
      expect(layer(theme, 'civic').paint['fill-color']).toBe(t.civic);
      for (const id of [NAME_ROADS.main.id, NAME_ROADS.middle.id, NAME_ROADS.small.id]) expect(layer(theme, id).paint['text-color']).toBe(t.name);
      expect(layer(theme, 'place-name').paint['text-color']).toBe(t.name);
      expect(layer(theme, 'landmark-dot').paint['circle-color']).toBe(t.landmark);
      expect(layer(theme, 'landmark-name').paint['text-color']).toBe(t.landmark);
    }
  });

  it('draws every building from zoom 14, and names landmarks from the one list from zoom 14.5', () => {
    for (const theme of LOOKS) {
      expect(layer(theme, 'building').minzoom).toBe(14);
      for (const id of ['landmark-dot', 'landmark-name']) {
        expect(layer(theme, id).minzoom).toBe(14.5);
        expect(layer(theme, id).filter).toEqual(['in', ['get', 'class'], ['literal', [...LANDMARK_CLASSES]]]);
      }
    }
  });

  it('streets are white (main roads warm white in Night and Black); Day edges its roads', () => {
    for (const theme of ['night', 'black'] as const) {
      expect(layer(theme, 'small').paint['line-color']).toBe('#ffffff');
      expect(layer(theme, 'main').paint['line-color']).toBe('#fff2b8');
    }
    expect(layer('day', 'small-edge').paint['line-color']).toBe('#cdbfa3');
    expect(at(layer('day', 'small-edge').paint['line-width'], 16)).toBeGreaterThan(at(layer('day', 'small').paint['line-width'], 16));
    expect(layer('day', 'path').paint['line-dasharray']).toEqual([1, 1.8]);
  });

  it('a thumbnail drops street names and landmarks and fades the roads, keeping land, water and town names', () => {
    for (const theme of LOOKS) {
      const quiet = ids(theme, { thumb: true });
      for (const id of [NAME_ROADS.main.id, NAME_ROADS.middle.id, NAME_ROADS.small.id, 'landmark-dot', 'landmark-name']) expect(quiet).not.toContain(id);
      for (const id of ['ground', 'water', 'building', 'place-name', 'water-name']) expect(quiet).toContain(id);
      for (const id of ['small', 'middle', 'main', 'path']) {
        const live = layer(theme, id).paint['line-opacity'] as number, faded = layer(theme, id, { thumb: true }).paint['line-opacity'] as number;
        expect(faded).toBeCloseTo(live * THRESHOLDS.mapThumbRoadFade);
      }
    }
  });

  it('a page map (route and activity pages) has the street names, landmarks, buildings and full-strength roads of the live map (brief of 9 Dec)', () => {
    for (const theme of LOOKS) {
      // The page map asks for no quiet use and no tilt: the very style the flat live map draws.
      const page = mapStyle(theme, {});
      const has = page.layers.map((l) => l.id);
      for (const id of [NAME_ROADS.main.id, NAME_ROADS.middle.id, NAME_ROADS.small.id, 'landmark-dot', 'landmark-name', 'building']) expect(has).toContain(id);
      const [small, middle, main] = (['small', 'middle', 'main'] as const).map((id) => (page.layers.find((l) => l.id === id) as { paint: Record<string, unknown> }).paint['line-opacity']);
      const want = theme === 'red' ? [0.35, 0.5, 0.6] : theme === 'day' ? [1, 1, 1] : theme === 'night' ? [0.8, 0.97, 1] : [0.78, 0.97, 1];
      expect([small, middle, main]).toEqual(want);
      // The lowest name layer, which the page map lays its lines beneath, is the first of the names and landmarks.
      const firstLabel = has.findIndex((id) => id.startsWith('street-name') || id.startsWith('landmark'));
      expect(has[firstLabel]).toBe(FIRST_NAME_LAYER);
    }
  });

  it('names main roads from zoom 11, middle roads from 12.5 and every other street from 14, from the thresholds', () => {
    expect(nameZoom()).toEqual({ main: THRESHOLDS.mapNameMainZoom, middle: THRESHOLDS.mapNameMiddleZoom, small: THRESHOLDS.mapNameSmallZoom });
    expect([THRESHOLDS.mapNameMainZoom, THRESHOLDS.mapNameMiddleZoom, THRESHOLDS.mapNameSmallZoom]).toEqual([11, 12.5, 14]);
    const classOf = (f: unknown) => JSON.stringify(f);
    for (const theme of LOOKS) {
      expect(layer(theme, NAME_ROADS.main.id).minzoom).toBe(THRESHOLDS.mapNameMainZoom);
      expect(layer(theme, NAME_ROADS.middle.id).minzoom).toBe(THRESHOLDS.mapNameMiddleZoom);
      expect(layer(theme, NAME_ROADS.small.id).minzoom).toBe(THRESHOLDS.mapNameSmallZoom);
      expect(classOf(layer(theme, NAME_ROADS.main.id).filter)).toContain('"primary","trunk","motorway"');
      expect(classOf(layer(theme, NAME_ROADS.middle.id).filter)).toContain('"secondary","tertiary"');
      // Every other street: anything not a main or middle road.
      expect(classOf(layer(theme, NAME_ROADS.small.id).filter)).toContain('["!",["in",["get","class"],["literal",["primary","trunk","motorway","secondary","tertiary"]]]]');
      // Today's type, offset and halo on every name layer.
      for (const id of [NAME_ROADS.main.id, NAME_ROADS.middle.id, NAME_ROADS.small.id]) {
        const l = layer(theme, id);
        expect(l.layout).toMatchObject({ 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'symbol-placement': 'line', 'text-letter-spacing': 0.04, 'text-offset': [0, -0.85] });
        expect(l.paint['text-halo-width']).toBe(1.5);
      }
    }
  });

  it('dims the roads in Red night so the route is the brightest line, in one color', () => {
    expect([layer('red', 'small'), layer('red', 'middle'), layer('red', 'main')].map((l) => l.paint['line-opacity'])).toEqual([0.35, 0.5, 0.6]);
    for (const id of ['small', 'middle', 'main']) expect(layer('red', id).paint['line-color']).toBe(ROUTE_INK.red.route);
    expect(layer('red', 'path').paint['line-opacity']).toBe(0.4);
  });

  it('stands buildings up in 3D when tilted, after the roads, but never in Red night', () => {
    const tilted = ids('night', { tilt: true });
    expect(tilted).not.toContain('building');
    expect(tilted.indexOf('building-3d')).toBe(tilted.indexOf('main') + 1);
    expect(layer('night', 'building-3d', { tilt: true }).paint['fill-extrusion-color']).toBe('#6f86f2');
    expect(ids('red', { tilt: true })).toContain('building');
    expect(ids('red', { tilt: true })).not.toContain('building-3d');
  });

  it('draws the route and road ridden at full width from zoom 15 and half width at zoom 12 and below', () => {
    for (const px of Object.values(LINE_PX)) {
      expect(at(lineWidth(px), 15)).toBeCloseTo(px);
      expect(at(lineWidth(px), 17)).toBeCloseTo(px);
      expect(at(lineWidth(px), 12)).toBeCloseTo(px / 2);
      expect(at(lineWidth(px), 9)).toBeCloseTo(px / 2);
      expect(at(lineWidth(px), 13.5)).toBeCloseTo(px * 0.75);
    }
    // Red night's thinner road ridden stays narrower than its route at every zoom.
    for (const z of [10, 12, 13.5, 15, 18]) expect(at(lineWidth(LINE_PX.redRiddenEdge), z)).toBeLessThan(at(lineWidth(LINE_PX.route), z) + 0.001);
  });

  it('brightens the road ridden in Night and Black', () => {
    expect(ROUTE_INK.night.ridden).toBe('#19E0FF');
    expect(ROUTE_INK.black.ridden).toBe('#19E0FF');
  });

  it('tilts only the live map, only with the 3D map on, and never in Red night (brief 1.7)', () => {
    for (const theme of ['night', 'day', 'black'] as MapTheme[]) {
      expect(tilted({ live: true, map3d: true, theme })).toBe(true);
      expect(tilted({ live: true, map3d: false, theme })).toBe(false);
      expect(tilted({ live: true, theme })).toBe(false);
      // A preview or overview (route and activity pages, thumbnails) is always flat.
      expect(tilted({ live: false, map3d: true, theme })).toBe(false);
    }
    expect(tilted({ live: true, map3d: true, theme: 'red' })).toBe(false);
    // What is tilted is drawn with standing buildings and no flat ones; what is not, the other way round.
    for (const theme of LOOKS) {
      const tilt = tilted({ live: true, map3d: true, theme });
      expect(ids(theme, { tilt }).includes('building-3d')).toBe(tilt);
      expect(ids(theme, { tilt }).includes('building')).toBe(!tilt);
    }
  });
});
