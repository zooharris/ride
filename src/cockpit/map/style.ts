/**
 * Antogo's own map, drawn for riding (the vibrant map, brief of 7 Dec, board "maps_recommended"): saturated color,
 * land use in blocks (homes, shops, industry, schools and other civic places), parks and fields in green, every building
 * drawn, white streets told apart by width, street names beside the road, and landmarks named. The route ahead and the
 * road ridden are drawn on top (see ROUTE_INK) and stay the brightest and widest lines in every look. The drawing rules
 * are ours; the map data is OpenStreetMap's, served as vector tiles by OpenFreeMap (free to use and to ship in an app;
 * both are credited on the map).
 *
 * Every map in the app draws from mapStyle, in one of three uses (brief of 9 Dec): the live map (the ride pages and the
 * workout page), the page map (the route and activity pages) and the thumbnail (a route's small picture in the lists).
 * The live map and the page map are drawn alike, with street names, landmarks, full-strength streets and buildings; the
 * page map lays the app's own lines beneath the names (see FIRST_NAME_LAYER and MapBlock). Only the thumbnail is quiet:
 * no names and faded streets, being too small for names. The 3D buildings are asked for with `tilt`, which only the live
 * map does, with the 3D map setting on and not in Red night (see `tilted`).
 */
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { THRESHOLDS } from '../engine/thresholds';

export type MapTheme = 'night' | 'day' | 'black' | 'red';
/** Raised whenever the map's drawing changes, so pictures kept of the old map (the routes' thumbnails) are made again. */
export const MAP_STYLE_VERSION = 2;

/**
 * The map's credit (brief of 9 Dec, part 2; the 7 Dec licence review). Shown in the corner of every live map, in Cockpit's
 * own type, readable in every look, never folded away; the full credit, with links, is Help's "Map data". OpenStreetMap's
 * data is under the Open Database License, the tile layout is the OpenMapTiles schema (CC-BY), and the tiles come from
 * OpenFreeMap. The short form fits the narrowest map on the smallest phone.
 */
export const MAP_CREDIT = '© OpenStreetMap · © OpenMapTiles · OpenFreeMap';
/** Where the map's sources ask to be credited, for Help's "Map data" and the open-source notices. */
export const MAP_SOURCES = {
  osmCopyright: 'https://www.openstreetmap.org/copyright',
  openMapTiles: 'https://openmaptiles.org',
  openFreeMap: 'https://openfreemap.org',
} as const;

interface Ink {
  ground: string; homes: string; shops: string; industry: string; civic: string;
  wood: string; grass: string; sports: string; water: string;
  building: string; buildingLine: string; /** Buildings standing up in 3D; none in Red night, which stays flat. */ building3d?: string;
  /** Small streets and middle roads, and main roads; their strength as [small, middle, main]. */
  road: string; roadMain: string; roadOpacity: readonly [number, number, number];
  /** Day only: an edge drawn under each road, so white streets hold on cream ground. */ roadEdge?: string;
  path: string; pathOpacity: number;
  name: string; halo: string; landmark: string; waterName: string; waterHalo: string;
}

