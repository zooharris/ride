/**
 * Antogo's own map, drawn for riding: quiet ground, roads ranked by how they feel on a bike, and cycle paths picked out
 * in their own colour so they are found at a glance. The drawing rules are ours; the map data is OpenStreetMap's, served
 * as vector tiles by OpenFreeMap (free to use and to ship in an app; both are credited on the map).
 */
import type { StyleSpecification } from 'maplibre-gl';

export type MapTheme = 'night' | 'day' | 'black' | 'red';
interface Ink { ground: string; green: string; wood: string; water: string; waterLine: string; building: string; casing: string; minor: string; mid: string; major: string; motorway: string; path: string; cycle: string; rail: string; label: string; halo: string; place: string; boundary: string }
// Map D (boards 270 and 271, 6 Dec): soft color and faint buildings, thin roads with no dark outline, few names. Nothing
// on the map is as bright or as wide as the route ahead and the road ridden, which are drawn on top (see ROUTE_INK).
const INK: Record<MapTheme, Ink> = {
  night: { ground: '#1a2c55', green: '#2a3b4a', wood: '#1f4a45', water: '#2f7ae0', waterLine: '#3f86e6', building: '#243a66', casing: '#1a2c55', minor: '#3f5788', mid: '#6680b3', major: '#93a8d4', motorway: '#a7b8dc', path: '#34497a', cycle: '#4dffc2', rail: '#3a5084', label: '#b4c4e6', halo: '#0b1830', place: '#d2dcf2', boundary: '#4a6094' },
  black: { ground: '#1a1d22', green: '#2a3022', wood: '#21452f', water: '#2563c4', waterLine: '#3270d0', building: '#2c313b', casing: '#1a1d22', minor: '#474d59', mid: '#6b7280', major: '#8c93a1', motorway: '#a0a7b4', path: '#3b414c', cycle: '#2EE6A6', rail: '#3d434e', label: '#a3aab8', halo: '#000000', place: '#c4cad6', boundary: '#4a505c' },
  red: { ground: '#000000', green: '#0e0302', wood: '#120403', water: '#1e0605', waterLine: '#2a0907', building: '#140403', casing: '#000000', minor: '#3a0d0b', mid: '#561310', major: '#721a15', motorway: '#7e1d17', path: '#2a0907', cycle: '#4a110e', rail: '#260807', label: '#8a2620', halo: '#000000', place: '#a32d25', boundary: '#260807' },
  day: { ground: '#efebe2', green: '#e4e6cc', wood: '#cfe3c0', water: '#9cc9ee', waterLine: '#86bce8', building: '#e0dacb', casing: '#efebe2', minor: '#ffffff', mid: '#f7df96', major: '#f5d272', motorway: '#f0c462', path: '#d6ccb4', cycle: '#00875a', rail: '#c9c0aa', label: '#6b6455', halo: '#ffffff', place: '#3f3a2e', boundary: '#c9bfa6' },
};

const zoomed = (stops: Array<[number, number]>) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flat()] as unknown as number;
const road = (id: string, classes: string[], colour: string, widths: Array<[number, number]>, minzoom: number, extra: Record<string, unknown> = {}) => ({
  id, type: 'line' as const, source: 'osm', 'source-layer': 'transportation', minzoom,
  filter: ['all', ['in', ['get', 'class'], ['literal', classes]], ['!=', ['get', 'brunnel'], 'tunnel']] as unknown as never,
  layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const }, paint: { 'line-color': colour, 'line-width': zoomed(widths), ...extra },
});

/** The route ahead and the road ridden, per look (board 271 with Fable's refinements, 6 Dec): each with a dark edge
 *  and a narrow glow in its own color. The route ahead is drawn on top and is the wider line. Day edges are navy, not
 *  white, so they hold in sun. Red night tells the two apart by brightness and by width. */
export const ROUTE_INK: Record<MapTheme, { route: string; edge: string; ridden: string; riddenEdge: string; glow: number }> = {
  night: { route: '#FF9636', edge: '#04101f', ridden: '#19C6E8', riddenEdge: '#04101f', glow: 0.2 },
  black: { route: '#FF9636', edge: '#000000', ridden: '#19C6E8', riddenEdge: '#000000', glow: 0.2 },
  day: { route: '#F26A0C', edge: '#0b1830', ridden: '#0a6aa3', riddenEdge: '#0b1830', glow: 0.18 },
  red: { route: '#ff4a3d', edge: '#000000', ridden: '#9a2a22', riddenEdge: '#000000', glow: 0.16 },
};
/** Widths of the two lines and their edges and glow (points), and Red night's thinner road ridden. */
export const LINE_PX = { route: 8.5, routeEdge: 14, routeGlow: 20, ridden: 6.5, riddenEdge: 11, riddenGlow: 16, redRidden: 4, redRiddenEdge: 8 } as const;

export function mapStyle(theme: MapTheme): StyleSpecification {
  const k = INK[theme];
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
      { id: 'building', type: 'fill', source: 'osm', 'source-layer': 'building', minzoom: 15.5, paint: { 'fill-color': k.building, 'fill-opacity': 0.85 } },
      { id: 'boundary', type: 'line', source: 'osm', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': k.boundary, 'line-width': 1, 'line-dasharray': [3, 3] } },
      { id: 'rail', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11, filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': k.rail, 'line-width': 1.2, 'line-dasharray': [4, 3] } },
      // Footpaths and tracks, solid and faint (a dashed line is kept for the way to the start); then the roads.
      road('path', ['path', 'track'], k.path, [[13, 0.6], [18, 2]], 13),
      // Thin roads with no outline (map D): narrower than before, so the route ahead is always the widest line.
      road('minor', ['minor', 'service'], k.minor, [[12, 0.4], [14, 1.2], [18, 6]], 12),
      road('mid', ['tertiary', 'secondary'], k.mid, [[9, 0.5], [14, 2.2], [18, 8]], 9),
      road('major', ['primary', 'trunk'], k.major, [[7, 0.7], [14, 3], [18, 10]], 7),
      road('motorway', ['motorway'], k.motorway, [[5, 0.7], [14, 3], [18, 10]], 5),
      // Cycle paths, a thin solid green above the roads, so they are found but never taken for the dashed way to the start.
      { id: 'cycle', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11, filter: ['all', ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'cycleway']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.cycle, 'line-width': zoomed([[11, 0.8], [14, 1.6], [18, 4]]) } },
      // The name sits beside the road, not on it: on a thin road a name's halo would hide the road under it.
      { id: 'road-name', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]], layout: { ...text(12, k.label).layout, 'symbol-placement': 'line', 'text-letter-spacing': 0.04, 'text-offset': [0, -0.85] }, paint: { ...text(12, k.label).paint, 'text-halo-width': 1.2 } },
      { id: 'village', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 10, filter: ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'hamlet', 'neighbourhood']]], ...text(12.5, k.label) },
      { id: 'town', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 7, filter: ['==', ['get', 'class'], 'town'], ...text(14, k.place, true) },
      { id: 'city', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 4, filter: ['==', ['get', 'class'], 'city'], ...text(16, k.place, true) },
    ],
  };
}
