/**
 * Antogo's own map, drawn for riding: quiet ground, roads ranked by how they feel on a bike, and cycle paths picked out
 * in their own colour so they are found at a glance. The drawing rules are ours; the map data is OpenStreetMap's, served
 * as vector tiles by OpenFreeMap (free to use and to ship in an app; both are credited on the map).
 */
import type { StyleSpecification } from 'maplibre-gl';

export type MapTheme = 'night' | 'day' | 'black' | 'red';
interface Ink { ground: string; green: string; wood: string; water: string; waterLine: string; building: string; casing: string; minor: string; mid: string; major: string; motorway: string; path: string; cycle: string; rail: string; label: string; halo: string; place: string; boundary: string }
const INK: Record<MapTheme, Ink> = {
  night: { ground: '#22407a', green: '#2a6458', wood: '#24604c', water: '#2f7ae0', waterLine: '#4a92ee', building: '#35558f', casing: '#0b1830', minor: '#b4c8ee', mid: '#e2ecff', major: '#ffffff', motorway: '#ffc56a', path: '#c6d4ef', cycle: '#4dffc2', rail: '#7d93c0', label: '#ffffff', halo: '#0b1830', place: '#ffffff', boundary: '#8aa2d2' },
  black: { ground: '#000000', green: '#0f2a1f', wood: '#103325', water: '#123c78', waterLine: '#2a5ea8', building: '#1c2230', casing: '#000000', minor: '#7e889c', mid: '#c3cad6', major: '#ffffff', motorway: '#ffc56a', path: '#9aa3b4', cycle: '#4dffc2', rail: '#5a6272', label: '#ffffff', halo: '#000000', place: '#ffffff', boundary: '#6a7384' },
  red: { ground: '#000000', green: '#120302', wood: '#160403', water: '#2a0806', waterLine: '#3a0c09', building: '#1a0504', casing: '#000000', minor: '#5a1512', mid: '#8a2620', major: '#b3332a', motorway: '#d03b30', path: '#6a1a15', cycle: '#b3332a', rail: '#3a0c09', label: '#ff4a3d', halo: '#000000', place: '#ff4a3d', boundary: '#3a0c09' },
  day: { ground: '#eee9dd', green: '#c8e3b4', wood: '#a9d394', water: '#6fb6ec', waterLine: '#4f9fe0', building: '#d6cfbe', casing: '#6e6656', minor: '#ffffff', mid: '#ffe58a', major: '#ffc23d', motorway: '#f08a2c', path: '#8a7f68', cycle: '#00875a', rail: '#8f8676', label: '#14120a', halo: '#ffffff', place: '#000814', boundary: '#8f8164' },
};

const zoomed = (stops: Array<[number, number]>) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flat()] as unknown as number;
const road = (id: string, classes: string[], colour: string, widths: Array<[number, number]>, minzoom: number, extra: Record<string, unknown> = {}) => ({
  id, type: 'line' as const, source: 'osm', 'source-layer': 'transportation', minzoom,
  filter: ['all', ['in', ['get', 'class'], ['literal', classes]], ['!=', ['get', 'brunnel'], 'tunnel']] as unknown as never,
  layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const }, paint: { 'line-color': colour, 'line-width': zoomed(widths), ...extra },
});

/** The route, its edge, and the road ridden without zones, per look. Red night keeps everything red; the route is the brightest line. */
export const ROUTE_INK: Record<MapTheme, { route: string; edge: string; ridden: string }> = {
  night: { route: '#FF9636', edge: '#04101f', ridden: '#19C6E8' },
  black: { route: '#FF9636', edge: '#000000', ridden: '#19C6E8' },
  day: { route: '#FF9636', edge: '#ffffff', ridden: '#0b84a8' },
  red: { route: '#ff4a3d', edge: '#000000', ridden: '#8f2a22' },
};

export function mapStyle(theme: MapTheme): StyleSpecification {
  const k = INK[theme];
  const casing = (id: string, classes: string[], widths: Array<[number, number]>, minzoom: number) => road(`${id}-casing`, classes, k.casing, widths.map(([z, w]) => [z, w + 2]), minzoom);
  const text = (size: number, colour: string, bold = false) => ({ layout: { 'text-font': [bold ? 'Noto Sans Bold' : 'Noto Sans Regular'], 'text-size': size, 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']] as unknown as string }, paint: { 'text-color': colour, 'text-halo-color': k.halo, 'text-halo-width': 1.6 } });
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': k.ground } },
      { id: 'green', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['grass', 'farmland', 'wetland']]], paint: { 'fill-color': k.green, 'fill-opacity': 0.7 } },
      { id: 'wood', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': k.wood } },
      { id: 'park', type: 'fill', source: 'osm', 'source-layer': 'park', paint: { 'fill-color': k.wood, 'fill-opacity': 0.6 } },
      { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': k.water } },
      { id: 'waterway', type: 'line', source: 'osm', 'source-layer': 'waterway', minzoom: 11, paint: { 'line-color': k.waterLine, 'line-width': zoomed([[11, 0.6], [16, 2.5]]) } },
      { id: 'building', type: 'fill', source: 'osm', 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': k.building } },
      { id: 'boundary', type: 'line', source: 'osm', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': k.boundary, 'line-width': 1, 'line-dasharray': [3, 3] } },
      { id: 'rail', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11, filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': k.rail, 'line-width': 1.2, 'line-dasharray': [4, 3] } },
      // Footpaths and tracks, dotted and quiet; then the roads, the lesser beneath the greater.
      road('path', ['path', 'track'], k.path, [[13, 0.8], [18, 2.5]], 13, { 'line-dasharray': [2, 2] }),
      casing('minor', ['minor', 'service'], [[12, 0.5], [14, 2], [18, 12]], 12),
      casing('mid', ['tertiary', 'secondary'], [[9, 0.6], [14, 4], [18, 16]], 9),
      casing('major', ['primary', 'trunk'], [[7, 0.8], [14, 5], [18, 20]], 7),
      casing('motorway', ['motorway'], [[5, 0.8], [14, 5], [18, 20]], 5),
      road('minor', ['minor', 'service'], k.minor, [[12, 0.5], [14, 2], [18, 12]], 12),
      road('mid', ['tertiary', 'secondary'], k.mid, [[9, 0.6], [14, 4], [18, 16]], 9),
      road('major', ['primary', 'trunk'], k.major, [[7, 0.8], [14, 5], [18, 20]], 7),
      road('motorway', ['motorway'], k.motorway, [[5, 0.8], [14, 5], [18, 20]], 5),
      // Cycle paths, in their own colour, above the roads so they are never lost beneath one.
      { id: 'cycle', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11, filter: ['all', ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'cycleway']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.cycle, 'line-width': zoomed([[11, 1], [14, 2.2], [18, 6]]) } },
      { id: 'road-name', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 13, layout: { ...text(12, k.label).layout, 'symbol-placement': 'line', 'text-letter-spacing': 0.04 }, paint: text(12, k.label).paint },
      { id: 'village', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 10, filter: ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'hamlet', 'neighbourhood']]], ...text(12.5, k.label) },
      { id: 'town', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 7, filter: ['==', ['get', 'class'], 'town'], ...text(14, k.place, true) },
      { id: 'city', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 4, filter: ['==', ['get', 'class'], 'city'], ...text(16, k.place, true) },
    ],
  };
}