// The brief's table (1.3), from the approved board. Where the table gives "(ground)" the block is drawn in the ground
// color. Red night keeps one color family, with its roads dimmed (1.6) so the route is plainly the brightest line.
export const INK: Record<MapTheme, Ink> = {
  night: {
    ground: '#22379a', homes: '#283fa8', shops: '#6a3fb8', industry: '#3a4690', civic: '#a8742a',
    wood: '#0f9d78', grass: '#19b884', sports: '#2bd197', water: '#1ab4f0',
    building: '#4f66d6', buildingLine: '#7288ee', building3d: '#6f86f2',
    road: '#ffffff', roadMain: '#fff2b8', roadOpacity: [0.8, 0.97, 1],
    path: '#7dffd0', pathOpacity: 1,
    name: '#eef2ff', halo: '#16266e', landmark: '#ffd76a', waterName: '#eef2ff', waterHalo: '#16266e',
  },
  day: {
    ground: '#f6efe0', homes: '#f6efe0', shops: '#f0cfe4', industry: '#e3dcea', civic: '#f8de8a',
    wood: '#6fcf8e', grass: '#9be3a6', sports: '#7ed99a', water: '#3ea2ff',
    building: '#f0a98f', buildingLine: '#d98e74', building3d: '#f4b29a',
    road: '#ffffff', roadMain: '#ffffff', roadOpacity: [1, 1, 1], roadEdge: '#cdbfa3',
    path: '#0a8f66', pathOpacity: 1,
    // Water names are white (the table); their halo is the water's own blue, since a cream halo would hide white text.
    name: '#243257', halo: '#fffaf0', landmark: '#b3306a', waterName: '#ffffff', waterHalo: '#3ea2ff',
  },
  black: {
    ground: '#000000', homes: '#070c22', shops: '#2c1650', industry: '#14141c', civic: '#4a3208',
    wood: '#0a5c45', grass: '#0d7a55', sports: '#11956a', water: '#0f6fd0',
    building: '#27398f', buildingLine: '#4a62d8', building3d: '#3a52c8',
    road: '#ffffff', roadMain: '#fff2b8', roadOpacity: [0.78, 0.97, 1],
    path: '#7dffd0', pathOpacity: 1,
    name: '#ffffff', halo: '#000000', landmark: '#ffd76a', waterName: '#ffffff', waterHalo: '#000000',
  },
  red: {
    ground: '#000000', homes: '#0d0000', shops: '#1c0202', industry: '#000000', civic: '#1c0202',
    wood: '#160000', grass: '#1e0000', sports: '#260000', water: '#300404',
    building: '#3c0806', buildingLine: '#5a0e0a',
    road: '#ff4a3d', roadMain: '#ff4a3d', roadOpacity: [0.35, 0.5, 0.6],
    path: '#ff4a3d', pathOpacity: 0.4,
    name: '#ff6a5d', halo: '#000000', landmark: '#c23a30', waterName: '#ff6a5d', waterHalo: '#000000',
  },
};

/** The places named on the map with a dot (brief 1.2, item 8), by their class in the tiles' point-of-interest layer.
 *  If names pile up at riding zoom, thin this list before shrinking the type (brief 1.8). */
export const LANDMARK_CLASSES = ['school', 'college', 'park', 'stadium', 'hospital', 'library', 'place_of_worship', 'bicycle', 'cafe', 'grocery', 'golf', 'swimming', 'town_hall', 'fuel', 'restaurant', 'fast_food'] as const;

/** Land-use classes in the tiles, by the block they are drawn as. */
const LANDUSE = {
  homes: ['residential', 'suburb', 'neighbourhood'],
  shops: ['commercial', 'retail'],
  industry: ['industrial', 'railway'],
  civic: ['school', 'college', 'university', 'hospital', 'library', 'kindergarten'],
  sports: ['pitch', 'playground', 'track', 'stadium', 'cemetery'],
} as const;

/** Road classes in the tiles, and each road's width (points) by zoom, as before the vibrant map. */
const ROADS = {
  small: { classes: ['minor', 'service'], widths: [[12, 0.4], [14, 1.2], [18, 6]], minzoom: 12 },
  middle: { classes: ['tertiary', 'secondary'], widths: [[9, 0.5], [14, 2.2], [18, 8]], minzoom: 9 },
  main: { classes: ['primary', 'trunk', 'motorway'], widths: [[5, 0.7], [14, 3], [18, 10]], minzoom: 5 },
  path: { classes: ['path', 'track'], widths: [[13, 0.6], [18, 2]], minzoom: 13 },
  // Bike paths and rail trails: a solid line in the path color, seen from further out, because these are roads to a rider.
  cycle: { classes: ['path'], widths: [[11, 0.8], [14, 1.6], [18, 4]], minzoom: 11 },
} as const;
/** Day's road edges are this much wider than the road (points), so a white street shows a thin edge each side. */
const EDGE_PX = 2;

/** The route ahead and the road ridden, per look: each with a dark edge. The route ahead is drawn on top and is the
 *  wider line. Day edges are navy, not white, so they hold in sun. Red night tells the two apart by brightness and by
 *  width. The road ridden in Night and Black is a brighter cyan than before, to hold against the brighter water. */
export const ROUTE_INK: Record<MapTheme, { route: string; edge: string; ridden: string; riddenEdge: string }> = {
  night: { route: '#FF9636', edge: '#04101f', ridden: '#19E0FF', riddenEdge: '#04101f' },
  black: { route: '#FF9636', edge: '#000000', ridden: '#19E0FF', riddenEdge: '#000000' },
  day: { route: '#F26A0C', edge: '#0b1830', ridden: '#0a6aa3', riddenEdge: '#0b1830' },
  red: { route: '#ff4a3d', edge: '#000000', ridden: '#9a2a22', riddenEdge: '#000000' },
};
/** Full widths of the two lines and their edges (points), and Red night's thinner road ridden. Each is drawn through
 *  lineWidth, so it thins as the map zooms out. */
export const LINE_PX = { route: 8.5, routeEdge: 14, ridden: 6.5, riddenEdge: 11, redRidden: 4, redRiddenEdge: 8 } as const;

/** The rider's marker: a white ring (red in Red night) round a dark disc that carries the white heading arrow. */
export const RIDER_INK: Record<MapTheme, { ring: string; disc: string }> = {
  night: { ring: '#ffffff', disc: '#0b1530' },
  day: { ring: '#ffffff', disc: '#0b1530' },
  black: { ring: '#ffffff', disc: '#0b1530' },
  red: { ring: '#ff4a3d', disc: '#000000' },
};

/** The one rule for the thickness of the route, the road ridden and their edges (brief 1.4): `px` at full zoom and above,
 *  thinning steadily to a share of it at the thin zoom and below. */
export function lineWidth(px: number): ExpressionSpecification {
  const { mapLineThinZoom: lo, mapLineFullZoom: hi, mapLineThinFactor: f } = THRESHOLDS;
  return ['interpolate', ['linear'], ['zoom'], lo, px * f, hi, px];
}

/** How a map is being used. `thumb`: a route's small picture in the lists, so it drops street names and landmarks and
 *  fades the streets (the live map and the route and activity pages never do). `tilt`: buildings stand up in 3D (not in
 *  Red night). */
export interface MapUse { thumb?: boolean; tilt?: boolean }

/** Street names by road (brief of 9 Dec, 2.4): main roads named from the furthest out, middle roads next, every other
 *  street only close in, so a whole ride seen at once names the roads that matter. The zooms are in THRESHOLDS. In the
 *  style the small streets' layer comes first and the main roads' last: the map gives room to the upper layer's names
 *  first, so where names compete for room the bigger road keeps its name. */
export const NAME_ROADS = {
  main: { id: 'street-name-main', classes: ['primary', 'trunk', 'motorway'] },
  middle: { id: 'street-name-middle', classes: ['secondary', 'tertiary'] },
  small: { id: 'street-name-small' },
} as const;
export const nameZoom = () => ({ main: THRESHOLDS.mapNameMainZoom, middle: THRESHOLDS.mapNameMiddleZoom, small: THRESHOLDS.mapNameSmallZoom });
/** The lowest of the map's name and landmark layers. On the route and activity pages the app's own lines (the route and
 *  the road ridden) are laid beneath it, so a name is never covered by the line drawn along its road (brief of 9 Dec, 2.6). */
export const FIRST_NAME_LAYER = NAME_ROADS.small.id;

/** Whether a map is drawn tilted, with buildings standing up (brief 1.7): only the live map while riding (the ride pages
 *  and the workout page), only with the 3D map setting on, and never in Red night. A map showing a whole route or ride
 *  (route and activity pages, thumbnails) is always flat. */
export function tilted(use: { live: boolean; map3d?: boolean; theme: MapTheme }): boolean {
  return use.live && !!use.map3d && !!INK[use.theme].building3d;
}

const zoomed = (stops: ReadonlyArray<readonly [number, number]>, plus = 0) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flatMap(([z, w]) => [z, w + plus])] as unknown as ExpressionSpecification;
const inClass = (classes: readonly string[]) => ['in', ['get', 'class'], ['literal', [...classes]]] as unknown as ExpressionSpecification;
const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name']] as unknown as ExpressionSpecification;

export function mapStyle(theme: MapTheme, use: MapUse = {}): StyleSpecification {
  const k = INK[theme];
  const thumb = !!use.thumb, tilt = !!use.tilt && !!k.building3d;
  const fade = thumb ? THRESHOLDS.mapThumbRoadFade : 1;
  const fill = (id: string, layer: string, colour: string, filter?: ExpressionSpecification, opacity = 1): LayerSpecification => ({ id, type: 'fill', source: 'osm', 'source-layer': layer, ...(filter ? { filter } : {}), paint: { 'fill-color': colour, 'fill-opacity': opacity } });
  const road = (id: string, r: (typeof ROADS)[keyof typeof ROADS], colour: string, opacity: number, extra: { plus?: number; dashed?: boolean } = {}): LayerSpecification => ({
    id, type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: r.minzoom,
    filter: ['all', inClass(r.classes), ['!=', ['get', 'brunnel'], 'tunnel']] as unknown as ExpressionSpecification,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': colour, 'line-width': zoomed(r.widths, extra.plus), 'line-opacity': opacity * fade, ...(extra.dashed ? { 'line-dasharray': [1, 1.8] } : {}) },
  });
  const [small, middle, main] = k.roadOpacity;
  const text = (font: string, size: number, colour: string, halo = k.halo) => ({
    layout: { 'text-font': [font], 'text-size': size, 'text-field': NAME },
    paint: { 'text-color': colour, 'text-halo-color': halo, 'text-halo-width': 1.5 },
  });

  // A street's name beside its road, in one font, size, offset and halo for every road; only the zoom it appears from
  // differs by road.
  const zooms = nameZoom();
  const streetName = (id: string, minzoom: number, roads: ExpressionSpecification): LayerSpecification => ({
    id, type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom,
    filter: ['all', ['has', 'name'], roads] as unknown as ExpressionSpecification,
    layout: { ...text('Noto Sans Bold', 11.5, k.name).layout, 'symbol-placement': 'line', 'text-letter-spacing': 0.04, 'text-offset': [0, -0.85] },
    paint: text('Noto Sans Bold', 11.5, k.name).paint,
  });

  const flatBuildings: LayerSpecification = { id: 'building', type: 'fill', source: 'osm', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': k.building, 'fill-outline-color': k.buildingLine } };
  const tallBuildings: LayerSpecification = {
    id: 'building-3d', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building', minzoom: 14,
    paint: {
      'fill-extrusion-color': k.building3d ?? k.building,
      'fill-extrusion-height': ['*', ['coalesce', ['get', 'render_height'], THRESHOLDS.mapBuildingDefaultM], THRESHOLDS.mapBuildingHeightScale],
      'fill-extrusion-base': ['*', ['coalesce', ['get', 'render_min_height'], 0], THRESHOLDS.mapBuildingHeightScale],
      'fill-extrusion-opacity': THRESHOLDS.mapBuildingOpacity,
    },
  };

  const layers: LayerSpecification[] = [
    { id: 'ground', type: 'background', paint: { 'background-color': k.ground } },
    // Land-use blocks; shops and civic places get their own tint so they stand out.
    fill('homes', 'landuse', k.homes, inClass(LANDUSE.homes)),
    fill('shops', 'landuse', k.shops, inClass(LANDUSE.shops)),
    fill('industry', 'landuse', k.industry, inClass(LANDUSE.industry)),
    fill('civic', 'landuse', k.civic, inClass(LANDUSE.civic)),
    fill('grass', 'landcover', k.grass, inClass(['grass', 'farmland', 'wetland'])),
    fill('wood', 'landcover', k.wood, ['==', ['get', 'class'], 'wood']),
    fill('park', 'park', k.grass, undefined, 0.55),
    fill('sports', 'landuse', k.sports, inClass(LANDUSE.sports)),
    fill('water', 'water', k.water),
    { id: 'waterway', type: 'line', source: 'osm', 'source-layer': 'waterway', minzoom: 11, paint: { 'line-color': k.water, 'line-width': zoomed([[11, 0.6], [16, 2.5]]) } },
    ...(tilt ? [] : [flatBuildings]),
    // Day only: each road's edge, the same road a little wider, drawn first so every road sits on its own edge.
    ...(k.roadEdge ? [road('small-edge', ROADS.small, k.roadEdge, small, { plus: EDGE_PX }), road('middle-edge', ROADS.middle, k.roadEdge, middle, { plus: EDGE_PX }), road('main-edge', ROADS.main, k.roadEdge, main, { plus: EDGE_PX })] : []),
    // Paths and tracks dotted (the dashed line from the rider stays the way to the start, drawn wider on top).
    road('path', ROADS.path, k.path, k.pathOpacity, { dashed: true }),
    { ...road('cycle', ROADS.cycle, k.path, k.pathOpacity), filter: ['all', ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'cycleway'], ['!=', ['get', 'brunnel'], 'tunnel']] } as unknown as LayerSpecification,
    road('small', ROADS.small, k.road, small),
    road('middle', ROADS.middle, k.road, middle),
    road('main', ROADS.main, k.roadMain, main),
    ...(tilt ? [tallBuildings] : []),
    // Street names sit beside the road, not on it: on a thin road a name's halo would hide the road under it.
    ...(thumb ? [] : [
      streetName(NAME_ROADS.small.id, zooms.small, ['!', inClass([...NAME_ROADS.main.classes, ...NAME_ROADS.middle.classes])] as unknown as ExpressionSpecification),
      streetName(NAME_ROADS.middle.id, zooms.middle, inClass(NAME_ROADS.middle.classes)),
      streetName(NAME_ROADS.main.id, zooms.main, inClass(NAME_ROADS.main.classes)),
      { id: 'landmark-dot', type: 'circle', source: 'osm', 'source-layer': 'poi', minzoom: 14.5, filter: inClass(LANDMARK_CLASSES), paint: { 'circle-radius': 4, 'circle-color': k.landmark, 'circle-stroke-color': k.halo, 'circle-stroke-width': 1.5 } },
      { id: 'landmark-name', type: 'symbol', source: 'osm', 'source-layer': 'poi', minzoom: 14.5, filter: inClass(LANDMARK_CLASSES), layout: { ...text('Noto Sans Bold', 10.5, k.landmark).layout, 'text-anchor': 'top', 'text-offset': [0, 0.7], 'text-max-width': 7 }, paint: text('Noto Sans Bold', 10.5, k.landmark).paint },
    ] as LayerSpecification[]),
    // Lakes are named at a point, rivers along their line.
    { id: 'water-name', type: 'symbol', source: 'osm', 'source-layer': 'water_name', filter: ['==', ['geometry-type'], 'Point'], ...text('Noto Sans Italic', 12, k.waterName, k.waterHalo) },
    { id: 'water-name-line', type: 'symbol', source: 'osm', 'source-layer': 'water_name', filter: ['==', ['geometry-type'], 'LineString'], layout: { ...text('Noto Sans Italic', 12, k.waterName, k.waterHalo).layout, 'symbol-placement': 'line' }, paint: text('Noto Sans Italic', 12, k.waterName, k.waterHalo).paint },
    { id: 'place-name', type: 'symbol', source: 'osm', 'source-layer': 'place', filter: inClass(['city', 'town', 'suburb', 'village']), layout: { ...text('Noto Sans Bold', 12, k.name).layout, 'text-transform': 'uppercase', 'text-letter-spacing': 0.16, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, paint: text('Noto Sans Bold', 12, k.name).paint },
  ];

  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers,
  };
}
